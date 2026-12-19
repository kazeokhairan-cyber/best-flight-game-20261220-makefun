// Lit cockpit instruments and screen furniture: compass strip, airspeed and
// altimeter gauges, artificial horizon, throttle/fuel bars, minimap, target
// arrow, warnings, and the title / win / loss panels.

import { clamp } from './courses.js';

const FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.72) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = `rgba(13,22,42,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour = '#ffd9a0', align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

export function headingDeg(plane) {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}

function drawCompass(ctx, plane) {
  const w = 430, x = 640 - w / 2, y = 16, h = 46;
  panel(ctx, x, y, w, h, 0.66);
  const deg = headingDeg(plane);
  ctx.save();
  roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 10);
  ctx.clip();
  const pxPerDeg = 3.4;
  for (let d = -75; d <= 75; d += 5) {
    const heading = ((Math.round(deg / 5) * 5 + d) % 360 + 360) % 360;
    const sx = 640 + (d - (deg % 5)) * pxPerDeg;
    const major = heading % 30 === 0;
    ctx.strokeStyle = major ? '#ffe9bd' : 'rgba(200,225,255,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.moveTo(sx, y + h - 8);
    ctx.lineTo(sx, y + h - (major ? 22 : 15));
    ctx.stroke();
    if (major) {
      const names = { 0: 'N', 30: '30', 60: '60', 90: 'E', 120: '120', 150: '150', 180: 'S', 210: '210', 240: '240', 270: 'W', 300: '300', 330: '330' };
      label(ctx, names[heading], sx, y + 15, heading % 90 === 0 ? 19 : 14,
        heading === 0 ? '#ffb042' : '#eaf4ff');
    }
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(640, y + h + 2); ctx.lineTo(630, y + h - 10); ctx.lineTo(650, y + h - 10);
  ctx.closePath(); ctx.fillStyle = '#ffb042'; ctx.fill();
  label(ctx, `${String(Math.round(deg)).padStart(3, '0')}°`, 640, y + h + 22, 17, '#fff3da');
}

function gauge(ctx, cx, cy, r, title, valueText, frac, colour, ticks) {
  ctx.beginPath(); ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
  ctx.fillStyle = '#1b2745'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.65)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const face = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.15, cx, cy, r);
  face.addColorStop(0, '#2c3d63'); face.addColorStop(1, '#101a30');
  ctx.fillStyle = face; ctx.fill();
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (let i = 0; i <= ticks; i++) {
    const a = start + sweep * (i / ticks);
    const major = i % 2 === 0;
    ctx.strokeStyle = major ? '#ffe9bd' : 'rgba(200,225,255,0.6)';
    ctx.lineWidth = major ? 2.6 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(cx + Math.cos(a) * r * (major ? 0.94 : 0.89), cy + Math.sin(a) * r * (major ? 0.94 : 0.89));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, start, start + sweep * clamp(frac, 0, 1));
  ctx.strokeStyle = colour; ctx.lineWidth = 5; ctx.stroke();
  const na = start + sweep * clamp(frac, 0, 1);
  ctx.strokeStyle = '#fff3da'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.16, cy - Math.sin(na) * r * 0.16);
  ctx.lineTo(cx + Math.cos(na) * r * 0.74, cy + Math.sin(na) * r * 0.74);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffb042'; ctx.fill();
  label(ctx, valueText, cx, cy + r * 0.52, 19, '#ffffff');
  label(ctx, title, cx, cy + r * 0.82, 11.5, '#ffd9a0');
}

function artificialHorizon(ctx, plane, cx, cy, r) {
  ctx.beginPath(); ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
  ctx.fillStyle = '#1b2745'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.65)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * r * 1.15;
  ctx.fillStyle = '#4d94c4'; ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#8a5f3d'; ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(-r * 1.5, pitchPx); ctx.lineTo(r * 1.5, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2;
  for (const off of [-0.45, 0.45]) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, pitchPx + off * r);
    ctx.lineTo(r * 0.34, pitchPx + off * r);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol over the moving horizon.
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.2, cy + r * 0.16);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.2, cy + r * 0.16);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd23e'; ctx.fill();
  label(ctx, 'ATTITUDE', cx, cy - r - 17, 12.5, '#ffd9a0');
}

function bar(ctx, x, y, w, frac, colour, title, value) {
  label(ctx, title, x, y - 11, 12.5, '#ffd9a0', 'left');
  label(ctx, value, x + w, y - 11, 13, '#ffffff', 'right');
  roundRect(ctx, x, y, w, 13, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
  roundRect(ctx, x + 1.5, y + 1.5, Math.max(0, (w - 3) * clamp(frac, 0, 1)), 10, 5);
  ctx.fillStyle = colour; ctx.fill();
}

function drawMinimap(ctx, game) {
  const { world, plane } = game;
  const x = 1064, y = 16, w = 200, h = 196;
  panel(ctx, x, y, w, h, 0.66);
  label(ctx, 'ARCHIPELAGO', x + w / 2, y + 15, 12.5, '#ffd9a0');
  const mapX = (wx) => x + w / 2 + wx * 0.016;
  const mapY = (wz) => y + h - 18 + wz * 0.0115;
  ctx.save();
  roundRect(ctx, x + 6, y + 26, w - 12, h - 34, 9);
  ctx.clip();
  ctx.fillStyle = 'rgba(38,96,140,0.75)';
  ctx.fillRect(x, y, w, h);
  for (const isle of world.islands) {
    ctx.beginPath();
    ctx.ellipse(mapX(isle.x), mapY(isle.z), Math.max(2.4, isle.r * 0.016), Math.max(1.8, isle.r * 0.0115), 0, 0, Math.PI * 2);
    ctx.fillStyle = isle.home ? '#e8cf9a' : '#4d8f57';
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,240,200,0.75)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(mapX(0), mapY(0));
  for (const ring of world.rings) ctx.lineTo(mapX(ring.x), mapY(ring.z));
  ctx.lineTo(mapX(world.runway.x), mapY(world.runway.z));
  ctx.stroke();
  world.rings.forEach((ring, i) => {
    ctx.beginPath(); ctx.arc(mapX(ring.x), mapY(ring.z), i === game.nextRing ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = ring.passed ? '#6ee6a0' : i === game.nextRing ? '#ffb042' : '#8cdcff';
    ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.stroke();
  });
  // Runway flag and the aircraft arrow.
  label(ctx, '⚑', mapX(world.runway.x), mapY(world.runway.z), 17, '#ffe9a8');
  ctx.save();
  ctx.translate(mapX(plane.x), mapY(plane.z));
  ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fillStyle = '#ffdf6b'; ctx.fill();
  ctx.strokeStyle = '#7a4a16'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawTargetArrow(ctx, game) {
  const target = game.target;
  if (!target) return;
  const dx = target.x - game.plane.x, dz = target.z - game.plane.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, -dz);
  let rel = bearing - game.plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const onScreen = Math.abs(rel) < 0.62 && dist > 240;
  const ax = onScreen ? 640 + Math.tan(rel) * 640 : 640 + Math.sign(rel || 1) * 470;
  const ay = onScreen ? 252 : 330;
  ctx.save();
  ctx.translate(clamp(ax, 90, 1190), ay);
  ctx.rotate(onScreen ? 0 : Math.sign(rel || 1) * Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(0, 20); ctx.lineTo(-15, -8); ctx.lineTo(0, -1); ctx.lineTo(15, -8);
  ctx.closePath();
  ctx.fillStyle = game.nextRing >= game.world.rings.length ? '#6ee6a0' : '#ffb042';
  ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14;
  ctx.fill();
  ctx.restore();
  const name = game.nextRing >= game.world.rings.length ? 'RUNWAY' : `RING ${game.nextRing + 1}`;
  label(ctx, `${name} · ${dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'}`,
    clamp(ax, 110, 1170), ay + 38, 16, '#fff3da');
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// The full in-flight HUD. The bottom panel is the lit instrument cluster.
export function drawHud(ctx, game) {
  const { plane } = game;
  drawCompass(ctx, plane);
  drawMinimap(ctx, game);

  // Score block, top left.
  panel(ctx, 16, 16, 218, 104, 0.66);
  label(ctx, 'SCORE', 34, 36, 13, '#ffd9a0', 'left');
  label(ctx, String(game.score).padStart(5, '0'), 34, 66, 32, '#ffffff', 'left');
  label(ctx, `RINGS ${Math.min(game.nextRing, game.world.rings.length)}/${game.world.rings.length}`, 34, 96, 15, '#8cdcff', 'left');
  label(ctx, `★ ${game.starsCollected || 0}/${(game.world.stars || []).length}`, 128, 96, 15, '#ffd23e', 'left');
  label(ctx, formatTime(game.time), 216, 96, 16, '#fff3da', 'right');
  if (game.combo > 1) label(ctx, `COMBO ×${game.combo}`, 216, 40, 15, '#ffb042', 'right');

  if (game.screen === 'flying') drawTargetArrow(ctx, game);

  // Instrument cluster along the bottom edge, clear of the aircraft.
  panel(ctx, 18, 636, 360, 148, 0.78);
  gauge(ctx, 104, 712, 52, 'SPEED km/h', String(Math.round(plane.speed)), plane.speed / 300, '#5fd4ff', 10);
  artificialHorizon(ctx, plane, 222, 712, 48);
  gauge(ctx, 330, 712, 52, 'ALTITUDE m', String(Math.max(0, Math.round(plane.y - 26))), Math.max(0, plane.y - 26) / 800, '#ffb042', 8);

  panel(ctx, 902, 636, 360, 148, 0.78);
  bar(ctx, 926, 678, 312, plane.throttle, plane.boosting ? '#ff7a3c' : '#6ee6a0',
    plane.boosting ? 'THROTTLE · BOOST' : 'THROTTLE', `${Math.round(plane.throttle * 100)}%`);
  bar(ctx, 926, 722, 312, game.fuel / 100, game.fuel < 22 ? '#ff5a4e' : '#ffd23e',
    'FUEL', `${Math.max(0, Math.round(game.fuel))}%`);
  label(ctx, `VERT ${plane.vy >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(plane.vy))} m/s`, 926, 758, 14.5, '#cfe8ff', 'left');
  label(ctx, game.windLabel || 'WIND CALM', 1238, 758, 14.5, '#cfe8ff', 'right');

  if (game.screen !== 'flying') return;
  // Centre reticle the pilot aims through the rings with.
  ctx.strokeStyle = 'rgba(255,243,218,0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(640, 398, 17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(640, 372); ctx.lineTo(640, 386);
  ctx.moveTo(640, 410); ctx.lineTo(640, 424);
  ctx.moveTo(614, 398); ctx.lineTo(628, 398);
  ctx.moveTo(652, 398); ctx.lineTo(666, 398);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(640, 398, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ffb042'; ctx.fill();

  // Mechanic chips: thermal lift and gust state, always readable.
  const chips = [];
  if (game.inThermal) chips.push(['THERMAL ↑ +LIFT', '#8cdcff']);
  if (game.gustWarn) chips.push([game.gustWarn, '#ffb27a']);
  chips.forEach(([text, colour], i) => {
    const y = 128 + i * 38;
    panel(ctx, 640 - 118, y - 16, 236, 32, 0.78);
    label(ctx, text, 640, y + 1, 16.5, colour);
  });
  if (game.message && game.messageT > 0) {
    const a = clamp(game.messageT, 0, 1);
    ctx.globalAlpha = a;
    ctx.font = `800 25px ${FONT}`;
    const mw = ctx.measureText(game.message).width + 44;
    panel(ctx, 640 - mw / 2, 176, mw, 40, 0.72);
    label(ctx, game.message, 640, 197, 25, game.messageColour || '#ffe9a8');
    ctx.globalAlpha = 1;
  }
  if (game.warning) {
    const flash = Math.sin(game.time * 9) > -0.25;
    if (flash) {
      panel(ctx, 500, 238, 280, 44, 0.82);
      label(ctx, game.warning, 640, 261, 21, '#ff6b5e');
    }
  }
  if (game.paused) {
    panel(ctx, 490, 330, 300, 92, 0.85);
    label(ctx, 'PAUSED', 640, 362, 32, '#ffffff');
    label(ctx, 'P to resume · R to restart', 640, 398, 16, '#cfe8ff');
  }
}

function bigTitle(ctx, text, y, size = 74) {
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(20,16,50,0.65)'; ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 5;
  const g = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  g.addColorStop(0, '#fff6e2'); g.addColorStop(0.55, '#ffd9a0'); g.addColorStop(1, '#ff9d5c');
  ctx.fillStyle = g;
  ctx.fillText(text, 640, y);
  ctx.shadowOffsetY = 0;
}

export function drawTitle(ctx, game) {
  ctx.fillStyle = 'rgba(10,16,36,0.34)';
  ctx.fillRect(0, 0, 1280, 800);
  label(ctx, '✈  A SUNRISE RING-RUN OVER THE ISLANDS  ✈', 640, 74, 19, '#ffe9bd');
  bigTitle(ctx, 'DAWNWING', 138, 92);
  bigTitle(ctx, 'ARCHIPELAGO', 216, 64);
  label(ctx, 'Thread every glowing ring, mind the fuel, then grease the landing at Dawnpost Field.', 640, 272, 19, '#ffffff');

  game.courseCards = [];
  game.courses.forEach((course, i) => {
    const x = 128 + i * 356, y = 478, w = 328, h = 128;
    const selected = i === game.courseIndex;
    panel(ctx, x, y, w, h, selected ? 0.92 : 0.72);
    if (selected) {
      roundRect(ctx, x - 3, y - 3, w + 6, h + 6, 17);
      ctx.strokeStyle = '#ffb042'; ctx.lineWidth = 3.4; ctx.stroke();
    }
    label(ctx, course.name, x + w / 2, y + 30, 24, selected ? '#ffb042' : '#ffffff');
    ctx.font = `600 15.5px ${FONT}`;
    ctx.textAlign = 'center'; ctx.fillStyle = '#d7e8ff';
    wrapText(ctx, course.blurb, x + w / 2, y + 62, w - 36, 20);
    label(ctx, `${course.rings} rings · par ${formatTime(course.par)}`, x + w / 2, y + h - 20, 14.5, '#8cdcff');
    game.courseCards.push({ x, y, w, h, index: i });
  });

  panel(ctx, 268, 632, 744, 132, 0.8);
  label(ctx, 'HOW TO FLY', 640, 656, 16, '#ffb042');
  label(ctx, 'W / S throttle      ↑ ↓ pitch      ← → or A / D bank      SHIFT boost      SPACE brake', 640, 686, 16, '#ffffff');
  label(ctx, 'Mouse steers too — point where you want the nose.  M mute · P pause', 640, 714, 15.5, '#cfe8ff');
  const pulse = 0.72 + Math.sin(game.time * 3.4) * 0.28;
  ctx.globalAlpha = pulse;
  label(ctx, '▶  PRESS ENTER OR CLICK A COURSE TO TAKE OFF', 640, 744, 19, '#6ee6a0');
  ctx.globalAlpha = 1;
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, cx, yy);
      line = word; yy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, cx, yy);
}

export function drawWin(ctx, game) {
  // Confetti over the field while the plane sits on the runway.
  const cols = ['#ffd23e', '#6ee6a0', '#ff8c5a', '#8cdcff', '#ff6b9d'];
  for (let i = 0; i < 110; i++) {
    const x = (i * 173) % 1280, y = ((i * 97 + game.time * 46) % 620);
    ctx.save(); ctx.translate(x, y); ctx.rotate(i * 1.7 + game.time * 2);
    ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = 0.9;
    ctx.fillRect(-5, -2.5, 10, 5); ctx.restore();
  }
  ctx.globalAlpha = 1;
  panel(ctx, 52, 96, 540, 478, 0.88);
  label(ctx, '🛬  TOUCHDOWN AT DAWNPOST', 322, 168, 20, '#6ee6a0');
  ctx.save(); ctx.translate(-318, 0); bigTitle(ctx, 'SORTIE COMPLETE', 228, 46); ctx.restore();
  const stars = game.stars || 1;
  for (let i = 0; i < 3; i++) {
    label(ctx, '★', 262 + i * 60, 292, 52, i < stars ? '#ffd23e' : 'rgba(255,255,255,0.22)');
  }
  const rows = [
    ['Rings threaded', `${game.world.rings.length} / ${game.world.rings.length}`],
    ['Bullseyes', String(game.bullseyes)],
    ['Stars collected', `${game.starsCollected || 0} / ${(game.world.stars || []).length}`],
    ['Flight time', `${formatTime(game.finishTime)}  (par ${formatTime(game.course.par)})`],
    ['Fuel remaining', `${Math.max(0, Math.round(game.fuel))}%`],
    ['Landing', game.landingGrade || 'Smooth'],
    ['Final score', String(game.score)],
  ];
  rows.forEach(([k, v], i) => {
    label(ctx, k, 112, 340 + i * 29, 17.5, '#cfe8ff', 'left', 600);
    label(ctx, v, 532, 340 + i * 29, 17.5, '#ffffff', 'right');
  });
  label(ctx, 'ENTER fly again · 1–3 pick a course · T title', 322, 548, 16, '#ffb042');
}

export function drawLoss(ctx, game) {
  panel(ctx, 330, 118, 620, 442, 0.88);
  label(ctx, '🌊  THE DAWNWING IS DOWN', 640, 176, 21, '#ff9d8a');
  bigTitle(ctx, 'SORTIE LOST', 234, 56);
  ctx.font = `600 19px ${FONT}`;
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
  wrapText(ctx, game.lossReason || 'The sea claimed another sunrise patrol.', 640, 296, 520, 26);
  const rows = [
    ['Rings threaded', `${game.nextRing} / ${game.world.rings.length}`],
    ['Score', String(game.score)],
    ['Time aloft', formatTime(game.finishTime || game.time)],
  ];
  rows.forEach(([k, v], i) => {
    label(ctx, k, 450, 376 + i * 32, 17.5, '#cfe8ff', 'left', 600);
    label(ctx, v, 830, 376 + i * 32, 17.5, '#ffffff', 'right');
  });
  label(ctx, 'The pilot is fine and already asking for another plane.', 640, 492, 16, '#8cdcff');
  label(ctx, 'ENTER retry this course · T title', 640, 532, 18, '#ffb042');
}
