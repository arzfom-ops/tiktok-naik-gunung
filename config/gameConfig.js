export const GAME_VERSION = '1.0.0';

export const POINTS = {
  like: 2,
  comment: 5,
  commentKeywordBonus: 3,
  follow: 20,
  giftFallback: 10,
  maxLikesPerEvent: 200,
};

export const GRAVITY = {
  graceMs: 3000,
  startSpeed: 6,
  maxSpeed: 12,
  rampMs: 3000,
};

export const LIMITS = {
  defaultTarget: 3000,
  minTarget: 500,
  maxTarget: 9999,
  maxUsernameLength: 60,
  maxCommentLength: 90,
};

export const ROUND = {
  finishMs: 6000,
};

export const TICK = {
  snapshotMs: 200,
};

export const ZONES = [
  {
    id: 'basecamp',
    name: 'Basecamp',
    min: 0,
    max: 500,
    palette: {
      skyTop: '#7fc8e8',
      skyBottom: '#e8f4d9',
      far: '#6f8f74',
      mid: '#4d7058',
      near: '#3e5f43',
      accent: '#ffd166',
    },
  },
  {
    id: 'hutan',
    name: 'Hutan',
    min: 500,
    max: 1500,
    palette: {
      skyTop: '#4fa3cf',
      skyBottom: '#b9ddc9',
      far: '#3f6b57',
      mid: '#2f5744',
      near: '#223f33',
      accent: '#8bd17c',
    },
  },
  {
    id: 'tebing',
    name: 'Tebing Batu',
    min: 1500,
    max: 2200,
    palette: {
      skyTop: '#8fa9c4',
      skyBottom: '#d6dde4',
      far: '#6d7c8b',
      mid: '#4f5d6b',
      near: '#3a4653',
      accent: '#c9d6e2',
    },
  },
  {
    id: 'salju',
    name: 'Zona Salju',
    min: 2200,
    max: 3000,
    palette: {
      skyTop: '#6886ad',
      skyBottom: '#dbe9f6',
      far: '#9fb4c9',
      mid: '#7e97b0',
      near: '#6b839b',
      accent: '#ffffff',
    },
  },
  {
    id: 'puncak',
    name: 'Puncak',
    min: 3000,
    max: Infinity,
    palette: {
      skyTop: '#101c3a',
      skyBottom: '#3f5a86',
      far: '#53688c',
      mid: '#39496a',
      near: '#2a3550',
      accent: '#ffd76e',
    },
  },
];

export const MOUNTAINS = [
  { id: 'semeru', name: 'Semeru', tagline: 'Jalur Mahameru' },
  { id: 'rinjani', name: 'Rinjani', tagline: 'Danau Segara Anak' },
  { id: 'cartenz', name: 'Cartenz', tagline: 'Puncak Jaya Wijaya' },
  { id: 'everest', name: 'Everest', tagline: 'Atap Dunia' },
];

export const COMMENT_KEYWORDS = ['semangat', 'gas', 'naik', 'ayo', 'maju', 'bantu', 'puncak'];

export const GIFT_FALLBACK = {
  id: 'small',
  effect: 'small',
  label: 'Bantuan Kecil',
  icon: '✨',
  points: 10,
  maxCombo: 50,
  giftIds: [],
  keywords: [],
};

export const GIFT_RULES = [
  {
    id: 'blizzard',
    effect: 'blizzard',
    label: 'Badai Salju',
    icon: '🌪️',
    points: -200,
    maxCombo: 5,
    giftIds: ['5601', '13199'],
    keywords: ['doughnut', 'donut', 'topi', 'hat', 'salju'],
  },
  {
    id: 'rock',
    effect: 'rock',
    label: 'Batu Jatuh',
    icon: '🪨',
    points: -80,
    maxCombo: 10,
    giftIds: ['6292', '13444'],
    keywords: ['tiktok', 'kopi', 'coffee', 'batu', 'rock'],
  },
  {
    id: 'jetpack',
    effect: 'jetpack',
    label: 'Jetpack',
    icon: '🚀',
    points: 50,
    maxCombo: 20,
    giftIds: ['5655'],
    keywords: ['rose', 'mawar', 'bunga', 'love', 'hati'],
  },
];

export const AUDIO = {
  lang: 'id-ID',
  rate: 1.05,
  pitch: 1,
  volume: 1,
  minGapMs: 1200,
  maxQueue: 4,
  dedupeMs: 2500,
};

export const LIVE = {
  maxRetryAttempts: 5,
  baseRetryDelayMs: 5000,
  maxRetryDelayMs: 60000,
  rateLimitCooldownMs: 60000,
};

export const gameConfig = {
  version: GAME_VERSION,
  points: POINTS,
  gravity: GRAVITY,
  limits: LIMITS,
  round: ROUND,
  tick: TICK,
  zones: ZONES,
  mountains: MOUNTAINS,
  commentKeywords: COMMENT_KEYWORDS,
  giftRules: GIFT_RULES,
  giftFallback: GIFT_FALLBACK,
  audio: AUDIO,
};

export default gameConfig;
