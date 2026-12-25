import gameConfig from '../config/gameConfig.js';
import { resolveGift, giftComboCount } from './giftResolver.js';

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function zoneFor(altitude, zones = gameConfig.zones) {
  let current = zones[0];
  for (const zone of zones) {
    if (altitude >= zone.min) current = zone;
  }
  return current;
}

export function normalizeTarget(target, limits = gameConfig.limits) {
  const value = Number(target);
  if (!Number.isFinite(value)) return limits.defaultTarget;
  return Math.round(clamp(value, limits.minTarget, limits.maxTarget));
}

export function sanitizeUser(user, limits = gameConfig.limits) {
  const raw = user && typeof user === 'object' ? user : {};
  const name = String(raw.name ?? raw.nickname ?? raw.uniqueId ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 24);
  const id = String(raw.id ?? raw.uniqueId ?? '')
    .replace(/[^\w.-]/g, '')
    .slice(0, 64);
  return {
    id: id || `tamu-${name.toLowerCase().replace(/\s+/g, '-') || 'anonim'}`,
    name: name || 'Penonton',
    avatar: typeof raw.avatar === 'string' ? raw.avatar.slice(0, 300) : undefined,
  };
}

export function sanitizeText(text, limits = gameConfig.limits) {
  return String(text ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limits.maxCommentLength);
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

export class GameEngine {
  constructor({ config = gameConfig, now = () => Date.now() } = {}) {
    this.config = config;
    this.now = now;
    this.players = new Map();
    this.totals = { help: 0, sabotage: 0, likes: 0, comments: 0, follows: 0, gifts: 0 };
    this.eventSeq = 0;
    this.round = 1;
    this.mountainIndex = 0;
    this.altitude = 0;
    this.peakAltitude = 0;
    this.target = config.limits.defaultTarget;
    this.phase = 'idle';
    this.startedAt = 0;
    this.lastInteractionAt = 0;
    this.lastTickAt = 0;
    this.finishAt = 0;
    this.winners = null;
    this.zoneId = zoneFor(0, config.zones).id;
  }

  start({ target } = {}) {
    const now = this.now();
    this.target = normalizeTarget(target, this.config.limits);
    this.round = 1;
    this.mountainIndex = 0;
    this.altitude = 0;
    this.peakAltitude = 0;
    this.phase = 'playing';
    this.startedAt = now;
    this.lastInteractionAt = now;
    this.lastTickAt = now;
    this.finishAt = 0;
    this.winners = null;
    this.zoneId = zoneFor(0, this.config.zones).id;
    this.players.clear();
    this.totals = { help: 0, sabotage: 0, likes: 0, comments: 0, follows: 0, gifts: 0 };
    this.eventSeq = 0;
    return this.snapshot(now);
  }

  stop() {
    this.phase = 'idle';
  }

  get mountain() {
    const list = this.config.mountains;
    return list[this.mountainIndex % list.length];
  }

  get nextMountain() {
    const list = this.config.mountains;
    return list[(this.mountainIndex + 1) % list.length];
  }

  nextRound({ auto = false } = {}) {
    const now = this.now();
    this.round += 1;
    this.mountainIndex = auto
      ? (this.mountainIndex + 1) % this.config.mountains.length
      : this.mountainIndex;
    this.altitude = 0;
    this.peakAltitude = 0;
    this.phase = 'playing';
    this.winners = null;
    this.finishAt = 0;
    this.lastInteractionAt = now;
    this.lastTickAt = now;
    this.zoneId = zoneFor(0, this.config.zones).id;
    for (const player of this.players.values()) {
      player.help = 0;
      player.sabotage = 0;
      player.likes = 0;
      player.comments = 0;
      player.follows = 0;
      player.gifts = 0;
    }
    return {
      events: [
        {
          kind: 'round:start',
          round: this.round,
          mountain: this.publicMountain(),
          target: this.target,
        },
      ],
    };
  }

  publicMountain() {
    const mountain = this.mountain;
    return {
      ...mountain,
      index: this.mountainIndex,
      number: (this.mountainIndex % this.config.mountains.length) + 1,
      total: this.config.mountains.length,
    };
  }

  gravityState(now = this.now()) {
    const { graceMs, startSpeed, maxSpeed, rampMs } = this.config.gravity;
    const idleMs = Math.max(0, now - this.lastInteractionAt);
    if (this.phase !== 'playing' || idleMs <= graceMs) {
      return { active: false, idleMs, speed: 0 };
    }
    const ramp = (idleMs - graceMs) / rampMs;
    const speed = Math.min(maxSpeed, startSpeed + ramp * (maxSpeed - startSpeed));
    return { active: true, idleMs, speed };
  }

  playerFor(user) {
    const clean = sanitizeUser(user, this.config.limits);
    let player = this.players.get(clean.id);
    if (!player) {
      player = {
        id: clean.id,
        name: clean.name,
        avatar: clean.avatar,
        help: 0,
        sabotage: 0,
        likes: 0,
        comments: 0,
        follows: 0,
        gifts: 0,
        careerHelp: 0,
        careerSabotage: 0,
        lastSeen: this.now(),
      };
      this.players.set(clean.id, player);
    }
    player.name = clean.name;
    if (clean.avatar) player.avatar = clean.avatar;
    player.lastSeen = this.now();
    return player;
  }

  applyAction(action = {}) {
    const now = this.now();
    if (this.phase !== 'playing') {
      return { accepted: false, reason: this.phase === 'finish' ? 'finished' : 'not-playing', events: [] };
    }

    const type = String(action.type ?? '');
    const player = this.playerFor(action.user);
    const events = [];
    let delta = 0;
    let event = null;

    if (type === 'like') {
      const count = clamp(Math.floor(Number(action.count) || 1), 1, this.config.points.maxLikesPerEvent);
      delta = this.config.points.like * count;
      player.likes += count;
      this.totals.likes += count;
      event = { kind: 'like', user: this.publicPlayer(player), count, points: delta };
    } else if (type === 'comment') {
      const text = sanitizeText(action.text, this.config.limits);
      const keyword = this.config.commentKeywords.find((word) => text.toLowerCase().includes(word)) ?? null;
      delta = this.config.points.comment + (keyword ? this.config.points.commentKeywordBonus : 0);
      player.comments += 1;
      this.totals.comments += 1;
      event = { kind: 'comment', user: this.publicPlayer(player), text, keyword, points: delta };
    } else if (type === 'follow') {
      delta = this.config.points.follow;
      player.follows += 1;
      this.totals.follows += 1;
      event = { kind: 'follow', user: this.publicPlayer(player), points: delta };
    } else if (type === 'gift') {
      const rule = resolveGift(action.giftId, action.giftName, {
        rules: this.config.giftRules,
        fallback: this.config.giftFallback,
      });
      const combo = giftComboCount(rule, action.repeatCount);
      delta = rule.points * combo;
      player.gifts += 1;
      this.totals.gifts += 1;
      event = {
        kind: 'gift',
        user: this.publicPlayer(player),
        effect: rule.effect,
        gift: {
          id: String(action.giftId ?? rule.id),
          name: String(action.giftName ?? rule.label),
          label: rule.label,
          icon: rule.icon,
        },
        combo,
        points: delta,
      };
    } else {
      return { accepted: false, reason: 'unknown-action', events: [] };
    }

    this.altitude = clamp(this.altitude + delta, 0, this.target);
    this.peakAltitude = Math.max(this.peakAltitude, this.altitude);
    this.lastInteractionAt = now;

    if (delta > 0) {
      player.help += delta;
      player.careerHelp += delta;
      this.totals.help += delta;
    } else if (delta < 0) {
      player.sabotage += delta;
      player.careerSabotage += delta;
      this.totals.sabotage += delta;
    }

    this.eventSeq += 1;
    event.seq = this.eventSeq;
    event.altitude = round1(this.altitude);
    events.push(event);

    const zone = zoneFor(this.altitude, this.config.zones);
    if (zone.id !== this.zoneId) {
      this.zoneId = zone.id;
      events.push({ kind: 'zone', zone: this.publicZone(zone) });
    }

    if (this.altitude >= this.target) {
      this.phase = 'finish';
      this.finishAt = now + this.config.round.finishMs;
      this.winners = this.computeWinners();
      events.push({
        kind: 'win',
        round: this.round,
        mountain: this.publicMountain(),
        target: this.target,
        altitude: round1(this.altitude),
        finishMs: this.config.round.finishMs,
        winners: this.winners,
      });
    }

    return { accepted: true, events, delta, state: this.snapshot(now) };
  }

  tick(now = this.now()) {
    const events = [];
    let changed = false;

    if (this.phase === 'playing') {
      const gravity = this.gravityState(now);
      if (gravity.active) {
        const dt = clamp((now - this.lastTickAt) / 1000, 0, 1);
        const next = clamp(this.altitude - gravity.speed * dt, 0, this.target);
        if (next !== this.altitude) {
          this.altitude = next;
          changed = true;
          const zone = zoneFor(this.altitude, this.config.zones);
          if (zone.id !== this.zoneId) {
            this.zoneId = zone.id;
            events.push({ kind: 'zone', zone: this.publicZone(zone) });
          }
        }
      }
    }

    if (this.phase === 'finish' && now >= this.finishAt) {
      events.push(...this.nextRound({ auto: true }).events);
      changed = true;
    }

    this.lastTickAt = now;
    return { events, changed };
  }

  computeWinners() {
    const players = [...this.players.values()];
    const hero = players
      .filter((player) => player.help > 0)
      .sort((a, b) => b.help - a.help)[0];
    const saboteur = players
      .filter((player) => player.sabotage < 0)
      .sort((a, b) => Math.abs(b.sabotage) - Math.abs(a.sabotage))[0];

    return {
      hero: hero ? { ...this.publicPlayer(hero), points: hero.help } : null,
      saboteur: saboteur
        ? { ...this.publicPlayer(saboteur), points: Math.abs(saboteur.sabotage) }
        : null,
    };
  }

  publicPlayer(player) {
    return { id: player.id, name: player.name, avatar: player.avatar };
  }

  publicZone(zone = zoneFor(this.altitude, this.config.zones)) {
    return { id: zone.id, name: zone.name, min: zone.min, max: zone.max };
  }

  topPlayers(limit = 3) {
    const players = [...this.players.values()];
    const helpers = players
      .filter((player) => player.help > 0)
      .sort((a, b) => b.help - a.help)
      .slice(0, limit)
      .map((player) => ({ ...this.publicPlayer(player), score: player.help }));
    const saboteurs = players
      .filter((player) => player.sabotage < 0)
      .sort((a, b) => Math.abs(b.sabotage) - Math.abs(a.sabotage))
      .slice(0, limit)
      .map((player) => ({ ...this.publicPlayer(player), score: Math.abs(player.sabotage) }));
    return { helpers, saboteurs };
  }

  snapshot(now = this.now()) {
    const zone = zoneFor(this.altitude, this.config.zones);
    const gravity = this.gravityState(now);
    return {
      phase: this.phase,
      round: this.round,
      mountain: this.publicMountain(),
      nextMountain: { ...this.nextMountain },
      altitude: round1(this.altitude),
      target: this.target,
      percent: this.target > 0 ? round1((this.altitude / this.target) * 100) : 0,
      peakAltitude: round1(this.peakAltitude),
      zone: this.publicZone(zone),
      gravity: {
        active: gravity.active,
        idleMs: Math.round(gravity.idleMs),
        speed: round1(gravity.speed),
      },
      players: this.topPlayers(),
      totals: { ...this.totals },
      winners: this.winners,
      finishMs: this.config.round.finishMs,
      finishAt: this.finishAt,
      serverTime: now,
    };
  }
}

