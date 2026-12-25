import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { LiveSession, describeTikTokError, normalizeTikTokUsername } from '../src/liveSession.js';

class FakeConnector extends EventEmitter {
  static instances = [];
  constructor(uniqueId) {
    super();
    this.uniqueId = uniqueId;
    this.disconnected = false;
    FakeConnector.instances.push(this);
  }

  async connect() {
    this.connected = true;
  }

  async disconnect() {
    this.disconnected = true;
  }
}

const quietLogger = { warn() {}, error() {}, log() {} };

function makeSession(connector = FakeConnector, retry = {}) {
  return new LiveSession({
    connectorFactory: async () => connector,
    retry: { maxRetryAttempts: 2, baseRetryDelayMs: 5, maxRetryDelayMs: 10, rateLimitCooldownMs: 10, ...retry },
    logger: quietLogger,
  });
}

function waitFor(predicate, timeoutMs = 1000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error('timeout menunggu kondisi'));
      }
    }, 5);
  });
}

test('username TikTok dinormalisasi dari @ dan URL live', () => {
  assert.deepEqual(normalizeTikTokUsername('@Budi.Live'), { ok: true, username: 'budi.live' });
  assert.deepEqual(normalizeTikTokUsername('https://www.tiktok.com/@budi_live/live?lang=id'), {
    ok: true,
    username: 'budi_live',
  });
  assert.equal(normalizeTikTokUsername('b').ok, false);
  assert.equal(normalizeTikTokUsername('nama saya').ok, false);
  assert.equal(normalizeTikTokUsername('').ok, false);
});

test('error TikTok diterjemahkan menjadi status yang ramah', () => {
  const offline = Object.assign(new Error('user is not online'), { name: 'UserOfflineError' });
  assert.equal(describeTikTokError(offline).status, 'offline');
  assert.equal(describeTikTokError(offline).retryable, true);

  const invalid = Object.assign(new Error('Invalid uniqueId'), { name: 'InvalidUniqueIdError' });
  assert.equal(describeTikTokError(invalid).retryable, false);

  const limited = Object.assign(new Error('too many requests'), { name: 'SignatureRateLimitError' });
  assert.equal(describeTikTokError(limited).status, 'rate-limited');
  assert.ok(describeTikTokError(limited).retryAfterMs >= 1000);

  const unknown = new Error('koneksi aneh');
  assert.equal(describeTikTokError(unknown).status, 'error');
});

test('LiveSession meneruskan chat, like, follow, dan gift final ke action', async () => {
  FakeConnector.instances = [];
  const session = makeSession();
  const statuses = [];
  const actions = [];
  session.on('status', (status) => statuses.push(status));
  session.on('action', (action) => actions.push(action));

  const started = await session.start('@Budi.Live');
  assert.equal(started.ok, true);
  await waitFor(() => statuses.some((status) => status.status === 'live'));

  const connection = FakeConnector.instances.at(-1);
  connection.emit('chat', { user: { uniqueId: 'sari', nickname: 'Sari' }, comment: 'Semangkat' });
  connection.emit('like', { user: { uniqueId: 'budi', nickname: 'Budi' }, likeCount: 12 });
  connection.emit('follow', { user: { uniqueId: 'rina', nickname: 'Rina' } });
  connection.emit('gift', {
    user: { uniqueId: 'andi', nickname: 'Andi' },
    giftId: 5655,
    giftDetails: { giftName: 'Rose' },
    repeatEnd: 0,
    repeatCount: 3,
  });
  connection.emit('gift', {
    user: { uniqueId: 'andi', nickname: 'Andi' },
    giftId: 5655,
    giftDetails: { giftName: 'Rose' },
    repeatEnd: 1,
    repeatCount: 3,
  });

  assert.equal(actions.length, 4);
  assert.equal(actions[0].type, 'comment');
  assert.equal(actions[1].type, 'like');
  assert.equal(actions[1].count, 12);
  assert.equal(actions[2].type, 'follow');
  assert.equal(actions[3].type, 'gift');
  assert.equal(actions[3].giftName, 'Rose');
  assert.equal(actions[3].repeatCount, 3);
  assert.equal(session.state.viewers, 4);

  await session.stop();
  assert.equal(connection.disconnected, true);
});

test('kegagalan connect tidak melempar error dan menghasilkan status offline', async () => {
  class OfflineConnector extends EventEmitter {
    async connect() {
      throw Object.assign(new Error('user is not online'), { name: 'UserOfflineError' });
    }
    async disconnect() {}
  }

  const session = makeSession(OfflineConnector, { maxRetryAttempts: 1 });
  const statuses = [];
  session.on('status', (status) => statuses.push(status));

  const started = await session.start('@budi.live');
  assert.equal(started.ok, true);
  await waitFor(() => statuses.some((status) => status.status === 'offline' && status.fatal));
  assert.ok(statuses.at(-1).message.includes('belum live'));
  await session.stop();
});

test('username tidak valid langsung ditolak tanpa menyentuh TikTok', async () => {
  const session = makeSession();
  const result = await session.start('nama saya');
  assert.equal(result.ok, false);
  assert.equal(session.state.status, 'error');
});
