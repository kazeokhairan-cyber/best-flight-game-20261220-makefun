// The Dawnwing itself: a big vector-drawn propeller plane seen from the
// chase camera, banking and pitching with the controls, prop disc spinning,
// navigation lights blinking and a wingtip contrail when pulling hard.

import { clamp } from './courses.js';

export function makeContrail() { return []; }

export function updateContrail(trail, plane, dt) {
  const pulling = Math.abs(plane.roll) > 0.32 || plane.pitch > 0.3;
  if (pulling && plane.speed > 120) {
    trail.push({ x: plane.x, y: plane.y, z: plane.z, life: 1 });
    if (trail.length > 90) trail.shift();
  }
  for (const puff of trail) puff.life -= dt * 0.55;
  while (trail.length && trail[0].life <= 0) trail.shift();
}

export function drawContrail(ctx, cam, project, trail) {
  for (const puff of trail) {
    const p = project(cam, puff.x, puff.y, puff.z);
    if (!p) continue;
    const r = clamp((1.6 - puff.life) * 26 * p.s, 2, 30);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,246,235,${0.20 * puff.life})`;
    ctx.fill();
  }
}

// Draw the aircraft centred near (cx, cy); scale 1 spans about 560 px wingtip
// to wingtip so it fills the lower frame like a real chase view.
export function drawPlane(ctx, plane, time, cx = 640, cy = 565, scale = 1, yaw = 0.5) {
  const bank = plane.roll;
  const pitchSquash = 1 - plane.pitch * 0.22;
  ctx.save();
  ctx.translate(cx + bank * 46, cy + Math.sin(time * 2.1) * 3 - plane.pitch * 26);
  ctx.rotate(bank * 0.82);
  // 3/4 chase view: shear + asymmetric wings so the airframe reads in 3D,
  // nose swung toward the target instead of a flat top-down silhouette.
  ctx.transform(1, 0, yaw * 0.16, 1, 0, 0);
  ctx.scale(scale, scale * pitchSquash);
  const wingScale = (side) => 1 - side * yaw * 0.30;

  // Soft shadow blob far below is skipped in chase view; instead a warm
  // rim-light under the airframe sells the sunrise.
  ctx.save();
  ctx.globalAlpha = 0.30;
  ctx.fillStyle = '#ffbe78';
  ctx.beginPath(); ctx.ellipse(0, 66, 250, 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  const wing = (side) => {
    // Main wing: tapered, cream with a coral tip and a teal stripe.
    const tipX = side * 282 * wingScale(side), tipY = -34 - Math.abs(bank) * side * bank * 26 - side * yaw * 16;
    ctx.beginPath();
    ctx.moveTo(side * 26, 6);
    ctx.quadraticCurveTo(side * 150, -16, tipX, tipY);
    ctx.quadraticCurveTo(side * 292, tipY + 16, side * 268, tipY + 30);
    ctx.quadraticCurveTo(side * 140, 40, side * 30, 44);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -40, 0, 48);
    g.addColorStop(0, '#fff3dc'); g.addColorStop(0.55, '#f2d7ae'); g.addColorStop(1, '#d9ae7c');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(90,58,40,0.55)'; ctx.lineWidth = 2.4; ctx.stroke();
    // Coral tip cap.
    ctx.beginPath();
    ctx.moveTo(side * 226, tipY + 2);
    ctx.quadraticCurveTo(side * 262, tipY - 2, tipX, tipY);
    ctx.quadraticCurveTo(side * 292, tipY + 16, side * 268, tipY + 30);
    ctx.quadraticCurveTo(side * 244, tipY + 30, side * 224, tipY + 26);
    ctx.closePath();
    ctx.fillStyle = '#e4572e'; ctx.fill();
    // Teal cheat stripe and rib lines.
    ctx.strokeStyle = '#177e89'; ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(side * 44, 26);
    ctx.quadraticCurveTo(side * 150, 12, side * 224, tipY + 20);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,84,54,0.35)'; ctx.lineWidth = 1.6;
    for (let i = 1; i <= 4; i++) {
      const x = side * (60 + i * 42);
      ctx.beginPath();
      ctx.moveTo(x, 2 - i * 4);
      ctx.quadraticCurveTo(x + side * 6, 20, x, 38 - i * 2);
      ctx.stroke();
    }
    // Aileron, deflected against the bank.
    const defl = -bank * side * 15;
    ctx.beginPath();
    ctx.moveTo(side * 168, 30);
    ctx.lineTo(side * 258, tipY + 27);
    ctx.lineTo(side * 258, tipY + 27 + defl);
    ctx.lineTo(side * 168, 30 + defl);
    ctx.closePath();
    ctx.fillStyle = 'rgba(216,170,120,0.9)'; ctx.fill();
    ctx.strokeStyle = 'rgba(90,58,40,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
    // Roundel on each wing.
    ctx.beginPath(); ctx.arc(side * 150, 6, 21, 0, Math.PI * 2);
    ctx.fillStyle = '#177e89'; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 150, 6, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3dc'; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 150, 6, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#e4572e'; ctx.fill();
    // Navigation light: red left, green right, strobing white at the tip.
    const blink = Math.sin(time * 6) > 0.55;
    ctx.beginPath(); ctx.arc(tipX, tipY + 14, blink ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? '#ff4b4b' : '#3dff7a';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = blink ? 18 : 7;
    ctx.fill(); ctx.shadowBlur = 0;
  };
  wing(-1); wing(1);

  // Tailplane and fin, closest to the camera and therefore biggest.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 10, 108);
    ctx.quadraticCurveTo(side * 84, 96, side * 128, 84);
    ctx.quadraticCurveTo(side * 136, 100, side * 118, 112);
    ctx.quadraticCurveTo(side * 60, 128, side * 12, 126);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 82, 0, 130);
    g.addColorStop(0, '#f7e3c0'); g.addColorStop(1, '#d9ae7c');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(90,58,40,0.55)'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(side * 96, 90); ctx.lineTo(side * 128, 84);
    ctx.quadraticCurveTo(side * 136, 100, side * 118, 112);
    ctx.lineTo(side * 94, 114); ctx.closePath(); ctx.fill();
  }

  // Fuselage from nose (top of frame) to tail (bottom), seen from above-behind.
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.bezierCurveTo(34, -112, 46, -70, 44, -18);
  ctx.bezierCurveTo(42, 44, 30, 96, 15, 128);
  ctx.quadraticCurveTo(0, 140, -15, 128);
  ctx.bezierCurveTo(-30, 96, -42, 44, -44, -18);
  ctx.bezierCurveTo(-46, -70, -34, -112, 0, -118);
  ctx.closePath();
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, '#c98f5c');
  body.addColorStop(0.28, '#f7e3c0');
  body.addColorStop(0.52, '#fff6e2');
  body.addColorStop(0.78, '#eecfa2');
  body.addColorStop(1, '#bd8352');
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(90,58,40,0.6)'; ctx.lineWidth = 2.6; ctx.stroke();

  // Coral spine stripe running nose to tail.
  ctx.beginPath();
  ctx.moveTo(-9, -112);
  ctx.bezierCurveTo(-11, -40, -9, 60, -5, 126);
  ctx.lineTo(5, 126);
  ctx.bezierCurveTo(9, 60, 11, -40, 9, -112);
  ctx.quadraticCurveTo(0, -118, -9, -112);
  ctx.closePath();
  ctx.fillStyle = '#e4572e'; ctx.fill();

  // Engine cowling and exhaust stubs.
  ctx.beginPath(); ctx.ellipse(0, -104, 33, 26, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#8a5a3b'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -108, 27, 20, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#a9714a'; ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#5c4030';
    ctx.fillRect(side * 38 - 4, -78, 9, 22);
    if (plane.throttle > 0.75) {
      ctx.beginPath();
      ctx.ellipse(side * 40, -46, 5, 13 + Math.sin(time * 31 + side) * 4, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,170,80,0.75)'; ctx.fill();
    }
  }

  // Spinning propeller: translucent disc plus two blurred blades.
  const propR = 86;
  ctx.beginPath(); ctx.ellipse(0, -122, propR, propR * 0.30, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(240,240,245,0.13)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  const ang = time * (14 + plane.throttle * 46);
  for (let i = 0; i < 2; i++) {
    const a = ang + i * Math.PI;
    ctx.save();
    ctx.translate(0, -122);
    ctx.rotate(Math.sin(a) * 0.0);
    ctx.scale(1, 0.30);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(propR * 0.55, 0, propR * 0.5, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(60,44,34,0.55)'; ctx.fill();
    ctx.beginPath();
    ctx.ellipse(propR * 0.92, 0, 12, 10, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(228,87,46,0.8)'; ctx.fill();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, -122, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#e4572e'; ctx.fill();
  ctx.beginPath(); ctx.arc(-3, -126, 4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();

  // Canopy glass with a dawn reflection and the pilot's helmet inside.
  ctx.beginPath(); ctx.ellipse(0, -38, 27, 52, 0, 0, Math.PI * 2);
  const glass = ctx.createLinearGradient(-27, -90, 27, 14);
  glass.addColorStop(0, '#bfe6f2');
  glass.addColorStop(0.45, '#4d86a8');
  glass.addColorStop(1, '#274b66');
  ctx.fillStyle = glass; ctx.fill();
  ctx.strokeStyle = 'rgba(30,48,66,0.8)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -26, 13, 0, Math.PI * 2);
  ctx.fillStyle = '#f2c14e'; ctx.fill(); // helmet
  ctx.beginPath(); ctx.arc(0, -22, 13, Math.PI * 0.15, Math.PI * 0.85);
  ctx.strokeStyle = '#8a5a3b'; ctx.lineWidth = 4; ctx.stroke(); // strap
  ctx.beginPath();
  ctx.ellipse(-9, -58, 8, 26, 0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();
  ctx.strokeStyle = 'rgba(30,48,66,0.65)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-26, -38); ctx.lineTo(26, -38); ctx.stroke();

  // Vertical fin with the Dawnwing sun badge, rudder kicked by the bank.
  ctx.save();
  ctx.translate(0, 116);
  ctx.rotate(bank * 0.14);
  ctx.beginPath();
  ctx.moveTo(-6, 22);
  ctx.quadraticCurveTo(-8, -34, 0, -52);
  ctx.quadraticCurveTo(9, -34, 7, 22);
  ctx.quadraticCurveTo(0, 30, -6, 22);
  ctx.closePath();
  ctx.fillStyle = '#177e89'; ctx.fill();
  ctx.strokeStyle = 'rgba(20,60,70,0.7)'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -22, 9, 0, Math.PI * 2);
  ctx.fillStyle = '#ffc95e'; ctx.fill();
  ctx.strokeStyle = '#e4572e'; ctx.lineWidth = 2.4;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 11, -22 + Math.sin(a) * 11);
    ctx.lineTo(Math.cos(a) * 15, -22 + Math.sin(a) * 15);
    ctx.stroke();
  }
  ctx.restore();

  // Fixed landing gear with spats, visible under the wings.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#6b4a34'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(side * 52, 34); ctx.lineTo(side * 66, 74); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(side * 68, 86, 15, 21, side * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = '#e4572e'; ctx.fill();
    ctx.strokeStyle = 'rgba(90,40,26,0.7)'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(side * 68, 92, 9, 13, side * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = '#2c2c34'; ctx.fill();
  }
  ctx.restore();
}

// Splash rings and a tilted, ditched aircraft for the loss scene.
export function drawDitched(ctx, plane, time) {
  for (let i = 0; i < 6; i++) {
    const r = 150 + i * 118 + Math.sin(time * 1.6 - i) * 11;
    ctx.beginPath(); ctx.ellipse(640, 652, r, r * 0.24, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(235,250,255,${0.62 - i * 0.09})`;
    ctx.lineWidth = 7 - i * 0.9; ctx.stroke();
  }
  // Foam crown where the hull met the lagoon.
  for (let i = 0; i < 34; i++) {
    const a = i * 2.39, r = 90 + (i % 9) * 42;
    ctx.beginPath();
    ctx.ellipse(640 + Math.cos(a) * r, 652 + Math.sin(a) * r * 0.22, 16 + (i % 4) * 7, 5.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(240,252,255,0.55)'; ctx.fill();
  }
  const saved = { ...plane, roll: 0.42, pitch: -0.18, throttle: 0 };
  drawPlane(ctx, saved, time, 640, 600, 0.92);
  ctx.fillStyle = 'rgba(220,245,255,0.5)';
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4, r = 60 + (i % 7) * 34;
    ctx.beginPath();
    ctx.arc(640 + Math.cos(a) * r, 650 + Math.sin(a) * r * 0.2 - (i % 5) * 7, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}
