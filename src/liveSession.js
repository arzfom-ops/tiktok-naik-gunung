import { EventEmitter } from 'node:events';
import { LIVE } from '../config/gameConfig.js';
import { isGiftRepeatEnd } from './giftResolver.js';

export function normalizeTikTokUsername(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: false, username: '', error: 'Username TikTok kosong.' };

  const fromUrl = raw.match(/tiktok\.com\/@([^/?#\s]+)/i);
  const value = (fromUrl ? fromUrl[1] : raw).replace(/^@+/, '').trim();
  if (!/^[A-Za-z0-9._]{2,24}$/.test(value)) {
    return {
      ok: false,
      username: '',
      error: 'Format username TikTok tidak valid (2–24 huruf, angka, titik, atau garis bawah).',
    };
  }
  return { ok: true, username: value.toLowerCase() };
}

export function describeTikTokError(error) {
  const name = String(error?.name ?? error?.constructor?.name ?? '');
  const raw = String(error?.message ?? error ?? 'Error tidak diketahui');

  if (/UserOffline/i.test(name) || /offline|not\s*online|is not live/i.test(raw)) {
    return {
      status: 'offline',
      message: 'Host belum live atau username salah. Pastikan TikTok sudah Go Live.',
      retryable: true,
      retryAfterMs: 15000,
    };
  }
  if (/InvalidUniqueId/i.test(name) || /invalid uniqueid|user.*not.*found/i.test(raw)) {
    return {
      status: 'error',
      message: 'Username TikTok tidak ditemukan. Periksa ejaannya.',
      retryable: false,
    };
  }
  if (/SignatureRateLimit|rate.?limit|too many requests/i.test(`${name} ${raw}`)) {
    return {
      status: 'rate-limited',
      message: 'TikTok membatasi koneksi (rate limit). Tunggu sekitar 1 menit lalu coba lagi.',
      retryable: true,
      retryAfterMs: LIVE.rateLimitCooldownMs,
    };
  }
  if (/SignatureMissingTokens|SignAPI|PremiumFeature|api.?key/i.test(`${name} ${raw}`)) {
    return {
      status: 'error',
      message: 'Tanda tangan koneksi TikTok gagal. Periksa konfigurasi/kuota layanan signature.',
      retryable: false,
    };
  }
  if (/ConnectTimeout|timeout|ETIMEDOUT/i.test(`${name} ${raw}`)) {
    return {
      status: 'reconnecting',
      message: 'Koneksi ke TikTok timeout. Mencoba lagi…',
      retryable: true,
    };
  }
  return {
    status: 'error',
    message: `Gagal terhubung ke TikTok: ${raw.slice(0, 160)}`,
    retryable: true,
  };
}

function firstUrl(image) {
  const list = image?.urlList ?? image?.url_list ?? image?.urls ?? [];
  return Array.isArray(list) && list.length > 0 ? list[0] : undefined;
}

async function defaultConnectorFactory() {
  const mod = await import('tiktok-live-connector');
  const Connector = mod.TikTokLiveConnection ?? mod.WebcastPushConnection;
  if (!Connector) throw new Error('Ekspor TikTokLiveConnection tidak ditemukan.');
  return Connector;
}

export class LiveSession extends EventEmitter {
  constructor({ connectorFactory = defaultConnectorFactory, retry = LIVE, logger = console } = {}) {
    super();
    this.connectorFactory = connectorFactory;
    this.retry = retry;
    this.logger = logger;
    this.connectorPromise = null;
    this.connection = null;
    this.uniqueId = '';
    this.stopping = true;
    this.retryTimer = null;
    this.attempt = 0;
    this.activeUsers = new Set();
    this.status = {
      status: 'idle',
      message: 'Belum tersambung ke TikTok Live.',
      username: '',
      at: Date.now(),
    };
  }

  get state() {
    return { ...this.status, viewers: this.activeUsers.size };
  }

  setStatus(status, message, extra = {}) {
    this.status = { status, message, username: this.uniqueId, at: Date.now(), ...extra };
    this.emit('status', this.state);
  }

  async loadConnector() {
    if (!this.connectorPromise) {
      this.connectorPromise = this.connectorFactory().catch((error) => {
        this.connectorPromise = null;
        throw error;
      });
    }
    return this.connectorPromise;
  }

  async start(input) {
    const normalized = normalizeTikTokUsername(input);
    if (!normalized.ok) {
      await this.stop({ silent: true });
      this.setStatus('error', normalized.error);
      return { ok: false, error: normalized.error };
    }

    await this.stop({ silent: true });
    this.uniqueId = normalized.username;
    this.stopping = false;
    this.attempt = 0;
    this.activeUsers.clear();
    this.connect().catch((error) => {
      this.logger.error?.('[live] connect gagal:', error?.message ?? error);
    });
    return { ok: true, username: this.uniqueId };
  }

  async connect() {
    if (this.stopping || !this.uniqueId) return;
    this.attempt += 1;
    const label =
      this.attempt > 1
        ? `Mencoba ulang koneksi TikTok (${this.attempt}/${this.retry.maxRetryAttempts})…`
        : `Menghubungkan ke @${this.uniqueId}…`;
    this.setStatus('connecting', label, { attempt: this.attempt });

    let connection = null;
    try {
      const Connector = await this.loadConnector();
      if (this.stopping) return;

      connection = new Connector(this.uniqueId);
      this.connection = connection;
      this.bind(connection);
      await connection.connect();
      if (this.stopping) {
        try {
          await connection.disconnect?.();
        } catch {
          // ignore disconnect errors when stopping
        }
        return;
      }
      this.attempt = 0;
      this.setStatus('live', `Tersambung ke live @${this.uniqueId}.`, { attempt: 0 });
    } catch (error) {
      if (this.stopping) return;
      const info = describeTikTokError(error);
      this.logger.warn?.(`[live] ${info.status}: ${info.message}`);
      await this.teardownConnection();
      if (!info.retryable || this.attempt >= this.retry.maxRetryAttempts) {
        this.setStatus(info.status, info.message, { attempt: this.attempt, fatal: true });
        return;
      }
      this.scheduleRetry(info);
    }
  }

  scheduleRetry(info) {
    if (this.stopping) return;
    const exponential = Math.min(
      this.retry.maxRetryDelayMs,
      this.retry.baseRetryDelayMs * 2 ** Math.max(0, this.attempt - 1),
    );
    const delay = info.retryAfterMs ?? exponential;
    this.setStatus(
      info.status,
      `${info.message} Mencoba lagi dalam ${Math.round(delay / 1000)} detik…`,
      { attempt: this.attempt, retryInMs: delay },
    );
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect().catch((error) => {
        this.logger.error?.('[live] retry gagal:', error?.message ?? error);
      });
    }, delay);
    this.retryTimer.unref?.();
  }

  bind(connection) {
    connection.on?.('chat', (message) => this.handleChat(message));
    connection.on?.('like', (message) => this.handleLike(message));
    connection.on?.('follow', (message) => this.handleFollow(message));
    connection.on?.('gift', (message) => this.handleGift(message));
    connection.on?.('streamEnd', () => {
      if (this.stopping) return;
      this.setStatus('offline', 'Siaran TikTok telah berakhir.', { fatal: true });
    });
    connection.on?.('disconnected', () => {
      if (this.stopping) return;
      this.attempt = Math.max(1, this.attempt);
      this.teardownConnection().catch(() => {});
      this.scheduleRetry({
        status: 'reconnecting',
        message: 'Koneksi ke TikTok terputus.',
        retryAfterMs: this.retry.baseRetryDelayMs,
      });
    });
    connection.on?.('error', (error) => {
      if (this.stopping) return;
      const info = describeTikTokError(error);
      this.logger.warn?.(`[live] event error: ${info.message}`);
      this.setStatus(info.status, info.message, { attempt: this.attempt });
    });
  }

  userOf(message) {
    const user = message?.user ?? {};
    const uniqueId = String(user.uniqueId ?? user.userId ?? '').trim();
    const nickname = String(user.nickname ?? '').trim();
    return {
      id: uniqueId || nickname || 'penonton',
      name: nickname || uniqueId || 'Penonton',
      avatar: firstUrl(user.profilePicture) ?? firstUrl(user.avatarThumb),
    };
  }

  markActive(user) {
    const key = String(user?.id ?? user?.name ?? '').trim();
    if (!key || this.activeUsers.has(key)) return;
    this.activeUsers.add(key);
    this.emit('viewers', this.activeUsers.size);
  }

  handleChat(message) {
    const user = this.userOf(message);
    this.markActive(user);
    this.emit('action', { type: 'comment', user, text: message?.comment ?? '' });
  }

  handleLike(message) {
    const user = this.userOf(message);
    this.markActive(user);
    const count = Math.max(1, Math.min(200, Number(message?.likeCount) || 1));
    this.emit('action', { type: 'like', user, count });
  }

  handleFollow(message) {
    const user = this.userOf(message);
    this.markActive(user);
    this.emit('action', { type: 'follow', user });
  }

  handleGift(message) {
    if (!isGiftRepeatEnd(message)) return;
    const user = this.userOf(message);
    this.markActive(user);
    const details = message?.giftDetails ?? {};
    const extended = message?.extendedGiftInfo ?? {};
    if (process.env.LOG_GIFTS === '1') {
      this.logger.log?.(
        `[gift] ${user.name} id=${message?.giftId ?? ''} name=${details.giftName ?? extended.giftName ?? ''} combo=${message?.repeatCount ?? 1}`,
      );
    }
    this.emit('action', {
      type: 'gift',
      user,
      giftId: message?.giftId ?? details.id ?? extended.id ?? '',
      giftName: details.giftName ?? extended.giftName ?? message?.giftName ?? '',
      repeatCount: Number(message?.repeatCount) || 1,
    });
  }

  async teardownConnection() {
    const connection = this.connection;
    this.connection = null;
    if (!connection) return;
    try {
      connection.removeAllListeners?.();
    } catch {
      // ignore listener cleanup failures from the library
    }
    try {
      await connection.disconnect?.();
    } catch {
      // disconnect errors are not actionable
    }
  }

  async stop({ silent = false } = {}) {
    this.stopping = true;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    await this.teardownConnection();
    this.attempt = 0;
    if (!silent) {
      this.setStatus('idle', 'Sesi TikTok dihentikan.');
    }
    return { ok: true };
  }
}
