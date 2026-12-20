// Dawnwing Archipelago — game state, flight model, input and mission logic.
//
// The sortie: launch airborne south of Dawnpost Field, thread eight rings
// around the island circuit in order, optionally drop parachute supply
// crates on the lantern pads and snatch gold stars, mind fuel and the
// stall, then land back on the home runway. Centre passes build a combo
// and charge the boost; thermals give free lift; gust fronts shove the
// aeroplane sideways and must be crabbed against.

import { COURSES, buildWorld, groundHeightAt } from './courses.js';
import { SceneRenderer, VIEW_W, VIEW_H } from './scene.js';
import { HudPainter } from './hud.js';
import { DawnwingAudio } from './audio.js';
import { clamp, lerp, angleDelta, makeRng } from './rng.js';

const canvas = document.getElementById('sky');
const renderer = new SceneRenderer(canvas);
const hud = new HudPainter(renderer);
const audio = new DawnwingAudio();

const STALL_SPEED = 27;
const GRADE_BONUS = { S: 600, A: 400, B: 250, C: 120 };

const game = {
  screen: 'title',
  selectedCourse: 0,
  course: COURSES[0],
  world: buildWorld(COURSES[0]),
  plane: freshPlane(),
  cameraMode: 'chase',
  cameraSnap: true,
  time: 0,
  flightTime: 0,
  propAngle: 0,
  score: 0,
  points: { rings: 0, stars: 0, cargo: 0, near: 0 },
  nextRing: 0,
  combo: 0,
  starsCollected: 0,
  cargoLeft: 0,
  delivered: 0,
  fuel: 100,
  boost: 45,
  boosting: false,
  stalling: false,
  thermalNow: 0,
  gustNow: 0,
  warning: '',
  banner: null,
  popups: [],
  crates: [],
  confetti: [],
  // The Ember Ace: a rival pilot flying the same ring circuit. Beat her
  // to each ring and to the runway for a race bonus; she is the moving
  // yardstick that turns a solo sortie into a race.
  rival: { x: 0, y: 200, z: 700, heading: 0, roll: 0, progress: 0, ring: 0, finished: false },
  racePlace: 1,
  raceBonus: 0,
  paused: false,
  muted: false,
  breakdown: [],
  landingGrade: 'C',
  lossReason: '',
  onGround: false,
  dropCooldown: 0,
  gustWarnedAt: -99,
  shotMode: null,
  get target() {
    if (this.nextRing < this.world.rings.length) return this.world.rings[this.nextRing];
    const rw = this.world.runway;
    return { x: rw.x, y: rw.y, z: (rw.z0 + rw.z1) / 2 };
  },
};

function freshPlane() {
  return {
    x: 0, y: 205, z: 640, heading: 0, pitch: 0, roll: 0.3,
    speed: 54, throttle: 0.72, vy: 0,
  };
}

const keys = new Set();
const mouse = { x: VIEW_W / 2, y: VIEW_H / 2, activeUntil: -1, downAt: 0 };

function setBanner(text, seconds = 2.6) {
  game.banner = { text, until: game.time + seconds };
}

function addPopup(text, colour = '#ffd977', size = 32) {
  game.popups.push({
    text, colour, size,
    x: VIEW_W / 2 + (game.popups.length % 3 - 1) * 60,
    y: VIEW_H * 0.42,
    born: game.time,
  });
}

function addPoints(bucket, points) {
  const awarded = Math.round(points * game.course.multiplier);
  game.points[bucket] += awarded;
  game.score += awarded;
  return awarded;
}

function startFlight(courseIndex = game.selectedCourse) {
  game.selectedCourse = courseIndex;
  game.course = COURSES[courseIndex];
  game.world = buildWorld(game.course);
  const start = game.world.start;
  game.plane = {
    x: start.x, y: start.y, z: start.z, heading: start.heading,
    pitch: 0.02, roll: 0, speed: 54, throttle: 0.74, vy: 0,
  };
  game.screen = 'flying';
  game.cameraMode = 'chase';
  game.cameraSnap = true;
  game.flightTime = 0;
  game.score = 0;
  game.points = { rings: 0, stars: 0, cargo: 0, near: 0 };
  game.nextRing = 0;
  game.combo = 0;
  game.starsCollected = 0;
  game.cargoLeft = game.course.cargo;
  game.delivered = 0;
  game.fuel = game.course.fuel;
  game.boost = 45;
  game.boosting = false;
  game.stalling = false;
  game.crates = [];
  game.popups = [];
  game.confetti = [];
  game.rival = { x: start.x + 85, y: start.y + 12, z: start.z + 40, heading: 0, roll: 0, progress: 0, ring: 0, finished: false };
  game.racePlace = 1;
  game.raceBonus = 0;
  game.paused = false;
  game.onGround = false;
  game.dropCooldown = 0;
  game.warning = '';
  setBanner(`${game.course.name} — THREAD RING 1!`, 3);
  audio.ensureStarted();
}

function toTitle() {
  game.screen = 'title';
  game.course = COURSES[game.selectedCourse];
  game.world = buildWorld(game.course);
  game.plane = freshPlane();
  game.cameraMode = 'chase';
  game.cameraSnap = true;
  game.crates = [];
  game.popups = [];
  game.paused = false;
  audio.silenceEngine();
}

function dropCargo() {
  if (game.screen !== 'flying' || game.cargoLeft <= 0 || game.dropCooldown > 0) return false;
  const p = game.plane;
  game.cargoLeft -= 1;
  game.dropCooldown = 0.9;
  game.crates.push({
    x: p.x, y: p.y - 4, z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.92,
    vy: p.vy - 2,
    vz: -Math.cos(p.heading) * p.speed * 0.92,
    landed: false,
    seed: game.flightTime * 7.3,
  });
  addPopup(`CRATE AWAY · ${game.cargoLeft} LEFT`, '#ffe9bb', 26);
  audio.tone(392, 0.18, 'triangle', 0.06);
  return true;
}

function winSortie(grade) {
  game.screen = 'won';
  game.landingGrade = grade;
  const timeBonus = Math.max(0, Math.round((game.course.parSeconds - game.flightTime) * 8));
  const fuelBonus = Math.round(game.fuel * 6);
  const gradeBonus = GRADE_BONUS[grade];
  game.raceBonus = game.rival.finished ? 0 : 750;
  game.breakdown = [
    { label: `Rings threaded 8/8`, points: game.points.rings },
    { label: `Gold stars × ${game.starsCollected}`, points: game.points.stars },
    { label: `Cargo delivered × ${game.delivered}`, points: game.points.cargo },
    { label: 'Near-miss bonuses', points: game.points.near },
    { label: 'Time bonus', points: timeBonus },
    { label: 'Fuel remaining bonus', points: fuelBonus },
    { label: `Landing grade ${grade}`, points: gradeBonus },
    { label: game.raceBonus ? 'Beat the Ember Ace home' : 'Ember Ace beat you home', points: game.raceBonus },
  ];
  game.score += timeBonus + fuelBonus + gradeBonus + game.raceBonus;
  const rng = makeRng(424242);
  const colours = ['#ffd94d', '#ff8f6e', '#7fd4ff', '#8fe6a8', '#ff9ecf', '#fff3d0'];
  game.confetti = Array.from({ length: 150 }, () => ({
    x: rng() * VIEW_W,
    y: -rng() * VIEW_H * 0.9,
    vy: 65 + rng() * 130,
    sway: rng() * Math.PI * 2,
    rotation: rng() * Math.PI,
    spin: (rng() - 0.5) * 7,
    size: 8 + rng() * 11,
    colour: colours[Math.floor(rng() * colours.length)],
  }));
  audio.fanfare();
  audio.silenceEngine();
}

function loseSortie(reason) {
  game.screen = 'lost';
  game.lossReason = reason;
  audio.thud();
  audio.silenceEngine();
}

// One physics step. Exported through the debug hook so headless playtests
// can fly the whole sortie deterministically without waiting in real time.
function stepFlight(dt) {
  if (game.screen !== 'flying' || game.paused) return;
  const p = game.plane;
  game.flightTime += dt;
  game.dropCooldown = Math.max(0, game.dropCooldown - dt);

  readControls(dt);

  // Gust fronts: a slow swell of crosswind plus sharper frontal pulses.
  const swell = Math.sin(game.flightTime * 0.21 + game.course.seed % 7);
  const front = Math.pow(Math.max(0, Math.sin(game.flightTime * 0.085 + 1.2)), 3);
  game.gustNow = (swell * 5.5 + front * 15) * game.course.gust;
  if (front > 0.72 && game.course.gust > 0.6 && game.flightTime - game.gustWarnedAt > 16) {
    game.gustWarnedAt = game.flightTime;
    setBanner('⚠ GUST FRONT — CRAB INTO THE WIND!', 2.8);
  }

  // Engine, boost and fuel.
  const hasFuel = game.fuel > 0;
  game.boosting = hasFuel && keys.has('ShiftLeft') || hasFuel && keys.has('ShiftRight');
  game.boosting = Boolean(game.boosting && game.boost > 1 && !game.onGround);
  if (game.boosting) game.boost = Math.max(0, game.boost - 25 * dt);
  if (hasFuel) {
    game.fuel = Math.max(0, game.fuel -
      (0.2 + p.throttle * 0.36 + (game.boosting ? 0.85 : 0)) * dt);
  }
  const thrustSpeed = hasFuel ? 16 + p.throttle * 58 + (game.boosting ? 21 : 0) : 13;
  p.speed += (thrustSpeed - p.speed) * Math.min(1, dt * 0.55);
  p.speed -= Math.sin(p.pitch) * 17 * dt; // climbing bleeds speed, diving gains it
  if (keys.has('Space')) p.speed -= 16 * dt; // air brake
  p.speed = clamp(p.speed, 6, 96);

  // Stall: below flying speed the wing lets go, the nose drops by itself
  // and the aeroplane mushes downward until speed is regained.
  game.stalling = p.speed < STALL_SPEED && !game.onGround;
  if (game.stalling) {
    game.stalledAt = game.flightTime;
    p.pitch = Math.max(-0.42, p.pitch - dt * 0.85);
    p.roll += Math.sin(game.flightTime * 7) * dt * 0.35;
    p.speed -= 5.5 * dt; // separated airflow is draggy: speed stays lost
  }

  // Banked flight turns; the turn tightens as speed falls.
  if (!game.onGround) {
    p.heading += Math.sin(p.roll) * 0.66 * dt * clamp(48 / Math.max(p.speed, 26), 0.62, 1.5);
  } else {
    p.heading += p.roll * dt * clamp(p.speed / 40, 0, 0.5);
  }

  // Thermals: columns of rising dawn air beside the circuit.
  game.thermalNow = 0;
  for (const thermal of game.world.thermals) {
    const d = Math.hypot(p.x - thermal.x, p.z - thermal.z);
    if (d < thermal.radius) {
      game.thermalNow = Math.max(game.thermalNow,
        thermal.strength * (1 - d / thermal.radius));
    }
  }

  const ground = groundHeightAt(game.world, p.x, p.z);
  if (game.onGround) {
    p.y = game.world.runway.y + 3;
    p.vy = 0;
    p.pitch = lerp(p.pitch, 0, dt * 6);
    if (p.speed > 35 && (p.pitch > 0.04 || p.throttle > 0.78)) {
      game.onGround = false;
      p.y += 4;
      setBanner('AIRBORNE AGAIN — FINISH THE RINGS!', 2.4);
    }
  } else {
    p.vy = Math.sin(p.pitch) * p.speed * 0.62 + game.thermalNow -
      (game.stalling ? 13 : 0) - Math.abs(p.roll) * 2.2;
    p.y += p.vy * dt;
    if (p.y > 560) { p.y = 560; p.pitch = Math.min(p.pitch, 0); }
  }

  const horizontal = Math.cos(p.pitch) * p.speed;
  p.x += (Math.sin(p.heading) * horizontal + game.gustNow) * dt;
  p.z += (-Math.cos(p.heading) * horizontal + game.gustNow * 0.32) * dt;
  p.x = clamp(p.x, -3400, 3400);
  p.z = clamp(p.z, -4600, 1800);

  checkRing();
  checkStars();
  stepRival(dt);
  stepCrates(dt);
  checkGroundContact(ground);
  updateWarning();
}

// The Ember Ace flies the ring circuit on her own line: she steers for
// each ring centre with a wobble, banks into her turns, and rubber-bands
// gently so the race stays alive without ever feeling scripted. Race
// progress is rings cleared plus the fraction of the current leg flown.
function circuitProgress(x, z, ringIndex) {
  const rings = game.world.rings;
  if (ringIndex >= rings.length) return rings.length + 1;
  const from = ringIndex === 0 ? game.world.start : rings[ringIndex - 1];
  const to = rings[ringIndex];
  const legX = to.x - from.x;
  const legZ = to.z - from.z;
  const legLen2 = legX * legX + legZ * legZ;
  const frac = legLen2 > 0
    ? clamp(((x - from.x) * legX + (z - from.z) * legZ) / legLen2, 0, 1) : 0;
  return ringIndex + frac;
}

function stepRival(dt) {
  const r = game.rival;
  if (r.finished) return;
  const rings = game.world.rings;
  const target = r.ring < rings.length
    ? rings[r.ring]
    : { x: game.world.runway.x, y: game.world.runway.y + 26, z: 190 };
  const desired = Math.atan2(target.x - r.x, -(target.z - r.z));
  const turn = clamp(angleDelta(r.heading, desired), -0.55 * dt, 0.55 * dt);
  r.heading += turn;
  r.roll = lerp(r.roll, clamp(angleDelta(r.heading, desired) * 1.6, -0.8, 0.8), Math.min(1, dt * 3));
  // Rubber-band: a touch slower when ahead, a touch faster when behind.
  const myProgress = circuitProgress(game.plane.x, game.plane.z, game.nextRing);
  const gap = r.progress - myProgress;
  const speed = clamp(47 - gap * 9, 38, 56) * (1 + Math.sin(game.flightTime * 0.35) * 0.05);
  r.x += Math.sin(r.heading) * speed * dt;
  r.z += -Math.cos(r.heading) * speed * dt;
  r.y = lerp(r.y, target.y + Math.sin(game.flightTime * 0.9) * 7, Math.min(1, dt * 0.8));
  if (Math.hypot(r.x - target.x, r.y - target.y, r.z - target.z) < 105) {
    if (r.ring < rings.length) r.ring += 1;
    else r.finished = true;
  }
  r.progress = circuitProgress(r.x, r.z, r.ring);
  const wasLeading = game.racePlace === 1;
  game.racePlace = myProgress >= r.progress ? 1 : 2;
  if (wasLeading && game.racePlace === 2 && game.flightTime > 6) {
    addPopup('EMBER ACE TAKES THE LEAD!', '#ff9ecf', 27);
  } else if (!wasLeading && game.racePlace === 1 && game.flightTime > 6) {
    addPopup('YOU LEAD THE RACE!', '#8fe6a8', 27);
  }
}

function readControls(dt) {
  const p = game.plane;
  if (keys.has('KeyW')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has('KeyS')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);

  const mouseSteering = game.time < mouse.activeUntil;
  let rollTarget = 0;
  let pitchTarget = null;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) rollTarget = -0.88;
  if (keys.has('KeyD') || keys.has('ArrowRight')) rollTarget = 0.88;
  if (keys.has('ArrowUp')) pitchTarget = 0.42;
  if (keys.has('ArrowDown')) pitchTarget = -0.42;
  if (mouseSteering && rollTarget === 0) {
    rollTarget = clamp((mouse.x - VIEW_W / 2) / 330, -1, 1) * 0.85;
  }
  if (mouseSteering && pitchTarget === null) {
    pitchTarget = clamp((VIEW_H / 2 - mouse.y) / 300, -1, 1) * 0.4;
  }
  const authority = clamp(p.speed / 46, 0.45, 1.15); // controls answer at every speed
  p.roll = lerp(p.roll, rollTarget, Math.min(1, dt * 3.4 * authority));
  if (pitchTarget !== null) {
    p.pitch = lerp(p.pitch, pitchTarget, Math.min(1, dt * 2.6 * authority));
  } else {
    p.pitch = lerp(p.pitch, 0, Math.min(1, dt * 0.35));
  }
  p.pitch = clamp(p.pitch, -0.48, 0.48);
  p.roll = clamp(p.roll, -1.05, 1.05);
}

function checkRing() {
  if (game.nextRing >= game.world.rings.length) return;
  const p = game.plane;
  const ring = game.world.rings[game.nextRing];
  const dist = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
  if (dist < ring.radius * 0.95) {
    const centre = dist < ring.radius * 0.42;
    ring.passed = true;
    game.nextRing += 1;
    if (centre) {
      game.combo = Math.min(4, game.combo + 1);
      game.boost = clamp(game.boost + 38, 0, 100);
      const awarded = addPoints('rings', 600 * Math.max(1, game.combo - 1) + 300);
      addPopup(`CENTRE! +${awarded} · BOOST CHARGED`, '#ffd94d', 36);
    } else {
      game.combo = 0;
      const awarded = addPoints('rings', 300);
      addPopup(`RING ${ring.index + 1} CLEAR +${awarded}`, '#ffe9bb', 32);
    }
    audio.ringChime(centre);
    if (game.nextRing >= 8) setBanner('ALL RINGS CLEAR — LAND AT DAWNPOST!', 3.4);
    else setBanner(`RING ${game.nextRing + 1} AHEAD — ${game.cargoLeft} CRATES ABOARD`, 2.2);
  } else if (!ring.nearMissed && dist < ring.radius * 1.5 &&
             ring.closest !== undefined && dist > ring.closest + 26) {
    ring.nearMissed = true;
    const awarded = addPoints('near', 75);
    addPopup(`NEAR MISS +${awarded} — COME AROUND`, '#ffb37a', 28);
    audio.tone(523, 0.22, 'triangle', 0.06);
  }
  if (ring.closest === undefined || dist < ring.closest) ring.closest = dist;
}

function checkStars() {
  const p = game.plane;
  for (const star of game.world.stars) {
    if (star.taken) continue;
    if (Math.hypot(p.x - star.x, p.y - star.y, p.z - star.z) < 34) {
      star.taken = true;
      game.starsCollected += 1;
      game.boost = clamp(game.boost + 18, 0, 100);
      const awarded = addPoints('stars', 150);
      addPopup(`★ GOLD STAR +${awarded}`, '#ffd94d', 32);
      audio.starChime();
    }
  }
}

function stepCrates(dt) {
  for (const crate of game.crates) {
    if (crate.landed) continue;
    // Parachute physics: gravity against canopy drag caps the fall, the
    // crate keeps the aeroplane's throw, then drifts with the gust wind.
    crate.vy += (-22 - crate.vy * 1.9) * dt;
    crate.vy = Math.max(crate.vy, -10.5);
    crate.vx = lerp(crate.vx, game.gustNow * 0.85, Math.min(1, dt * 0.32));
    crate.vz = lerp(crate.vz, game.gustNow * 0.28, Math.min(1, dt * 0.32));
    crate.x += crate.vx * dt;
    crate.y += crate.vy * dt;
    crate.z += crate.vz * dt;
    const ground = groundHeightAt(game.world, crate.x, crate.z);
    if (crate.y <= ground + 3) {
      crate.y = ground + 3;
      crate.landed = true;
      scoreDelivery(crate);
    }
  }
}

function scoreDelivery(crate) {
  let nearest = null;
  let nearestDist = Infinity;
  for (const pad of game.world.pads) {
    const d = Math.hypot(crate.x - pad.x, crate.z - pad.z);
    if (d < nearestDist) { nearestDist = d; nearest = pad; }
  }
  if (nearestDist <= 19) {
    nearest.delivered = true;
    game.delivered += 1;
    const awarded = addPoints('cargo', 600);
    addPopup(`◎ BULLSEYE DELIVERY +${awarded}`, '#8fe6a8', 38);
    audio.deliveryChime(true);
  } else if (nearestDist <= 46) {
    nearest.delivered = true;
    game.delivered += 1;
    const awarded = addPoints('cargo', 400);
    addPopup(`✓ SUPPLIES DELIVERED +${awarded}`, '#8fe6a8', 34);
    audio.deliveryChime(false);
  } else if (nearestDist <= 82) {
    const awarded = addPoints('cargo', 150);
    addPopup(`CLOSE DROP +${awarded} — PAD WAS ${Math.round(nearestDist)}m OFF`, '#ffe9bb', 27);
    audio.deliveryChime(false);
  } else {
    addPopup('CRATE LOST TO THE SEA', '#ffb37a', 27);
    audio.tone(330, 0.3, 'triangle', 0.06);
  }
}

function checkGroundContact(groundBeforeMove) {
  const p = game.plane;
  if (game.onGround || game.screen !== 'flying') return;
  const ground = groundHeightAt(game.world, p.x, p.z);
  if (p.y > ground + 3) return;
  const rw = game.world.runway;
  const onRunway = Math.abs(p.x - rw.x) < 46 && p.z > rw.z0 - 16 && p.z < rw.z1 + 16;
  const sink = -p.vy;
  const aligned = Math.abs(angleDelta(p.heading, 0)) < 0.58 ||
    Math.abs(angleDelta(p.heading, Math.PI)) < 0.58;
  const gentle = sink < 15 && p.speed < 54 && Math.abs(p.roll) < 0.62;

  if (onRunway && gentle && aligned) {
    p.y = rw.y + 3;
    if (game.nextRing >= 8) {
      const finesse = (54 - p.speed) + (15 - sink) * 2.2 -
        Math.abs(angleDelta(p.heading, Math.abs(angleDelta(p.heading, 0)) < 0.58 ? 0 : Math.PI)) * 22;
      const grade = finesse > 42 ? 'S' : finesse > 30 ? 'A' : finesse > 18 ? 'B' : 'C';
      p.speed = Math.min(p.speed, 18);
      winSortie(grade);
    } else if (game.fuel <= 0) {
      loseSortie('You glided home on an empty tank with rings still unthreaded. ' +
        'The sortie does not count — boost less, and let centre passes charge the tank.');
    } else {
      game.onGround = true;
      setBanner(`TOUCHDOWN — ${8 - game.nextRing} RINGS STILL OUT THERE. THROTTLE UP!`, 3);
      audio.tone(440, 0.25, 'triangle', 0.07);
    }
    return;
  }

  if (game.stalling || p.speed < STALL_SPEED ||
      (game.stalledAt !== undefined && game.flightTime - game.stalledAt < 4)) {
    loseSortie('The wing stalled and the Dawnwing mushed into ' +
      (ground < 2 ? 'the sea. ' : 'the hillside. ') +
      'Keep the speed up, lower the nose, and let the throttle do the climbing.');
  } else if (ground < 2) {
    loseSortie('You ditched in the dawn sea. The rings are flown at altitude — ' +
      'watch the altimeter and pull up earlier.');
  } else if (onRunway) {
    loseSortie('A heavy arrival at Dawnpost: too fast, too steep, or crooked. ' +
      'Slow to a gentle sink, wings level, lined up with the strip.');
  } else {
    loseSortie('You clipped the island terrain. The contour benches are higher ' +
      'than they look — climb before you turn across an island.');
  }
}

function updateWarning() {
  if (game.stalling) game.warning = '⚠ STALL — NOSE DOWN, THROTTLE UP!';
  else if (game.fuel <= 0) game.warning = '⚠ TANK EMPTY — GLIDE HOME!';
  else if (game.fuel < 18) game.warning = '⚠ FUEL LOW — HEAD FOR DAWNPOST';
  else if (game.plane.y - groundHeightAt(game.world, game.plane.x, game.plane.z) < 42 &&
           !game.onGround && game.plane.vy < -4) game.warning = '⚠ TERRAIN — PULL UP!';
  else game.warning = '';
}

// --- Screens, input and the frame loop -----------------------------------

function selectCourse(index) {
  game.selectedCourse = index;
  if (game.screen === 'title') {
    game.course = COURSES[index];
    game.world = buildWorld(game.course);
    game.cameraSnap = true;
  }
}

window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  audio.ensureStarted();
  keys.add(event.code);
  if (event.repeat) return;
  if (event.code === 'Digit1') selectCourse(0);
  if (event.code === 'Digit2') selectCourse(1);
  if (event.code === 'Digit3') selectCourse(2);
  if (event.code === 'KeyM') {
    game.muted = audio.toggleMute();
    addPopup(game.muted ? 'SOUND OFF' : 'SOUND ON', '#cfd8f2', 24);
  }
  if (game.screen === 'title' && (event.code === 'Enter' || event.code === 'Space')) {
    startFlight();
  } else if ((game.screen === 'won' || game.screen === 'lost') && event.code === 'Enter') {
    startFlight();
  } else if (game.screen === 'flying') {
    if (event.code === 'KeyF') dropCargo();
    if (event.code === 'KeyC') {
      game.cameraMode = game.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
      game.cameraSnap = true;
      setBanner(game.cameraMode === 'cockpit' ? 'COCKPIT CAMERA' : 'CHASE CAMERA', 1.6);
    }
    if (event.code === 'KeyP') game.paused = !game.paused;
    if (event.code === 'KeyR') startFlight();
    if (event.code === 'KeyT') toTitle();
  } else if (event.code === 'KeyT' && game.screen !== 'title') {
    toTitle();
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * VIEW_W,
    y: (event.clientY - rect.top) / rect.height * VIEW_H,
  };
}
canvas.addEventListener('mousemove', (event) => {
  const point = canvasPoint(event);
  mouse.x = point.x;
  mouse.y = point.y;
  mouse.activeUntil = game.time + 2.2;
});
canvas.addEventListener('mousedown', (event) => {
  audio.ensureStarted();
  const point = canvasPoint(event);
  if (game.screen === 'title') {
    // Clicking a course card selects it; clicking elsewhere launches.
    if (point.y > 292 && point.y < 460) {
      for (let i = 0; i < 3; i++) {
        const x = VIEW_W / 2 - 480 + i * 330;
        if (point.x > x && point.x < x + 300) {
          if (game.selectedCourse === i) startFlight(i);
          else selectCourse(i);
          return;
        }
      }
    }
    startFlight();
  } else if (game.screen === 'flying') {
    dropCargo();
  } else if (game.screen === 'won' || game.screen === 'lost') {
    startFlight();
  }
});

// Composed scenes for the four screenshots: real game state, frozen at the
// moment that shows the game best. Physics pauses; the prop still turns.
function setupShot(name) {
  game.shotMode = name;
  if (name === 'title') {
    toTitle();
    game.shotMode = name;
    game.time = 14;
    return;
  }
  startFlight(name === 'storm' ? 2 : 0);
  game.shotMode = name;
  const rings = game.world.rings;
  if (name === 'cover' || name === 'cockpit' || name === 'storm') {
    const ringIndex = name === 'cover' ? 3 : name === 'storm' ? 5 : 1;
    for (let i = 0; i < ringIndex; i++) rings[i].passed = true;
    game.nextRing = ringIndex;
    const ring = rings[ringIndex];
    const prev = rings[ringIndex - 1];
    const dx = ring.x - prev.x;
    const dz = ring.z - prev.z;
    const len = Math.hypot(dx, dz);
    const back = name === 'cover' ? 430 : name === 'storm' ? 500 : 690;
    game.plane.x = ring.x - dx / len * back;
    game.plane.z = ring.z - dz / len * back;
    game.plane.y = ring.y - 14;
    game.plane.heading = Math.atan2(dx, -dz);
    game.plane.roll = name === 'cover' ? -0.42 : name === 'storm' ? 0.55 : 0.12;
    game.plane.pitch = 0.03;
    game.plane.speed = 54.4;
    game.plane.throttle = 0.78;
    game.fuel = 74;
    game.boost = 72;
    game.flightTime = 52;
    game.score = 2140;
    game.starsCollected = 2;
    game.combo = 2;
    game.delivered = 1;
    game.cargoLeft = 3;
    game.banner = null;
    // The Ember Ace rides off the right wing, a breath ahead: the race
    // must be visible in every gameplay frame.
    {
      const fx = Math.sin(game.plane.heading);
      const fz = -Math.cos(game.plane.heading);
      const rx = Math.cos(game.plane.heading);
      const rz = Math.sin(game.plane.heading);
      const ahead = name === 'cockpit' ? 300 : 165;
      const side = name === 'cockpit' ? -215 : 170;
      game.rival.x = game.plane.x + fx * ahead + rx * side;
      game.rival.z = game.plane.z + fz * ahead + rz * side;
      game.rival.y = game.plane.y + 16;
      game.rival.heading = game.plane.heading;
      game.rival.roll = name === 'storm' ? -0.5 : 0.38;
      game.rival.ring = ringIndex;
      game.racePlace = 2;
    }
    if (name === 'storm') {
      game.time = 7.78; // lightning fork caught mid-flash at the shutter
      game.gustNow = 19;
      game.score = 5240;
      game.starsCollected = 3;
      game.combo = 3;
      game.delivered = 2;
      game.cargoLeft = 2;
      game.flightTime = 121;
      game.fuel = 47;
      game.plane.speed = 61;
      game.plane.throttle = 0.88;
      game.warning = '⚠ GUST FRONT — CRAB INTO THE WIND!';
    }
    if (name === 'cover') {
      game.boosting = true;
      game.plane.speed = 71;
      game.plane.throttle = 0.94;
      game.popups = [{ text: 'CENTRE PASS +900 · BOOST!', colour: '#ffd94d', size: 34, x: VIEW_W / 2, y: VIEW_H * 0.60, born: game.time }];
      const rightX = Math.cos(game.plane.heading);
      const rightZ = Math.sin(game.plane.heading);
      game.crates = [{
        x: game.plane.x - rightX * 330 + Math.sin(game.plane.heading) * 360,
        y: game.plane.y - 20,
        z: game.plane.z - rightZ * 330 - Math.cos(game.plane.heading) * 360,
        vx: 0, vy: -9, vz: 0, landed: false, seed: 3.1,
      }];
    } else if (name === 'cockpit') {
      game.cameraMode = 'cockpit';
      game.score = 860;
      game.starsCollected = 1;
      game.delivered = 0;
      game.cargoLeft = 4;
      game.flightTime = 31;
    }
  } else if (name === 'landing') {
    // Final approach to runway 36: all rings green behind, PAPI lit,
    // lighthouse sweeping, Ember Ace already down on the far taxiway.
    for (const ring of rings) ring.passed = true;
    game.nextRing = 8;
    game.score = 6120;
    game.starsCollected = 3;
    game.combo = 3;
    game.delivered = 3;
    game.cargoLeft = 1;
    game.fuel = 38;
    game.boost = 24;
    game.flightTime = 176;
    game.plane.x = -30;
    game.plane.z = 845;
    game.plane.y = 92;
    game.plane.heading = 0.045;
    game.plane.roll = -0.07;
    game.plane.pitch = -0.09;
    game.plane.speed = 38;
    game.plane.throttle = 0.34;
    game.rival.x = 120;
    game.rival.z = 60;
    game.rival.y = game.world.runway.y + 4;
    game.rival.heading = 0.2;
    game.rival.roll = 0;
    game.rival.finished = true;
    game.racePlace = 2;
    game.banner = null;
    game.popups = [{ text: 'GEAR DOWN · ON GLIDESLOPE', colour: '#8fe6a8', size: 30, x: VIEW_W / 2, y: VIEW_H * 0.42, born: game.time }];
  } else if (name === 'win') {
    for (const ring of rings) ring.passed = true;
    game.nextRing = 8;
    game.points = { rings: 3900, stars: 450, cargo: 1000, near: 150 };
    game.score = 5500;
    game.starsCollected = 3;
    game.delivered = 2;
    game.cargoLeft = 1;
    game.fuel = 41;
    game.flightTime = 168;
    game.plane.x = 0;
    game.plane.z = 250;
    game.plane.y = game.world.runway.y + 3;
    game.plane.heading = 0;
    game.plane.roll = 0;
    game.plane.speed = 0;
    game.plane.throttle = 0;
    winSortie('A');
    // Let the confetti rain into frame before the shutter.
    for (const piece of game.confetti) piece.y += 320;
  }
  game.cameraSnap = true;
}

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) setupShot(shotParam);

let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  game.time += dt;
  game.propAngle += dt * (14 + game.plane.throttle * 46);

  if (game.screen === 'title' && !game.shotMode) {
    // The Dawnwing circles Dawnpost behind the title, banking gently.
    const a = game.time * 0.16;
    game.plane.x = Math.sin(a) * 330;
    game.plane.z = 180 + Math.cos(a) * 330;
    game.plane.y = 205 + Math.sin(game.time * 0.5) * 14;
    game.plane.heading = Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI;
    game.plane.roll = 0.38;
    game.plane.throttle = 0.7;
  } else if (game.screen === 'flying' && !game.shotMode) {
    stepFlight(dt);
  }
  if (game.screen === 'won') {
    for (const piece of game.confetti) {
      piece.y += piece.vy * dt;
      piece.x += Math.sin(game.time * 2.4 + piece.sway) * 34 * dt;
      piece.rotation += piece.spin * dt;
      if (piece.y > VIEW_H + 24) piece.y = -24;
    }
  }
  game.popups = game.popups.filter((popup) => game.time - popup.born < 1.7);

  renderer.render(game, game.shotMode ? 0 : dt);
  hud.paint(game);
  if (game.screen === 'flying' && !game.paused) {
    audio.updateFlightSound(game.plane.throttle, game.plane.speed,
      game.boosting, game.stalling);
  }
}
requestAnimationFrame(frame);

// Harmless debug/playtest hook: lets headless tests fly a full sortie,
// force a stall and verify cargo scoring against the real physics.
window.__dawnwing = { game, stepFlight, startFlight, dropCargo, COURSES };
