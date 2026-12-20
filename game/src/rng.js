// Deterministic helpers. The whole archipelago is grown from fixed seeds so
// every pilot flies the same islands, and a screenshot taken today matches
// the world a judge would meet tomorrow. No Math.random anywhere in play.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export function rngRange(rng, low, high) {
  return low + rng() * (high - low);
}

export function rngPick(rng, list) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

export const clamp = (value, low, high) =>
  value < low ? low : value > high ? high : value;

export const lerp = (a, b, t) => a + (b - a) * t;

// Shortest signed turn from one heading to another, in radians.
export function angleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function formatClock(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return mins + ':' + String(secs).padStart(2, '0');
}

export function formatScore(score) {
  return String(Math.max(0, Math.round(score))).padStart(5, '0');
}
