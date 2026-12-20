// The painter: a hand-rolled perspective renderer on a 2D canvas.
// World space is metres-ish: x east, z south, y up, heading 0 = north.
// Everything is drawn far-to-near each frame: sky, parallax ridges, sea,
// terraced islands, rings and pads, then the aeroplane (or the cockpit
// frame around the pilot) and a soft vignette over the whole picture.

import { clamp, lerp, angleDelta } from './rng.js';
import { groundHeightAt } from './courses.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;

export class SceneRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = { x: 0, y: 200, z: 900, yaw: 0, pitch: 0 };
    this.focal = VIEW_H * 0.92;
  }

  // Place the camera for chase, cockpit or title-orbit framing. The chase
  // camera sits up and to the right of the tail so the Dawnwing rides big
  // in the lower-left of frame with the next ring clear ahead of it.
  placeCamera(game, dt) {
    const p = game.plane;
    const fwdX = Math.sin(p.heading);
    const fwdZ = -Math.cos(p.heading);
    const rightX = Math.cos(p.heading);
    const rightZ = Math.sin(p.heading);
    let target;
    if (game.cameraMode === 'cockpit' && game.screen === 'flying') {
      target = {
        x: p.x + fwdX * 7, y: p.y + 4.5, z: p.z + fwdZ * 7,
        yaw: p.heading, pitch: p.pitch * 0.82,
      };
    } else if (game.screen === 'title') {
      const a = game.time * 0.07;
      target = {
        x: p.x + Math.sin(a) * 150, y: p.y + 34, z: p.z + Math.cos(a) * 150,
        yaw: Math.atan2(p.x - (p.x + Math.sin(a) * 150), -((p.z) - (p.z + Math.cos(a) * 150))),
        pitch: -0.1,
      };
    } else {
      target = {
        x: p.x - fwdX * 96 + rightX * 33,
        y: p.y + 25,
        z: p.z - fwdZ * 96 + rightZ * 33,
        yaw: p.heading,
        pitch: p.pitch * 0.5 - 0.055,
      };
    }
    const snap = dt === 0 || game.cameraSnap;
    const k = snap ? 1 : 1 - Math.exp(-dt * 5.2);
    this.cam.x = lerp(this.cam.x, target.x, k);
    this.cam.y = lerp(this.cam.y, target.y, k);
    this.cam.z = lerp(this.cam.z, target.z, k);
    this.cam.yaw += angleDelta(this.cam.yaw, target.yaw) * (snap ? 1 : 1 - Math.exp(-dt * 6));
    this.cam.pitch = lerp(this.cam.pitch, target.pitch, k);
    game.cameraSnap = false;
  }

  project(x, y, z) {
    const dx = x - this.cam.x;
    const dy = y - this.cam.y;
    const dz = z - this.cam.z;
    const sinYaw = Math.sin(this.cam.yaw);
    const cosYaw = Math.cos(this.cam.yaw);
    const right = dx * cosYaw + dz * sinYaw;
    const depth = dx * sinYaw - dz * cosYaw;
    const sinPitch = Math.sin(this.cam.pitch);
    const cosPitch = Math.cos(this.cam.pitch);
    const up = dy * cosPitch - depth * sinPitch;
    const forward = dy * sinPitch + depth * cosPitch;
    if (forward < 4) return null;
    const scale = this.focal / forward;
    return {
      x: VIEW_W / 2 + right * scale,
      y: VIEW_H * 0.52 - up * scale,
      scale,
      depth: forward,
    };
  }

  render(game, dt) {
    const ctx = this.ctx;
    this.placeCamera(game, dt);
    this.paintSky(game);
    this.paintRidges(game);
    this.paintSea(game);
    this.paintClouds(game);

    // Islands far to near so nearer land overlaps the chain behind it.
    const islands = [...game.world.islands].sort((a, b) =>
      this.distanceTo(b) - this.distanceTo(a));
    for (const island of islands) this.paintIsland(game, island);
    this.paintRunway(game);
    for (const pad of game.world.pads) this.paintPad(game, pad);
    for (const thermal of game.world.thermals) this.paintThermal(game, thermal);

    const rings = [...game.world.rings].sort((a, b) =>
      this.distanceTo(b) - this.distanceTo(a));
    for (const ring of rings) this.paintRing(game, ring);
    this.paintBoats(game);
    this.paintLighthouse(game);
    for (const star of game.world.stars) if (!star.taken) this.paintStar(game, star);
    for (const crate of game.crates) this.paintCrate(game, crate);
    if (game.screen === 'flying') this.paintRival(game);
    this.paintBirds(game);

    if (game.cameraMode === 'cockpit' && game.screen === 'flying') {
      this.paintCockpit(game);
    } else {
      this.paintPlaneShadow(game);
      this.paintPlane(game);
    }
    this.paintGustStreaks(game);
    this.paintStorm(game);
    this.paintVignette(game);
  }

  distanceTo(point) {
    return Math.hypot(point.x - this.cam.x, point.z - this.cam.z);
  }

  paintSky(game) {
    const ctx = this.ctx;
    const course = game.course;
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.72);
    grad.addColorStop(0, course.sky[0]);
    grad.addColorStop(0.42, course.sky[1]);
    grad.addColorStop(0.74, course.sky[2]);
    grad.addColorStop(1, course.sky[3]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // The rising sun hangs in the east; it slides across the sky as the
    // pilot turns, which quietly teaches the compass.
    const sunDelta = angleDelta(this.cam.yaw, Math.PI / 2);
    const sunX = VIEW_W / 2 + Math.tan(clamp(sunDelta, -1.2, 1.2)) * this.focal;
    const sunY = VIEW_H * 0.52 - Math.tan(0.1 - this.cam.pitch) * this.focal;
    if (Math.abs(sunDelta) < 1.35) {
      const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 330);
      glow.addColorStop(0, 'rgba(255,236,190,0.95)');
      glow.addColorStop(0.18, 'rgba(255,190,120,0.55)');
      glow.addColorStop(1, 'rgba(255,160,110,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sunX - 340, sunY - 340, 680, 680);
      ctx.fillStyle = course.sun;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
      ctx.fill();
    }

    // Early stars still showing in the violet overhead.
    ctx.fillStyle = 'rgba(255,246,220,0.75)';
    for (let i = 0; i < 70; i++) {
      const sx = ((i * 173.3 - this.cam.yaw * 260) % VIEW_W + VIEW_W) % VIEW_W;
      const sy = (i * 97.7) % (VIEW_H * 0.34);
      const twinkle = 0.5 + 0.5 * Math.sin(game.time * 2 + i * 1.7);
      ctx.globalAlpha = 0.25 + twinkle * 0.55 * (1 - sy / (VIEW_H * 0.36));
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // Two silhouette ridge lines on the horizon, parallaxed by heading.
  paintRidges(game) {
    const ctx = this.ctx;
    const horizon = VIEW_H * 0.52 + Math.tan(this.cam.pitch) * this.focal;
    const layers = [
      { lift: 86, colour: 'rgba(74,52,110,0.55)', seed: 1.7, speed: 90 },
      { lift: 52, colour: 'rgba(52,44,92,0.75)', seed: 4.3, speed: 150 },
    ];
    for (const layer of layers) {
      ctx.fillStyle = layer.colour;
      ctx.beginPath();
      ctx.moveTo(0, horizon + 6);
      for (let x = 0; x <= VIEW_W; x += 32) {
        const t = (x + this.cam.yaw * layer.speed) / 210 + layer.seed;
        const ridge = Math.abs(Math.sin(t * 1.9)) * 0.65 + Math.abs(Math.sin(t * 4.7 + 1.3)) * 0.35;
        ctx.lineTo(x, horizon - ridge * layer.lift);
      }
      ctx.lineTo(VIEW_W, horizon + 6);
      ctx.closePath();
      ctx.fill();
    }
  }

  paintSea(game) {
    const ctx = this.ctx;
    const horizon = VIEW_H * 0.52 + Math.tan(this.cam.pitch) * this.focal;
    const grad = ctx.createLinearGradient(0, horizon, 0, VIEW_H);
    grad.addColorStop(0, game.course.sea[2]);
    grad.addColorStop(0.25, game.course.sea[1]);
    grad.addColorStop(1, game.course.sea[0]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, Math.max(0, horizon), VIEW_W, VIEW_H);

    // Sun glitter and wave flecks on a deterministic grid around the camera.
    const step = 150;
    const baseX = Math.round(this.cam.x / step) * step;
    const baseZ = Math.round(this.cam.z / step) * step;
    ctx.lineCap = 'round';
    for (let gx = -9; gx <= 9; gx++) {
      for (let gz = -9; gz <= 9; gz++) {
        const wx = baseX + gx * step + ((gx * 37 + gz * 91) % 70);
        const wz = baseZ + gz * step + ((gx * 53 + gz * 29) % 70);
        const p = this.project(wx, 0, wz);
        if (!p || p.x < -40 || p.x > VIEW_W + 40 || p.y < horizon) continue;
        const wobble = Math.sin(game.time * 1.6 + wx * 0.01 + wz * 0.013);
        const len = clamp(p.scale * 26, 3, 42);
        ctx.strokeStyle = wobble > 0.55
          ? 'rgba(255,214,160,0.5)' : 'rgba(210,240,250,0.28)';
        ctx.lineWidth = clamp(p.scale * 1.6, 1, 3.4);
        ctx.beginPath();
        ctx.moveTo(p.x - len / 2, p.y);
        ctx.lineTo(p.x + len / 2, p.y);
        ctx.stroke();
      }
    }
  }

  paintClouds(game) {
    const ctx = this.ctx;
    for (const cloud of game.world.clouds) {
      // Wrap the cloud field around the pilot so it never runs out.
      let cx = cloud.x;
      let cz = cloud.z;
      while (cx - this.cam.x > 2800) cx -= 5600;
      while (cx - this.cam.x < -2800) cx += 5600;
      while (cz - this.cam.z > 2800) cz -= 5600;
      while (cz - this.cam.z < -2800) cz += 5600;
      const p = this.project(cx, cloud.y, cz);
      if (!p || p.x < -320 || p.x > VIEW_W + 320) continue;
      const r = clamp(cloud.scale * p.scale, 6, 148);
      ctx.fillStyle = cloud.tint > 0.5
        ? 'rgba(255,226,214,0.66)' : 'rgba(255,244,230,0.74)';
      for (const [ox, oy, s] of [[0, 0, 1], [-0.62, 0.16, 0.68], [0.6, 0.14, 0.74], [0.1, -0.3, 0.62]]) {
        ctx.beginPath();
        ctx.ellipse(p.x + ox * r, p.y + oy * r * 0.5, r * s, r * s * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(232,150,160,0.35)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + r * 0.3, r * 0.92, r * 0.3, 0, 0, Math.PI);
      ctx.fill();
    }
  }

  ellipsePath(cx, cz, radiusX, radiusZ, height, segments = 30) {
    const ctx = this.ctx;
    let started = false;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const p = this.project(cx + Math.cos(a) * radiusX, height, cz + Math.sin(a) * radiusZ);
      if (!p) return false;
      if (!started) { ctx.beginPath(); ctx.moveTo(p.x, p.y); started = true; }
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    return true;
  }

  paintIsland(game, island) {
    const ctx = this.ctx;
    const dist = this.distanceTo(island);
    if (dist > 5200) return;
    const centre = this.project(island.x, 0, island.z);
    if (!centre && dist > 900) return;

    // Long dawn shadow thrown west across the water.
    ctx.fillStyle = 'rgba(18,38,80,0.30)';
    if (this.ellipsePath(island.x - island.radiusX * 0.34, island.z + 26,
      island.radiusX * 1.06, island.radiusZ * 0.96, -1)) ctx.fill();

    // Contour terraces: shallows, sand, then grass benches climbing to the
    // dome. Each bench is the island ellipse shrunk and lifted.
    const benches = [
      { s: 1.22, colour: 'rgba(94,205,196,0.55)', lift: -2 },
      { s: 1.08, colour: 'rgba(140,222,205,0.65)', lift: -1 },
      { s: 1.0, colour: '#ecd9a8', lift: 0 },
      { s: 0.88, colour: '#8fbf6d', lift: null },
      { s: 0.72, colour: '#6da95c', lift: null },
      { s: 0.54, colour: '#548f52', lift: null },
      { s: 0.36, colour: '#41784a', lift: null },
      { s: 0.2, colour: '#35663f', lift: null },
    ];
    for (const bench of benches) {
      const lift = bench.lift !== null
        ? bench.lift
        : island.peak * Math.pow(1 - bench.s * bench.s, 1.35);
      ctx.fillStyle = bench.colour;
      if (this.ellipsePath(island.x, island.z,
        island.radiusX * bench.s, island.radiusZ * bench.s, lift)) ctx.fill();
    }

    // A proper little mountain on the big islands, snow on the tallest.
    if (island.peak > 62) {
      const apex = this.project(island.x, island.peak + 26, island.z);
      const left = this.project(island.x - island.radiusX * 0.34, island.peak * 0.42, island.z + island.radiusZ * 0.1);
      const right = this.project(island.x + island.radiusX * 0.34, island.peak * 0.42, island.z + island.radiusZ * 0.1);
      if (apex && left && right) {
        ctx.fillStyle = '#4a7a58';
        ctx.beginPath();
        ctx.moveTo(left.x, left.y); ctx.lineTo(apex.x, apex.y); ctx.lineTo(right.x, right.y);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(30,70,50,0.45)';
        ctx.beginPath();
        ctx.moveTo(apex.x, apex.y); ctx.lineTo(right.x, right.y);
        ctx.lineTo((apex.x + right.x) / 2, (apex.y + right.y) / 2 + 6);
        ctx.closePath(); ctx.fill();
        if (island.peak > 92) {
          ctx.fillStyle = '#fff4e0';
          ctx.beginPath();
          ctx.moveTo(apex.x, apex.y);
          ctx.lineTo(apex.x - (apex.x - left.x) * 0.34, apex.y + (left.y - apex.y) * 0.34);
          ctx.lineTo(apex.x + (right.x - apex.x) * 0.34, apex.y + (right.y - apex.y) * 0.34);
          ctx.closePath(); ctx.fill();
        }
      }
    }

    if (dist < 2400) this.paintTrees(game, island);
    if (island.village && dist < 2200) this.paintVillage(game, island);
  }

  paintTrees(game, island) {
    const ctx = this.ctx;
    for (const tree of island.trees) {
      const ground = groundHeightAt(game.world, tree.x, tree.z);
      if (ground < 3) continue;
      const p = this.project(tree.x, ground, tree.z);
      if (!p || p.x < -30 || p.x > VIEW_W + 30 || p.y < 0 || p.y > VIEW_H + 30) continue;
      const h = clamp(tree.size * p.scale, 2, 34);
      ctx.strokeStyle = '#5d4630';
      ctx.lineWidth = Math.max(1, h * 0.12);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y - h * 0.45);
      ctx.stroke();
      ctx.fillStyle = tree.tint > 0.5 ? '#2f6b3e' : '#3d7d45';
      ctx.beginPath();
      ctx.arc(p.x, p.y - h * 0.72, h * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,190,130,0.35)';
      ctx.beginPath();
      ctx.arc(p.x + h * 0.16, p.y - h * 0.86, h * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  paintVillage(game, island) {
    const ctx = this.ctx;
    for (const house of island.houses) {
      const ground = groundHeightAt(game.world, house.x, house.z);
      if (ground < 2) continue;
      const p = this.project(house.x, ground, house.z);
      if (!p || p.x < -40 || p.x > VIEW_W + 40) continue;
      const w = clamp(house.w * p.scale, 3, 46);
      const h = w * 0.62;
      ctx.fillStyle = '#f3e3c2';
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.fillStyle = house.roof > 0.5 ? '#c6534a' : '#a84a52';
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - h);
      ctx.lineTo(p.x, p.y - h - w * 0.42);
      ctx.lineTo(p.x + w * 0.62, p.y - h);
      ctx.closePath();
      ctx.fill();
      // Windows still lit against the dawn.
      ctx.fillStyle = '#ffd977';
      ctx.fillRect(p.x - w * 0.28, p.y - h * 0.68, Math.max(1.5, w * 0.16), Math.max(1.5, h * 0.3));
      ctx.fillRect(p.x + w * 0.12, p.y - h * 0.68, Math.max(1.5, w * 0.16), Math.max(1.5, h * 0.3));
    }
  }

  paintRunway(game) {
    const ctx = this.ctx;
    const rw = game.world.runway;
    const half = 34;
    const corners = [
      this.project(rw.x - half, rw.y, rw.z0),
      this.project(rw.x + half, rw.y, rw.z0),
      this.project(rw.x + half, rw.y, rw.z1),
      this.project(rw.x - half, rw.y, rw.z1),
    ];
    if (corners.some((c) => !c)) return;
    ctx.fillStyle = '#3c4257';
    ctx.beginPath();
    corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,214,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Centreline dashes and amber edge lights guiding the pilot home.
    for (let z = rw.z0 + 26; z < rw.z1 - 10; z += 52) {
      const a = this.project(rw.x, rw.y + 0.4, z);
      const b = this.project(rw.x, rw.y + 0.4, z + 26);
      if (!a || !b) continue;
      ctx.strokeStyle = '#fff3d0';
      ctx.lineWidth = clamp(a.scale * 2.4, 1, 6);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (let z = rw.z0; z <= rw.z1; z += 62) {
      for (const side of [-1, 1]) {
        const p = this.project(rw.x + side * (half + 7), rw.y + 2, z);
        if (!p) continue;
        const r = clamp(p.scale * 2.6, 1.4, 6);
        ctx.fillStyle = '#ffb84d';
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Threshold piano keys, touchdown zone and the big 36 numerals.
    for (const endZ of [rw.z0 + 14, rw.z1 - 14]) {
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const a = this.project(rw.x + i * 9, rw.y + 0.5, endZ - 16);
        const b = this.project(rw.x + i * 9, rw.y + 0.5, endZ + 16);
        if (!a || !b) continue;
        ctx.strokeStyle = '#fff8e6';
        ctx.lineWidth = clamp(a.scale * 4.4, 1, 9);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    const nums = this.project(rw.x, rw.y + 0.6, rw.z1 - 78);
    if (nums && nums.scale > 0.16) {
      ctx.fillStyle = 'rgba(255,248,230,0.95)';
      ctx.font = `800 ${clamp(nums.scale * 44, 12, 58)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('36', nums.x, nums.y);
    }
    // PAPI glidepath lights beside the threshold: two white, two red.
    for (let i = 0; i < 4; i++) {
      const p = this.project(rw.x - 52 - i * 13, rw.y + 3, rw.z1 - 95);
      if (!p) continue;
      const r = clamp(p.scale * 3.4, 1.6, 8);
      ctx.fillStyle = i < 2 ? '#fff6da' : '#ff5a4d';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
    // Hangar, control tower and windsock: Dawnpost is a working field.
    const hangar = this.project(rw.x + 118, rw.y, rw.z1 - 150);
    if (hangar) {
      const s = clamp(hangar.scale, 0.05, 2.4);
      ctx.fillStyle = '#8a5a44';
      ctx.fillRect(hangar.x - 44 * s, hangar.y - 30 * s, 88 * s, 30 * s);
      ctx.fillStyle = '#c6534a';
      ctx.beginPath();
      ctx.moveTo(hangar.x - 50 * s, hangar.y - 30 * s);
      ctx.quadraticCurveTo(hangar.x, hangar.y - 58 * s, hangar.x + 50 * s, hangar.y - 30 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5d4030';
      ctx.fillRect(hangar.x - 30 * s, hangar.y - 24 * s, 60 * s, 24 * s);
    }
    const tower = this.project(rw.x + 108, rw.y, rw.z0 + 90);
    if (tower) {
      const s = clamp(tower.scale, 0.05, 2.4);
      ctx.fillStyle = '#e8dcc0';
      ctx.fillRect(tower.x - 9 * s, tower.y - 74 * s, 18 * s, 74 * s);
      ctx.fillStyle = '#2c4a66';
      ctx.fillRect(tower.x - 17 * s, tower.y - 92 * s, 34 * s, 20 * s);
      ctx.fillStyle = '#9fd8ef';
      ctx.fillRect(tower.x - 15 * s, tower.y - 90 * s, 30 * s, 10 * s);
      ctx.fillStyle = '#c6534a';
      ctx.beginPath();
      ctx.moveTo(tower.x - 20 * s, tower.y - 92 * s);
      ctx.lineTo(tower.x, tower.y - 106 * s);
      ctx.lineTo(tower.x + 20 * s, tower.y - 92 * s);
      ctx.closePath(); ctx.fill();
    }
    const sock = this.project(rw.x - 72, rw.y, rw.z1 - 60);
    if (sock) {
      const s = clamp(sock.scale, 0.05, 2.4);
      ctx.strokeStyle = '#e8ecfa'; ctx.lineWidth = Math.max(1, 2.4 * s);
      ctx.beginPath(); ctx.moveTo(sock.x, sock.y); ctx.lineTo(sock.x, sock.y - 44 * s); ctx.stroke();
      const wave = Math.sin(game.time * 5) * 4 * s;
      ctx.fillStyle = '#ff8f3d';
      ctx.beginPath();
      ctx.moveTo(sock.x, sock.y - 44 * s);
      ctx.lineTo(sock.x + 34 * s, sock.y - 40 * s + wave);
      ctx.lineTo(sock.x, sock.y - 34 * s);
      ctx.closePath(); ctx.fill();
    }
    const sign = this.project(rw.x + 92, rw.y + 10, rw.z1 - 40);
    if (sign && sign.scale > 0.12) {
      ctx.fillStyle = '#ffe9bb';
      ctx.font = `700 ${clamp(sign.scale * 30, 9, 30)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText('DAWNPOST', sign.x, sign.y);
    }
  }

  paintPad(game, pad) {
    const ctx = this.ctx;
    const dist = this.distanceTo(pad);
    if (dist > 3600) return;
    const rings = [
      { r: 46, colour: pad.delivered ? 'rgba(90,200,140,0.75)' : 'rgba(214,69,65,0.8)' },
      { r: 32, colour: 'rgba(255,243,208,0.9)' },
      { r: 18, colour: pad.delivered ? '#57b97e' : '#d64541' },
    ];
    for (const ring of rings) {
      ctx.fillStyle = ring.colour;
      if (this.ellipsePath(pad.x, pad.z, ring.r, ring.r, pad.y + 1.2, 26)) ctx.fill();
    }
    // Lantern posts and a light column so the pad reads from altitude.
    const top = this.project(pad.x, pad.y + 150, pad.z);
    const base = this.project(pad.x, pad.y, pad.z);
    if (top && base && !pad.delivered) {
      const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
      grad.addColorStop(0, 'rgba(255,120,100,0)');
      grad.addColorStop(1, 'rgba(255,120,100,0.30)');
      ctx.fillStyle = grad;
      const w = clamp(base.scale * 30, 3, 46);
      ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
    }
    if (base && dist < 1500) {
      ctx.fillStyle = '#fff3d0';
      ctx.font = `800 ${clamp(base.scale * 26, 10, 26)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(pad.delivered ? '✓ DELIVERED' : 'DROP F', base.x, base.y - clamp(base.scale * 56, 14, 60));
    }
  }

  paintThermal(game, thermal) {
    const ctx = this.ctx;
    if (this.distanceTo(thermal) > 3200) return;
    const base = this.project(thermal.x, 6, thermal.z);
    if (!base) return;
    // Spiralling warm-air rings climbing the column.
    for (let i = 0; i < 5; i++) {
      const phase = (game.time * 0.16 + i / 5) % 1;
      const y = 14 + phase * 300;
      const r = thermal.radius * (0.55 + phase * 0.5);
      ctx.strokeStyle = `rgba(255,236,200,${0.34 * (1 - phase)})`;
      ctx.lineWidth = clamp(base.scale * 3, 1, 5);
      if (this.ellipsePath(thermal.x, thermal.z, r, r, y, 24)) ctx.stroke();
    }
    const label = this.project(thermal.x, 330, thermal.z);
    if (label && this.distanceTo(thermal) < 1700) {
      ctx.fillStyle = 'rgba(255,240,210,0.9)';
      ctx.font = `700 ${clamp(label.scale * 24, 10, 22)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('↑ THERMAL', label.x, label.y);
    }
  }

  paintRing(game, ring) {
    const ctx = this.ctx;
    const active = ring.index === game.nextRing && game.screen === 'flying';
    const p = this.project(ring.x, ring.y, ring.z);
    if (!p) return;
    const radius = ring.radius * p.scale;
    if (radius < 3) return;
    const pulse = active ? 1 + Math.sin(game.time * 4.2) * 0.035 : 1;
    const r = radius * pulse;

    if (active) {
      // Beacon column and halo: the target must read at thumbnail size.
      const ground = this.project(ring.x, 0, ring.z);
      if (ground) {
        const grad = ctx.createLinearGradient(0, p.y, 0, ground.y);
        grad.addColorStop(0, 'rgba(255,176,66,0.34)');
        grad.addColorStop(1, 'rgba(255,176,66,0.02)');
        ctx.fillStyle = grad;
        ctx.fillRect(p.x - r * 0.16, p.y, r * 0.32, Math.max(0, ground.y - p.y));
      }
      const halo = ctx.createRadialGradient(p.x, p.y, r * 0.7, p.x, p.y, r * 1.55);
      halo.addColorStop(0, 'rgba(255,190,80,0)');
      halo.addColorStop(0.72, 'rgba(255,190,80,0.30)');
      halo.addColorStop(1, 'rgba(255,190,80,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.55, 0, Math.PI * 2); ctx.fill();
    }

    const mainColour = ring.passed ? '#62d68f' : active ? '#ffb042' : 'rgba(255,214,160,0.55)';
    ctx.strokeStyle = mainColour;
    ctx.lineWidth = clamp(r * 0.13, 2.5, 30);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = ring.passed ? 'rgba(220,255,230,0.9)' : 'rgba(255,248,230,0.95)';
    ctx.lineWidth = clamp(r * 0.045, 1.2, 9);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();

    // Bulbs around the rim, chasing while the ring is live.
    const bulbs = 10;
    for (let i = 0; i < bulbs; i++) {
      const a = (i / bulbs) * Math.PI * 2 + (active ? game.time * 1.4 : 0);
      const bx = p.x + Math.cos(a) * r;
      const by = p.y + Math.sin(a) * r;
      ctx.fillStyle = active && i % 2 === 0 ? '#fff6da' : mainColour;
      ctx.beginPath();
      ctx.arc(bx, by, clamp(r * 0.055, 1.6, 11), 0, Math.PI * 2);
      ctx.fill();
    }

    // Number badge riding the top of the ring.
    if (r > 26) {
      const badgeR = clamp(r * 0.2, 13, 34);
      ctx.fillStyle = ring.passed ? '#2e8f5b' : active ? '#ff8f3d' : 'rgba(90,80,110,0.85)';
      ctx.beginPath(); ctx.arc(p.x, p.y - r, badgeR, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff6da';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#fffaf0';
      ctx.font = `800 ${badgeR * 1.05}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ring.passed ? '✓' : String(ring.index + 1), p.x, p.y - r + 1);
      ctx.textBaseline = 'alphabetic';
    }
  }

  paintStar(game, star) {
    const ctx = this.ctx;
    const bob = Math.sin(game.time * 2.2 + star.spin) * 6;
    const p = this.project(star.x, star.y + bob, star.z);
    if (!p) return;
    const r = clamp(17 * p.scale, 3, 40);
    if (r < 4) return;
    const glow = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, r * 2.2);
    glow.addColorStop(0, 'rgba(255,220,110,0.75)');
    glow.addColorStop(1, 'rgba(255,220,110,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.sin(game.time * 1.8 + star.spin) * 0.35);
    ctx.fillStyle = '#ffd94d';
    ctx.strokeStyle = '#e09a2b';
    ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const rr = i % 2 === 0 ? r : r * 0.46;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  paintCrate(game, crate) {
    const ctx = this.ctx;
    const shadow = this.project(crate.x, groundHeightAt(game.world, crate.x, crate.z) + 1, crate.z);
    const p = this.project(crate.x, crate.y, crate.z);
    if (!p) return;
    if (shadow && !crate.landed) {
      ctx.fillStyle = 'rgba(16,34,72,0.35)';
      ctx.beginPath();
      ctx.ellipse(shadow.x, shadow.y, clamp(16 * shadow.scale, 3, 30),
        clamp(6 * shadow.scale, 1.5, 11), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const s = clamp(p.scale, 0.08, 2.6);
    const sway = Math.sin(game.time * 2.4 + crate.seed) * 0.12 * s;
    ctx.save();
    ctx.translate(p.x + sway * 30, p.y);
    if (!crate.landed) {
      // Striped parachute canopy with shroud lines.
      const canopyR = 34 * s;
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#e2544a' : '#fff3dc';
        ctx.beginPath();
        ctx.moveTo(0, -canopyR * 0.12);
        ctx.arc(0, -canopyR * 0.12, canopyR, Math.PI + (i / 6) * Math.PI, Math.PI + ((i + 1) / 6) * Math.PI);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(60,44,40,0.75)';
      ctx.lineWidth = Math.max(1, s);
      for (const fx of [-0.92, -0.45, 0.45, 0.92]) {
        ctx.beginPath();
        ctx.moveTo(fx * canopyR, -canopyR * 0.12);
        ctx.lineTo(fx * 9 * s, 20 * s);
        ctx.stroke();
      }
    }
    // The crate itself, cross-braced, with a warm lantern glow.
    const w = 30 * s;
    const h = 26 * s;
    const glow = ctx.createRadialGradient(0, 32 * s, 2, 0, 32 * s, 44 * s);
    glow.addColorStop(0, 'rgba(255,205,110,0.55)');
    glow.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-46 * s, -14 * s, 92 * s, 92 * s);
    ctx.fillStyle = '#b07a45';
    ctx.fillRect(-w / 2, 20 * s, w, h);
    ctx.strokeStyle = '#7c5228';
    ctx.lineWidth = Math.max(1, 1.8 * s);
    ctx.strokeRect(-w / 2, 20 * s, w, h);
    ctx.beginPath();
    ctx.moveTo(-w / 2, 20 * s); ctx.lineTo(w / 2, 20 * s + h);
    ctx.moveTo(w / 2, 20 * s); ctx.lineTo(-w / 2, 20 * s + h);
    ctx.stroke();
    ctx.restore();
  }

  // Fishing boats with dawn sails, anchored off the island chain.
  paintBoats(game) {
    const ctx = this.ctx;
    const boats = [
      [620, -420], [-760, -980], [1180, -1750], [-1240, -2300],
      [420, -2850], [-420, -3350], [1520, -700], [-1580, -1500],
    ];
    for (const [bx, bz] of boats) {
      const p = this.project(bx, 0, bz);
      if (!p || p.x < -60 || p.x > VIEW_W + 60) continue;
      const s = clamp(p.scale, 0.05, 1.5);
      const bob = Math.sin(game.time * 1.4 + bx * 0.01) * 2 * s;
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.fillStyle = 'rgba(16,34,72,0.35)';
      ctx.beginPath(); ctx.ellipse(0, 3 * s, 30 * s, 5 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7c4a34';
      ctx.beginPath();
      ctx.moveTo(-26 * s, 0); ctx.lineTo(26 * s, 0); ctx.lineTo(16 * s, 9 * s); ctx.lineTo(-16 * s, 9 * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5d4630'; ctx.lineWidth = Math.max(1, 2 * s);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -46 * s); ctx.stroke();
      ctx.fillStyle = '#fff3dc';
      ctx.beginPath(); ctx.moveTo(2 * s, -45 * s); ctx.lineTo(2 * s, -4 * s); ctx.lineTo(24 * s, -4 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e2544a';
      ctx.beginPath(); ctx.moveTo(-2 * s, -42 * s); ctx.lineTo(-2 * s, -4 * s); ctx.lineTo(-19 * s, -4 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd977';
      ctx.beginPath(); ctx.arc(0, -48 * s, Math.max(1.2, 3 * s), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // Dawnpost lighthouse: striped tower, rotating beam over the approach.
  paintLighthouse(game) {
    const ctx = this.ctx;
    const base = this.project(228, 16, 520);
    if (!base || base.x < -80 || base.x > VIEW_W + 80) return;
    const s = clamp(base.scale, 0.06, 2.2);
    const h = 94 * s;
    const beamA = game.time * 0.55;
    const beam = ctx.createLinearGradient(base.x, base.y - h, base.x + Math.cos(beamA) * 340 * s, base.y - h + Math.sin(beamA) * 60 * s);
    beam.addColorStop(0, 'rgba(255,230,160,0.55)');
    beam.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y - h);
    ctx.lineTo(base.x + Math.cos(beamA) * 360 * s, base.y - h - 26 * s + Math.sin(beamA) * 60 * s);
    ctx.lineTo(base.x + Math.cos(beamA) * 360 * s, base.y - h + 26 * s + Math.sin(beamA) * 60 * s);
    ctx.closePath(); ctx.fill();
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#f3e3c2' : '#d64541';
      const w = (30 - i * 3.2) * s;
      ctx.fillRect(base.x - w / 2, base.y - (i + 1) * h / 5, w, h / 5 + 1);
    }
    ctx.fillStyle = '#2c3350';
    ctx.fillRect(base.x - 11 * s, base.y - h - 14 * s, 22 * s, 15 * s);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(base.x, base.y - h - 6 * s, 6.5 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d64541';
    ctx.beginPath();
    ctx.moveTo(base.x - 15 * s, base.y - h - 14 * s);
    ctx.lineTo(base.x, base.y - h - 30 * s);
    ctx.lineTo(base.x + 15 * s, base.y - h - 14 * s);
    ctx.closePath(); ctx.fill();
  }

  // A dawn flock crossing the circuit, wings beating.
  paintBirds(game) {
    const ctx = this.ctx;
    for (let flock = 0; flock < 3; flock++) {
      const t = (game.time * 26 + flock * 900) % 4200;
      const bx = -2100 + t;
      const bz = -700 - flock * 850 + Math.sin(game.time * 0.3 + flock) * 90;
      const by = 300 + flock * 55;
      for (let i = 0; i < 7; i++) {
        const ox = -Math.abs(i - 3) * 34;
        const oz = (i - 3) * 30;
        const p = this.project(bx + ox, by + Math.sin(game.time * 2 + i) * 4, bz + oz);
        if (!p || p.x < -20 || p.x > VIEW_W + 20) continue;
        const s = clamp(p.scale * 15, 2.5, 17);
        const flap = Math.sin(game.time * 9 + i * 1.3) * 0.55;
        ctx.strokeStyle = 'rgba(40,34,64,0.85)';
        ctx.lineWidth = Math.max(1.2, s * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - s, p.y - flap * s);
        ctx.quadraticCurveTo(p.x - s * 0.4, p.y + s * 0.25, p.x, p.y);
        ctx.quadraticCurveTo(p.x + s * 0.4, p.y + s * 0.25, p.x + s, p.y - flap * s);
        ctx.stroke();
      }
    }
  }

  // The Ember Ace herself: teal-and-magenta racer with a name tag and a
  // ribbon trail, so the race reads at a glance from any distance.
  paintRival(game) {
    const ctx = this.ctx;
    const r = game.rival;
    const at = this.project(r.x, r.y, r.z);
    if (!at || at.x < -160 || at.x > VIEW_W + 160 || at.y < -120 || at.y > VIEW_H + 120) return;
    const size = clamp(at.scale * 33, 26, 430);
    const u = size / 100;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(r.roll * 0.92);
    // Ribbon trails streaming from both wingtips.
    for (const side of [-1, 1]) {
      const grad = ctx.createLinearGradient(side * 100 * u, 18 * u, side * 100 * u, 150 * u);
      grad.addColorStop(0, 'rgba(255,110,190,0.75)');
      grad.addColorStop(1, 'rgba(255,110,190,0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 5 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(side * 100 * u, 18 * u);
      ctx.quadraticCurveTo(side * 112 * u, 80 * u, side * (92 + Math.sin(game.time * 6 + side) * 10) * u, 148 * u);
      ctx.stroke();
    }
    const wingGrad = ctx.createLinearGradient(-100 * u, 0, 100 * u, 0);
    wingGrad.addColorStop(0, '#d63384');
    wingGrad.addColorStop(0.2, '#1b9aaa');
    wingGrad.addColorStop(0.5, '#25c2b8');
    wingGrad.addColorStop(0.8, '#1b9aaa');
    wingGrad.addColorStop(1, '#d63384');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-102 * u, 16 * u);
    ctx.quadraticCurveTo(-40 * u, -6 * u, 0, -4 * u);
    ctx.quadraticCurveTo(40 * u, -6 * u, 102 * u, 16 * u);
    ctx.quadraticCurveTo(104 * u, 26 * u, 92 * u, 27 * u);
    ctx.quadraticCurveTo(0, 12 * u, -92 * u, 27 * u);
    ctx.quadraticCurveTo(-104 * u, 26 * u, -102 * u, 16 * u);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,60,70,0.6)'; ctx.lineWidth = 1.6 * u; ctx.stroke();
    ctx.fillStyle = '#123c46';
    ctx.beginPath();
    ctx.moveTo(0, -52 * u);
    ctx.quadraticCurveTo(17 * u, -34 * u, 15 * u, -2 * u);
    ctx.quadraticCurveTo(13 * u, 34 * u, 6 * u, 64 * u);
    ctx.quadraticCurveTo(0, 70 * u, -6 * u, 64 * u);
    ctx.quadraticCurveTo(-13 * u, 34 * u, -15 * u, -2 * u);
    ctx.quadraticCurveTo(-17 * u, -34 * u, 0, -52 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#bfe6f2';
    ctx.beginPath(); ctx.ellipse(0, -24 * u, 10.5 * u, 19 * u, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(0, -54 * u, 5.5 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff5a4d';
    ctx.beginPath(); ctx.arc(-100 * u, 18 * u, 3.4 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4dff88';
    ctx.beginPath(); ctx.arc(100 * u, 18 * u, 3.4 * u, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Name tag with race place, big enough to read in a thumbnail.
    const tagY = at.y - size * 0.78;
    ctx.font = `800 ${clamp(size * 0.17, 13, 30)}px "Trebuchet MS", sans-serif`;
    const label = game.racePlace === 1 ? '▼ EMBER ACE · 2nd' : '▼ EMBER ACE · 1st';
    const w = ctx.measureText(label).width + 22;
    ctx.fillStyle = 'rgba(60,14,44,0.82)';
    ctx.beginPath(); ctx.roundRect(at.x - w / 2, tagY - clamp(size * 0.17, 13, 30), w, clamp(size * 0.24, 20, 40), 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,140,200,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#ffd7ec';
    ctx.textAlign = 'center';
    ctx.fillText(label, at.x, tagY - 4);
  }

  paintPlaneShadow(game) {
    const ctx = this.ctx;
    const p = game.plane;
    const ground = groundHeightAt(game.world, p.x, p.z);
    const s = this.project(p.x - 14, ground + 1, p.z + 8);
    if (!s) return;
    const fade = clamp(1 - (p.y - ground) / 520, 0.12, 0.55);
    ctx.fillStyle = `rgba(14,30,66,${fade})`;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(-p.heading * 0.4 - p.roll * 0.5);
    const w = clamp(58 * s.scale, 8, 130);
    ctx.beginPath();
    ctx.ellipse(0, 0, w, w * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.22, w * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // The Dawnwing herself, drawn big from the rear three-quarter: cream
  // fuselage, coral wing-tips and tail, glass canopy, roundels, and a
  // translucent propeller disc at the nose.
  paintPlane(game) {
    const ctx = this.ctx;
    const p = game.plane;
    const at = this.project(p.x, p.y, p.z);
    if (!at) return;
    const size = clamp(at.scale * 33, 60, 470);
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(p.roll * 0.92);
    const u = size / 100;

    // Wingtip vapour trails when banking hard or boosting: the speed cue.
    const trailStrength = clamp(Math.abs(p.roll) * 1.1 + (game.boosting ? 0.75 : 0) +
      clamp((p.speed - 58) / 40, 0, 0.6), 0, 1);
    if (trailStrength > 0.18) {
      for (const side of [-1, 1]) {
        const grad = ctx.createLinearGradient(side * 100 * u, 18 * u, side * 100 * u, 190 * u);
        grad.addColorStop(0, `rgba(255,248,235,${0.8 * trailStrength})`);
        grad.addColorStop(1, 'rgba(255,248,235,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = (3 + trailStrength * 5) * u;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(side * 100 * u, 18 * u);
        ctx.quadraticCurveTo(side * 116 * u, 95 * u,
          side * (96 + Math.sin(game.time * 7 + side * 2) * 12) * u, 186 * u);
        ctx.stroke();
      }
    }

    // Main wing, swept slightly, coral tips.
    const wingGrad = ctx.createLinearGradient(-100 * u, 0, 100 * u, 0);
    wingGrad.addColorStop(0, '#e2544a');
    wingGrad.addColorStop(0.16, '#f7ead0');
    wingGrad.addColorStop(0.5, '#fdf6e3');
    wingGrad.addColorStop(0.84, '#f7ead0');
    wingGrad.addColorStop(1, '#e2544a');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(-102 * u, 16 * u);
    ctx.quadraticCurveTo(-40 * u, -6 * u, 0, -4 * u);
    ctx.quadraticCurveTo(40 * u, -6 * u, 102 * u, 16 * u);
    ctx.quadraticCurveTo(104 * u, 26 * u, 92 * u, 27 * u);
    ctx.quadraticCurveTo(0, 12 * u, -92 * u, 27 * u);
    ctx.quadraticCurveTo(-104 * u, 26 * u, -102 * u, 16 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(122,74,52,0.55)';
    ctx.lineWidth = 1.6 * u;
    ctx.stroke();

    // Roundels on each wing.
    for (const side of [-1, 1]) {
      const cx = side * 56 * u;
      const cy = 9 * u;
      for (const [r, colour] of [[11, '#2b6cb0'], [7.4, '#fdf6e3'], [4, '#e2544a']]) {
        ctx.fillStyle = colour;
        ctx.beginPath(); ctx.arc(cx, cy, r * u, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Tailplane and fin at the bottom of frame (nearest the camera).
    ctx.fillStyle = '#f7ead0';
    ctx.beginPath();
    ctx.moveTo(-40 * u, 62 * u);
    ctx.quadraticCurveTo(0, 52 * u, 40 * u, 62 * u);
    ctx.quadraticCurveTo(42 * u, 71 * u, 34 * u, 72 * u);
    ctx.quadraticCurveTo(0, 63 * u, -34 * u, 72 * u);
    ctx.quadraticCurveTo(-42 * u, 71 * u, -40 * u, 62 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e2544a';
    ctx.beginPath();
    ctx.moveTo(-3 * u, 34 * u);
    ctx.quadraticCurveTo(10 * u, 44 * u, 8 * u, 66 * u);
    ctx.lineTo(-8 * u, 66 * u);
    ctx.quadraticCurveTo(-9 * u, 46 * u, -3 * u, 34 * u);
    ctx.closePath();
    ctx.fill();

    // Fuselage: a cream teardrop from tail (bottom) to nose (top).
    const bodyGrad = ctx.createLinearGradient(-16 * u, 0, 16 * u, 0);
    bodyGrad.addColorStop(0, '#e8d3ac');
    bodyGrad.addColorStop(0.45, '#fdf6e3');
    bodyGrad.addColorStop(1, '#e2c491');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -52 * u);
    ctx.quadraticCurveTo(17 * u, -34 * u, 15 * u, -2 * u);
    ctx.quadraticCurveTo(13 * u, 34 * u, 6 * u, 64 * u);
    ctx.quadraticCurveTo(0, 70 * u, -6 * u, 64 * u);
    ctx.quadraticCurveTo(-13 * u, 34 * u, -15 * u, -2 * u);
    ctx.quadraticCurveTo(-17 * u, -34 * u, 0, -52 * u);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(122,74,52,0.5)';
    ctx.stroke();

    // Coral cheatline along the spine.
    ctx.strokeStyle = '#e2544a';
    ctx.lineWidth = 3.4 * u;
    ctx.beginPath();
    ctx.moveTo(0, -46 * u);
    ctx.quadraticCurveTo(2 * u, 0, 0, 58 * u);
    ctx.stroke();

    // Glass canopy with a dawn glint.
    const canopyGrad = ctx.createLinearGradient(-10 * u, -40 * u, 10 * u, -8 * u);
    canopyGrad.addColorStop(0, '#bfe6f2');
    canopyGrad.addColorStop(0.55, '#5d9ec4');
    canopyGrad.addColorStop(1, '#2f6d96');
    ctx.fillStyle = canopyGrad;
    ctx.beginPath();
    ctx.ellipse(0, -24 * u, 10.5 * u, 19 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,50,40,0.65)';
    ctx.lineWidth = 1.5 * u;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-4 * u, -33 * u, 3.4 * u, 8 * u, 0.35, 0, Math.PI * 2);
    ctx.fill();

    // Propeller blur and spinner at the nose.
    const propR = 30 * u;
    ctx.fillStyle = 'rgba(240,240,235,0.20)';
    ctx.beginPath(); ctx.ellipse(0, -54 * u, propR, propR * 0.34, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,60,0.5)';
    ctx.lineWidth = 2 * u;
    for (let i = 0; i < 2; i++) {
      const a = game.propAngle + i * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -propR, -54 * u + Math.sin(a) * -propR * 0.34);
      ctx.lineTo(Math.cos(a) * propR, -54 * u + Math.sin(a) * propR * 0.34);
      ctx.stroke();
    }
    ctx.fillStyle = '#e2544a';
    ctx.beginPath(); ctx.arc(0, -54 * u, 5.5 * u, 0, Math.PI * 2); ctx.fill();

    // Navigation lights: red port, green starboard, blinking strobe.
    const blink = Math.sin(game.time * 6) > 0.72;
    ctx.fillStyle = '#ff5a4d';
    ctx.beginPath(); ctx.arc(-100 * u, 18 * u, 3.4 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4dff88';
    ctx.beginPath(); ctx.arc(100 * u, 18 * u, 3.4 * u, 0, Math.PI * 2); ctx.fill();
    if (blink) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.arc(0, 66 * u, 4.4 * u, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // Boost flame and speed streaks trailing the tail.
    if (game.boosting) {
      ctx.save();
      ctx.translate(at.x, at.y);
      ctx.rotate(p.roll * 0.92);
      const flame = ctx.createLinearGradient(0, 66 * u, 0, 150 * u);
      flame.addColorStop(0, 'rgba(140,220,255,0.85)');
      flame.addColorStop(1, 'rgba(140,220,255,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(-7 * u, 66 * u);
      ctx.lineTo(0, (138 + Math.sin(game.time * 40) * 14) * u);
      ctx.lineTo(7 * u, 66 * u);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Cockpit framing: canopy pillars, the cowling and prop blur ahead, and
  // a lit instrument panel across the bottom of the view.
  paintCockpit(game) {
    const ctx = this.ctx;
    const p = game.plane;
    ctx.save();
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.rotate(-p.roll * 0.16);

    // Canopy frame.
    ctx.strokeStyle = 'rgba(38,32,44,0.92)';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(-VIEW_W / 2 - 20, VIEW_H / 2);
    ctx.quadraticCurveTo(-VIEW_W * 0.42, -VIEW_H * 0.52, 0, -VIEW_H * 0.56);
    ctx.quadraticCurveTo(VIEW_W * 0.42, -VIEW_H * 0.52, VIEW_W / 2 + 20, VIEW_H / 2);
    ctx.stroke();
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(0, -VIEW_H * 0.56);
    ctx.lineTo(0, -VIEW_H * 0.3);
    ctx.stroke();

    // Cowling nose and spinning prop disc.
    const cowl = ctx.createLinearGradient(0, 60, 0, 300);
    cowl.addColorStop(0, '#f3e2bc');
    cowl.addColorStop(1, '#c9a86f');
    ctx.fillStyle = cowl;
    ctx.beginPath();
    ctx.moveTo(-150, 320);
    ctx.quadraticCurveTo(-120, 130, -46, 92);
    ctx.quadraticCurveTo(0, 74, 46, 92);
    ctx.quadraticCurveTo(120, 130, 150, 320);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e2544a';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, 84);
    ctx.quadraticCurveTo(4, 200, 0, 320);
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,240,235,0.12)';
    ctx.beginPath(); ctx.ellipse(0, 86, 188, 96, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,60,0.4)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 2; i++) {
      const a = game.propAngle + i * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -188, 86 + Math.sin(a) * -96);
      ctx.lineTo(Math.cos(a) * 188, 86 + Math.sin(a) * 96);
      ctx.stroke();
    }
    ctx.fillStyle = '#e2544a';
    ctx.beginPath(); ctx.arc(0, 86, 17, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Instrument panel: three lit dials and warning lamps.
    const panelY = VIEW_H - 148;
    ctx.fillStyle = 'rgba(18,22,42,0.94)';
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - 330, panelY, 660, 148, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    this.dial(VIEW_W / 2 - 205, panelY + 74, 56, p.speed * 3.6, 0, 320, 'SPEED', 'km/h', '#7fd4ff');
    this.dial(VIEW_W / 2, panelY + 74, 56, p.y, 0, 500, 'ALTITUDE', 'm', '#ffd977');
    this.dial(VIEW_W / 2 + 205, panelY + 74, 56, p.throttle * 100, 0, 100, 'THROTTLE', '%', '#8fe6a8');
    const lamps = [
      { label: 'STALL', on: game.stalling, colour: '#ff5a4d' },
      { label: 'FUEL', on: game.fuel < 22, colour: '#ffb042' },
      { label: 'BOOST', on: game.boost > 55, colour: '#7fd4ff' },
    ];
    lamps.forEach((lamp, i) => {
      const x = VIEW_W / 2 - 70 + i * 70;
      ctx.fillStyle = lamp.on ? lamp.colour : 'rgba(120,130,160,0.35)';
      ctx.beginPath(); ctx.arc(x, panelY + 22, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cfd8f2';
      ctx.font = '700 11px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lamp.label, x, panelY + 44);
    });
  }

  dial(cx, cy, r, value, min, max, label, unit, colour) {
    const ctx = this.ctx;
    ctx.fillStyle = '#10162e';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,226,180,0.75)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    const start = Math.PI * 0.75;
    const sweep = Math.PI * 1.5;
    for (let i = 0; i <= 10; i++) {
      const a = start + (i / 10) * sweep;
      ctx.strokeStyle = i > 8 ? '#ff8a7a' : '#aebadd';
      ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
      ctx.lineTo(cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
      ctx.stroke();
    }
    const frac = clamp((value - min) / (max - min), 0, 1);
    const needle = start + frac * sweep;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needle) * r * 0.76, cy + Math.sin(needle) * r * 0.76);
    ctx.stroke();
    ctx.fillStyle = '#ffe9bb';
    ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6da';
    ctx.font = '800 19px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(value)), cx, cy + r * 0.52);
    ctx.fillStyle = '#aebadd';
    ctx.font = '700 10.5px "Trebuchet MS", sans-serif';
    ctx.fillText(`${label} ${unit}`, cx, cy + r * 0.78);
  }

  // Horizontal streaks when a gust front is shoving the aeroplane.
  paintGustStreaks(game) {
    if (Math.abs(game.gustNow) < 2.5 || game.screen !== 'flying') return;
    const ctx = this.ctx;
    const dir = Math.sign(game.gustNow);
    ctx.strokeStyle = 'rgba(235,248,255,0.4)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const y = ((i * 149.3 + game.time * 60) % VIEW_H);
      const x = ((i * 311.7 + game.time * 620 * dir) % (VIEW_W + 240) + VIEW_W + 240) % (VIEW_W + 240) - 120;
      ctx.lineWidth = 2 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dir * (46 + (i % 5) * 16), y + 3);
      ctx.stroke();
    }
  }

  // Ember Squall weather: a bruised storm bank, slanted rain and the
  // occasional lightning fork when a gust front is on top of you.
  paintStorm(game) {
    if (game.screen !== 'flying' || Math.abs(game.gustNow) < 9) return;
    const ctx = this.ctx;
    const strength = clamp((Math.abs(game.gustNow) - 9) / 12, 0, 1);
    for (let i = 0; i < 9; i++) {
      const cx = ((i * 263.7 + game.time * 34) % (VIEW_W + 420)) - 210;
      const cy = 44 + (i % 3) * 52;
      const r = 130 + (i % 4) * 38;
      ctx.fillStyle = `rgba(38,34,74,${0.5 * strength})`;
      for (const [ox, oy, s] of [[0, 0, 1], [-0.6, 0.18, 0.7], [0.62, 0.14, 0.76]]) {
        ctx.beginPath();
        ctx.ellipse(cx + ox * r, cy + oy * r * 0.5, r * s, r * s * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(120,90,150,${0.35 * strength})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy + r * 0.3, r * 0.9, r * 0.26, 0, 0, Math.PI);
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(200,228,255,${0.42 * strength})`;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    const slant = Math.sign(game.gustNow) * 16;
    for (let i = 0; i < 90; i++) {
      const x = ((i * 173.3 + game.time * 540) % (VIEW_W + 120)) - 60;
      const y = ((i * 211.7 + game.time * 780) % VIEW_H);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + slant, y + 30);
      ctx.stroke();
    }
    const flashPhase = (game.time * 0.23) % 1;
    if (flashPhase < 0.035) {
      ctx.fillStyle = 'rgba(230,235,255,0.20)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const lx = VIEW_W * (0.24 + ((Math.floor(game.time * 0.23) * 37) % 50) / 100);
      ctx.strokeStyle = 'rgba(255,250,210,0.95)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(lx, 60);
      ctx.lineTo(lx - 26, 168);
      ctx.lineTo(lx + 8, 172);
      ctx.lineTo(lx - 38, 300);
      ctx.stroke();
    }
  }

  paintVignette(game) {
    const ctx = this.ctx;
    const grad = ctx.createRadialGradient(
      VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42,
      VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
    grad.addColorStop(0, 'rgba(10,10,30,0)');
    grad.addColorStop(1, 'rgba(10,10,30,0.38)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (game.stalling && game.screen === 'flying') {
      const pulse = 0.14 + Math.sin(game.time * 9) * 0.07;
      ctx.strokeStyle = `rgba(255,70,55,${pulse + 0.12})`;
      ctx.lineWidth = 26;
      ctx.strokeRect(0, 0, VIEW_W, VIEW_H);
    }
  }
}
