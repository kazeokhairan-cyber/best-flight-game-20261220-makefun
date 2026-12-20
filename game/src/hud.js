// Heads-up display and the three big screens (title, victory, loss).
// Everything is drawn oversized and high-contrast on purpose: the mission
// panel, compass, minimap, gauges and bars must stay readable when the
// whole frame is shrunk to a thumbnail.

import { clamp, formatClock, formatScore, angleDelta } from './rng.js';
import { COURSES } from './courses.js';
import { VIEW_W, VIEW_H } from './scene.js';

const INK = '#fff6da';
const PANEL = 'rgba(13,18,40,0.82)';
const PANEL_EDGE = 'rgba(255,214,150,0.45)';

function panel(ctx, x, y, w, h, r = 16) {
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function text(ctx, value, x, y, size, colour = INK, align = 'left', weight = 800) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(value, x, y);
}

export class HudPainter {
  constructor(renderer) {
    this.renderer = renderer;
  }

  paint(game) {
    const ctx = this.renderer.ctx;
    if (game.screen === 'title') {
      this.paintTitle(game);
      return;
    }
    if (game.screen === 'won' || game.screen === 'lost') {
      // End screens stand alone; the flight HUD would only shout over them.
      if (game.screen === 'won') this.paintVictory(game);
      else this.paintLoss(game);
      return;
    }
    this.paintMission(game);
    this.paintCompass(game);
    this.paintMinimap(game);
    if (game.cameraMode !== 'cockpit') this.paintGauges(game);
    this.paintBars(game);
    this.paintTargetArrow(game);
    this.paintBanner(game);
    this.paintPopups(game);
    if (game.paused) this.paintPaused(game);
    if (game.screen === 'won') this.paintVictory(game);
    if (game.screen === 'lost') this.paintLoss(game);
  }

  paintMission(game) {
    const ctx = this.renderer.ctx;
    panel(ctx, 18, 18, 318, 196);
    text(ctx, 'DAWNWING', 38, 56, 30, '#ffd9a0');
    text(ctx, formatClock(game.flightTime), 316, 56, 27, INK, 'right');
    const ringLabel = game.nextRing >= 8 ? 'LAND AT DAWNPOST!' : `RING ${game.nextRing + 1} / 8`;
    text(ctx, ringLabel, 38, 102, game.nextRing >= 8 ? 31 : 44, '#ffffff');
    text(ctx, `SCORE ${formatScore(game.score)}`, 38, 134, 23, '#7fd4ff');
    text(ctx, `★ ${game.starsCollected}/4`, 316, 134, 23, '#ffd94d', 'right');
    const combo = game.combo > 1 ? `COMBO ×${game.combo} · centre pass = BOOST` : 'COMBO ×2 · centre pass = BOOST';
    text(ctx, combo, 38, 160, 16.5, '#ffb37a');
    text(ctx, `▣ CARGO ${game.cargoLeft} · F DROP · ✓ ${game.delivered} IN`,
      38, 181, 16.5, '#8fe6a8');
    const race = game.racePlace === 1
      ? '🏁 RACE 1st · ACE BEHIND YOU'
      : '🏁 RACE 2nd · CATCH THE ACE!';
    text(ctx, race, 38, 206, 16.5, game.racePlace === 1 ? '#ffd94d' : '#ff9ecf');
  }

  paintCompass(game) {
    const ctx = this.renderer.ctx;
    const cx = VIEW_W / 2;
    const headingDeg = ((game.plane.heading * 180 / Math.PI) % 360 + 360) % 360;
    panel(ctx, cx - 215, 18, 430, 52, 14);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - 215, 18, 430, 52, 14);
    ctx.clip();
    const pxPerDeg = 3.1;
    for (let d = -80; d <= 80; d += 5) {
      const deg = Math.round((headingDeg + d) / 5) * 5;
      const x = cx + (deg - headingDeg) * pxPerDeg;
      if (x < cx - 210 || x > cx + 210) continue;
      const norm = ((deg % 360) + 360) % 360;
      const cardinal = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[norm];
      ctx.strokeStyle = cardinal ? '#ffd977' : 'rgba(220,230,255,0.65)';
      ctx.lineWidth = cardinal ? 3 : 1.6;
      ctx.beginPath();
      ctx.moveTo(x, 58);
      ctx.lineTo(x, cardinal ? 38 : 48);
      ctx.stroke();
      if (cardinal) text(ctx, cardinal, x, 34, 21, '#ffd977', 'center');
      else if (norm % 30 === 0) text(ctx, String(norm), x, 34, 15, '#cfd8f2', 'center', 700);
    }
    ctx.restore();
    ctx.fillStyle = '#ffb042';
    ctx.beginPath();
    ctx.moveTo(cx - 10, 72); ctx.lineTo(cx + 10, 72); ctx.lineTo(cx, 86);
    ctx.closePath(); ctx.fill();
    panel(ctx, cx - 52, 88, 104, 38, 12);
    text(ctx, `${String(Math.round(headingDeg)).padStart(3, '0')}°`, cx, 116, 26, '#ffffff', 'center');
  }

  paintMinimap(game) {
    const ctx = this.renderer.ctx;
    const x = VIEW_W - 218;
    const y = 18;
    const w = 200;
    const h = 196;
    panel(ctx, x, y, w, h);
    text(ctx, 'ARCHIPELAGO', x + w / 2, y + 24, 15, '#ffd9a0', 'center');
    const mapX = (wx) => x + 14 + ((wx + 1900) / 3800) * (w - 28);
    const mapY = (wz) => y + 34 + ((wz + 3600) / 4800) * (h - 46);
    ctx.fillStyle = 'rgba(38,92,140,0.9)';
    ctx.beginPath();
    ctx.roundRect(x + 8, y + 30, w - 16, h - 38, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(110,175,105,0.95)';
    for (const island of game.world.islands) {
      ctx.beginPath();
      ctx.ellipse(mapX(island.x), mapY(island.z),
        Math.max(2, island.radiusX / 5600 * (w - 28)),
        Math.max(1.6, island.radiusZ / 6800 * (h - 46)), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Runway tick at Dawnpost.
    ctx.strokeStyle = '#fff3d0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mapX(0), mapY(game.world.runway.z0));
    ctx.lineTo(mapX(0), mapY(game.world.runway.z1));
    ctx.stroke();
    for (const pad of game.world.pads) {
      ctx.fillStyle = pad.delivered ? '#62d68f' : '#ff6b5e';
      ctx.beginPath(); ctx.arc(mapX(pad.x), mapY(pad.z), 4, 0, Math.PI * 2); ctx.fill();
    }
    game.world.rings.forEach((ring, i) => {
      ctx.fillStyle = ring.passed ? '#62d68f' : i === game.nextRing ? '#ffb042' : 'rgba(220,235,255,0.8)';
      ctx.beginPath();
      ctx.arc(mapX(ring.x), mapY(ring.z), i === game.nextRing ? 6 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (i === game.nextRing) {
        ctx.strokeStyle = '#fff6da';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
    // The Ember Ace on the chart, magenta so the race is always visible.
    ctx.fillStyle = '#ff6ec7';
    ctx.strokeStyle = '#fff6da';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(mapX(game.rival.x), mapY(game.rival.z), 5.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // The Dawnwing as a little arrow.
    const px = mapX(game.plane.x);
    const py = mapY(game.plane.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(game.plane.heading);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#e2544a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  paintGauges(game) {
    const ctx = this.renderer.ctx;
    const p = game.plane;
    panel(ctx, 18, VIEW_H - 172, 392, 154);
    text(ctx, 'ATTITUDE', 214, VIEW_H - 146, 14, '#aebadd', 'center', 700);
    this.renderer.dial(96, VIEW_H - 92, 62, p.speed * 3.6, 0, 320, 'SPEED', 'km/h', '#7fd4ff');
    this.renderer.dial(332, VIEW_H - 92, 62, p.y, 0, 500, 'ALTITUDE', 'm', '#ffd977');
    // Artificial horizon between the dials.
    const cx = 214;
    const cy = VIEW_H - 92;
    const r = 56;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-p.roll);
    const pitchPx = clamp(p.pitch, -0.5, 0.5) * 90;
    ctx.fillStyle = '#5d9ec4';
    ctx.fillRect(-r - 20, -r - 20 + pitchPx, (r + 20) * 2, r + 20);
    ctx.fillStyle = '#8a6242';
    ctx.fillRect(-r - 20, pitchPx, (r + 20) * 2, r + 20);
    ctx.strokeStyle = '#fff6da';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-r, pitchPx); ctx.lineTo(r, pitchPx); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,226,180,0.8)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 9, cy); ctx.lineTo(cx, cy + 7);
    ctx.lineTo(cx + 9, cy); ctx.lineTo(cx + 30, cy);
    ctx.stroke();
    if (game.stalling) {
      const flash = Math.sin(game.time * 10) > 0;
      if (flash) text(ctx, '⚠ STALL', cx, cy - r - 12, 24, '#ff6b5e', 'center');
    } else if (game.thermalNow > 0) {
      text(ctx, '↑ LIFT', cx, cy - r - 12, 20, '#8fe6a8', 'center');
    }
  }

  paintBars(game) {
    const ctx = this.renderer.ctx;
    const x = VIEW_W - 452;
    // In the cockpit the bars climb above the instrument panel.
    const y = game.cameraMode === 'cockpit' ? VIEW_H - 330 : VIEW_H - 158;
    panel(ctx, x, y, 434, 140);
    const rows = [
      { label: 'THROTTLE', value: game.plane.throttle * 100, colour: '#8fe6a8' },
      { label: 'FUEL', value: game.fuel, colour: game.fuel < 22 ? '#ff6b5e' : '#ffd94d' },
      { label: 'BOOST · SHIFT', value: game.boost, colour: '#7fd4ff' },
    ];
    rows.forEach((row, i) => {
      const ry = y + 34 + i * 42;
      text(ctx, row.label, x + 24, ry, 17, '#e8ecfa');
      text(ctx, `${Math.round(row.value)}%`, x + 410, ry, 17, '#ffffff', 'right');
      ctx.fillStyle = 'rgba(90,105,150,0.45)';
      ctx.beginPath(); ctx.roundRect(x + 24, ry + 8, 386, 15, 8); ctx.fill();
      ctx.fillStyle = row.colour;
      const w = clamp(row.value, 0, 100) / 100 * 386;
      if (w > 4) {
        ctx.beginPath(); ctx.roundRect(x + 24, ry + 8, w, 15, 8); ctx.fill();
      }
    });
    if (game.muted) text(ctx, 'MUTED · M', x + 410, y + 16, 13, '#aebadd', 'right', 700);
  }

  // An edge arrow pointing at the active ring (or the runway) whenever it
  // is off-centre, so a new pilot never feels lost.
  paintTargetArrow(game) {
    if (game.screen !== 'flying') return;
    const ctx = this.renderer.ctx;
    const target = game.target;
    const bearing = Math.atan2(target.x - game.plane.x, -(target.z - game.plane.z));
    const delta = angleDelta(game.plane.heading, bearing);
    if (Math.abs(delta) < 0.24) return;
    const dist = Math.round(Math.hypot(target.x - game.plane.x, target.z - game.plane.z));
    const ax = VIEW_W / 2 + clamp(delta, -1.2, 1.2) * 330;
    const ay = 196;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(clamp(delta, -1.4, 1.4));
    ctx.fillStyle = '#ffb042';
    ctx.strokeStyle = 'rgba(60,35,10,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -26); ctx.lineTo(17, 14); ctx.lineTo(0, 5); ctx.lineTo(-17, 14);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    text(ctx, game.nextRing >= 8 ? `RUNWAY ${dist}m` : `RING ${game.nextRing + 1} · ${dist}m`,
      ax, ay + 44, 17, '#ffd9a0', 'center');
  }

  paintBanner(game) {
    const ctx = this.renderer.ctx;
    let message = null;
    let colour = '#ffd9a0';
    if (game.warning) {
      message = game.warning;
      colour = '#ff8a7a';
    } else if (game.banner && game.time < game.banner.until) {
      message = game.banner.text;
    } else if (game.screen === 'flying') {
      message = game.nextRing >= 8
        ? 'ALL RINGS CLEAR — LAND AT DAWNPOST!'
        : 'THREAD THE RING — DROP WITH F!';
    }
    if (!message) return;
    ctx.font = '800 30px "Trebuchet MS", sans-serif';
    const w = ctx.measureText(message).width + 56;
    panel(ctx, VIEW_W / 2 - w / 2, 222, w, 52, 16);
    text(ctx, message, VIEW_W / 2, 257, 30, colour, 'center');
  }

  paintPopups(game) {
    const ctx = this.renderer.ctx;
    for (const popup of game.popups) {
      const age = game.time - popup.born;
      const alpha = clamp(1.6 - age, 0, 1);
      ctx.globalAlpha = alpha;
      text(ctx, popup.text, popup.x, popup.y - age * 46, popup.size || 30, popup.colour, 'center');
      ctx.globalAlpha = 1;
    }
  }

  paintPaused(game) {
    const ctx = this.renderer.ctx;
    ctx.fillStyle = 'rgba(10,14,34,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(ctx, VIEW_W / 2 - 230, VIEW_H / 2 - 110, 460, 220);
    text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 34, 52, '#ffd9a0', 'center');
    text(ctx, 'P resume · R restart · T title · M mute', VIEW_W / 2, VIEW_H / 2 + 22, 21, INK, 'center', 700);
    text(ctx, 'W/S throttle · arrows pitch & bank · mouse steer', VIEW_W / 2, VIEW_H / 2 + 58, 18, '#aebadd', 'center', 700);
  }

  paintTitle(game) {
    const ctx = this.renderer.ctx;
    ctx.fillStyle = 'rgba(12,14,38,0.34)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    text(ctx, 'DAWNWING', VIEW_W / 2, 128, 92, '#fff3d0', 'center');
    text(ctx, 'A R C H I P E L A G O', VIEW_W / 2, 178, 40, '#ffb37a', 'center');
    text(ctx, 'Race the Ember Ace through eight glowing rings over a sunrise island chain,',
      VIEW_W / 2, 222, 22, INK, 'center', 700);
    text(ctx, 'drop supply crates, ride the thermals — then grease the landing at Dawnpost.',
      VIEW_W / 2, 252, 22, INK, 'center', 700);

    COURSES.forEach((course, i) => {
      const x = VIEW_W / 2 - 480 + i * 330;
      const y = 292;
      const selected = i === game.selectedCourse;
      panel(ctx, x, y, 300, 168, 18);
      if (selected) {
        ctx.strokeStyle = '#ffb042';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.roundRect(x, y, 300, 168, 18); ctx.stroke();
      }
      text(ctx, `${i + 1}`, x + 26, y + 46, 26, '#7fd4ff');
      text(ctx, course.name, x + 58, y + 46, 27, selected ? '#ffd977' : INK);
      ctx.font = '700 17px "Trebuchet MS", sans-serif';
      ctx.fillStyle = '#cfd8f2';
      ctx.textAlign = 'left';
      wrapText(ctx, course.tagline, x + 26, y + 82, 248, 23);
      text(ctx, `Rings ${course.ringRadius * 2}m · gusts ${'▮'.repeat(Math.round(course.gust * 2))}${'▯'.repeat(3 - Math.round(course.gust * 2))}`,
        x + 26, y + 140, 16, '#aebadd', 'left', 700);
    });

    panel(ctx, VIEW_W / 2 - 430, 496, 860, 132, 18);
    text(ctx, 'HOW TO FLY', VIEW_W / 2, 534, 22, '#ffd9a0', 'center');
    text(ctx, 'W / S throttle · ↑ ↓ pitch · ← → or A / D bank (banked flight turns) · mouse steers',
      VIEW_W / 2, 568, 20, INK, 'center', 700);
    text(ctx, 'Shift boost (charged by centre passes) · F or click drops a crate · C cockpit · P pause',
      VIEW_W / 2, 598, 20, INK, 'center', 700);
    const pulse = 0.72 + Math.sin(game.time * 3.4) * 0.28;
    ctx.globalAlpha = pulse;
    text(ctx, 'PRESS ENTER OR CLICK TO FLY', VIEW_W / 2, 694, 36, '#8fe6a8', 'center');
    ctx.globalAlpha = 1;
    text(ctx, 'Too slow and the wing stalls. Land slowly, gently, after the last ring.',
      VIEW_W / 2, 736, 18, '#aebadd', 'center', 700);
  }

  paintVictory(game) {
    const ctx = this.renderer.ctx;
    this.paintConfetti(game);
    panel(ctx, VIEW_W / 2 - 330, 84, 660, 592, 22);
    text(ctx, '✈ SORTIE COMPLETE!', VIEW_W / 2 - 46, 176, 46, '#8fe6a8', 'center');
    text(ctx, `${game.course.name} · landed at Dawnpost Field in ${formatClock(game.flightTime)}`,
      VIEW_W / 2, 216, 21, INK, 'center', 700);
    const rows = game.breakdown;
    rows.forEach((row, i) => {
      const y = 258 + i * 37;
      text(ctx, row.label, VIEW_W / 2 - 280, y, 23, '#cfd8f2', 'left', 700);
      text(ctx, String(Math.round(row.points)), VIEW_W / 2 + 280, y, 23, '#ffffff', 'right');
    });
    const totalY = 258 + rows.length * 37 + 18;
    ctx.strokeStyle = PANEL_EDGE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(VIEW_W / 2 - 280, totalY - 34);
    ctx.lineTo(VIEW_W / 2 + 280, totalY - 34);
    ctx.stroke();
    text(ctx, 'TOTAL SCORE', VIEW_W / 2 - 280, totalY + 12, 30, '#ffd977');
    text(ctx, formatScore(game.score), VIEW_W / 2 + 280, totalY + 12, 36, '#ffd977', 'right');
    // Landing grade rosette.
    ctx.fillStyle = '#ffb042';
    ctx.beginPath(); ctx.arc(VIEW_W / 2 + 248, 168, 46, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff6da';
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, game.landingGrade, VIEW_W / 2 + 248, 188, 54, '#fffaf0', 'center');
    text(ctx, 'LANDING', VIEW_W / 2 + 248, 232, 14, '#ffd9a0', 'center', 700);
    text(ctx, 'ENTER fly again · T title · 1/2/3 change course', VIEW_W / 2, 648, 21, '#aebadd', 'center', 700);
  }

  paintConfetti(game) {
    const ctx = this.renderer.ctx;
    for (const piece of game.confetti) {
      ctx.save();
      ctx.translate(piece.x, piece.y);
      ctx.rotate(piece.rotation);
      ctx.fillStyle = piece.colour;
      ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      ctx.restore();
    }
  }

  paintLoss(game) {
    const ctx = this.renderer.ctx;
    ctx.fillStyle = 'rgba(24,10,22,0.42)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(ctx, VIEW_W / 2 - 320, 190, 640, 380, 22);
    text(ctx, 'SORTIE LOST', VIEW_W / 2, 276, 56, '#ff8a7a', 'center');
    ctx.font = '700 23px "Trebuchet MS", sans-serif';
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    wrapText(ctx, game.lossReason, VIEW_W / 2, 330, 540, 32, true);
    text(ctx, `Rings ${game.nextRing}/8 · Score ${formatScore(game.score)} · ★ ${game.starsCollected} · ✓ ${game.delivered} delivered`,
      VIEW_W / 2, 436, 23, '#ffd9a0', 'center');
    text(ctx, 'The Dawnwing will be patched up by morning.', VIEW_W / 2, 478, 20, '#aebadd', 'center', 700);
    text(ctx, 'ENTER fly again · T title', VIEW_W / 2, 532, 24, '#8fe6a8', 'center');
  }
}

function wrapText(ctx, value, x, y, maxWidth, lineHeight, centred = false) {
  const words = value.split(' ');
  let line = '';
  let cursorY = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, centred ? x : x, cursorY);
      line = word;
      cursorY += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x, cursorY);
}
