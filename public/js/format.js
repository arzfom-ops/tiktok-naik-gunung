export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function formatNumber(value) {
  return new Intl.NumberFormat('id-ID').format(Math.round(Number(value) || 0));
}

export function formatDelta(points) {
  const value = Math.round(Number(points) || 0);
  return value > 0 ? `+${value}` : `${value}`;
}

export function formatMeters(value) {
  return `${formatNumber(value)} m`;
}

export function hexToRgb(hex) {
  const value = String(hex).replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  const int = Number.parseInt(full, 16);
  return { r: (int >> 16) & 255, g: (int >> 8) & 255, b: int & 255 };
}

export function mixColor(from, to, t) {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  const r = Math.round(lerp(a.r, b.r, t));
  const g = Math.round(lerp(a.g, b.g, t));
  const bl = Math.round(lerp(a.b, b.b, t));
  return `rgb(${r}, ${g}, ${bl})`;
}

export function mixPalette(from, to, t) {
  const out = {};
  for (const key of Object.keys(from)) out[key] = mixColor(from[key], to[key], t);
  return out;
}

export function zoneIndexFor(zones, altitude) {
  let index = 0;
  for (let i = 0; i < zones.length; i += 1) {
    if (altitude >= zones[i].min) index = i;
  }
  return index;
}

export function paletteAt(zones, altitude, blendRange = 140) {
  if (!Array.isArray(zones) || zones.length === 0) {
    return { skyTop: '#7fc8e8', skyBottom: '#e8f4d9', far: '#6f8f74', mid: '#4d7058', near: '#3e5f43', accent: '#ffd166' };
  }
  const index = zoneIndexFor(zones, altitude);
  const zone = zones[index];
  const next = zones[index + 1];
  if (next && next.min - altitude <= blendRange) {
    const t = smoothstep(1 - (next.min - altitude) / blendRange);
    return mixPalette(zone.palette, next.palette, t);
  }
  return { ...zone.palette };
}

export function zoneName(zones, altitude) {
  if (!Array.isArray(zones) || zones.length === 0) return '';
  return zones[zoneIndexFor(zones, altitude)].name;
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function pick(list) {
  return list[Math.floor(Math.random() * list.length) % list.length];
}
