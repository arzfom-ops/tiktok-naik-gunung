import test from 'node:test';
import assert from 'node:assert/strict';
import gameConfig from '../config/gameConfig.js';
import { GameEngine, normalizeTarget, sanitizeUser, zoneFor } from '../src/gameEngine.js';

function engineAt(start = 1000) {
  const clock = { now: start };
  const engine = new GameEngine({ config: gameConfig, now: () => clock.now });
  engine.start({ target: 3000 });
  return { engine, clock };
}

const user = (name = 'Budi') => ({ id: name.toLowerCase(), name });

test('like menambah 2 meter per like dan menyimpan skor penonton', () => {
  const { engine } = engineAt();
  const result = engine.applyAction({ type: 'like', user: user(), count: 10 });
  assert.equal(result.accepted, true);
  assert.equal(engine.altitude, 20);
  assert.equal(engine.totals.likes, 10);
  const snapshot = engine.snapshot();
  assert.equal(snapshot.players.helpers[0].name, 'Budi');
  assert.equal(snapshot.players.helpers[0].score, 20);
});

test('komentar biasa +5 dan kata kunci mendapat bonus +3', () => {
  const { engine } = engineAt();
  engine.applyAction({ type: 'comment', user: user('Sari'), text: 'Halo semua' });
  assert.equal(engine.altitude, 5);
  const result = engine.applyAction({ type: 'comment', user: user('Sari'), text: 'Semangat naik!' });
  const event = result.events[0];
  assert.equal(event.keyword, 'semangat');
  assert.equal(event.points, 8);
  assert.equal(engine.altitude, 13);
});

test('follow +20 dan gift rose menjadi jetpack +50', () => {
  const { engine } = engineAt();
  engine.applyAction({ type: 'follow', user: user('Rina') });
  assert.equal(engine.altitude, 20);

  const result = engine.applyAction({
    type: 'gift',
    user: user('Rina'),
    giftId: '5655',
    giftName: 'Rose',
    repeatCount: 1,
  });
  const event = result.events[0];
  assert.equal(event.effect, 'jetpack');
  assert.equal(event.points, 50);
  assert.equal(engine.altitude, 70);
});

test('gift sabotage berdasarkan nama: TikTok -80, Doughnut -200, Kopi -80', () => {
  const { engine, clock } = engineAt();
  engine.altitude = 900;

  const rock = engine.applyAction({ type: 'gift', user: user('Andi'), giftId: '', giftName: 'TikTok', repeatCount: 1 });
  assert.equal(rock.events[0].effect, 'rock');
  assert.equal(engine.altitude, 820);

  const blizzard = engine.applyAction({ type: 'gift', user: user('Andi'), giftId: '', giftName: 'Doughnut', repeatCount: 1 });
  assert.equal(blizzard.events[0].effect, 'blizzard');
  assert.equal(engine.altitude, 620);

  const coffee = engine.applyAction({ type: 'gift', user: user('Dewi'), giftName: 'Kopi Susu', repeatCount: 1 });
  assert.equal(coffee.events[0].effect, 'rock');
  assert.equal(engine.altitude, 540);

  const saboteur = engine.snapshot(clock.now).players.saboteurs[0];
  assert.equal(saboteur.name, 'Andi');
  assert.equal(saboteur.score, 280);
});

test('gift combo dibatasi sesuai maxCombo dan gift tak dikenal tetap membantu', () => {
  const { engine } = engineAt();
  engine.altitude = 0;
  engine.applyAction({ type: 'gift', user: user('Joko'), giftId: '5655', giftName: 'Rose', repeatCount: 99 });
  assert.equal(engine.altitude, 50 * 20);

  const unknown = engine.applyAction({ type: 'gift', user: user('Joko'), giftId: '99999', giftName: 'Galaxy', repeatCount: 2 });
  assert.equal(unknown.events[0].effect, 'small');
  assert.equal(unknown.events[0].points, 20);
});

test('altitude tidak pernah di bawah 0 atau di atas target', () => {
  const { engine } = engineAt();
  engine.applyAction({ type: 'gift', user: user('Maya'), giftName: 'Doughnut' });
  assert.equal(engine.altitude, 0);

  engine.altitude = 2980;
  const result = engine.applyAction({ type: 'gift', user: user('Maya'), giftId: '5655', giftName: 'Rose' });
  assert.equal(engine.altitude, 3000);
  assert.equal(result.state.phase, 'finish');
});

test('gravitasi baru aktif setelah 3 detik dan melorot maksimum 12 m/s', () => {
  const { engine, clock } = engineAt();
  engine.altitude = 500;
  engine.lastInteractionAt = clock.now;

  clock.now += 2000;
  let tick = engine.tick(clock.now);
  assert.equal(tick.changed, false);
  assert.equal(engine.altitude, 500);

  clock.now += 1000;
  engine.tick(clock.now);
  clock.now += 200;
  engine.tick(clock.now);
  assert.ok(engine.altitude < 500, 'harus mulai melorot setelah 3 detik');
  const speedAfterGrace = engine.gravityState(clock.now).speed;
  assert.ok(speedAfterGrace >= 6 && speedAfterGrace <= 12);

  const dropped = engine.altitude;
  clock.now += 8000;
  engine.tick(clock.now);
  assert.ok(engine.altitude < dropped);
  assert.ok(engine.gravityState(clock.now).speed <= 12);
});

test('interaksi mereset timer gravitasi', () => {
  const { engine, clock } = engineAt();
  engine.altitude = 400;
  clock.now += 5000;
  engine.tick(clock.now);
  const lower = engine.altitude;
  engine.applyAction({ type: 'like', user: user('Nia'), count: 1 });
  assert.equal(engine.gravityState(clock.now).active, false);
  assert.equal(engine.altitude, lower + 2);
});

test('menang menghasilkan MVP, kembang api, dan gunung berikutnya otomatis', () => {
  const { engine, clock } = engineAt();
  engine.altitude = 2900;
  engine.applyAction({ type: 'gift', user: user('Sari'), giftId: '5655', giftName: 'Rose', repeatCount: 1 });
  engine.applyAction({ type: 'gift', user: user('Andi'), giftName: 'TikTok' });
  engine.altitude = 2995;

  const win = engine.applyAction({ type: 'like', user: user('Sari'), count: 5 });
  const winEvent = win.events.find((event) => event.kind === 'win');
  assert.ok(winEvent, 'event win harus ada');
  assert.equal(engine.phase, 'finish');
  assert.equal(winEvent.winners.hero.name, 'Sari');
  assert.equal(winEvent.winners.saboteur.name, 'Andi');
  assert.equal(winEvent.finishMs, 6000);

  clock.now = engine.finishAt + 1;
  const tick = engine.tick(clock.now);
  const roundEvent = tick.events.find((event) => event.kind === 'round:start');
  assert.ok(roundEvent);
  assert.equal(engine.phase, 'playing');
  assert.equal(roundEvent.mountain.name, 'Rinjani');
  assert.equal(engine.altitude, 0);
});

test('skor ronde direset tetapi skor karier tetap tersimpan', () => {
  const { engine } = engineAt();
  engine.applyAction({ type: 'like', user: user('Budi'), count: 30 });
  assert.equal(engine.players.get('budi').help, 60);
  engine.nextRound();
  assert.equal(engine.players.get('budi').help, 0);
  assert.equal(engine.players.get('budi').careerHelp, 60);
});

test('zona berubah sesuai ketinggian dan memancarkan event zone', () => {
  const { engine } = engineAt();
  engine.altitude = 1490;
  const result = engine.applyAction({ type: 'gift', user: user('Budi'), giftId: '5655', giftName: 'Rose' });
  const zoneEvent = result.events.find((event) => event.kind === 'zone');
  assert.ok(zoneEvent);
  assert.equal(zoneEvent.zone.id, 'tebing');
  assert.equal(zoneFor(2400, gameConfig.zones).id, 'salju');
});

test('target dinormalisasi dan username disanitasi', () => {
  assert.equal(normalizeTarget(50), 500);
  assert.equal(normalizeTarget(99999), 9999);
  assert.equal(normalizeTarget('abc'), 3000);
  assert.deepEqual(sanitizeUser({ id: 'a b!', name: '  Budi\u0000 Santoso  ' }), {
    id: 'ab',
    name: 'Budi Santoso',
    avatar: undefined,
  });
});
