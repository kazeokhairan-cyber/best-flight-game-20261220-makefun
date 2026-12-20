// Chase-camera projection and the painted archipelago: dawn sky, sea,
// islands with beaches, palms and lighthouses, clouds, boats, the glowing
// target rings and the home runway. All vector-drawn on one canvas.

import { clamp, mulberry } from './courses.js';

export const VIEW = { w: 1280, h: 800, cx: 640, cy: 430, focal: 640 };

// Project a world point into screen space for the chase camera.
// Camera sits behind and above the aircraft, looking along its heading.
export function makeCamera(plane, shake = 0) {
  const horizon = VIEW.cy - plane.pitch * 340 + plane.vy * 0.12;
  return {
    x: plane.x - Math.sin(plane.heading) * 46,
    z: plane.z + Math.cos(plane.heading) * 46,
    y: plane.y + 17,
    heading: plane.heading,
    horizon: horizon + shake,
    roll: -plane.roll * 0.32,
  };
}

export function project(cam, x, y, z) {
  const dx = x - cam.x, dz = z - cam.z;
  const sin = Math.sin(cam.heading), cos = Math.cos(cam.heading);
  const fwd = dx * sin - dz * cos;
  if (fwd < 24) return null;
  const right = dx * cos + dz * sin;
  let sx = VIEW.cx + (right / fwd) * VIEW.focal;
  let sy = cam.horizon + ((cam.y - y) / fwd) * VIEW.focal;
  if (cam.roll) {
    const c = Math.cos(cam.roll), s = Math.sin(cam.roll);
    const ox = sx - VIEW.cx, oy = sy - VIEW.cy;
    sx = VIEW.cx + ox * c - oy * s;
    sy = VIEW.cy + ox * s + oy * c;
  }
  return { x: sx, y: sy, s: VIEW.focal / fwd, fwd };
}

function poly(ctx, pts, fill) {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawSkyAndSea(ctx, cam, course, plane, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, cam.horizon + 60);
  sky.addColorStop(0, course.sky[0]);
  sky.addColorStop(0.45, course.sky[1]);
  sky.addColorStop(0.78, course.sky[2]);
  sky.addColorStop(1, course.sky[3]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  // Fading stars up high, a low sun ahead-left and its halo.
  const rnd = mulberry(42);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 70; i++) {
    const sx = rnd() * VIEW.w, sy = rnd() * 190;
    ctx.globalAlpha = 0.25 + rnd() * 0.5;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  const sunAz = -0.55 - plane.heading;
  const sunX = VIEW.cx + Math.tan(clamp(sunAz, -1.2, 1.2)) * VIEW.focal;
  const sunY = cam.horizon - 74;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 330);
  halo.addColorStop(0, 'rgba(255,226,170,0.95)');
  halo.addColorStop(0.25, 'rgba(255,190,130,0.45)');
  halo.addColorStop(1, 'rgba(255,170,120,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.beginPath(); ctx.arc(sunX, sunY, 40, 0, Math.PI * 2);
  ctx.fillStyle = course.sun; ctx.fill();
  ctx.beginPath(); ctx.arc(sunX, sunY, 40, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 3; ctx.stroke();

  // Distant island ridges on the horizon, parallaxing with heading so the
  // world feels kilometres deep instead of ending at the sea line.
  for (const [par, amp, col] of [[0.35, 46, 'rgba(74,64,110,0.55)'], [0.6, 30, 'rgba(52,72,96,0.65)']]) {
    ctx.beginPath();
    ctx.moveTo(-40, cam.horizon + 4);
    for (let sx = -40; sx <= VIEW.w + 40; sx += 40) {
      const a = plane.heading * par + sx * 0.0016;
      const hgt = amp * (0.35 + 0.65 * Math.abs(Math.sin(a * 3.1) * Math.sin(a * 7.3 + 1.7)));
      ctx.lineTo(sx, cam.horizon + 4 - hgt + Math.tan(cam.roll) * (sx - VIEW.cx));
    }
    ctx.lineTo(VIEW.w + 40, cam.horizon + 6);
    ctx.closePath(); ctx.fillStyle = col; ctx.fill();
  }

  // Sea below the horizon with a glitter path under the sun.
  const sea = ctx.createLinearGradient(0, cam.horizon, 0, VIEW.h);
  sea.addColorStop(0, course.sea[0]);
  sea.addColorStop(1, course.sea[1]);
  ctx.fillStyle = sea;
  ctx.beginPath();
  ctx.moveTo(-80, cam.horizon + Math.tan(cam.roll) * -720);
  ctx.lineTo(VIEW.w + 80, cam.horizon + Math.tan(cam.roll) * 720);
  ctx.lineTo(VIEW.w + 80, VIEW.h + 40);
  ctx.lineTo(-80, VIEW.h + 40);
  ctx.closePath(); ctx.fill();

  const glitter = ctx.createLinearGradient(sunX - 150, 0, sunX + 150, 0);
  glitter.addColorStop(0, 'rgba(255,205,140,0)');
  glitter.addColorStop(0.5, 'rgba(255,205,140,0.34)');
  glitter.addColorStop(1, 'rgba(255,205,140,0)');
  ctx.fillStyle = glitter;
  ctx.beginPath();
  ctx.moveTo(sunX - 26, cam.horizon);
  ctx.lineTo(sunX + 26, cam.horizon);
  ctx.lineTo(sunX + 210, VIEW.h);
  ctx.lineTo(sunX - 210, VIEW.h);
  ctx.closePath(); ctx.fill();

  // Wave sparkle on a world grid so the sea visibly streams past.
  ctx.strokeStyle = 'rgba(210,240,255,0.5)';
  ctx.lineCap = 'round';
  const step = 260;
  const gx = Math.floor(plane.x / step) * step, gz = Math.floor(plane.z / step) * step;
  for (let i = -9; i <= 9; i++) for (let j = -16; j <= 3; j++) {
    const wx = gx + i * step + ((i * 37 + j * 91) % 90);
    const wz = gz + j * step + ((i * 53 - j * 29) % 90);
    const p = project(cam, wx, 0, wz);
    if (!p || p.x < -40 || p.x > VIEW.w + 40 || p.y > VIEW.h + 10) continue;
    const len = clamp(46 * p.s, 3, 42);
    ctx.globalAlpha = clamp(1.15 - p.fwd / 4200, 0.06, 0.75);
    ctx.lineWidth = clamp(2.6 * p.s, 1, 3.4);
    ctx.beginPath();
    ctx.moveTo(p.x - len / 2, p.y);
    ctx.quadraticCurveTo(p.x, p.y - len * 0.14, p.x + len / 2, p.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  void time;
}

function islandOutline(cam, isle, scale, lift) {
  const pts = [];
  const rnd = mulberry(isle.seed);
  const wobble = [];
  for (let i = 0; i < 20; i++) wobble.push(0.82 + rnd() * 0.3);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const r = isle.r * scale * wobble[i];
    const p = project(cam, isle.x + Math.cos(a) * r, lift, isle.z + Math.sin(a) * r);
    if (!p) return null;
    pts.push(p);
  }
  return pts;
}

function drawIsland(ctx, cam, isle, course) {
  const centre = project(cam, isle.x, 0, isle.z);
  if (!centre) return;
  const foam = islandOutline(cam, isle, 1.09, 0);
  if (foam) {
    ctx.beginPath();
    foam.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
    ctx.strokeStyle = 'rgba(235,250,255,0.55)';
    ctx.lineWidth = clamp(9 * centre.s, 1, 7);
    ctx.stroke();
  }
  // Turquoise shallows and a soft cast shadow give the island volume.
  const shallow = islandOutline(cam, isle, 1.24, 0);
  if (shallow) poly(ctx, shallow, 'rgba(64,196,196,0.30)');
  const shadow = islandOutline(cam, isle, 1.02, 0);
  if (shadow) poly(ctx, shadow.map(q => ({ x: q.x + 26 * centre.s + 4, y: q.y + 10 * centre.s + 2 })),
    'rgba(8,30,54,0.35)');
  const sand = islandOutline(cam, isle, 1.0, 2);
  if (sand) {
    // Cliff skirt: the beach outline extruded down to the waterline.
    const drop = clamp(26 * centre.s, 1.5, 22);
    for (let i = 0; i < sand.length; i++) {
      const a = sand[i], b = sand[(i + 1) % sand.length];
      poly(ctx, [a, b, { x: b.x, y: b.y + drop }, { x: a.x, y: a.y + drop }],
        i % 2 ? '#9a7a52' : '#84663f');
    }
    poly(ctx, sand, '#e8cf9a');
  }
  const grass = islandOutline(cam, isle, 0.86, 7);
  if (grass) poly(ctx, grass, isle.hue > 0.5 ? '#55a05e' : '#448550');
  const terrace = islandOutline(cam, isle, 0.72, 12);
  if (terrace) poly(ctx, terrace, '#3d7a4b');
  const scrub = islandOutline(cam, isle, 0.56, 18);
  if (scrub) poly(ctx, scrub, '#2f633e');
  const crown = islandOutline(cam, isle, 0.38, 26);
  if (crown) poly(ctx, crown, '#28573a');
  // Tree canopy clusters and a tiny lit village on the bigger isles.
  if (centre.fwd < 5200) {
    const trnd = mulberry(isle.seed + 31);
    for (let i = 0; i < 26; i++) {
      const a = trnd() * Math.PI * 2, rr = isle.r * (0.3 + trnd() * 0.5);
      const tp = project(cam, isle.x + Math.cos(a) * rr, 16 + trnd() * 22, isle.z + Math.sin(a) * rr);
      if (!tp) continue;
      const tr = clamp(30 * tp.s, 1.2, 17);
      ctx.beginPath(); ctx.arc(tp.x, tp.y, tr, 0, Math.PI * 2);
      ctx.fillStyle = trnd() > 0.5 ? 'rgba(24,74,42,0.85)' : 'rgba(38,102,56,0.85)'; ctx.fill();
      ctx.beginPath(); ctx.arc(tp.x - tr * 0.3, tp.y - tr * 0.35, tr * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(120,200,120,0.35)'; ctx.fill();
    }
    if (isle.r > 560 && centre.fwd < 4200) {
      const vrnd = mulberry(isle.seed + 77);
      for (let i = 0; i < 7; i++) {
        const a = vrnd() * Math.PI * 2, rr = isle.r * (0.42 + vrnd() * 0.3);
        const hp = project(cam, isle.x + Math.cos(a) * rr, 14, isle.z + Math.sin(a) * rr);
        if (!hp) continue;
        const hw = clamp(44 * hp.s, 2, 26), hh = hw * 0.62;
        ctx.fillStyle = '#f2e6ce'; ctx.fillRect(hp.x - hw / 2, hp.y - hh, hw, hh);
        ctx.beginPath();
        ctx.moveTo(hp.x - hw * 0.62, hp.y - hh); ctx.lineTo(hp.x, hp.y - hh * 1.55);
        ctx.lineTo(hp.x + hw * 0.62, hp.y - hh); ctx.closePath();
        ctx.fillStyle = '#b4502e'; ctx.fill();
        ctx.fillStyle = 'rgba(255,214,120,0.95)';
        ctx.fillRect(hp.x - hw * 0.12, hp.y - hh * 0.62, hw * 0.24, hh * 0.34);
      }
    }
  }

  // Mountain cone with a sunlit and a shaded face, snow cap on the tall ones.
  if (isle.peak > 55) {
    const peak = project(cam, isle.x, isle.peak, isle.z);
    const left = project(cam, isle.x - isle.r * 0.52, 6, isle.z + isle.r * 0.1);
    const right = project(cam, isle.x + isle.r * 0.52, 6, isle.z + isle.r * 0.1);
    const mid = project(cam, isle.x + isle.r * 0.05, 4, isle.z + isle.r * 0.34);
    if (peak && left && right && mid) {
      poly(ctx, [left, peak, mid], '#5d7a5e');
      poly(ctx, [peak, right, mid], '#47624e');
      if (isle.peak > 210) {
        const capL = { x: peak.x + (left.x - peak.x) * 0.24, y: peak.y + (left.y - peak.y) * 0.24 };
        const capR = { x: peak.x + (right.x - peak.x) * 0.24, y: peak.y + (right.y - peak.y) * 0.24 };
        poly(ctx, [capL, peak, capR], '#f4f7fb');
      }
    }
  }

  // Palms: little trunk-and-frond marks, only when near enough to read.
  if (centre.fwd < 4200) {
    const rnd = mulberry(isle.seed + 9);
    for (let i = 0; i < isle.palms; i++) {
      const a = rnd() * Math.PI * 2, rr = isle.r * (0.35 + rnd() * 0.5);
      const base = project(cam, isle.x + Math.cos(a) * rr, 10, isle.z + Math.sin(a) * rr);
      if (!base) continue;
      const h = clamp(34 * base.s, 2, 30);
      ctx.strokeStyle = '#2c5a38';
      ctx.lineWidth = clamp(2.4 * base.s, 0.7, 2.6);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.quadraticCurveTo(base.x + h * 0.18, base.y - h * 0.6, base.x + h * 0.3, base.y - h);
      ctx.stroke();
      ctx.strokeStyle = '#3f9e57';
      for (let f = -2; f <= 2; f++) {
        ctx.beginPath();
        ctx.moveTo(base.x + h * 0.3, base.y - h);
        ctx.quadraticCurveTo(
          base.x + h * 0.3 + f * h * 0.34, base.y - h * 1.22,
          base.x + h * 0.3 + f * h * 0.52, base.y - h * 0.82);
        ctx.stroke();
      }
    }
  }

  if (isle.lighthouse && centre.fwd < 6500) {
    const bx = isle.x + isle.r * 0.55, bz = isle.z - isle.r * 0.2;
    const base = project(cam, bx, 8, bz);
    const top = project(cam, bx, 118, bz);
    if (base && top) {
      const w = clamp(15 * base.s, 2, 15);
      for (let band = 0; band < 4; band++) {
        const y0 = base.y + (top.y - base.y) * (band / 4);
        const y1 = base.y + (top.y - base.y) * ((band + 1) / 4);
        ctx.fillStyle = band % 2 ? '#e8e2d4' : '#c8452c';
        ctx.fillRect(base.x - w / 2, y1, w, y0 - y1 + 1);
      }
      ctx.fillStyle = '#2c3550';
      ctx.fillRect(base.x - w * 0.72, top.y - w * 0.5, w * 1.44, w * 0.55);
      const glow = ctx.createRadialGradient(base.x, top.y - w * 0.2, 1, base.x, top.y - w * 0.2, w * 4.2);
      glow.addColorStop(0, 'rgba(255,240,180,0.9)');
      glow.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(base.x, top.y - w * 0.2, w * 4.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  void course;
}

function drawCloud(ctx, cam, cloud, time) {
  const drift = Math.sin(time * 0.02 + cloud.seed) * 30;
  const base = project(cam, cloud.x + drift, cloud.y, cloud.z);
  if (!base) return;
  const rnd = mulberry(cloud.seed);
  for (let i = 0; i < cloud.puffs; i++) {
    const ox = (rnd() - 0.5) * cloud.s * 1.7 * base.s;
    const oy = (rnd() - 0.5) * cloud.s * 0.34 * base.s;
    const r = Math.min(cloud.s * (0.30 + rnd() * 0.24) * base.s, 42);
    if (r < 2) continue;
    const g = ctx.createRadialGradient(base.x + ox, base.y + oy - r * 0.35, r * 0.1, base.x + ox, base.y + oy, r);
    g.addColorStop(0, 'rgba(255,244,230,0.52)');
    g.addColorStop(0.65, 'rgba(248,214,205,0.34)');
    g.addColorStop(1, 'rgba(240,200,205,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(base.x + ox, base.y + oy, r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBoat(ctx, cam, boat, time) {
  const bob = Math.sin(time * 1.4 + boat.seed * 9) * 1.6;
  const p = project(cam, boat.x, 4 + bob, boat.z);
  if (!p || p.fwd > 5200) return;
  const s = clamp(58 * p.s, 2, 44);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.fillStyle = '#7a4a34';
  ctx.beginPath();
  ctx.moveTo(-s, 0); ctx.lineTo(s, 0); ctx.lineTo(s * 0.62, s * 0.34); ctx.lineTo(-s * 0.62, s * 0.34);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#4a3226'; ctx.lineWidth = Math.max(1, s * 0.07);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 1.5); ctx.stroke();
  ctx.fillStyle = 'rgba(255,250,238,0.95)';
  ctx.beginPath();
  ctx.moveTo(0, -s * 1.5); ctx.lineTo(s * 0.78, -s * 0.12); ctx.lineTo(0, -s * 0.12);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(232,120,90,0.9)';
  ctx.beginPath();
  ctx.moveTo(0, -s * 1.34); ctx.lineTo(-s * 0.55, -s * 0.12); ctx.lineTo(0, -s * 0.12);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function ringPoints(cam, ring, scale = 1) {
  const pts = [];
  const rx = Math.cos(ring.dir), rz = Math.sin(ring.dir);
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const off = Math.cos(a) * ring.r * scale;
    const p = project(cam, ring.x + rx * off, ring.y + Math.sin(a) * ring.r * scale, ring.z + rz * off);
    if (!p) return null;
    pts.push(p);
  }
  return pts;
}

function drawRing(ctx, cam, ring, kind, time, index) {
  const centre = project(cam, ring.x, ring.y, ring.z);
  if (!centre) return;
  if (kind === 'next') {
    // A light pillar so the target reads from kilometres out.
    const top = project(cam, ring.x, ring.y + 620, ring.z);
    const bottom = project(cam, ring.x, 0, ring.z);
    if (top && bottom) {
      const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
      grad.addColorStop(0, 'rgba(255,190,80,0)');
      grad.addColorStop(0.5, 'rgba(255,190,80,0.30)');
      grad.addColorStop(1, 'rgba(255,190,80,0.05)');
      ctx.fillStyle = grad;
      const w = clamp(60 * centre.s, 3, 60);
      ctx.fillRect(centre.x - w / 2, top.y, w, bottom.y - top.y);
    }
  }
  const pts = ringPoints(cam, ring);
  if (!pts) return;
  const pulse = kind === 'next' ? 1 + Math.sin(time * 4.2) * 0.035 : 1;
  ctx.save();
  if (kind === 'next') {
    // One huge, unmistakable target: dark halo, amber tube, white core.
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = centre.x + (p.x - centre.x) * pulse;
      const y = centre.y + (p.y - centre.y) * pulse;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(70,32,4,0.55)';
    ctx.lineWidth = clamp(34 * centre.s, 4, 38);
    ctx.stroke();
    ctx.shadowColor = 'rgba(255,176,66,0.98)'; ctx.shadowBlur = 34;
  }
  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = centre.x + (p.x - centre.x) * pulse;
    const y = centre.y + (p.y - centre.y) * pulse;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.strokeStyle = kind === 'next' ? '#ffb042' : kind === 'done' ? 'rgba(110,230,160,0.55)' : 'rgba(120,220,255,0.75)';
  ctx.lineWidth = clamp((kind === 'next' ? 24 : 9) * centre.s, 2, 28);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = clamp(5 * centre.s, 1, 6);
  ctx.stroke();
  ctx.fillStyle = kind === 'next' ? 'rgba(255,190,90,0.06)' : 'rgba(140,225,255,0.05)';
  ctx.fill();
  ctx.restore();

  // Four lit orbs on the next ring: depth cue without inner clutter.
  if (kind === 'next') {
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const ox = centre.x + Math.cos(a) * ring.r * centre.s * pulse;
      const oy = centre.y + Math.sin(a) * ring.r * centre.s * pulse;
      ctx.beginPath(); ctx.arc(ox, oy, clamp(11 * centre.s, 3, 13), 0, Math.PI * 2);
      ctx.fillStyle = '#fff3da'; ctx.fill();
      ctx.strokeStyle = '#ff9d2e'; ctx.lineWidth = 3; ctx.stroke();
    }
  }
  // Number badge at the top of the ring.
  const topY = centre.y - ring.r * centre.s * pulse;
  const badgeR = clamp(26 * centre.s, 8, 27);
  ctx.beginPath(); ctx.arc(centre.x, topY, badgeR, 0, Math.PI * 2);
  ctx.fillStyle = kind === 'next' ? '#ff9d2e' : 'rgba(24,42,72,0.85)';
  ctx.fill();
  ctx.strokeStyle = '#fff3da'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `800 ${Math.round(badgeR * 1.05)}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(index + 1), centre.x, topY + 1);
}

function drawRunway(ctx, cam, runway, active, time) {
  const fx = Math.sin(runway.dir), fz = -Math.cos(runway.dir);
  const rx = Math.cos(runway.dir), rz = Math.sin(runway.dir);
  const corner = (along, side) => project(
    cam,
    runway.x + fx * along + rx * side,
    runway.y,
    runway.z + fz * along + rz * side,
  );
  const nearL = corner(-runway.length / 2, -runway.width / 2);
  const nearR = corner(-runway.length / 2, runway.width / 2);
  const farR = corner(runway.length / 2, runway.width / 2);
  const farL = corner(runway.length / 2, -runway.width / 2);
  if (!nearL || !nearR || !farR || !farL) return;
  poly(ctx, [nearL, nearR, farR, farL], '#3c4356');
  ctx.beginPath();
  [nearL, nearR, farR, farL].forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
  ctx.strokeStyle = active ? '#ffd27a' : 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3; ctx.stroke();

  // Threshold piano keys, centreline dashes and edge lights.
  for (let i = -3; i <= 3; i++) {
    const a = corner(-runway.length / 2 + 26, i * runway.width / 8);
    const b = corner(-runway.length / 2 + 96, i * runway.width / 8);
    if (a && b) {
      ctx.strokeStyle = '#f5f2e8';
      ctx.lineWidth = clamp(7 * a.s, 1, 7);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  for (let d = -runway.length / 2 + 150; d < runway.length / 2 - 60; d += 110) {
    const a = corner(d, 0), b = corner(d + 56, 0);
    if (a && b) {
      ctx.strokeStyle = 'rgba(255,244,200,0.95)';
      ctx.lineWidth = clamp(6 * a.s, 1, 6);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  for (let d = -runway.length / 2; d <= runway.length / 2; d += 95) {
    for (const side of [-1, 1]) {
      const p = corner(d, side * (runway.width / 2 + 9));
      if (!p) continue;
      const blink = active && Math.sin(time * 5 + d * 0.05) > 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(5 * p.s, 1.4, 5), 0, Math.PI * 2);
      ctx.fillStyle = blink ? '#ffe9a8' : '#ffb042';
      ctx.fill();
    }
  }
  // Approach chevrons floating over the threshold when it is the goal.
  if (active) {
    const gate = project(cam, runway.x - fx * (runway.length / 2 + 260), runway.y + 120, runway.z - fz * (runway.length / 2 + 260));
    if (gate && gate.fwd > 520) {
      ctx.strokeStyle = 'rgba(140,255,190,0.95)';
      ctx.lineWidth = clamp(7 * gate.s, 2, 7);
      for (let i = 0; i < 3; i++) {
        const yy = gate.y + i * Math.min(34 * gate.s, 30);
        const ww = Math.min(90 * gate.s, 84);
        ctx.beginPath();
        ctx.moveTo(gate.x - ww, yy - ww * 0.42);
        ctx.lineTo(gate.x, yy + ww * 0.3);
        ctx.lineTo(gate.x + ww, yy - ww * 0.42);
        ctx.stroke();
      }
    }
  }
}

// A rising spiral column marks a thermal: fly through it for free lift.
function drawThermal(ctx, cam, th, time) {
  const base = project(cam, th.x, 0, th.z);
  if (!base) return;
  const w = clamp(th.r * base.s, 4, 190);
  ctx.save();
  ctx.strokeStyle = 'rgba(140,240,255,0.55)';
  ctx.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      const a = t * Math.PI * 5 + time * 2.6 + k * 2.1;
      const p = project(cam, th.x + Math.cos(a) * th.r * 0.45, t * 440, th.z + Math.sin(a) * th.r * 0.45);
      if (!p) continue;
      i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
    }
    ctx.globalAlpha = 0.20 + k * 0.10;
    ctx.lineWidth = clamp(5 * base.s, 1.4, 5);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  void w;
  ctx.restore();
}

// Golden collectible star with a pulsing halo.
function drawStar(ctx, cam, st, time) {
  const p = project(cam, st.x, st.y + Math.sin(time * 2.4 + st.x) * 7, st.z);
  if (!p) return;
  const r = clamp(30 * p.s, 5, 25) * (1 + Math.sin(time * 4 + st.z) * 0.1);
  ctx.save();
  const halo = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r * 2.1);
  halo.addColorStop(0, 'rgba(255,220,110,0.85)');
  halo.addColorStop(1, 'rgba(255,210,80,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5 + Math.sin(time * 1.8) * 0.14;
    const rr = i % 2 ? r * 0.46 : r;
    const x = p.x + Math.cos(a) * rr, y = p.y + Math.sin(a) * rr;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffd23e'; ctx.fill();
  ctx.strokeStyle = '#fff3da'; ctx.lineWidth = Math.max(1.4, r * 0.09); ctx.stroke();
  ctx.restore();
}

// Lantern-lit supply pad: concentric target rings flat on the clearing,
// a beacon pillar and a flag so it reads from the ring line.
function drawPad(ctx, cam, pad, time) {
  const centre = project(cam, pad.x, pad.y, pad.z);
  if (!centre) return;
  const top = project(cam, pad.x, pad.y + 420, pad.z);
  if (top && !pad.hit) {
    const grad = ctx.createLinearGradient(0, top.y, 0, centre.y);
    grad.addColorStop(0, 'rgba(110,255,190,0)');
    grad.addColorStop(1, 'rgba(110,255,190,0.34)');
    ctx.fillStyle = grad;
    const w = clamp(34 * centre.s, 2, 34);
    ctx.fillRect(centre.x - w / 2, top.y, w, centre.y - top.y);
  }
  for (const [scale, col] of [[1, pad.hit ? 'rgba(110,230,160,0.85)' : '#ff5a4e'],
      [0.66, '#fff3da'], [0.34, pad.hit ? '#6ee6a0' : '#ff5a4e']]) {
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const q = project(cam, pad.x + Math.cos(a) * pad.r * scale, pad.y + 2, pad.z + Math.sin(a) * pad.r * scale);
      if (!q) return;
      pts.push(q);
    }
    poly(ctx, pts, col);
  }
  const flagTop = project(cam, pad.x, pad.y + 120, pad.z);
  if (flagTop) {
    ctx.strokeStyle = '#fff3da'; ctx.lineWidth = clamp(4 * centre.s, 1, 4);
    ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(flagTop.x, flagTop.y); ctx.stroke();
    const fw = clamp(64 * centre.s, 4, 58);
    ctx.beginPath();
    ctx.moveTo(flagTop.x, flagTop.y);
    ctx.lineTo(flagTop.x + fw, flagTop.y + fw * 0.22 + Math.sin(time * 6) * 3);
    ctx.lineTo(flagTop.x, flagTop.y + fw * 0.46);
    ctx.closePath(); ctx.fillStyle = pad.hit ? '#6ee6a0' : '#ff5a4e'; ctx.fill();
    if (centre.fwd < 2600) {
      ctx.font = `800 ${Math.round(clamp(30 * centre.s, 10, 28))}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(pad.hit ? '✓ DELIVERED' : '⬇ DROP F', centre.x, flagTop.y - clamp(34 * centre.s, 12, 32));
    }
  }
}

// A parachute supply crate mid-drop, with its shadow racing below it.
function drawCrate(ctx, cam, crate, time) {
  const p = project(cam, crate.x, crate.y, crate.z);
  if (!p) return;
  const sh = project(cam, crate.x + 30, 2, crate.z + 18);
  if (sh) {
    ctx.beginPath();
    ctx.ellipse(sh.x, sh.y, clamp(46 * sh.s, 3, 40), clamp(16 * sh.s, 1.5, 14), 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8,30,54,0.4)'; ctx.fill();
  }
  const s = clamp(72 * p.s, 4, 64);
  const sway = Math.sin(time * 2.2 + crate.seed) * s * 0.16;
  ctx.save(); ctx.translate(p.x + sway, p.y);
  // Canopy: striped half-dome.
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.62);
    ctx.arc(0, -s * 0.62, s * 0.95, Math.PI + i * Math.PI / 5, Math.PI + (i + 1) * Math.PI / 5);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? '#fff3da' : '#ff5a4e'; ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,243,218,0.9)'; ctx.lineWidth = Math.max(1, s * 0.035);
  for (const fx of [-0.9, -0.45, 0, 0.45, 0.9]) {
    ctx.beginPath(); ctx.moveTo(fx * s * 0.95, -s * 0.62); ctx.lineTo(0, s * 0.28); ctx.stroke();
  }
  // Crate with a lit lantern on top.
  ctx.fillStyle = '#8a5a34'; ctx.fillRect(-s * 0.34, s * 0.28, s * 0.68, s * 0.56);
  ctx.strokeStyle = '#5d3c20'; ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.strokeRect(-s * 0.34, s * 0.28, s * 0.68, s * 0.56);
  ctx.beginPath();
  ctx.moveTo(-s * 0.34, s * 0.28); ctx.lineTo(s * 0.34, s * 0.84);
  ctx.moveTo(s * 0.34, s * 0.28); ctx.lineTo(-s * 0.34, s * 0.84); ctx.stroke();
  const glow = ctx.createRadialGradient(0, s * 0.2, 1, 0, s * 0.2, s * 0.9);
  glow.addColorStop(0, 'rgba(255,226,150,0.95)'); glow.addColorStop(1, 'rgba(255,210,110,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, s * 0.2, s * 0.9, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Draw everything except the aircraft and HUD, far to near.
export function drawWorld(ctx, game) {
  const { course, world, plane, time } = game;
  const cam = makeCamera(plane, game.shake || 0);
  game.cam = cam;
  drawSkyAndSea(ctx, cam, course, plane, time);

  const drawables = [];
  for (const isle of world.islands) {
    const p = project(cam, isle.x, 0, isle.z);
    if (p && p.fwd < 11000) drawables.push({ fwd: p.fwd, draw: () => drawIsland(ctx, cam, isle, course) });
  }
  for (const boat of world.boats) {
    const p = project(cam, boat.x, 0, boat.z);
    if (p && p.fwd < 6000) drawables.push({ fwd: p.fwd, draw: () => drawBoat(ctx, cam, boat, time) });
  }
  const rw = project(cam, world.runway.x, world.runway.y, world.runway.z);
  if (rw && rw.fwd < 11000) {
    drawables.push({ fwd: rw.fwd - 30, draw: () => drawRunway(ctx, cam, world.runway, game.nextRing >= world.rings.length, time) });
  }
  world.rings.forEach((ring, i) => {
    const p = project(cam, ring.x, ring.y, ring.z);
    if (!p || p.fwd > 9000) return;
    const kind = ring.passed ? 'done' : i === game.nextRing ? 'next' : 'later';
    if (kind === 'done' && p.fwd > 2400) return;
    if (kind === 'later' && i > game.nextRing + 1) return;
    drawables.push({ fwd: p.fwd, draw: () => drawRing(ctx, cam, ring, kind, time, i) });
  });
  for (const th of world.thermals || []) {
    const p = project(cam, th.x, 0, th.z);
    if (p && p.fwd < 5200) drawables.push({ fwd: p.fwd, draw: () => drawThermal(ctx, cam, th, time) });
  }
  for (const st of world.stars || []) {
    if (st.taken) continue;
    const p = project(cam, st.x, st.y, st.z);
    if (p && p.fwd < 7000 && p.fwd > 300) drawables.push({ fwd: p.fwd, draw: () => drawStar(ctx, cam, st, time) });
  }
  for (const pad of world.pads || []) {
    const p = project(cam, pad.x, pad.y, pad.z);
    if (p && p.fwd < 9000) drawables.push({ fwd: p.fwd - 10, draw: () => drawPad(ctx, cam, pad, time) });
  }
  for (const crate of game.crates || []) {
    const p = project(cam, crate.x, crate.y, crate.z);
    if (p) drawables.push({ fwd: p.fwd - 60, draw: () => drawCrate(ctx, cam, crate, time) });
  }
  drawables.sort((a, b) => b.fwd - a.fwd);
  for (const d of drawables) d.draw();

  // The aircraft's own shadow skating over sea and shore: pure altitude cue.
  const shP = project(cam, plane.x + 42, 3, plane.z + 26);
  if (shP && plane.y > 40) {
    const a = clamp(0.5 - plane.y / 1600, 0.08, 0.42);
    ctx.save(); ctx.translate(shP.x, shP.y); ctx.rotate(-plane.heading * 0.4 + cam.roll);
    ctx.beginPath();
    ctx.ellipse(0, 0, clamp(150 * shP.s, 8, 120), clamp(38 * shP.s, 3, 30), 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(8,28,52,${a})`; ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 0, clamp(46 * shP.s, 3, 38), clamp(95 * shP.s, 5, 76), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Clouds last so the aircraft can punch through their edges visually.
  const clouds = world.clouds
    .map(c => ({ c, p: project(cam, c.x, c.y, c.z) }))
    .filter(o => o.p && o.p.fwd < 9000 && o.p.fwd > 1500 && !(o.p.fwd < 3400 && Math.hypot(o.p.x - 640, o.p.y - 340) < 330))
    .sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { c } of clouds) drawCloud(ctx, cam, c, time);

  // A small flock of gulls wheeling near the coast.
  ctx.strokeStyle = 'rgba(40,48,72,0.8)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 3; i++) {
    const gx = plane.x + Math.sin(time * 0.24 + i * 1.7) * 420 + i * 60;
    const gz = plane.z - 900 - i * 130;
    const gy = plane.y + 90 + Math.sin(time * 0.9 + i) * 22;
    const p = project(cam, gx, gy, gz);
    if (!p) continue;
    const flap = Math.sin(time * 7 + i * 2) * 7 * p.s;
    const w = clamp(30 * p.s, 3, 26);
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y + flap);
    ctx.quadraticCurveTo(p.x - w * 0.4, p.y - w * 0.3, p.x, p.y);
    ctx.quadraticCurveTo(p.x + w * 0.4, p.y - w * 0.3, p.x + w, p.y + flap);
    ctx.stroke();
  }
  // Gentle vignette to seat the frame.
  const vig = ctx.createRadialGradient(640, 400, 420, 640, 400, 880);
  vig.addColorStop(0, 'rgba(10,14,36,0)'); vig.addColorStop(1, 'rgba(10,14,36,0.30)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  return cam;
}
