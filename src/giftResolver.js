import { GIFT_RULES, GIFT_FALLBACK } from '../config/gameConfig.js';

export function normalizeGiftName(name) {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '');
}

export function resolveGift(giftId, giftName, { rules = GIFT_RULES, fallback = GIFT_FALLBACK } = {}) {
  const id = giftId === undefined || giftId === null ? '' : String(giftId).trim();
  const name = normalizeGiftName(giftName);

  if (id) {
    const byId = rules.find((rule) => rule.giftIds.includes(id));
    if (byId) return { ...byId, matchedBy: 'id', matchedValue: id };
  }

  if (name) {
    for (const rule of rules) {
      const keyword = rule.keywords.find((candidate) => name.includes(normalizeGiftName(candidate)));
      if (keyword) return { ...rule, matchedBy: 'name', matchedValue: keyword };
    }
  }

  return { ...fallback, matchedBy: 'fallback', matchedValue: giftName ?? id };
}

export function giftComboCount(rule, repeatCount) {
  const requested = Number(repeatCount);
  const count = Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : 1;
  const cap = Number.isFinite(rule.maxCombo) && rule.maxCombo > 0 ? rule.maxCombo : 1;
  return Math.max(1, Math.min(cap, count));
}

/**
 * TikTok mengirim gift combo bertahap; hanya pesan terakhir yang membawa repeatEnd.
 * Memproses semua pesan parsial akan mengalikan poin berkali-kali.
 */
export function isGiftRepeatEnd(message) {
  if (!message) return false;
  if (message.repeatEnd === undefined || message.repeatEnd === null) return true;
  return Boolean(message.repeatEnd);
}
