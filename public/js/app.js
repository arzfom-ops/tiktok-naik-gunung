import { Scene } from './scene.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { createNet } from './net.js';
import { clamp, formatNumber } from './format.js';

const canvas = document.getElementById('scene');
const scene = new Scene(canvas);
const audio = new AudioEngine();

let config = null;
let state = null;
let lastSession = null;
let started = false;
let lastFrame = performance.now();
const milestones = new Set();

const ui = new UI({
  onStart: handleStart,
  onSimulate: handleSimulate,
  onRetry: () => {
    if (lastSession) startSession(lastSession);
    else ui.showToast('Isi username TikTok lalu tekan Mulai.', 'bad');
  },
  onNextMountain: () => {
    net.nextMountain((response) => {
      if (!response?.ok) ui.showToast('Gagal mengganti gunung.', 'bad');
    });
  },
});

const net = createNet({
  onConfig: handleConfig,
  onState: handleState,
  onEvent: handleEvent,
  onLive: (status) => ui.setLiveStatus(status),
  onSession: handleSession,
  onViewers: (viewers) => ui.setViewers(viewers),
  onConnect: () => {
    if (started) ui.showToast('Tersambung ke server game.', 'info', 1600);
  },
  onDisconnect: () =>
    ui.setLiveStatus({ status: 'reconnecting', message: 'Koneksi ke server terputus. Menyambung ulang…' }),
  onConnectError: () =>
    ui.setLiveStatus({ status: 'reconnecting', message: 'Tidak dapat menghubungi server game.' }),
});

function handleConfig(nextConfig) {
  config = nextConfig;
  scene.setConfig(config);
  ui.setConfig(config);
  audio.setConfig(config.audio);
  if (!state) {
    const target = config.limits?.defaultTarget ?? 3000;
    const mountain = { ...(config.mountains?.[0] ?? { name: 'Semeru' }), target };
    state = {
      phase: 'idle',
      round: 1,
      mountain,
      target,
      altitude: 0,
      percent: 0,
      zone: config.zones?.[0] ?? { name: 'Basecamp' },
      gravity: { active: false, idleMs: 0, speed: 0 },
      viewers: 0,
      winners: null,
    };
    scene.setTarget(target);
  }
}

function handleState(next) {
  if (!next) return;
  state = next;
  ui.setState(next);

  if (next.phase === 'playing') {
    if (ui.isMVPVisible()) ui.hideMVP();
    const ratio = next.target > 0 ? next.altitude / next.target : 0;
    checkMilestones(ratio, next);
  } else if (next.phase === 'finish' && next.winners && !ui.isMVPVisible()) {
    ui.showMVP({
      winners: next.winners,
      mountain: next.mountain,
      nextMountain: nextMountainFor(next.mountain),
    });
  }
}

function checkMilestones(ratio, snapshot) {
  const stops = [
    { at: 0.5, key: 'half', text: `Setengah jalan! ${formatNumber(snapshot.altitude)} meter.` },
    { at: 0.75, key: 'three-quarter', text: 'Tiga perempat jalan! Terus bantu!' },
    { at: 0.9, key: 'near', text: 'Dikit lagi puncak!' },
  ];
  for (const stop of stops) {
    if (ratio < stop.at || milestones.has(stop.key)) continue;
    milestones.add(stop.key);
    ui.showToast(stop.text, 'good', 3000);
    audio.handleEvent({ kind: 'milestone', text: stop.text, key: `milestone-${snapshot.round}-${stop.key}` }, config);
  }
}

function handleEvent(event) {
  if (!event) return;
  scene.handleEvent(event);
  audio.handleEvent(event, config);
  ui.pushFeed(event);

  if (event.kind === 'win') {
    ui.showMVP({
      winners: event.winners,
      mountain: event.mountain,
      nextMountain: nextMountainFor(event.mountain),
    });
  } else if (event.kind === 'round:start') {
    milestones.clear();
    ui.hideMVP();
    state = {
      ...(state ?? {}),
      phase: 'playing',
      round: event.round,
      mountain: event.mountain,
      altitude: 0,
      target: event.target ?? state?.target ?? 3000,
      percent: 0,
      gravity: { active: false, idleMs: 0, speed: 0 },
      zone: config?.zones?.[0] ?? { name: 'Basecamp' },
    };
    ui.setState(state);
    ui.showToast(`Ronde ${event.round}: ${event.mountain?.name ?? 'gunung baru'}`, 'good', 3400);
  } else if (event.kind === 'zone') {
    if (event.zone?.id === 'salju') ui.showToast('Masuk zona salju! Angin mulai kencang.', 'info', 3000);
    if (event.zone?.id === 'puncak') ui.showToast('Puncak sudah dekat!', 'good', 3000);
  }
}

function nextMountainFor(mountain) {
  const list = config?.mountains ?? [];
  if (list.length === 0) return null;
  const index = list.findIndex((item) => item.id === mountain?.id);
  return list[(index + 1) % list.length];
}

function handleSession(session) {
  if (!session) return;
  if (session.mode === 'simulation') {
    ui.showToast('Mode simulasi: pakai panel 🧪 untuk menguji efek.', 'info', 4200);
  } else {
    ui.showToast(`Menghubungkan ke @${session.username}…`, 'info', 3000);
    audio.speak(`Selamat datang di Naik Gunung! Target ${formatNumber(session.target)} meter.`, { priority: 2 });
  }
}

function handleStart({ username, target }) {
  // Unlock audio di dalam gesture klik, sebelum await apa pun.
  audio.unlock();
  const cleanTarget = clamp(Number(target) || 3000, 500, 9999);
  lastSession = { username, target: cleanTarget };
  started = true;
  milestones.clear();
  ui.resetFeed();
  ui.setSetupError('');
  ui.hideSetup();
  ui.setStartBusy(true);
  scene.resetRound();

  const mountain = { ...(config?.mountains?.[0] ?? { name: 'Semeru' }), target: cleanTarget };
  state = {
    ...(state ?? {}),
    phase: 'playing',
    round: 1,
    mountain,
    target: cleanTarget,
    altitude: 0,
    percent: 0,
    zone: config?.zones?.[0] ?? { name: 'Basecamp' },
    gravity: { active: false, idleMs: 0, speed: 0 },
  };
  ui.setState(state);
  scene.setTarget(cleanTarget);

  startSession(lastSession);
}

function startSession({ username, target }) {
  net.startSession({ username, target }, (response) => {
    ui.setStartBusy(false);
    if (!response?.ok) {
      ui.showSetup();
      ui.setSetupError(response?.error ?? 'Gagal memulai permainan.');
      return;
    }
    if (response.state) handleState(response.state);
    if (response.live) ui.setLiveStatus(response.live);
  });
}

function handleSimulate(action) {
  if (!started) {
    ui.showToast('Tekan "Mulai & Aktifkan Suara" dulu.', 'bad');
    return;
  }
  net.simulate({ action }, (response) => {
    if (!response?.ok) ui.showToast(response?.error ?? 'Simulasi gagal.', 'bad');
  });
}

function frame(now) {
  const dt = clamp((now - lastFrame) / 1000, 0, 0.05);
  lastFrame = now;
  if (config && state && !document.hidden) {
    try {
      scene.update(dt, state);
      scene.render(state);
    } catch (error) {
      console.error('[render]', error);
      ui.showToast(`Render error: ${error?.message ?? error}`, 'bad', 8000);
    }
  }
  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  lastFrame = performance.now();
});

requestAnimationFrame(frame);
