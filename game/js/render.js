// render.js — draws the whole flight scene on one canvas.
//
// Chase view: the aircraft sits low-centre, banking with the turn, over a
// sky-to-ground world built from projected ridge lines. Cockpit view (key
// C) shrinks the window and adds a lit instrument panel underneath.
// Everything is drawn from shapes and gradients — no image assets — so the
// game loads nothing over the network and screenshots are always real
// renders of this code.

import { projectView, horizonScreenY } from './terrain.js';

const RIDGE_RANGES = [150, 280, 450, 680, 950];

// Sky palettes per mission mood.
const SKIES = {
  day: { top: '#2f6fd0', mid: '#7fb2e8', low: '#cfe6f7', sun: '#fff3c4', haze: 'rgba(207,230,247,0.55)' },
  sunset: { top: '#3a2a63', mid: '#c65a6e', low: '#f7a55c', sun: '#ffe9a8', haze: 'rgba(247,165,92,0.5)' },
};

function ridgeColor(range, palette) {
  // Near ridges are dark and green; far ridges fade into sky haze.
  const t = Math.min(1, range / 950);
  if (palette === SKIES.sunset) {
    const r = Math.round(96 + 130 * t);
    const g = Math.round(58 + 90 * t);
    const b = Math.round(96 + 110 * t);
    return `rgb(${r},${g},${b})`;
  }
  const r = Math.round(52 + 90 * t);
  const g = Math.round(104 + 80 * t);
  const b = Math.round(66 + 90 * t);
  return `rgb(${r},${g},${b})`;
}

function drawSky(ctx, w, h, palette, plane, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, palette.top);
  grad.addColorStop(0.55, palette.mid);
  grad.addColorStop(0.78, palette.low);
  grad.addColorStop(1, palette.low);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Sun with a soft halo, placed high and to the right.
  const sunX = w * 0.76;
  const sunY = h * 0.2 + Math.sin(time * 0.1) * 2;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
  halo.addColorStop(0, palette.sun);
  halo.addColorStop(0.25, 'rgba(255,240,190,0.55)');
  halo.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 95, sunY - 95, 190, 190);
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 20, 0, Math.PI * 2);
  ctx.fill();
}

function drawClouds(ctx, w, h, plane, clouds) {
  ctx.save();
  for (const c of clouds) {
    const pr = projectView(plane, c.x, c.y, c.z, w, h);
    if (!pr) continue;
    const scale = Math.max(0.25, Math.min(1.6, 900 / pr.depth));
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(pr.x, pr.y, 52 * scale, 15 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(pr.x - 30 * scale, pr.y + 4 * scale, 30 * scale, 11 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(pr.x + 32 * scale, pr.y + 5 * scale, 28 * scale, 10 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// One ridge line: sample the terrain across the view at a fixed range,
// project each sample, and fill the polyline down to the horizon.
function drawRidge(ctx, w, h, plane, terrain, range, palette) {
  const pts = [];
  for (let s = -1.5; s <= 1.5; s += 0.12) {
    const wx = plane.x + Math.sin(plane.heading) * range + Math.cos(plane.heading) * range * s;
    const wz = plane.z + Math.cos(plane.heading) * range - Math.sin(plane.heading) * range * s;
    const wy = terrain.height(wx, wz);
    const pr = projectView(plane, wx, wy, wz, w, h);
    if (pr) pts.push(pr);
  }
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  const horizon = horizonScreenY(plane, h);
  ctx.lineTo(pts[pts.length - 1].x, h);
  ctx.lineTo(pts[0].x, h);
  ctx.closePath();
  ctx.fillStyle = ridgeColor(range, palette);
  ctx.fill();
  // Crest highlight.
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  void horizon;
}

function drawGroundBase(ctx, w, h, plane, palette) {
  const horizon = horizonScreenY(plane, h);
  ctx.fillStyle = palette === SKIES.sunset ? '#5c3a4a' : '#3f7a4e';
  ctx.fillRect(0, Math.max(0, horizon), w, h - Math.max(0, horizon));
}

function drawRing(ctx, w, h, plane, ring, isNext, time) {
  const centre = projectView(plane, ring.x, ring.y, ring.z, w, h);
  if (!centre) return;
  // Screen radius: project a point one radius to the ring's local right.
  const rx = ring.x + Math.cos(Math.atan2(ring.nz, ring.nx)) * ring.radius;
  const rz = ring.z - Math.sin(Math.atan2(ring.nz, ring.nx)) * ring.radius;
  const edge = projectView(plane, rx, ring.y, rz, w, h);
  const radiusPx = edge ? Math.abs(edge.x - centre.x) : 24;
  if (radiusPx < 3) return;
  const pulse = isNext ? 1 + Math.sin(time * 5) * 0.06 : 1;
  const r = radiusPx * pulse;
  ctx.save();
  ctx.lineWidth = Math.max(3, r * 0.09);
  if (ring.passed) {
    ctx.strokeStyle = '#37d67a';
    ctx.shadowColor = '#37d67a';
  } else if (ring.missed) {
    ctx.strokeStyle = 'rgba(220,80,80,0.55)';
    ctx.shadowColor = 'rgba(220,80,80,0.6)';
  } else if (isNext) {
    ctx.strokeStyle = '#ffd23e';
    ctx.shadowColor = '#ffd23e';
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.shadowColor = 'rgba(255,255,255,0.5)';
  }
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.ellipse(centre.x, centre.y, r, r * 0.94, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Chevron markers around the ring, pointing inward.
  ctx.fillStyle = ctx.strokeStyle;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + time * 0.4;
    const mx = centre.x + Math.cos(a) * r * 0.82;
    const my = centre.y + Math.sin(a) * r * 0.82 * 0.94;
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(2.5, r * 0.05), 0, Math.PI * 2);
    ctx.fill();
  }
  if (isNext && !ring.passed) {
    const dist = Math.round(centre.depth);
    ctx.font = `bold ${Math.max(13, Math.min(20, r * 0.22))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 4;
    ctx.strokeText(`${dist}m`, centre.x, centre.y - r - 10);
    ctx.fillText(`${dist}m`, centre.x, centre.y - r - 10);
  }
  ctx.restore();
}

function drawRunway(ctx, w, h, plane, terrain, runway) {
  // Draw the strip as a centreline ribbon: sample the centreline every
  // 25 m, project each sample, and build the strip from the projected
  // points. Samples behind the camera are dropped, so the strip never
  // vanishes when the plane flies over its near end.
  const ch = Math.cos(runway.heading);
  const sh = Math.sin(runway.heading);
  const halfL = runway.length / 2;
  const halfW = runway.width / 2;
  const samples = [];
  for (let d = -halfL; d <= halfL; d += 25) {
    const x = runway.x + sh * d;
    const z = runway.z + ch * d;
    const y = terrain.height(x, z) + 1.5;
    const pr = projectView(plane, x, y, z, w, h);
    if (!pr) continue;
    // Screen half-width of the strip at this depth.
    const hw = (halfW / Math.max(1, pr.depth)) * h;
    samples.push({ ...pr, hw, d });
  }
  if (samples.length < 2) return;
  // Clip to below the horizon so the strip never floats in the sky.
  const horizon = horizonScreenY(plane, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, Math.max(0, horizon), w, h);
  ctx.clip();
  // Strip body.
  ctx.beginPath();
  ctx.moveTo(samples[0].x - samples[0].hw, samples[0].y);
  for (const s of samples) ctx.lineTo(s.x - s.hw, s.y);
  for (let i = samples.length - 1; i >= 0; i--) ctx.lineTo(samples[i].x + samples[i].hw, samples[i].y);
  ctx.closePath();
  ctx.fillStyle = '#3a3f46';
  ctx.fill();
  ctx.strokeStyle = '#f5f5f5';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Yellow centreline dashes along the projected centreline.
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 14]);
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i < samples.length; i++) ctx.lineTo(samples[i].x, samples[i].y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Threshold bars at the far end.
  const far = samples[samples.length - 1];
  ctx.fillStyle = '#f5f5f5';
  ctx.fillRect(far.x - far.hw, far.y - 4, far.hw * 2, 5);
  ctx.restore();
}

// The player's jet, drawn from behind in chase view, banking with the turn.
function drawAircraft(ctx, w, h, bank, throttle, time) {
  const cx = w / 2;
  const cy = h * 0.78;
  const s = Math.min(w, h) / 560; // scale with viewport
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(bank * 0.55);
  ctx.scale(s, s);
  // Engine glow.
  const glow = ctx.createRadialGradient(0, 26, 2, 0, 26, 34 + throttle * 22);
  glow.addColorStop(0, `rgba(120,190,255,${0.35 + throttle * 0.45})`);
  glow.addColorStop(1, 'rgba(120,190,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 26, 34 + throttle * 22, 0, Math.PI * 2);
  ctx.fill();
  // Wings (swept back).
  ctx.fillStyle = '#c8d2dc';
  ctx.beginPath();
  ctx.moveTo(-8, -6);
  ctx.lineTo(-92, 30);
  ctx.lineTo(-84, 40);
  ctx.lineTo(-6, 16);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, -6);
  ctx.lineTo(92, 30);
  ctx.lineTo(84, 40);
  ctx.lineTo(6, 16);
  ctx.closePath();
  ctx.fill();
  // Tail fins.
  ctx.fillStyle = '#9fb0c0';
  ctx.beginPath();
  ctx.moveTo(-6, 34);
  ctx.lineTo(-26, 62);
  ctx.lineTo(-14, 62);
  ctx.lineTo(0, 42);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6, 34);
  ctx.lineTo(26, 62);
  ctx.lineTo(14, 62);
  ctx.lineTo(0, 42);
  ctx.closePath();
  ctx.fill();
  // Fuselage.
  const body = ctx.createLinearGradient(-10, 0, 10, 0);
  body.addColorStop(0, '#7d94a8');
  body.addColorStop(0.5, '#e8eef4');
  body.addColorStop(1, '#7d94a8');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.quadraticCurveTo(11, -30, 9, 30);
  ctx.quadraticCurveTo(8, 52, 0, 56);
  ctx.quadraticCurveTo(-8, 52, -9, 30);
  ctx.quadraticCurveTo(-11, -30, 0, -78);
  ctx.fill();
  // Canopy.
  ctx.fillStyle = '#1d4e89';
  ctx.beginPath();
  ctx.ellipse(0, -42, 6.5, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(-2, -50, 2.5, 8, 0.2, 0, Math.PI * 2);
  ctx.fill();
  // Wingtip nav lights (blink).
  const blink = Math.sin(time * 6) > 0;
  ctx.fillStyle = blink ? '#ff4040' : '#a02020';
  ctx.beginPath();
  ctx.arc(-90, 33, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = blink ? '#40ff70' : '#20a040';
  ctx.beginPath();
  ctx.arc(90, 33, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Speed streaks at high throttle — thin lines rushing past the edges.
function drawSpeedLines(ctx, w, h, speed, time) {
  if (speed < 95) return;
  const alpha = Math.min(0.5, (speed - 95) / 90);
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const seed = i * 137.5 + (time * 900) % 700;
    const x = ((seed * 1.7) % (w + 200)) - 100;
    const y = ((seed * 2.3) % h);
    const len = 30 + ((speed - 95) / 55) * 60;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.25, y + len);
    ctx.stroke();
  }
  ctx.restore();
}

// Cockpit view: the same world through a smaller window, with a lit panel.
export function drawCockpitPanel(ctx, w, h, plane, readout, throttle, fuel) {
  const panelH = h * 0.34;
  const top = h - panelH;
  const grad = ctx.createLinearGradient(0, top, 0, h);
  grad.addColorStop(0, '#232a33');
  grad.addColorStop(1, '#10141a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, top, w, panelH);
  ctx.strokeStyle = '#3d4a58';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, top);
  ctx.lineTo(w, top);
  ctx.stroke();
  // Artificial horizon ball.
  const cx = w / 2;
  const cy = top + panelH * 0.42;
  const r = panelH * 0.3;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#2f6fd0';
  ctx.fillRect(cx - r, cy - r, r * 2, r);
  ctx.fillStyle = '#8a6a42';
  ctx.fillRect(cx - r, cy, r * 2, r);
  ctx.rotate(-plane.pitch * 0.9);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(cx - r, cy - 1, r * 2, 2);
  ctx.restore();
  ctx.strokeStyle = '#dfe7ef';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed wings marker on the ball.
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.7, cy);
  ctx.lineTo(cx - r * 0.25, cy);
  ctx.moveTo(cx + r * 0.25, cy);
  ctx.lineTo(cx + r * 0.7, cy);
  ctx.stroke();
  // Dials: airspeed (left), altitude (right).
  dial(ctx, w * 0.16, cy, r * 0.72, readout.airspeedKnots, 'KT', '#7fd0ff');
  dial(ctx, w * 0.84, cy, r * 0.72, Math.round(readout.altitudeAGL), 'AGL', '#8dff9e');
  // Throttle + fuel bars on the panel.
  bar(ctx, w * 0.3, top + panelH * 0.78, w * 0.14, 10, throttle, '#ffb347', 'THR');
  bar(ctx, w * 0.56, top + panelH * 0.78, w * 0.14, 10, fuel / 100, fuel < 25 ? '#ff5a5a' : '#37d67a', 'FUEL');
}

function dial(ctx, x, y, r, value, label, color) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#0c1116';
  ctx.fill();
  ctx.strokeStyle = '#4a5a6a';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = -Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
    ctx.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95);
    ctx.strokeStyle = '#8fa2b5';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.font = `bold ${Math.max(13, r * 0.34)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(String(value), x, y + r * 0.12);
  ctx.fillStyle = '#9fb0c0';
  ctx.font = `${Math.max(9, r * 0.2)}px sans-serif`;
  ctx.fillText(label, x, y + r * 0.5);
  ctx.restore();
}

function bar(ctx, x, y, bw, bh, frac, color, label) {
  ctx.save();
  ctx.fillStyle = '#0c1116';
  ctx.fillRect(x, y, bw, bh);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, bw * Math.max(0, Math.min(1, frac)), bh);
  ctx.strokeStyle = '#4a5a6a';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, bw, bh);
  ctx.fillStyle = '#c8d2dc';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
  ctx.restore();
}

// Full frame: sky, ground, rings, runway, aircraft, effects.
export function drawWorld(ctx, w, h, scene) {
  const { plane, terrain, rings, runway, clouds, time, view } = scene;
  const palette = SKIES[scene.palette] || SKIES.day;
  const viewH = view === 'cockpit' ? h * 0.66 : h;
  ctx.save();
  if (view === 'cockpit') {
    ctx.beginPath();
    ctx.rect(0, 0, w, viewH);
    ctx.clip();
  }
  drawSky(ctx, w, viewH, palette, plane, time);
  drawGroundBase(ctx, w, viewH, plane, palette);
  // Far to near so nearer ridges paint over farther ones.
  for (let i = RIDGE_RANGES.length - 1; i >= 0; i--) {
    drawRidge(ctx, w, viewH, plane, terrain, RIDGE_RANGES[i], palette);
  }
  // The strip paints over the ridge fills (it lies on the ground in front
  // of them); drawRunway clips itself below the horizon.
  if (runway) drawRunway(ctx, w, viewH, plane, terrain, runway);
  drawClouds(ctx, w, viewH, plane, clouds);
  const nextIdx = rings.findIndex((r) => !r.passed && !r.missed);
  const sorted = [...rings].sort((a, b) => {
    const da = Math.hypot(a.x - plane.x, a.z - plane.z);
    const db = Math.hypot(b.x - plane.x, b.z - plane.z);
    return db - da; // far first, near on top
  });
  for (const ring of sorted) {
    drawRing(ctx, w, viewH, plane, ring, rings[nextIdx] === ring, time);
  }
  drawSpeedLines(ctx, w, viewH, plane.speed, time);
  ctx.restore();
  if (view === 'chase') {
    drawAircraft(ctx, w, h, scene.bank, scene.throttle, time);
  }
}
