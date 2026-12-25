import test from 'node:test';
import assert from 'node:assert/strict';
import {
  giftComboCount,
  isGiftRepeatEnd,
  normalizeGiftName,
  resolveGift,
} from '../src/giftResolver.js';
import { GIFT_FALLBACK } from '../config/gameConfig.js';

test('gift dikenali lewat giftId lebih dulu daripada nama', () => {
  const rule = resolveGift('5655', 'Kopi');
  assert.equal(rule.effect, 'jetpack');
  assert.equal(rule.matchedBy, 'id');
  assert.equal(rule.points, 50);
});

test('gift dikenali lewat nama yang dinormalisasi', () => {
  assert.equal(resolveGift('', 'Mawar Merah').effect, 'jetpack');
  assert.equal(resolveGift('', 'TikTok').effect, 'rock');
  assert.equal(resolveGift('', 'Kopi Susu').effect, 'rock');
  assert.equal(resolveGift('', 'Doughnut').effect, 'blizzard');
  assert.equal(resolveGift('', 'Topi Ulang Tahun').effect, 'blizzard');
  assert.equal(normalizeGiftName('Mawar-Merah!!'), 'mawarmerah');
});

test('gift tak dikenal memakai fallback bantuan kecil', () => {
  const rule = resolveGift('777', 'Galaxy');
  assert.equal(rule.effect, GIFT_FALLBACK.effect);
  assert.equal(rule.points, GIFT_FALLBACK.points);
  assert.equal(rule.matchedBy, 'fallback');
});

test('combo gift dibatasi maxCombo dan minimal 1', () => {
  assert.equal(giftComboCount(resolveGift('5655', 'Rose'), 99), 20);
  assert.equal(giftComboCount(resolveGift('6292', 'TikTok'), 99), 10);
  assert.equal(giftComboCount(resolveGift('5601', 'Doughnut'), 99), 5);
  assert.equal(giftComboCount(resolveGift('5655', 'Rose'), 0), 1);
  assert.equal(giftComboCount(resolveGift('5655', 'Rose'), '3'), 3);
});

test('hanya pesan terakhir combo yang diproses', () => {
  assert.equal(isGiftRepeatEnd({ repeatEnd: 0 }), false);
  assert.equal(isGiftRepeatEnd({ repeatEnd: 1 }), true);
  assert.equal(isGiftRepeatEnd({}), true);
  assert.equal(isGiftRepeatEnd(null), false);
});
