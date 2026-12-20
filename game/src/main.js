// Dawnwing Archipelago: game state, flight model, input and screen flow.
// Fly the ring route over a sunrise island chain, manage throttle, fuel and
// stall margin, then land on the home runway to complete the sortie.

import { COURSES, buildCourse, clamp, lerp, terrainHeight } from './courses.js';
import { drawWorld, project } from './world.js';
import { drawPlane, drawDitched, makeContrail, updateContrail, drawContrail } from './plane.js';
import { drawHud, drawTitle, drawWin, drawLoss, drawCockpit } from './hud.js';
import { FlightAudio } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const audio = new FlightAudio();
const keys = new Set();
const mouse = { x: 640, y: 398, active: false, down: false };

const game = {
  screen: 'title',
  courses: COURSES,
  courseIndex: 0,
  course: COURSES[0],
  world: null,
  plane: null,
  nextRing: 0,
  score: 0,
  combo: 0,
  bullseyes: 0,
  fuel: 100,
  time: 0,
  finishTime: 0,
  message: '',
  messageT: 0,
  messageColour: '#ffe9a8',
  warning: '',
  paused: false,
  shake: 0,
  trail: makeContrail(),
  target: null,
  windLabel: 'WIND CALM',
  stars: 1,
  starsCollected: 0,
  inThermal: false,
  gustWarn: '',
  gustDir: 0,
  gustKt: 0,
  boostCharge: 55,
  landingGrade: '',
  lossReason: '',
  courseCards: [],
  shot: null,
  stallBeep: 0,
  crates: [],
  cargoLeft: 0,
  deliveries: 0,
  camera: 'chase',
};

function freshPlane() {
  return {
    x: 0, z: 0, y: 340, heading: 0, pitch: 0, roll: 0,
    speed: 168, throttle: 0.62, vy: 0, boosting: false, braking: false,
  };
}

function loadCourse(index, screen = 'title') {
  game.courseIndex = index;
  game.course = COURSES[index];
  game.world = buildCourse(game.course);
  game.plane = freshPlane();
  game.nextRing = 0;
  game.score = 0;
  game.combo = 0;
  game.starsCollected = 0;
  game.inThermal = false;
  game.gustWarn = '';
  game.gustDir = 0;
  game.gustKt = 0;
  game.boostCharge = 55;
  game.bullseyes = 0;
  game.fuel = game.course.fuel;
  game.time = 0;
  game.finishTime = 0;
  game.message = '';
  game.messageT = 0;
  game.warning = '';
  game.paused = false;
  game.trail = makeContrail();
  game.crates = [];
  game.cargoLeft = (game.world.pads || []).length + 1;
  game.deliveries = 0;
  game.screen = screen;
  updateTarget();
}

function updateTarget() {
  game.target = game.nextRing < game.world.rings.length
    ? game.world.rings[game.nextRing]
    : game.world.runway;
}

function say(text, colour = '#ffe9a8') {
  game.message = text;
  game.messageColour = colour;
  game.messageT = 2.2;
}

function startFlight() {
  loadCourse(game.courseIndex, 'flying');
  audio.wake();
  audio.click();
  say('THREAD THE AMBER RINGS!', '#ffe9a8');
}

// --- flight model ---------------------------------------------------------
function updateFlight(dt) {
  const p = game.plane;
  const course = game.course;

  // Throttle: W/S nudge, boost and brake are momentary.
  if (keys.has('KeyW')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has('KeyS')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  p.boosting = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && game.fuel > 0 && game.boostCharge > 0;
  if (p.boosting) game.boostCharge = Math.max(0, game.boostCharge - dt * 26);
  p.braking = keys.has('Space');

  // Pitch and roll from keys, or from the mouse offset around the reticle.
  let pitchIn = 0, rollIn = 0;
  if (keys.has('ArrowUp')) pitchIn += 1;
  if (keys.has('ArrowDown')) pitchIn -= 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) rollIn -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) rollIn += 1;
  if (mouse.active && !keys.size) {
    rollIn = clamp((mouse.x - 640) / 330, -1, 1);
    pitchIn = clamp((398 - mouse.y) / 260, -1, 1);
    if (Math.abs(rollIn) < 0.06) rollIn = 0;
    if (Math.abs(pitchIn) < 0.06) pitchIn = 0;
  }
  const authority = clamp(p.speed / 150, 0.35, 1.15);
  p.roll = lerp(p.roll, rollIn * 0.92, 1 - Math.exp(-dt * 5.2));
  p.pitch = lerp(p.pitch, pitchIn * 0.52, 1 - Math.exp(-dt * 4.4));

  // Speed chases a throttle/pitch equilibrium; climbing bleeds it off.
  const thrust = p.throttle * 252 + (p.boosting ? 58 : 0);
  const targetSpeed = clamp(thrust - p.pitch * 118 - (p.braking ? 72 : 0), 34, 318);
  p.speed = lerp(p.speed, targetSpeed, 1 - Math.exp(-dt * 0.85));

  const stalled = p.speed < 86;
  if (stalled) {
    p.pitch = lerp(p.pitch, -0.42, 1 - Math.exp(-dt * 2.2));
    game.warning = '⚠ STALL — NOSE DOWN, ADD POWER';
    game.stallBeep -= dt;
    if (game.stallBeep <= 0) { audio.stallBuzz(); game.stallBeep = 0.55; }
  } else if (game.fuel <= 0) {
    game.warning = '⚠ FUEL EMPTY — GLIDE FOR THE RUNWAY';
  } else if (game.fuel < 20) {
    game.warning = '⚠ LOW FUEL';
  } else {
    game.warning = '';
  }

  // Banked flight turns; gusts shove the airframe on the windy courses.
  p.heading += Math.sin(p.roll) * 0.62 * authority * dt;
  const windBase = Math.max(course.wind, 5);
  const gust = Math.sin(game.time * 0.55) * windBase + Math.sin(game.time * 1.7) * windBase * 0.45;
  game.gustDir = gust >= 0 ? 1 : -1;
  game.gustKt = gust;
  game.gustWarn = Math.abs(gust) > 6.5 ? `GUST ${gust >= 0 ? '→' : '←'} ${Math.abs(Math.round(gust))} kt` : '';
  game.windLabel = `WIND ${gust >= 0 ? '→' : '←'} ${Math.abs(Math.round(gust))} kt`;

  const forward = p.speed / 2.3; // arcade-scaled km/h to m/s
  p.x += Math.sin(p.heading) * forward * dt + gust * dt * 0.55;
  p.z -= Math.cos(p.heading) * forward * dt;
  // Thermal columns: free lift while inside one, no fuel burned for it.
  const thermal = (game.world.thermals || []).find(th => Math.hypot(p.x - th.x, p.z - th.z) < th.r && p.y < 620);
  if (thermal && !game.inThermal) { say('THERMAL! FREE LIFT ↑', '#8cdcff'); game.score += 25; }
  game.inThermal = Boolean(thermal);
  p.vy = Math.sin(p.pitch) * forward * 0.62 - (stalled ? 26 : 0) - Math.max(0, 96 - p.speed) * 0.1
    + (thermal ? thermal.lift : 0);
  // Golden stars between the rings.
  for (const st of game.world.stars || []) {
    if (!st.taken && Math.hypot(p.x - st.x, p.y - st.y, p.z - st.z) < 78) {
      st.taken = true; game.starsCollected++; game.score += 150;
      say(`★ STAR! +150  (${game.starsCollected}/${game.world.stars.length})`, '#ffd23e');
      audio.ringChime(true);
    }
  }
  p.y = clamp(p.y + p.vy * dt, 0, 920);
  if (p.y >= 918) say('SERVICE CEILING — EASE THE NOSE DOWN', '#8cdcff');

  // Fuel burn: cruise is frugal, boost drinks.
  if (game.fuel > 0) {
    game.fuel = Math.max(0, game.fuel - dt * (0.15 + p.throttle * 0.42 + (p.boosting ? 1.1 : 0)));
    if (game.fuel === 0) { p.throttle = 0; say('ENGINE QUIET — YOU ARE A GLIDER NOW', '#ff9d8a'); }
  } else {
    p.throttle = 0;
  }

  game.time += dt;
  game.shake = stalled ? Math.sin(game.time * 34) * 2.4 : gust * 0.06;
  updateContrail(game.trail, p, dt);
  audio.update(p.throttle, p.speed, true);

  updateCrates(dt);
  checkRing();
  checkGround();
}

// --- supply drops ---------------------------------------------------------
// F (or a click) releases a parachute crate. It keeps the aircraft's
// velocity, sheds it to drag, drifts with the gust, and scores by how
// close to a lantern pad's centre it settles.
function dropCargo() {
  if (game.screen !== 'flying' || game.cargoLeft <= 0) {
    if (game.screen === 'flying') say('CARGO BAY EMPTY', '#ff9d8a');
    return;
  }
  const p = game.plane;
  game.cargoLeft--;
  game.crates.push({
    x: p.x, y: p.y - 14, z: p.z,
    vx: Math.sin(p.heading) * p.speed / 2.3, vz: -Math.cos(p.heading) * p.speed / 2.3,
    vy: p.vy * 0.4, seed: game.time * 7 + game.cargoLeft,
  });
  say(`SUPPLY AWAY!  📦 ${game.cargoLeft} LEFT`, '#a8ffc8');
  audio.click();
}

function updateCrates(dt) {
  for (const c of game.crates) {
    if (c.landed) continue;
    c.vy = Math.max(c.vy - 55 * dt, -30); // canopy opens, descent steadies
    const drag = Math.exp(-dt * 0.5);
    c.vx = c.vx * drag + game.gustKt * dt * 0.9;
    c.vz *= drag;
    c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt;
    const ground = Math.max(4, terrainHeight(game.world.islands, c.x, c.z) + 4);
    if (c.y <= ground) {
      c.y = ground; c.landed = true;
      let best = null, bestD = 1e9;
      for (const pad of game.world.pads || []) {
        const d = Math.hypot(c.x - pad.x, c.z - pad.z);
        if (d < bestD) { bestD = d; best = pad; }
      }
      if (best && bestD < 38) {
        best.hit = true; game.deliveries++; game.score += 600;
        say(`🎯 BULLSEYE DROP AT ${best.name.toUpperCase()}! +600`, '#6ee6a0');
        audio.ringChime(true);
      } else if (best && bestD < best.r) {
        best.hit = true; game.deliveries++; game.score += 400;
        say(`📦 DELIVERED TO ${best.name.toUpperCase()}! +400`, '#a8ffc8');
        audio.ringChime(false);
      } else if (best && bestD < best.r * 2.1) {
        game.score += 150;
        say(`📦 CLOSE — ${Math.round(bestD)} m FROM ${best.name.toUpperCase()} +150`, '#ffe9a8');
      } else {
        say('📦 CRATE LOST TO THE LAGOON', '#ff9d8a');
        audio.splash();
      }
    }
  }
}

function checkRing() {
  const ring = game.world.rings[game.nextRing];
  if (!ring) return;
  const p = game.plane;
  const dist = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
  if (dist > ring.r * 1.02) return;
  // Threaded it: score by how close to the bullseye the pass was.
  const centre = clamp(1 - dist / ring.r, 0, 1);
  ring.passed = true;
  ring.centre = centre;
  game.nextRing++;
  game.combo = centre > 0.45 ? game.combo + 1 : 0;
  const nearMiss = centre < 0.22;
  const gained = Math.round(100 + centre * 250 + game.combo * 40) + (nearMiss ? 75 : 0);
  game.score += gained;
  game.boostCharge = clamp(game.boostCharge + 14 + centre * 30, 0, 100);
  if (centre > 0.72) {
    game.bullseyes++;
    say(`◎ BULLSEYE! +${gained}`, '#ffd23e');
    audio.ringChime(true);
  } else if (centre > 0.4) {
    say(`RING ${game.nextRing} CLEAN +${gained}`, '#a8ffc8');
    audio.ringChime(false);
  } else if (nearMiss) {
    say(`NEAR-MISS BONUS! +${gained}`, '#ffb27a');
    audio.ringChime(false);
  } else {
    say(`RING ${game.nextRing} CLIPPED +${gained}`, '#ffe9a8');
    audio.ringChime(false);
  }
  if (game.nextRing >= game.world.rings.length) {
    say('ALL RINGS! LAND AT DAWNPOST ⚑', '#6ee6a0');
  }
  updateTarget();
}

function checkGround() {
  const p = game.plane;
  const runway = game.world.runway;
  const ground = terrainHeight(game.world.islands, p.x, p.z);
  const overRunway = (() => {
    const dx = p.x - runway.x, dz = p.z - runway.z;
    const along = dx * Math.sin(runway.dir) - dz * Math.cos(runway.dir);
    const side = dx * Math.cos(runway.dir) + dz * Math.sin(runway.dir);
    return Math.abs(along) < runway.length / 2 && Math.abs(side) < runway.width / 2;
  })();

  if (overRunway && p.y <= runway.y + 7) {
    let rel = Math.abs(((p.heading - runway.dir) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    rel = Math.min(rel, Math.abs(Math.PI - rel)); // either direction counts
    if (game.nextRing < game.world.rings.length) {
      say('NOT YET — FINISH THE RINGS FIRST', '#ff9d8a');
      p.y = runway.y + 26;
      p.pitch = Math.max(p.pitch, 0.24);
      return;
    }
    if (p.speed > 196) {
      say('TOO HOT! GO AROUND — BRAKE AND CLIMB', '#ff9d8a');
      p.y = runway.y + 30;
      p.pitch = Math.max(p.pitch, 0.3);
      game.score = Math.max(0, game.score - 60);
      return;
    }
    if (p.vy < -34) return lose('You arrived like a dropped piano. The runway crew applauded, then winced.');
    p.y = runway.y; p.vy = 0;
    game.finishTime = game.time;
    game.landingGrade = p.speed < 128 && p.vy > -13 ? 'Silk-smooth ★' : p.speed < 165 ? 'Firm and tidy' : 'Bouncy but home';
    const timeBonus = Math.max(0, Math.round((game.course.par - game.time) * 6));
    game.score += 500 + timeBonus + Math.round(game.fuel * 4);
    game.stars = 1 + (game.bullseyes >= Math.ceil(game.world.rings.length / 3) ? 1 : 0)
      + (game.time <= game.course.par && game.fuel > 18 ? 1 : 0);
    game.screen = 'win';
    audio.fanfare();
    audio.update(0, 0, false);
    return;
  }

  if (p.y <= ground + 4) {
    if (ground > 12) {
      lose(`You pranged into the hillside at ${Math.round(p.speed)} km/h. The island keeps the paint.`);
    } else {
      lose('You ditched in the lagoon short of the field. The gulls have opinions.');
      audio.splash();
    }
    return;
  }
  if (game.fuel <= 0 && p.y < ground + 60 && p.speed < 70) {
    lose('Out of fuel and out of sky — a slow, splashy end to the patrol.');
  }
}

function lose(reason) {
  game.lossReason = reason;
  game.finishTime = game.time;
  game.screen = 'loss';
  audio.thud();
  audio.update(0, 0, false);
}

// --- rendering ------------------------------------------------------------
function render() {
  ctx.clearRect(0, 0, 1280, 800);
  const cam = drawWorld(ctx, game);
  drawContrail(ctx, cam, project, game.trail);
  if (game.screen === 'loss' && !game.shot) {
    drawDitched(ctx, game.plane, game.time);
  } else if (game.screen === 'loss') {
    drawDitched(ctx, game.plane, 3.2);
  } else if (game.screen === 'win') {
    drawPlane(ctx, game.plane, game.time, 930, 570, 0.82, 0.42);
  } else if (game.screen === 'title') {
    drawPlane(ctx, game.plane, game.time, 640, 392, 0.60, 0.35);
  } else {
    // Over-the-shoulder chase: aircraft low-left, target ring whole ahead.
    if (game.plane.speed > 175) {
      ctx.strokeStyle = 'rgba(255,246,230,0.4)'; ctx.lineCap = 'round';
      for (let i = 0; i < 14; i++) {
        const sx = (i * 211 + Math.floor(game.time * 900)) % 1280;
        const sy = 120 + (i * 67) % 480;
        ctx.lineWidth = 2 + (i % 3);
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 54 + (i % 4) * 16, sy + 7); ctx.stroke();
      }
    }
    if (game.camera === 'cockpit') drawCockpit(ctx, game);
    else drawPlane(ctx, game.plane, game.time, 428, 606, 0.90, 0.62);
  }
  if (game.screen === 'flying') drawHud(ctx, game);
  else if (game.screen === 'title') drawTitle(ctx, game);
  else if (game.screen === 'win') { drawWin(ctx, game); }
  else if (game.screen === 'loss') drawLoss(ctx, game);
}

let lastStamp = performance.now();
function frame(now) {
  const dt = clamp((now - lastStamp) / 1000, 0, 0.05);
  lastStamp = now;
  if (!game.shot) {
    if (game.screen === 'flying' && !game.paused) updateFlight(dt);
    else if (game.screen === 'title') {
      // Idle scenic orbit behind the title cards.
      game.time += dt;
      game.plane.heading = Math.sin(game.time * 0.11) * 0.24;
      game.plane.roll = Math.sin(game.time * 0.11 + 0.6) * 0.16;
      game.plane.pitch = Math.sin(game.time * 0.3) * 0.05;
      game.plane.z -= dt * 34;
      if (game.plane.z < -2600) { game.plane.z = 0; game.plane.x = 0; }
    } else {
      game.time += dt * 0.25;
    }
    if (game.messageT > 0) game.messageT -= dt;
  }
  render();
  requestAnimationFrame(frame);
}

// --- input ----------------------------------------------------------------
window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  audio.wake();
  keys.add(event.code);
  if (event.code === 'KeyM') {
    const muted = audio.toggleMute();
    if (game.screen === 'flying') say(muted ? 'SOUND OFF' : 'SOUND ON', '#8cdcff');
  }
  if (game.screen === 'title') {
    if (event.code === 'Enter' || event.code === 'Space') startFlight();
    if (event.code === 'Digit1') loadCourse(0);
    if (event.code === 'Digit2') loadCourse(1);
    if (event.code === 'Digit3') loadCourse(2);
    if (event.code === 'ArrowLeft') loadCourse((game.courseIndex + 2) % 3);
    if (event.code === 'ArrowRight') loadCourse((game.courseIndex + 1) % 3);
  } else if (game.screen === 'flying') {
    if (event.code === 'KeyP') game.paused = !game.paused;
    if (event.code === 'KeyF') dropCargo();
    if (event.code === 'KeyC') {
      game.camera = game.camera === 'cockpit' ? 'chase' : 'cockpit';
      say(game.camera === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW', '#8cdcff');
    }
    if (event.code === 'KeyR') startFlight();
    if (event.code === 'KeyT') loadCourse(game.courseIndex);
  } else if (game.screen === 'win' || game.screen === 'loss') {
    if (event.code === 'Enter' || event.code === 'KeyR') startFlight();
    if (event.code === 'KeyT') loadCourse(game.courseIndex);
    if (event.code === 'Digit1') { loadCourse(0); startFlight(); }
    if (event.code === 'Digit2') { loadCourse(1); startFlight(); }
    if (event.code === 'Digit3') { loadCourse(2); startFlight(); }
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => { keys.clear(); mouse.active = false; });

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (1280 / rect.width),
    y: (event.clientY - rect.top) * (800 / rect.height),
  };
}
canvas.addEventListener('pointermove', (event) => {
  const pt = canvasPoint(event);
  mouse.x = pt.x; mouse.y = pt.y; mouse.active = true;
});
canvas.addEventListener('pointerdown', (event) => {
  audio.wake();
  const pt = canvasPoint(event);
  mouse.down = true;
  if (game.screen === 'title') {
    const card = game.courseCards.find(c => pt.x >= c.x && pt.x <= c.x + c.w && pt.y >= c.y && pt.y <= c.y + c.h);
    if (card) { game.courseIndex = card.index; startFlight(); }
    else startFlight();
  } else if (game.screen === 'flying') {
    dropCargo();
  } else if (game.screen === 'win' || game.screen === 'loss') {
    startFlight();
  }
});
canvas.addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('pointerleave', () => { mouse.active = false; mouse.down = false; });

// --- deterministic screenshot scenes --------------------------------------
// ?shot=cover|title|win|loss stages a rich, repeatable moment for the
// entry screenshots; normal play never takes this path.
function stageShot(kind) {
  game.shot = kind;
  if (kind === 'title') {
    loadCourse(0, 'title');
    game.time = 4.2;
    game.plane.z = -1150;
    game.plane.y = 360;
    game.plane.heading = 0.16;
    game.plane.roll = 0.14;
    game.nextRing = 1;
    game.world.rings[0].passed = true;
    updateTarget();
    return;
  }
  if (kind === 'cover') {
    loadCourse(0, 'flying');
    const ring = game.world.rings[3];
    game.world.rings.forEach((r, i) => { r.passed = i < 3; });
    game.nextRing = 3;
    // Close and low-left of the ring line: one giant ring dead ahead,
    // the aircraft banked beneath it, islands and sea below.
    game.plane.x = ring.x - Math.sin(ring.dir) * 430 - Math.cos(ring.dir) * 58;
    game.plane.z = ring.z + Math.cos(ring.dir) * 430 - Math.sin(ring.dir) * 58;
    game.plane.y = ring.y - 30;
    game.plane.heading = ring.dir + 0.07;
    game.plane.roll = 0.34;
    game.starsCollected = 2;
    game.world.stars[0].taken = true; game.world.stars[1].taken = true;
    game.inThermal = false;
    game.boostCharge = 72;

    // Seed a contrail ribbon behind the aircraft.
    for (let i = 0; i < 26; i++) {
      game.trail.push({
        x: game.plane.x - Math.sin(ring.dir) * i * 17 + Math.sin(i * 0.7) * 7,
        y: game.plane.y - i * 1.6, z: game.plane.z + Math.cos(ring.dir) * i * 17,
        life: 1 - i / 30,
      });
    }
    game.plane.pitch = 0.06;
    game.plane.speed = 196;
    game.plane.throttle = 0.78;
    game.plane.vy = 7;
    game.score = 2140;
    game.combo = 2;
    game.fuel = 74;
    game.time = 52;
    // A supply crate under canopy, sinking toward its lantern pad.
    // Just released: big striped canopy beside the aircraft, pad ahead-left.
    game.crates.push({
      x: game.plane.x + Math.sin(ring.dir) * 230 + Math.cos(ring.dir) * 205,
      y: game.plane.y - 62,
      z: game.plane.z - Math.cos(ring.dir) * 230 + Math.sin(ring.dir) * 205,
      vx: 8, vz: -6, vy: -30, seed: 3.1 });
    game.cargoLeft = 3; game.deliveries = 1;
    if (game.world.pads[0]) game.world.pads[0].hit = true;
    say('THREAD THE RING — DROP WITH F!', '#ffe9a8');
    game.messageT = 2;
    updateTarget();
    return;
  }
  if (kind === 'win') {
    loadCourse(0, 'win');
    const runway = game.world.runway;
    game.world.rings.forEach(r => { r.passed = true; });
    game.nextRing = game.world.rings.length;
    game.plane.x = runway.x - Math.sin(runway.dir) * 680;
    game.plane.z = runway.z + Math.cos(runway.dir) * 680;
    game.plane.y = runway.y + 64;
    game.plane.vy = 0;
    game.plane.heading = runway.dir;
    game.plane.roll = 0.02;
    game.plane.speed = 0;
    game.plane.throttle = 0;
    game.starsCollected = 5;
    game.score = 3280;
    game.bullseyes = 4;
    game.fuel = 41;
    game.time = 124;
    game.finishTime = 124;
    game.stars = 3;
    game.landingGrade = 'Silk-smooth ★';
    updateTarget();
    return;
  }
  if (kind === 'cockpit') {
    loadCourse(1, 'flying');
    const ring = game.world.rings[5];
    game.world.rings.forEach((r, i) => { r.passed = i < 5; });
    game.nextRing = 5;
    game.plane.x = ring.x - Math.sin(ring.dir) * 660 - Math.cos(ring.dir) * 70;
    game.plane.z = ring.z + Math.cos(ring.dir) * 660 - Math.sin(ring.dir) * 70;
    game.plane.y = ring.y - 12;
    game.plane.heading = ring.dir + 0.04;
    game.plane.roll = 0.18;
    game.plane.pitch = 0.04;
    game.plane.speed = 212;
    game.plane.throttle = 0.84;
    game.plane.vy = 5;
    game.score = 3420; game.combo = 3; game.starsCollected = 4;
    game.fuel = 63; game.boostCharge = 66; game.time = 88;
    game.cargoLeft = 4; game.deliveries = 2;
    game.camera = 'cockpit';
    say('COCKPIT VIEW — C TO SWITCH', '#8cdcff');
    game.messageT = 2;
    updateTarget();
    return;
  }
  if (kind === 'gust') {
    loadCourse(2, 'flying');
    const ring = game.world.rings[4];
    game.world.rings.forEach((r, i) => { r.passed = i < 4; });
    game.nextRing = 4;
    game.plane.x = ring.x - Math.sin(ring.dir) * 400;
    game.plane.z = ring.z + Math.cos(ring.dir) * 400;
    game.plane.y = ring.y - 18;
    game.plane.heading = ring.dir + 0.02; // crabbing into the gust
    game.plane.roll = -0.30;
    game.plane.pitch = 0.05;
    game.plane.speed = 228;
    game.plane.throttle = 0.88;
    game.plane.vy = 4;
    game.score = 2860;
    game.combo = 3;
    game.starsCollected = 4;
    game.fuel = 58;
    game.boostCharge = 38;
    game.time = 97;
    game.gustDir = 1;
    game.gustKt = 14;
    game.gustWarn = 'GUST \u2192 14 kt';
    game.windLabel = 'WIND \u2192 14 kt';
    say('CRAB INTO THE GUST!', '#ffb27a');
    game.messageT = 2;
    updateTarget();
    return;
  }
  // loss: ditched in the lagoon with islands and rings behind
  loadCourse(0, 'loss');
  game.world.rings[0].passed = true;
  game.world.rings[1].passed = true;
  game.world.rings[2].passed = true;
  game.nextRing = 3;
  game.plane.x = 180;
  game.plane.z = -2100;
  game.plane.y = 26;
  game.plane.heading = 0.35;
  game.plane.speed = 0;
  game.plane.throttle = 0;
  game.score = 940;
  game.fuel = 12;
  game.time = 57;
  game.finishTime = 57;
  game.lossReason = 'You ditched in the lagoon short of the field. The gulls have opinions.';
  updateTarget();
}

const shotKind = new URLSearchParams(location.search).get('shot');
if (shotKind) stageShot(shotKind);
else loadCourse(0, 'title');

// Small handle for automated playtests; harmless in normal play.
window.__dawnwing = { game, startFlight, loadCourse, updateFlight, dropCargo };

requestAnimationFrame(frame);
