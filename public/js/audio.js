import { formatNumber } from './format.js';

const DEFAULT_AUDIO = {
  lang: 'id-ID',
  rate: 1.05,
  pitch: 1,
  volume: 1,
  minGapMs: 1200,
  maxQueue: 4,
  dedupeMs: 2500,
};

export class AudioEngine {
  constructor() {
    this.config = { ...DEFAULT_AUDIO };
    this.enabled = false;
    this.voice = null;
    this.queue = [];
    this.speaking = false;
    this.lastSpeakAt = 0;
    this.timer = null;
    this.recentTexts = new Map();
    this.recentSfx = new Map();
    this.ctx = null;
    this.lastLikeAnnounceAt = 0;
    this.lastCommentAnnounceAt = 0;
  }

  setConfig(config) {
    if (config) this.config = { ...this.config, ...config };
  }

  get supported() {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  async unlock() {
    this.enabled = true;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        this.ctx = this.ctx ?? new Ctx();
        if (this.ctx.state === 'suspended') await this.ctx.resume();
      }
    } catch {
      this.ctx = null;
    }

    if (this.supported) {
      try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume();
        const primer = new SpeechSynthesisUtterance(' ');
        primer.lang = this.config.lang;
        primer.volume = 0.01;
        window.speechSynthesis.speak(primer);
        this.pickVoice();
        window.speechSynthesis.onvoiceschanged = () => this.pickVoice();
      } catch {
        // voice list unavailable; tetap lanjut dengan suara default
      }
    }

    this.playTone({ freq: 660, duration: 0.09, type: 'sine', gain: 0.06, slideTo: 990 });
    return this.enabled;
  }

  pickVoice() {
    if (!this.supported) return;
    const voices = window.speechSynthesis.getVoices() ?? [];
    this.voice =
      voices.find((voice) => voice.lang === 'id-ID') ??
      voices.find((voice) => String(voice.lang).toLowerCase().startsWith('id')) ??
      null;
  }

  speak(text, { priority = 1, key = null } = {}) {
    const clean = String(text ?? '').trim();
    if (!this.enabled || !clean) return;

    const now = performance.now();
    const dedupeKey = key ?? clean;
    const lastAt = this.recentTexts.get(dedupeKey) ?? 0;
    if (now - lastAt < this.config.dedupeMs) return;
    this.recentTexts.set(dedupeKey, now);
    this.trimRecent();

    if (priority >= 3) {
      this.queue = [];
      this.speaking = false;
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
    } else if (this.queue.length >= this.config.maxQueue) {
      const lowIndex = this.queue.findIndex((item) => item.priority <= priority);
      if (lowIndex >= 0) this.queue.splice(lowIndex, 1);
      else return;
    }

    this.queue.push({ text: clean, priority, at: now });
    this.pump();
  }

  trimRecent() {
    if (this.recentTexts.size < 80) return;
    const cutoff = performance.now() - 30000;
    for (const [key, at] of this.recentTexts) {
      if (at < cutoff) this.recentTexts.delete(key);
    }
  }

  pump() {
    if (!this.enabled || this.speaking || this.queue.length === 0) return;
    const now = performance.now();
    const wait = this.lastSpeakAt + this.config.minGapMs - now;
    if (wait > 0) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.pump(), wait);
      return;
    }
    if (!this.supported) {
      this.queue = [];
      return;
    }

    const next = this.queue.shift();
    this.speaking = true;
    this.lastSpeakAt = now;

    try {
      const utterance = new SpeechSynthesisUtterance(next.text);
      utterance.lang = this.config.lang;
      utterance.rate = this.config.rate;
      utterance.pitch = this.config.pitch;
      utterance.volume = this.config.volume;
      if (this.voice) utterance.voice = this.voice;
      const done = () => {
        this.speaking = false;
        this.timer = setTimeout(() => this.pump(), 80);
      };
      utterance.onend = done;
      utterance.onerror = done;
      window.speechSynthesis.speak(utterance);
      setTimeout(() => {
        if (this.speaking) this.speaking = false;
        this.pump();
      }, 9000);
    } catch {
      this.speaking = false;
    }
  }

  playTone({ freq = 440, duration = 0.12, type = 'sine', gain = 0.06, slideTo = null, delay = 0 }) {
    if (!this.ctx) return;
    const now = performance.now();
    const key = `${type}-${freq}-${slideTo ?? 0}`;
    if (now - (this.recentSfx.get(key) ?? 0) < 45) return;
    this.recentSfx.set(key, now);

    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), start + duration);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env).connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  sfx(kind) {
    if (!this.ctx) return;
    if (kind === 'jetpack') {
      this.playTone({ freq: 220, slideTo: 880, duration: 0.5, type: 'sawtooth', gain: 0.05 });
    } else if (kind === 'rock') {
      this.playTone({ freq: 120, slideTo: 45, duration: 0.45, type: 'square', gain: 0.09 });
      this.playTone({ freq: 70, slideTo: 38, duration: 0.6, type: 'triangle', gain: 0.08, delay: 0.05 });
    } else if (kind === 'blizzard') {
      this.playTone({ freq: 900, slideTo: 200, duration: 0.9, type: 'sawtooth', gain: 0.035 });
    } else if (kind === 'follow') {
      this.playTone({ freq: 660, duration: 0.12, type: 'sine', gain: 0.05 });
      this.playTone({ freq: 990, duration: 0.16, type: 'sine', gain: 0.05, delay: 0.1 });
    } else if (kind === 'win') {
      [523, 659, 784, 1047].forEach((freq, index) => {
        this.playTone({ freq, duration: 0.3, type: 'triangle', gain: 0.06, delay: index * 0.16 });
      });
    }
  }

  handleEvent(event, config) {
    if (!this.enabled) return;
    const points = Number(event?.points ?? 0);
    const name = event?.user?.name ?? 'penonton';
    const mountainName = event?.mountain?.name;

    if (event.kind === 'like') {
      const now = performance.now();
      if (now - this.lastLikeAnnounceAt > 7000 && points >= 10) {
        this.lastLikeAnnounceAt = now;
        this.speak(`Semangat, ${name}!`, { priority: 0, key: `like-${name}` });
      }
      return;
    }

    if (event.kind === 'comment') {
      const keyword = Boolean(event.keyword);
      const now = performance.now();
      if (keyword && now - this.lastCommentAnnounceAt > 2500) {
        this.lastCommentAnnounceAt = now;
        this.speak(`Mantap, ${name}!`, { priority: 1, key: `comment-${name}` });
      }
      return;
    }

    if (event.kind === 'follow') {
      this.sfx('follow');
      this.speak(`Terima kasih ${name} sudah follow!`, { priority: 1 });
      return;
    }

    if (event.kind === 'gift') {
      if (event.effect === 'jetpack') {
        this.sfx('jetpack');
        this.speak(`Wussh! Jetpack ${name}!`, { priority: 2 });
      } else if (event.effect === 'rock') {
        this.sfx('rock');
        this.speak(`Waduh, ${name} lempar batu!`, { priority: 2 });
      } else if (event.effect === 'blizzard') {
        this.sfx('blizzard');
        this.speak(`Badai salju! ${name} bikin panik!`, { priority: 2 });
      } else {
        this.speak(`Terima kasih ${name}!`, { priority: 0 });
      }
      return;
    }

    if (event.kind === 'win') {
      this.sfx('win');
      const hero = event.winners?.hero?.name;
      this.speak(
        hero
          ? `Puncak ${mountainName ?? 'gunung'} tercapai! Pahlawan puncak: ${hero}.`
          : `Puncak ${mountainName ?? 'gunung'} tercapai!`,
        { priority: 3 },
      );
      return;
    }

    if (event.kind === 'zone') {
      if (event.zone?.id === 'salju') {
        this.speak('Masuk zona salju! Hati-hati angin kencang.', { priority: 1, key: 'zone-salju' });
      } else if (event.zone?.id === 'puncak') {
        this.speak('Puncak sudah dekat!', { priority: 2, key: 'zone-puncak' });
      }
      return;
    }

    if (event.kind === 'round:start') {
      if (event.round > 1) {
        this.speak(`Gunung berikutnya: ${event.mountain?.name ?? 'gunung baru'}. Target ${formatNumber(event.target)} meter!`, {
          priority: 2,
          key: `round-${event.round}`,
        });
      }
      return;
    }

    if (event.kind === 'milestone') {
      this.speak(event.text ?? `Dikit lagi puncak!`, { priority: 2, key: event.key ?? 'milestone' });
      if (config?.version) this.sfx('follow');
    }
  }
}
