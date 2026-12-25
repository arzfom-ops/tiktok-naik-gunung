import { createServer } from 'node:http';
import { Server } from 'socket.io';
import gameConfig from './config/gameConfig.js';
import { GameEngine } from './src/gameEngine.js';
import { LiveSession, normalizeTikTokUsername } from './src/liveSession.js';
import { buildSimulationAction, SIM_ACTIONS } from './src/simulation.js';
import { createHttpApp, publicConfig } from './src/httpApp.js';

const PORT = process.env.PORT || 3000;
const startedAt = Date.now();

const engine = new GameEngine({ config: gameConfig });
const live = new LiveSession();
const app = createHttpApp({ engine, live, config: gameConfig, startedAt });
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' },
  pingInterval: 20000,
  pingTimeout: 25000,
});

let viewers = 0;
let stateTimer = null;
let lastStateSentAt = 0;

function buildState() {
  return { ...engine.snapshot(), viewers, live: live.state.status };
}

function emitState() {
  lastStateSentAt = Date.now();
  clearTimeout(stateTimer);
  stateTimer = null;
  io.emit('game:state', buildState());
}

function queueState() {
  const elapsed = Date.now() - lastStateSentAt;
  if (elapsed >= 100) {
    emitState();
    return;
  }
  if (!stateTimer) {
    stateTimer = setTimeout(emitState, 100 - elapsed);
    stateTimer.unref?.();
  }
}

function dispatchEvents(events) {
  for (const event of events) io.emit('game:event', event);
}

function applyAction(action) {
  const result = engine.applyAction(action);
  if (!result.accepted) return result;
  dispatchEvents(result.events);
  queueState();
  return result;
}

// TikTok mengirim like dalam ledakan kecil-kecil; gabungkan agar layar dan CPU aman.
const likeBuckets = new Map();

function bufferLike(action) {
  const key = action.user?.id || action.user?.name || 'penonton';
  const bucket = likeBuckets.get(key) ?? { user: action.user, count: 0 };
  bucket.count += Math.max(1, Number(action.count) || 1);
  bucket.user = action.user;
  likeBuckets.set(key, bucket);
}

const likeFlushTimer = setInterval(() => {
  if (likeBuckets.size === 0) return;
  const pending = [...likeBuckets.values()];
  likeBuckets.clear();
  for (const bucket of pending) {
    applyAction({ type: 'like', user: bucket.user, count: bucket.count });
  }
}, 400);
likeFlushTimer.unref?.();

live.on('action', (action) => {
  if (action?.type === 'like') {
    bufferLike(action);
    return;
  }
  applyAction(action);
});

live.on('status', (status) => {
  if (status.status === 'live') viewers = live.activeUsers.size;
  io.emit('live:status', status);
  io.emit('game:state', buildState());
});

live.on('viewers', (count) => {
  viewers = count;
  io.emit('game:viewers', { viewers: count });
});

function safeAck(ack, payload) {
  if (typeof ack === 'function') ack(payload);
}

function startOfSession(payload = {}) {
  const username = String(payload.username ?? '').trim();
  if (username) {
    const normalized = normalizeTikTokUsername(username);
    if (!normalized.ok) return { ok: false, error: normalized.error };
  }
  engine.start({ target: payload.target });
  const mode = username ? 'live' : 'simulation';
  viewers = 0;
  likeBuckets.clear();
  live.activeUsers.clear();
  io.emit('game:session', {
    mode,
    username,
    target: engine.target,
    startedAt: Date.now(),
  });
  emitState();
  return { ok: true, mode, target: engine.target };
}

async function handleStart(payload, ack) {
  const started = startOfSession(payload);
  if (!started.ok) {
    safeAck(ack, started);
    return;
  }

  if (started.mode === 'live') {
    await live.start(payload.username);
  } else {
    await live.stop({ silent: true });
    live.setStatus('simulation', 'Mode simulasi aktif — event TikTok belum terhubung.');
  }

  safeAck(ack, {
    ok: true,
    mode: started.mode,
    target: started.target,
    state: buildState(),
    live: live.state,
  });
}

io.on('connection', (socket) => {
  socket.emit('game:config', publicConfig(gameConfig));
  socket.emit('live:status', live.state);
  socket.emit('game:state', buildState());

  let simTokens = 20;
  const simTokenTimer = setInterval(() => {
    simTokens = 20;
  }, 1000);
  simTokenTimer.unref?.();

  socket.on('session:start', (payload, ack) => {
    handleStart(payload ?? {}, ack).catch((error) => {
      console.error('[session:start]', error?.message ?? error);
      safeAck(ack, { ok: false, error: 'Gagal memulai sesi.' });
    });
  });

  socket.on('session:stop', async (payload, ack) => {
    likeBuckets.clear();
    await live.stop();
    engine.stop();
    emitState();
    safeAck(ack, { ok: true });
  });

  socket.on('sim:event', (payload, ack) => {
    if (simTokens <= 0) {
      safeAck(ack, { ok: false, error: 'Terlalu banyak aksi simulasi. Tunggu sebentar.' });
      return;
    }
    const action = String(payload?.action ?? '');
    if (!SIM_ACTIONS.includes(action)) {
      safeAck(ack, { ok: false, error: 'Aksi simulasi tidak dikenal.' });
      return;
    }
    if (engine.phase !== 'playing') {
      safeAck(ack, { ok: false, error: 'Permainan belum berjalan. Tekan Mulai dulu.' });
      return;
    }
    simTokens -= 1;
    const engineAction = buildSimulationAction(action, payload ?? {});
    const result = applyAction(engineAction);
    safeAck(ack, {
      ok: result.accepted !== false,
      action,
      altitude: Math.round(engine.altitude * 10) / 10,
      round: engine.round,
    });
  });

  socket.on('game:next', (payload, ack) => {
    if (engine.phase === 'idle') {
      safeAck(ack, { ok: false, error: 'Permainan belum berjalan. Tekan Mulai dulu.' });
      return;
    }
    const round = engine.nextRound({ auto: true });
    dispatchEvents(round.events);
    emitState();
    safeAck(ack, { ok: true, round: engine.round, mountain: engine.publicMountain() });
  });

  socket.on('game:state:request', (ack) => {
    safeAck(ack, buildState());
  });

  socket.on('disconnect', () => {
    clearInterval(simTokenTimer);
  });
});

const tickTimer = setInterval(() => {
  const { events } = engine.tick();
  if (events.length) dispatchEvents(events);
  emitState();
}, gameConfig.tick.snapshotMs);
tickTimer.unref?.();

httpServer.listen(PORT, () => {
  console.log(`Naik Gunung siap di http://localhost:${PORT}`);
});

async function shutdown(signal) {
  console.log(`[shutdown] ${signal}`);
  clearInterval(tickTimer);
  clearInterval(likeFlushTimer);
  await live.stop({ silent: true }).catch(() => {});
  io.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref?.();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason?.message ?? reason);
});
process.on('uncaughtException', (error) => {
  console.error('[uncaughtException]', error?.stack ?? error);
});

export { app, httpServer, io, engine, live };
