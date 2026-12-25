import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { io as ioClient } from 'socket.io-client';

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitFor(predicate, timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error('timeout menunggu kondisi');
}

test('server HTTP + Socket.IO menjalankan alur simulasi lengkap', { timeout: 30000 }, async (t) => {
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (chunk) => {
    logs += chunk;
  });
  child.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  t.after(() => {
    child.kill('SIGKILL');
  });

  const base = `http://127.0.0.1:${port}`;
  let health = null;
  const healthDeadline = Date.now() + 10000;
  while (!health && Date.now() < healthDeadline) {
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) health = await response.json();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
  }
  if (!health) throw new Error(`Server tidak siap.\nLog server:\n${logs}`);

  assert.equal(health.ok, true);
  assert.equal(health.phase, 'idle');

  const config = await fetch(`${base}/api/config`).then((response) => response.json());
  assert.equal(config.limits.defaultTarget, 3000);
  assert.equal(config.giftRules.length, 3);
  assert.equal(config.zones.length, 5);

  const missing = await fetch(`${base}/tidak-ada`);
  assert.equal(missing.status, 404);

  const index = await fetch(`${base}/`);
  assert.equal(index.status, 200);
  const html = await index.text();
  assert.match(html, /Mulai &amp; Aktifkan Suara/);
  assert.match(html, /id="safe-guide"/);

  const socket = ioClient(base, { transports: ['websocket'], forceNew: true, reconnection: false });
  t.after(() => socket.close());

  const [serverConfig] = await once(socket, 'game:config');
  assert.equal(serverConfig.version, config.version);

  const events = [];
  socket.on('game:event', (event) => events.push(event));

  const emitAck = (event, payload) => new Promise((resolve) => socket.emit(event, payload, resolve));

  const badStart = await emitAck('session:start', { username: 'nama saya', target: 3000 });
  assert.equal(badStart.ok, false);

  const started = await emitAck('session:start', { username: '', target: 3000 });
  assert.equal(started.ok, true);
  assert.equal(started.mode, 'simulation');
  assert.equal(started.state.phase, 'playing');
  assert.equal(started.state.mountain.name, 'Semeru');

  const sim = (action, payload = {}) => emitAck('sim:event', { action, ...payload });

  const like = await sim('like', { count: 10, userName: 'Budi' });
  assert.equal(like.ok, true);
  await waitFor(() => events.some((event) => event.kind === 'like' && event.points === 20));
  assert.ok(like.altitude >= 19);

  const comment = await sim('comment', { text: 'Semangat naik!', userName: 'Sari' });
  assert.equal(comment.ok, true);
  await waitFor(() => events.some((event) => event.kind === 'comment' && event.points === 8 && event.keyword === 'semangat'));

  const jetpack = await sim('jetpack', { userName: 'Rina' });
  assert.equal(jetpack.ok, true);
  await waitFor(() => events.some((event) => event.kind === 'gift' && event.effect === 'jetpack' && event.points === 50));

  const beforeRock = (await sim('follow', { userName: 'Dewi' })).altitude;
  const rock = await sim('rock', { userName: 'Joko' });
  assert.equal(rock.ok, true);
  await waitFor(() => events.some((event) => event.kind === 'gift' && event.effect === 'rock' && event.points === -80));
  assert.ok(rock.altitude <= beforeRock);

  const blizzard = await sim('blizzard', { userName: 'Maya' });
  assert.equal(blizzard.ok, true);
  await waitFor(() => events.some((event) => event.kind === 'gift' && event.effect === 'blizzard' && event.points === -200));
  assert.ok(blizzard.altitude >= 0);

  const unknown = await sim('terbang', {});
  assert.equal(unknown.ok, false);

  const snapshot = await new Promise((resolve) => socket.emit('game:state:request', resolve));
  assert.equal(snapshot.round, 1);
  assert.equal(snapshot.phase, 'playing');
  assert.ok(snapshot.players.helpers.some((player) => player.name === 'Budi'));
  assert.ok(snapshot.players.saboteurs.some((player) => player.name === 'Joko'));

  const next = await emitAck('game:next', {});
  assert.equal(next.ok, true);
  assert.equal(next.round, 2);
  assert.equal(next.mountain.name, 'Rinjani');

  await waitFor(() => events.some((event) => event.kind === 'round:start' && event.round === 2));

  const afterNext = await new Promise((resolve) => socket.emit('game:state:request', resolve));
  assert.equal(afterNext.round, 2);
  assert.equal(afterNext.mountain.name, 'Rinjani');
  assert.equal(afterNext.phase, 'playing');

  socket.close();
});
