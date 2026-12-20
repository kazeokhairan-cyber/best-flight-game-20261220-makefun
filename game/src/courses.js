// Course definitions and the seeded archipelago the pilot flies over.
// World units are metres. x grows east, z grows south, y is altitude.
// Heading 0 points north (toward -z) and grows clockwise, like a compass.

export const COURSES = [
  {
    id: 'dawn', name: '1 · Dawn Run', blurb: '8 wide rings, gentle turns, a short hop home.',
    rings: 8, ringRadius: 95, spacing: 980, swing: 520, climb: 70,
    // Par tuned after autopilot playtests: a clean boosted run lands near 2:20,
    // so 150s keeps three stars challenging without demanding perfection.
    fuel: 100, wind: 0, seed: 1207, par: 150,
    sky: ['#2c3e70', '#7d6aa8', '#e88ca0', '#ffc98a'], sea: ['#2e6f9e', '#173f63'],
    sun: '#ffd9a0', fog: 'rgba(255,190,150,',
  },
  {
    id: 'chain', name: '2 · Island Chain', blurb: '12 rings threading lighthouse, lagoon and peaks.',
    rings: 12, ringRadius: 78, spacing: 940, swing: 780, climb: 120,
    fuel: 94, wind: 4, seed: 4811, par: 195,
    sky: ['#274b7a', '#5f8fc0', '#a8c8e0', '#ffe3b0'], sea: ['#2a7fa8', '#14486e'],
    sun: '#fff0c8', fog: 'rgba(190,220,240,',
  },
  {
    id: 'ember', name: '3 · Ember Squall', blurb: '14 tight rings, gusting crosswind, dusk closing in.',
    rings: 14, ringRadius: 62, spacing: 900, swing: 980, climb: 165,
    // Extra fuel here offsets the gusting crosswind, which forces longer
    // correction arcs between the tight rings on this dusk course.
    fuel: 96, wind: 11, seed: 9021, par: 235,
    sky: ['#241f4e', '#5c3a72', '#c85a6e', '#ffab6b'], sea: ['#27557e', '#102c4c'],
    sun: '#ffb27a', fog: 'rgba(255,160,130,',
  },
];

// Small deterministic PRNG so every course layout is stable between runs.
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ISLAND_NAMES = [
  'Palmrest', 'Turtleback', 'Lantern Isle', 'Gullrock', 'Saltmarsh', 'Coral Hook',
  'Mistral Cay', 'Emberpeak', 'Lowtide', 'Fig Tree Isle', 'Breaker Reef', 'Dawnpost',
];

// Build the ring route, the islands scattered around it and the home runway.
export function buildCourse(course) {
  const rnd = mulberry(course.seed);
  const rings = [];
  let x = 0, z = -700, alt = 330;
  for (let i = 0; i < course.rings; i++) {
    const sway = Math.sin(i * 1.35 + course.seed % 7) * course.swing;
    x = sway + (rnd() - 0.5) * 260;
    z -= course.spacing * (0.9 + rnd() * 0.25);
    alt = clamp(alt + (rnd() - 0.46) * course.climb * 2, 190, 640);
    rings.push({ x, z, y: alt, r: course.ringRadius, dir: 0, passed: false, centre: 0 });
  }
  // Each ring faces along the route so the pilot threads it nose-first.
  let px = 0, pz = 0;
  for (const ring of rings) {
    ring.dir = Math.atan2(ring.x - px, -(ring.z - pz));
    px = ring.x; pz = ring.z;
  }
  const last = rings[rings.length - 1];
  const runway = {
    x: last.x * 0.35, z: last.z - 1900, dir: Math.atan2(last.x * 0.35 - last.x, 1900),
    length: 760, width: 92, y: 26,
  };
  runway.dir = Math.atan2(runway.x - last.x, -(runway.z - last.z));

  const islands = [];
  const depth = -runway.z + 2600;
  for (let i = 0; i < 46; i++) {
    const ix = (rnd() - 0.5) * 9800;
    const iz = 900 - rnd() * depth;
    const radius = 260 + rnd() * 780;
    // Keep the route itself clear enough to fly, but close enough to admire.
    const nearRoute = rings.some(r => Math.hypot(r.x - ix, r.z - iz) < radius + 260);
    islands.push({
      x: ix, z: iz, r: radius,
      peak: nearRoute ? 30 + rnd() * 70 : 60 + rnd() * 300,
      name: ISLAND_NAMES[i % ISLAND_NAMES.length],
      palms: 5 + Math.floor(rnd() * 11),
      lighthouse: i % 9 === 3,
      seed: Math.floor(rnd() * 1e9),
      hue: rnd(),
    });
  }
  // The home island carries the runway; the start island sits behind spawn.
  islands.push({ x: runway.x, z: runway.z - 60, r: 980, peak: 15, name: 'Dawnpost Field',
    palms: 16, lighthouse: true, seed: 777, hue: 0.4, home: true });
  islands.push({ x: -420, z: 620, r: 760, peak: 150, name: 'First Light',
    palms: 12, lighthouse: false, seed: 313, hue: 0.2 });

  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 12000, z: 1200 - rnd() * (depth + 3000),
      y: 520 + rnd() * 520, s: 130 + rnd() * 320, puffs: 4 + Math.floor(rnd() * 4),
      seed: Math.floor(rnd() * 1e9),
    });
  }
  const boats = [];
  for (let i = 0; i < 14; i++) {
    boats.push({ x: (rnd() - 0.5) * 7000, z: -rnd() * depth, dir: rnd() * Math.PI * 2, seed: rnd() });
  }
  // Thermal updraft columns beside some rings: ride one for free lift.
  const thermals = rings.filter((_, i) => i % 3 === 1).map((r, i) => ({
    x: r.x + (i % 2 ? -300 : 300), z: r.z + 140, r: 165, lift: 21,
  }));
  // Golden stars strung between rings, offset from the racing line.
  const stars = [];
  let sx = 0, sz = 0, sy = 340;
  rings.forEach((r, i) => {
    stars.push({
      x: (sx + r.x) / 2 + (i % 2 ? 150 : -150), z: (sz + r.z) / 2,
      y: (sy + r.y) / 2 + 26, taken: false,
    });
    sx = r.x; sz = r.z; sy = r.y;
  });
  // Supply-drop pads: lantern-lit clearings on islets beside the route.
  // Press F to drop a parachute crate; land it in the rings for big points.
  const pads = [];
  rings.forEach((r, i) => {
    if (i % 2 !== 1) return;
    const side = i % 4 === 1 ? 1 : -1;
    const px2 = r.x + Math.cos(r.dir) * 460 * side;
    const pz2 = r.z + Math.sin(r.dir) * 460 * side + 120;
    pads.push({ x: px2, z: pz2, y: 20, r: 105, hit: false, best: 0,
      name: ISLAND_NAMES[(i * 3 + 2) % ISLAND_NAMES.length] });
    islands.push({ x: px2, z: pz2, r: 330, peak: 26, name: 'Supply Cay',
      palms: 9, lighthouse: false, seed: 5000 + i * 131, hue: 0.65 });
  });
  return { rings, islands, clouds, boats, runway, depth, thermals, stars, pads };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

// Terrain height under a point: island cones over open sea (0).
export function terrainHeight(islands, x, z) {
  let h = 0;
  for (const isle of islands) {
    const d = Math.hypot(x - isle.x, z - isle.z);
    if (d < isle.r) {
      const t = 1 - d / isle.r;
      h = Math.max(h, isle.peak * t * t * (3 - 2 * t) + 6 * t);
    }
  }
  return h;
}
