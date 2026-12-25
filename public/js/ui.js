import { formatDelta, formatNumber } from './format.js';

const FEED_ICONS = {
  like: '❤️',
  comment: '💬',
  follow: '➕',
  gift: '🎁',
  zone: '⛰️',
  win: '🏆',
  'round:start': '🚩',
};

const LIVE_STATUS = {
  idle: { label: 'Mesin siap', tone: 'neutral' },
  connecting: { label: 'Menghubungkan…', tone: 'warn' },
  reconnecting: { label: 'Menyambung ulang…', tone: 'warn' },
  live: { label: 'Live tersambung', tone: 'good' },
  simulation: { label: 'Mode simulasi', tone: 'neutral' },
  offline: { label: 'Host offline', tone: 'bad' },
  'rate-limited': { label: 'Rate limit', tone: 'bad' },
  error: { label: 'Error koneksi', tone: 'bad' },
};

const RETRYABLE = new Set(['offline', 'rate-limited', 'error']);

export class UI {
  constructor({ onStart, onSimulate, onRetry, onNextMountain }) {
    this.handlers = { onStart, onSimulate, onRetry, onNextMountain };
    this.config = null;
    this.feed = [];
    this.toastTimer = null;
    this.safeZone = false;
    this.el = {
      stage: document.getElementById('stage'),
      setup: document.getElementById('setup'),
      form: document.getElementById('setup-form'),
      username: document.getElementById('username'),
      target: document.getElementById('target'),
      setupError: document.getElementById('setup-error'),
      startBtn: document.getElementById('start-btn'),
      liveChip: document.getElementById('live-chip'),
      retryBtn: document.getElementById('retry-btn'),
      altitudeValue: document.getElementById('altitude-value'),
      targetValue: document.getElementById('target-value'),
      altitudeFill: document.getElementById('altitude-fill'),
      zoneLabel: document.getElementById('zone-label'),
      altitudeTicks: document.getElementById('altitude-ticks'),
      roundBadge: document.getElementById('round-badge'),
      viewerBadge: document.getElementById('viewer-badge'),
      mountainName: document.getElementById('mountain-name'),
      mountainTagline: document.getElementById('mountain-tagline'),
      feed: document.getElementById('feed'),
      simToggle: document.getElementById('sim-toggle'),
      simPanel: document.getElementById('sim-panel'),
      simClose: document.getElementById('sim-close'),
      mvpOverlay: document.getElementById('mvp-overlay'),
      mvpMountain: document.getElementById('mvp-mountain'),
      mvpHero: document.getElementById('mvp-hero'),
      mvpHeroPoints: document.getElementById('mvp-hero-points'),
      mvpSaboteur: document.getElementById('mvp-saboteur'),
      mvpSaboteurPoints: document.getElementById('mvp-saboteur-points'),
      mvpNext: document.getElementById('mvp-next'),
      toast: document.getElementById('toast'),
      safeGuide: document.getElementById('safe-guide'),
      gravityChip: document.getElementById('gravity-chip'),
      quickHelp: document.getElementById('quick-help'),
      nextMountain: document.getElementById('next-mountain'),
      safeZoneToggle: document.getElementById('safe-zone-toggle'),
    };
    this.bind();
    this.el.stage?.classList.add('is-setup');
  }

  bind() {
    this.el.target?.addEventListener('input', () => this.buildTicks());

    this.el.form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const username = this.el.username.value.trim();
      const target = Number(this.el.target.value) || 3000;
      this.setSetupError('');
      this.handlers.onStart?.({ username, target });
    });

    document.querySelectorAll('[data-target]').forEach((button) => {
      button.addEventListener('click', () => {
        this.el.target.value = button.dataset.target;
      });
    });

    document.querySelectorAll('[data-sim]').forEach((button) => {
      button.addEventListener('click', () => {
        this.handlers.onSimulate?.(button.dataset.sim);
      });
    });

    this.el.simToggle?.addEventListener('click', () => this.setSimOpen(!this.isSimOpen()));
    this.el.simClose?.addEventListener('click', () => this.setSimOpen(false));
    this.el.retryBtn?.addEventListener('click', () => this.handlers.onRetry?.());
    this.el.nextMountain?.addEventListener('click', () => this.handlers.onNextMountain?.());
    this.el.safeZoneToggle?.addEventListener('click', () => this.setSafeZone(!this.safeZone));
  }

  isSimOpen() {
    return !this.el.simPanel?.classList.contains('is-collapsed');
  }

  setSimOpen(open) {
    this.el.simPanel?.classList.toggle('is-collapsed', !open);
    this.el.simToggle?.setAttribute('aria-expanded', String(open));
    this.el.simToggle?.classList.toggle('is-active', open);
  }

  setSafeZone(visible) {
    this.safeZone = visible;
    if (this.el.safeGuide) this.el.safeGuide.hidden = !visible;
    this.el.safeZoneToggle?.classList.toggle('is-active', visible);
  }

  setConfig(config) {
    this.config = config;
    this.el.targetValue.textContent = formatNumber(config.limits?.defaultTarget ?? 3000);
    this.el.target.value = config.limits?.defaultTarget ?? 3000;
    this.el.target.min = config.limits?.minTarget ?? 500;
    this.el.target.max = config.limits?.maxTarget ?? 9999;
    this.buildTicks();
    this.renderQuickHelp();
  }

  buildTicks(targetOverride = null) {
    if (!this.el.altitudeTicks || !this.config) return;
    const target = Number(targetOverride ?? this.el.target.value) || this.config.limits?.defaultTarget || 3000;
    const values = new Set([0]);
    for (const zone of this.config.zones ?? []) {
      if (zone.min > 0 && zone.min < target) values.add(zone.min);
    }
    values.delete(target);

    this.el.altitudeTicks.innerHTML = '';
    for (const value of [...values].sort((a, b) => a - b)) {
      const percent = (value / target) * 100;
      const tick = document.createElement('span');
      tick.className = 'altitude-tick';
      tick.style.bottom = `${Math.min(100, Math.max(0, percent))}%`;
      tick.textContent = formatNumber(value);
      this.el.altitudeTicks.appendChild(tick);
    }
  }

  renderQuickHelp() {
    if (!this.el.quickHelp || !this.config) return;
    const parts = [
      `❤️ +${this.config.points.like}m`,
      `💬 +${this.config.points.comment}m`,
      `➕ Follow +${this.config.points.follow}m`,
    ];
    for (const rule of this.config.giftRules ?? []) {
      parts.push(`${rule.icon} ${rule.label} ${formatDelta(rule.points)}m`);
    }
    this.el.quickHelp.textContent = parts.join(' · ');
  }

  setSetupError(message) {
    if (!this.el.setupError) return;
    this.el.setupError.textContent = message ?? '';
    this.el.setupError.classList.toggle('is-visible', Boolean(message));
  }

  showSetup() {
    this.el.setup?.classList.remove('is-hidden');
    this.el.stage?.classList.add('is-setup');
  }

  hideSetup() {
    this.el.setup?.classList.add('is-hidden');
    this.el.stage?.classList.remove('is-setup');
  }

  setLiveStatus(status) {
    if (!status) return;
    const info = LIVE_STATUS[status.status] ?? LIVE_STATUS.error;
    const chip = this.el.liveChip;
    if (!chip) return;
    chip.dataset.status = status.status ?? 'error';
    chip.textContent = info.label;
    chip.title = status.message ?? info.label;
    const showRetry = RETRYABLE.has(status.status);
    if (this.el.retryBtn) this.el.retryBtn.hidden = !showRetry;
    if (status.message && status.status !== 'live' && status.status !== 'idle') {
      this.showToast(status.message, info.tone === 'bad' ? 'bad' : 'info', 4200);
    }
  }

  setMountain(mountain) {
    if (!mountain) return;
    if (this.el.mountainName) this.el.mountainName.textContent = mountain.name;
    if (this.el.mountainTagline) this.el.mountainTagline.textContent = mountain.tagline ?? '';
    if (mountain.target) this.el.targetValue.textContent = formatNumber(mountain.target);
  }

  setState(state) {
    if (!state) return;
    if (state.target !== this.lastTickTarget) {
      this.lastTickTarget = state.target;
      if (this.el.setup?.classList.contains('is-hidden')) this.el.target.value = state.target;
      this.buildTicks(state.target);
    }
    this.setMountain({ ...state.mountain, target: state.target });
    if (this.el.roundBadge) this.el.roundBadge.textContent = `Ronde ${state.round}`;
    if (this.el.targetValue) this.el.targetValue.textContent = formatNumber(state.target);
    if (this.el.altitudeValue) this.el.altitudeValue.textContent = formatNumber(state.altitude);
    if (this.el.altitudeFill) this.el.altitudeFill.style.height = `${Math.min(100, Math.max(0, state.percent))}%`;
    if (this.el.zoneLabel) this.el.zoneLabel.textContent = state.zone?.name ?? '';
    if (this.el.gravityChip) {
      const active = Boolean(state.gravity?.active) && state.altitude > 0;
      this.el.gravityChip.dataset.active = String(active);
      if (state.altitude <= 0) this.el.gravityChip.textContent = 'Di basecamp';
      else this.el.gravityChip.textContent = active ? `Melorot ${state.gravity.speed} m/s` : 'Menempel di tebing';
    }
    this.setViewers(state.viewers);
  }

  setViewers(viewers) {
    if (this.el.viewerBadge) this.el.viewerBadge.textContent = `👀 ${formatNumber(viewers ?? 0)}`;
  }

  pushFeed(event) {
    if (!event || !this.el.feed) return;
    if (!['like', 'comment', 'follow', 'gift'].includes(event.kind)) return;

    const item = document.createElement('div');
    item.className = 'feed-item';
    if (Number(event.points) < 0) item.classList.add('is-negative');

    const icon = document.createElement('span');
    icon.className = 'feed-icon';
    icon.textContent = event.kind === 'gift' ? event.gift?.icon ?? FEED_ICONS.gift : FEED_ICONS[event.kind] ?? '✨';

    const body = document.createElement('div');
    body.className = 'feed-body';

    const name = document.createElement('strong');
    name.textContent = event.user?.name ?? 'Penonton';

    const detail = document.createElement('span');
    if (event.kind === 'like') detail.textContent = `${formatNumber(event.count)} like`;
    else if (event.kind === 'comment') detail.textContent = event.text || 'komentar';
    else if (event.kind === 'follow') detail.textContent = 'baru follow';
    else if (event.kind === 'gift') {
      detail.textContent = `${event.gift?.label ?? 'Gift'}${event.combo > 1 ? ` ×${event.combo}` : ''}`;
    }
    body.append(name, detail);

    const points = document.createElement('span');
    points.className = 'feed-points';
    points.textContent = `${formatDelta(event.points)} m`;

    item.append(icon, body, points);
    this.el.feed.prepend(item);
    this.feed.push(item);
    while (this.feed.length > 4) {
      const removed = this.feed.shift();
      removed?.remove();
    }
    setTimeout(() => {
      item.classList.add('is-leaving');
      setTimeout(() => {
        item.remove();
        this.feed = this.feed.filter((entry) => entry !== item);
      }, 320);
    }, 6200);
  }

  showToast(text, tone = 'info', duration = 2600) {
    if (!this.el.toast || !text) return;
    this.el.toast.textContent = text;
    this.el.toast.dataset.tone = tone;
    this.el.toast.classList.add('is-visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('is-visible'), duration);
  }

  showMVP({ winners, mountain, nextMountain } = {}) {
    if (!this.el.mvpOverlay) return;
    clearTimeout(this.mvpHideTimer);
    this.el.mvpMountain.textContent = mountain?.name ?? 'Puncak';
    this.el.mvpHero.textContent = winners?.hero?.name ?? 'Belum ada';
    this.el.mvpHeroPoints.textContent = winners?.hero ? `+${formatNumber(winners.hero.points)} m bantuan` : 'Tidak ada yang membantu';
    this.el.mvpSaboteur.textContent = winners?.saboteur?.name ?? 'Belum ada';
    this.el.mvpSaboteurPoints.textContent = winners?.saboteur
      ? `−${formatNumber(winners.saboteur.points)} m sabotase`
      : 'Tidak ada sabotase';
    this.el.mvpNext.textContent = nextMountain?.name ?? 'Semeru';
    this.el.mvpOverlay.hidden = false;
    requestAnimationFrame(() => this.el.mvpOverlay.classList.add('is-visible'));
  }

  isMVPVisible() {
    return Boolean(this.el.mvpOverlay && !this.el.mvpOverlay.hidden);
  }

  hideMVP() {
    if (!this.el.mvpOverlay) return;
    this.el.mvpOverlay.classList.remove('is-visible');
    clearTimeout(this.mvpHideTimer);
    this.mvpHideTimer = setTimeout(() => {
      this.el.mvpOverlay.hidden = true;
    }, 420);
  }

  setStartBusy(busy) {
    if (!this.el.startBtn) return;
    this.el.startBtn.disabled = busy;
    this.el.startBtn.textContent = busy ? 'Menyiapkan…' : 'Mulai & Aktifkan Suara';
  }

  resetFeed() {
    this.feed.forEach((item) => item.remove());
    this.feed = [];
  }
}
