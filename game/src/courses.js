// Course definitions and the seeded archipelago builder.
//
// One circuit shape serves all three sorties: eight rings strung around an
// ellipse of islands, starting airborne south of Dawnpost Field, flying the
// chain counter-clockwise and coming home to the same runway. The courses
// differ in ring size, gust strength, fuel, palette and score multiplier,
// so the gentle Dawn Run teaches the aeroplane and Ember Squall tests it.

import { makeRng, rngRange } from './rng.js';

export const COURSES = [
  {
    id: 'dawn-run',
    name: 'DAWN RUN',
    tagline: 'Eight wide rings over a calm sunrise sea',
    seed: 20261220,
    ringRadius: 98,
    gust: 0.35,
    fuel: 100,
    cargo: 4,
    multiplier: 1,
    parSeconds: 210,
    sky: ['#2e2a63', '#7a4a8f', '#e2707a', '#ffb37a'],
    sea: ['#1d4e79', '#2b7fa8', '#57b6c9'],
    sun: '#ffd9a0',
  },
  {
    id: 'island-chain',
    name: 'ISLAND CHAIN',
    tagline: 'Tighter rings, working thermals, a freshening breeze',
    seed: 77120311,
    ringRadius: 80,
    gust: 0.8,
    fuel: 92,
    cargo: 4,
    multiplier: 1.5,
    parSeconds: 195,
    sky: ['#232a5e', '#5d4390', '#d95f76', '#ffab6e'],
    sea: ['#17456e', '#226f9c', '#46a7bd'],
    sun: '#ffc98f',
  },
  {
    id: 'ember-squall',
    name: 'EMBER SQUALL',
    tagline: 'Dusk, narrow rings and gust fronts shoving you sideways',
    seed: 44501987,
    ringRadius: 66,
    gust: 1.5,
    fuel: 84,
    cargo: 5,
    multiplier: 2,
    parSeconds: 185,
    sky: ['#191c44', '#4a2c6d', '#b84a63', '#ff8f5e'],
    sea: ['#123a5e', '#1a5d86', '#358aa6'],
    sun: '#ffb37a',
  },
];

const CIRCUIT = { centreX: 0, centreZ: -1450, radiusX: 1080, radiusZ: 1650 };

function circuitPoint(angle, lift) {
  return {
    x: CIRCUIT.centreX + Math.cos(angle) * CIRCUIT.radiusX,
    z: CIRCUIT.centreZ + Math.sin(angle) * CIRCUIT.radiusZ,
    y: lift,
  };
}

// A single island: an ellipse with a smooth dome profile. Trees and houses
// are scattered once here (seeded) so the renderer only has to project them.
function makeIsland(rng, x, z, radiusX, radiusZ, peak, options = {}) {
  const island = {
    x, z, radiusX, radiusZ, peak,
    rotation: rngRange(rng, 0, Math.PI),
    hueShift: rngRange(rng, -8, 10),
    village: Boolean(options.village),
    home: Boolean(options.home),
    trees: [],
    houses: [],
  };
  const treeCount = Math.round((radiusX * radiusZ) / 5200);
  for (let i = 0; i < treeCount; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 0.82;
    island.trees.push({
      x: x + Math.cos(a) * radiusX * r,
      z: z + Math.sin(a) * radiusZ * r,
      size: rngRange(rng, 7, 15),
      tint: rng(),
    });
  }
  if (island.village) {
    const homes = 7 + Math.floor(rng() * 6);
    for (let i = 0; i < homes; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 0.5;
      island.houses.push({
        x: x + Math.cos(a) * radiusX * r,
        z: z + Math.sin(a) * radiusZ * r,
        w: rngRange(rng, 13, 22),
        roof: rng(),
      });
    }
  }
  return island;
}

// Height of the land at a point; 0 is open sea. The home island is ironed
// flat around the runway strip so a landing roll never meets a bump.
export function groundHeightAt(world, x, z) {
  let height = 0;
  for (const island of world.islands) {
    const dx = x - island.x;
    const dz = z - island.z;
    if (Math.abs(dx) > island.radiusX || Math.abs(dz) > island.radiusZ) continue;
    const d2 = (dx / island.radiusX) ** 2 + (dz / island.radiusZ) ** 2;
    if (d2 >= 1) continue;
    const dome = island.peak * Math.pow(1 - d2, 1.35);
    if (dome > height) height = dome;
  }
  const runway = world.runway;
  if (Math.abs(x - runway.x) < 95 && z > runway.z0 - 130 && z < runway.z1 + 130) {
    const blend = Math.min(1, Math.abs(x - runway.x) / 95);
    height = runway.y + (height - runway.y) * blend * blend;
  }
  return height;
}

export function buildWorld(course) {
  const rng = makeRng(course.seed);
  const world = {
    course,
    islands: [],
    rings: [],
    stars: [],
    thermals: [],
    pads: [],
    clouds: [],
    runway: { x: 0, z0: -60, z1: 430, y: 14, heading: 0 },
    start: { x: 0, z: 780, y: 185, heading: 0 },
  };

  // Dawnpost Field: the home island, runway running north, village beside it.
  world.islands.push(makeIsland(rng, 0, 210, 430, 520, 34, { home: true, village: true }));

  // Ring circuit, east side first, home over the south-west shoulder.
  for (let i = 0; i < 8; i++) {
    const angle = Math.PI / 2 - (i + 1) * 0.615;
    const lift = 185 + Math.sin(i * 1.7 + course.seed % 5) * 62 + rngRange(rng, -18, 30);
    const point = circuitPoint(angle, Math.max(135, lift));
    world.rings.push({
      index: i,
      x: point.x, y: point.y, z: point.z,
      radius: course.ringRadius,
      passed: false,
      nearMissed: false,
    });
    // A gold star hangs off the shoulder of most rings: a small detour that
    // pays 150 and tops up the boost tank.
    if (i % 2 === 0) {
      world.stars.push({
        x: point.x + rngRange(rng, -190, 190),
        y: point.y + rngRange(rng, -35, 55),
        z: point.z + rngRange(rng, -190, 190),
        taken: false,
        spin: rng() * Math.PI * 2,
      });
    }
    // Thermals breathe beside every other leg of the circuit.
    if (i % 2 === 1) {
      world.thermals.push({
        x: point.x + rngRange(rng, -260, 260),
        z: point.z + rngRange(rng, -260, 260),
        radius: 120,
        strength: rngRange(rng, 11, 16),
      });
    }
  }

  // Supply pads: four lantern-lit clearings on their own islets, each one
  // offset from a ring so a good drop means leaving the racing line.
  const padRings = [1, 3, 5, 6];
  for (const ringIndex of padRings) {
    const ring = world.rings[ringIndex];
    const px = ring.x + (ring.x > 0 ? 330 : -330);
    const pz = ring.z + rngRange(rng, -140, 140);
    const islet = makeIsland(rng, px, pz, 215, 190, 26, { village: ringIndex === 5 });
    world.islands.push(islet);
    world.pads.push({ x: px, z: pz, y: 0, delivered: false, ringIndex });
  }

  // The rest of the chain: seeded islands inside and outside the circuit,
  // kept clear of the runway approach.
  for (let i = 0; i < 24; i++) {
    const angle = rng() * Math.PI * 2;
    const spread = rngRange(rng, 0.25, 1.45);
    const x = CIRCUIT.centreX + Math.cos(angle) * CIRCUIT.radiusX * spread + rngRange(rng, -260, 260);
    const z = CIRCUIT.centreZ + Math.sin(angle) * CIRCUIT.radiusZ * spread + rngRange(rng, -260, 260);
    if (Math.abs(x) < 560 && z > -420 && z < 980) continue;
    const big = rng() < 0.3;
    world.islands.push(makeIsland(
      rng, x, z,
      rngRange(rng, big ? 380 : 170, big ? 620 : 340),
      rngRange(rng, big ? 300 : 150, big ? 520 : 300),
      rngRange(rng, big ? 55 : 22, big ? 118 : 58),
      { village: rng() < 0.34 },
    ));
  }

  for (const pad of world.pads) pad.y = groundHeightAt(world, pad.x, pad.z);

  // Drifting dawn cloud puffs, wrapped around the circuit by the renderer.
  for (let i = 0; i < 46; i++) {
    world.clouds.push({
      x: rngRange(rng, -2600, 2600),
      y: rngRange(rng, 330, 560),
      z: rngRange(rng, -4200, 1300),
      scale: rngRange(rng, 90, 230),
      tint: rng(),
    });
  }
  return world;
}
