// Dawnwing Archipelago: game state, flight model, input and screen flow.
// Fly the ring route over a sunrise island chain, manage throttle, fuel and
// stall margin, then land on the home runway to complete the sortie.

import { COURSES, buildCourse, clamp, lerp, terrainHeight } from './courses.js';
import { drawWorld, project } from './world.js';
import { drawPlane, drawDitched, makeContrail, updateContrail, drawContrail } from './plane.js';
import { drawHud, drawTitle, drawWin, drawLoss } from './hud.js';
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
  landingGrade: '',
  lossReason: '',
  courseCards: [],
  shot: null,
  stallBeep: 0,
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
  game.bullseyes = 0;
  game.fuel = game.course.fuel;
  game.time = 0;
  game.finishTime = 0;
  game.message = '';
  game.messageT = 0;
  game.warning = '';
  game.paused = false;
  game.trail = makeContrail();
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
  p.boosting = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && game.fuel > 0;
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
  const gust = course.wind ? Math.sin(game.time * 0.7) * course.wind + Math.sin(game.time * 1.9) * course.wind * 0.4 : 0;
  game.windLabel = course.wind
    ? `WIND ${gust >= 0 ? '→' : '←'} ${Math.abs(Math.round(gust))} kt`
    : 'WIND CALM';

  const forward = p.speed / 2.3; // arcade-scaled km/h to m/s
  p.x += Math.sin(p.heading) * forward * dt + gust * dt * 0.55;
  p.z -= Math.cos(p.heading) * forward * dt;
  p.vy = Math.sin(p.pitch) * forward * 0.62 - (stalled ? 26 : 0) - Math.max(0, 96 - p.speed) * 0.1;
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

  checkRing();
  checkGround();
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
  const gained = Math.round(100 + centre * 250 + game.combo * 40);
  game.score += gained;
  if (centre > 0.72) {
    game.bullseyes++;
    say(`◎ BULLSEYE! +${gained}`, '#ffd23e');
    audio.ringChime(true);
  } else if (centre > 0.4) {
    say(`RING ${game.nextRing} CLEAN +${gained}`, '#a8ffc8');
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
  } else {
    drawPlane(ctx, game.plane, game.time);
  }
  if (game.screen === 'flying') drawHud(ctx, game);
  else if (game.screen === 'title') drawTitle(ctx, game);
  else if (game.screen === 'win') { drawHud(ctx, game); drawWin(ctx, game); }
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
    const ring = game.world.rings[2];
    game.world.rings[0].passed = true;
    game.world.rings[1].passed = true;
    game.nextRing = 2;
    game.plane.x = ring.x - Math.sin(ring.dir) * 560;
    game.plane.z = ring.z + Math.cos(ring.dir) * 560;
    game.plane.y = ring.y + 6;
    game.plane.heading = ring.dir;
    game.plane.roll = 0.18;
    game.plane.pitch = 0.06;
    game.plane.speed = 196;
    game.plane.throttle = 0.78;
    game.plane.vy = 7;
    game.score = 1240;
    game.combo = 2;
    game.fuel = 74;
    game.time = 38;
    say('RING 3 — STRAIGHT THROUGH!', '#ffe9a8');
    game.messageT = 2;
    updateTarget();
    return;
  }
  if (kind === 'win') {
    loadCourse(0, 'win');
    const runway = game.world.runway;
    game.world.rings.forEach(r => { r.passed = true; });
    game.nextRing = game.world.rings.length;
    game.plane.x = runway.x - Math.sin(runway.dir) * 980;
    game.plane.z = runway.z + Math.cos(runway.dir) * 980;
    game.plane.y = runway.y + 128;
    game.plane.heading = runway.dir;
    game.plane.roll = 0.05;
    game.plane.speed = 118;
    game.plane.throttle = 0.3;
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
window.__dawnwing = { game, startFlight, loadCourse, updateFlight };

requestAnimationFrame(frame);
