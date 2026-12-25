const GUEST_NAMES = [
  'Budi',
  'Sari',
  'Rina',
  'Andi',
  'Dewi',
  'Joko',
  'Maya',
  'Fajar',
  'Nia',
  'Rizky',
];

const GUEST_COMMENTS = [
  'Semangat terus!',
  'Gas naik!',
  'Ayo bantu sampai puncak',
  'Mantap jiwa',
  'Naik terus, jangan berhenti!',
];

export const SIM_ACTIONS = ['like', 'comment', 'follow', 'jetpack', 'rock', 'blizzard'];

const SIM_GIFTS = {
  jetpack: { giftId: '5655', giftName: 'Rose' },
  rock: { giftId: '6292', giftName: 'TikTok' },
  blizzard: { giftId: '5601', giftName: 'Doughnut' },
};

function pick(list, random) {
  return list[Math.floor(random() * list.length) % list.length];
}

function guestUser(payload, random) {
  const requested = String(payload?.user?.name ?? payload?.userName ?? '').trim().slice(0, 24);
  const name = requested || pick(GUEST_NAMES, random);
  return { id: `sim-${name.toLowerCase().replace(/\s+/g, '-')}`, name };
}

export function buildSimulationAction(kind, payload = {}, random = Math.random) {
  const user = guestUser(payload, random);
  const action = String(kind ?? '');

  if (action === 'like') {
    return { type: 'like', user, count: Math.max(1, Math.min(200, Number(payload.count) || 5)) };
  }
  if (action === 'comment') {
    const text = String(payload.text ?? '').trim() || pick(GUEST_COMMENTS, random);
    return { type: 'comment', user, text };
  }
  if (action === 'follow') {
    return { type: 'follow', user };
  }
  if (SIM_GIFTS[action]) {
    return {
      type: 'gift',
      user,
      giftId: SIM_GIFTS[action].giftId,
      giftName: SIM_GIFTS[action].giftName,
      repeatCount: Math.max(1, Math.min(20, Number(payload.count) || 1)),
    };
  }
  return null;
}
