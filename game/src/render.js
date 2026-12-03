// Drawing only: circuit, cars, smoke, skids, sparks, HUD, and the title /
// paused / results panels. Flat 2D canvas shapes in one cohesive palette;
// the HUD never covers the road ahead. Called once per frame from main.js.

import { CONFIG, CARS, TRACKS, PALETTE } from './config.js';
import { formatTime } from './world.js';
import { makeRng } from './random.js';

const TAU = Math.PI * 2;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// --- world ------------------------------------------------------------------

// Deterministic grass texture blobs, seeded per track.
function drawGrass(ctx, track) {
  const rng = makeRng(hashString(track.id));
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, CONFIG.worldWidth, CONFIG.worldHeight);
  for (let i = 0; i < 90; i++) {
    const x = rng() * CONFIG.worldWidth;
    const y = rng() * CONFIG.worldHeight;
    const r = 40 + rng() * 130;
    ctx.fillStyle = rng() < 0.5 ? PALETTE.grassDark : PALETTE.grassLight;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.6, rng() * Math.PI, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function traceCentreline(ctx, track) {
  ctx.beginPath();
  ctx.moveTo(track.points[0].x, track.points[0].y);
  for (let i = 1; i < track.points.length; i++) ctx.lineTo(track.points[i].x, track.points[i].y);
  ctx.closePath();
}

function drawTrack(ctx, world) {
  const track = world.track;
  drawGrass(ctx, track);
  // Runoff shoulder, then asphalt, then edge lines.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = PALETTE.runoff;
  ctx.lineWidth = track.width + 34;
  traceCentreline(ctx, track);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = track.width;
  traceCentreline(ctx, track);
  ctx.stroke();
  ctx.strokeStyle = PALETTE.asphaltEdge;
  ctx.lineWidth = 4;
  traceCentreline(ctx, track);
  ctx.stroke();
  // Kerbs on the tight corners: red/white ticks along both edges.
  const pts = track.points;
  const step = track.length / track.count;
  for (let i = 0; i < pts.length; i += 2) {
    if (pts[i].curvature < 0.0055) continue;
    const p = pts[i];
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    const red = Math.floor(i / 2) % 2 === 0;
    ctx.strokeStyle = red ? PALETTE.kerbRed : PALETTE.kerbWhite;
    ctx.lineWidth = 7;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(p.x + nx * side * (track.halfWidth - 2), p.y + ny * side * (track.halfWidth - 2));
      ctx.lineTo(p.x + nx * side * (track.halfWidth + 8), p.y + ny * side * (track.halfWidth + 8));
      ctx.stroke();
    }
  }
  // Dashed centre line.
  ctx.strokeStyle = 'rgba(232,195,58,0.5)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 30]);
  traceCentreline(ctx, track);
  ctx.stroke();
  ctx.setLineDash([]);
  // Racing-line hint on lap 1: a bright dashed line hugging the centreline.
  const player = world.cars[world.cars.length - 1];
  if (world.phase === 'race' && player.lap === 1 && !player.finished) {
    ctx.strokeStyle = PALETTE.racingLine;
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 18]);
    traceCentreline(ctx, track);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  drawFinishLine(ctx, track);
  drawGrid(ctx, track);
}

function drawFinishLine(ctx, track) {
  const p = track.points[0];
  const nx = Math.cos(p.angle + Math.PI / 2);
  const ny = Math.sin(p.angle + Math.PI / 2);
  const fx = Math.cos(p.angle);
  const fy = Math.sin(p.angle);
  const cols = 8;
  const rows = 2;
  const w = track.width / cols;
  const h = 10;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const off = -track.halfWidth + c * w;
      const along = r * h - h;
      const cx = p.x + nx * off + fx * along;
      const cy = p.y + ny * off + fy * along;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(p.angle);
      ctx.fillRect(0, 0, w + 1, h + 1);
      ctx.restore();
    }
  }
}

function drawGrid(ctx, track) {
  ctx.fillStyle = 'rgba(245,242,232,0.85)';
  for (const slot of track.gridSlots) {
    ctx.save();
    ctx.translate(slot.x, slot.y);
    ctx.rotate(slot.angle);
    ctx.fillRect(-14, -9, 28, 3);
    ctx.restore();
  }
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundRect(ctx, -17, -8, 36, 20, 6);
  ctx.fill();
  // Body: nose taper via a second shape.
  ctx.fillStyle = car.color;
  roundRect(ctx, -18, -10, 36, 20, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(18, -8);
  ctx.lineTo(24, 0);
  ctx.lineTo(18, 8);
  ctx.closePath();
  ctx.fill();
  // Rear wing and cockpit.
  ctx.fillStyle = car.dark;
  ctx.fillRect(-19, -11, 5, 22);
  ctx.fillStyle = '#101418';
  roundRect(ctx, -4, -6, 12, 12, 4);
  ctx.fill();
  // Number and nose stripe.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -10, 0);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(8, -2, 8, 4);
  ctx.restore();
  // Player marker: a small chevron above the player's car.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 30);
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-8, -4);
    ctx.lineTo(8, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Contact sparks.
  if (car.sparkTimer > 0) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.strokeStyle = PALETTE.spark;
    ctx.lineWidth = 2;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + car.sparkTimer * 9;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
      ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawEffects(ctx, world) {
  // Skid marks.
  ctx.strokeStyle = 'rgba(12,12,14,0.6)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const s of world.skids) {
    if (s.life <= 0) continue;
    ctx.globalAlpha = Math.min(1, s.life / 2);
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Smoke and dust.
  for (const p of world.smoke) {
    if (p.life <= 0) continue;
    const a = (p.life / p.max) * (p.dust ? 0.5 : 0.45);
    ctx.fillStyle = p.dust ? PALETTE.dust : PALETTE.smoke;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Sparks.
  ctx.fillStyle = PALETTE.spark;
  for (const p of world.sparks) {
    if (p.life <= 0) continue;
    ctx.globalAlpha = p.life / p.max;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// The whole world through the camera. `camera` = { x, y, zoom }.
export function drawWorld(ctx, world, camera) {
  ctx.save();
  ctx.translate(CONFIG.viewWidth / 2, CONFIG.viewHeight / 2);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  drawTrack(ctx, world);
  drawEffects(ctx, world);
  for (const car of world.cars) drawCar(ctx, car);
  ctx.restore();
}

// Speed lines at the screen edges when flat out.
export function drawSpeedLines(ctx, speedRatio) {
  if (speedRatio < 0.72) return;
  const a = (speedRatio - 0.72) / 0.28;
  const rng = makeRng(1234);
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.35 * a})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    const side = rng() < 0.5 ? 0 : 1;
    const y = rng() * CONFIG.viewHeight;
    const x = side === 0 ? rng() * 90 : CONFIG.viewWidth - rng() * 90;
    const len = 40 + rng() * 90;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (side === 0 ? -len : len), y);
    ctx.stroke();
  }
  ctx.restore();
}

// --- HUD ----------------------------------------------------------------------

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.hudPanel;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
}

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function drawHud(ctx, world, message) {
  const player = world.cars[world.cars.length - 1];
  const kmh = Math.round(Math.abs(player.speed) * 0.9);
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap, sector dots, times.
  panel(ctx, 16, 14, 268, 108);
  ctx.fillStyle = PALETTE.hudText;
  ctx.textAlign = 'left';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, CONFIG.laps)}/${CONFIG.laps}`, 30, 50);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(`Lap ${formatTime(world.raceTime - player.lapStartTime)}`, 30, 76);
  ctx.fillText(`Best ${formatTime(player.bestLapTime)}`, 30, 98);
  ctx.fillText(`Total ${formatTime(world.raceTime + world.penalty)}`, 168, 98);
  // Sector dots.
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i < player.checkpointsHit % 8 || (player.checkpointsHit > 0 && player.checkpointsHit % 8 === 0 && i < 8) ? PALETTE.hudAccent : 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(168 + i * 14, 70, 4, 0, TAU);
    ctx.fill();
  }

  // Top-centre: position badge + gap.
  const pos = world.playerPosition;
  panel(ctx, CONFIG.viewWidth / 2 - 95, 14, 190, 76);
  ctx.textAlign = 'center';
  ctx.fillStyle = pos <= 3 ? PALETTE.hudAccent : PALETTE.hudText;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(`${ordinal(pos)} / ${CONFIG.cars}`, CONFIG.viewWidth / 2, 52);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '14px system-ui, sans-serif';
  const gapText = pos === 1 ? `Lead +${world.gapBehind.toFixed(1)}s` : `Gap ${world.gapAhead.toFixed(1)}s`;
  ctx.fillText(gapText, CONFIG.viewWidth / 2, 76);

  // Top-right: speed.
  panel(ctx, CONFIG.viewWidth - 184, 14, 168, 108);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText(String(kmh), CONFIG.viewWidth - 40, 64);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('km/h', CONFIG.viewWidth - 40, 88);
  ctx.textAlign = 'left';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillStyle = player.drifting ? PALETTE.hudAccent : PALETTE.hudDim;
  ctx.fillText(player.drifting ? 'DRIFT!' : 'SPEED', CONFIG.viewWidth - 168, 108);

  // Bottom-left: controls hint.
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('W/↑ accelerate · S/↓ brake · A D steer · Space drift · P pause · M mute', 18, CONFIG.viewHeight - 16);

  // Wrong-way warning.
  if (player.wrongWay && world.phase === 'race') {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5a3c';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('⚠ WRONG WAY — TURN AROUND', CONFIG.viewWidth / 2, 150);
  }
  // Jump-start penalty flash.
  if (world.penaltyApplied && world.raceTime < 3) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5a3c';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(`JUMP START — +${world.penalty}s PENALTY`, CONFIG.viewWidth / 2, 190);
  }
  // Transient message (overtake / position change).
  if (message) {
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(message, CONFIG.viewWidth / 2, 230);
  }

  drawMinimap(ctx, world);
}

function drawMinimap(ctx, world) {
  const w = 190;
  const h = 124;
  const x = CONFIG.viewWidth - w - 16;
  const y = CONFIG.viewHeight - h - 16;
  panel(ctx, x, y, w, h);
  const sx = w / CONFIG.worldWidth;
  const sy = h / CONFIG.worldHeight;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(245,242,232,0.85)';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const pts = world.track.points;
  ctx.moveTo(pts[0].x * sx, pts[0].y * sy);
  for (let i = 4; i < pts.length; i += 4) ctx.lineTo(pts[i].x * sx, pts[i].y * sy);
  ctx.closePath();
  ctx.stroke();
  for (const car of world.cars) {
    ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
    ctx.beginPath();
    ctx.arc(car.x * sx, car.y * sy, car.isPlayer ? 5 : 3.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawCountdown(ctx, world) {
  if (world.phase !== 'countdown') return;
  const n = world.countdownShown;
  const cx = CONFIG.viewWidth / 2;
  const cy = CONFIG.viewHeight / 2 - 60;
  ctx.textAlign = 'center';
  for (let i = 0; i < 3; i++) {
    const lit = 3 - i <= n;
    ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(cx - 70 + i * 70, cy, 30, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#0c1016';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(String(3 - i), cx - 70 + i * 70, cy + 10);
  }
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('GET READY…', cx, cy + 80);
}

// --- panels -------------------------------------------------------------------

function dim(ctx) {
  ctx.fillStyle = 'rgba(6,10,16,0.62)';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
}

function button(ctx, rect, label, selected, hover) {
  ctx.fillStyle = selected ? PALETTE.hudAccent : hover ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.1)';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill();
  ctx.strokeStyle = selected ? '#ffffff' : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = selected ? 3 : 1;
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.stroke();
  ctx.fillStyle = selected ? '#14100a' : PALETTE.hudText;
  ctx.textAlign = 'center';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 7);
}

export function drawTitle(ctx, world, selection, mouse) {
  dim(ctx);
  const cx = CONFIG.viewWidth / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.title;
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText('APEX DRIFT', cx, 148);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Brake late. Drift the hairpins. Outrun five rivals over three laps.', cx, 184);

  // Car cards.
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CHOOSE YOUR CAR', 190, 216);
  selection.carRects = [];
  CARS.forEach((car, i) => {
    const rect = { x: 190 + i * 300, y: 228, w: 280, h: 96 };
    selection.carRects.push(rect);
    const hover = mouse.x >= rect.x && mouse.x <= rect.x + rect.w && mouse.y >= rect.y && mouse.y <= rect.y + rect.h;
    button(ctx, rect, '', selection.carId === car.id, hover);
    ctx.fillStyle = car.color;
    roundRect(ctx, rect.x + 16, rect.y + 16, 44, 22, 6);
    ctx.fill();
    ctx.fillStyle = selection.carId === car.id ? '#14100a' : PALETTE.hudText;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(car.name, rect.x + 72, rect.y + 34);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = selection.carId === car.id ? '#3a2f10' : PALETTE.hudDim;
    ctx.fillText(car.blurb, rect.x + 16, rect.y + 66);
  });

  // Track cards.
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('CHOOSE YOUR TRACK', 190, 372);
  selection.trackRects = [];
  TRACKS.forEach((track, i) => {
    const rect = { x: 190 + i * 300, y: 384, w: 280, h: 96 };
    selection.trackRects.push(rect);
    const hover = mouse.x >= rect.x && mouse.x <= rect.x + rect.w && mouse.y >= rect.y && mouse.y <= rect.y + rect.h;
    button(ctx, rect, '', selection.trackId === track.id, hover);
    ctx.fillStyle = selection.trackId === track.id ? '#14100a' : PALETTE.hudText;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(track.name, rect.x + 16, rect.y + 36);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = selection.trackId === track.id ? '#3a2f10' : PALETTE.hudDim;
    ctx.fillText(track.blurb, rect.x + 16, rect.y + 66);
  });

  // Start button.
  const startRect = { x: cx - 150, y: 520, w: 300, h: 64 };
  selection.startRect = startRect;
  const hover = mouse.x >= startRect.x && mouse.x <= startRect.x + startRect.w && mouse.y >= startRect.y && mouse.y <= startRect.y + startRect.h;
  ctx.fillStyle = hover ? '#ffdf5e' : PALETTE.hudAccent;
  roundRect(ctx, startRect.x, startRect.y, startRect.w, startRect.h, 12);
  ctx.fill();
  ctx.fillStyle = '#14100a';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START RACE', cx, 560);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('or press Space — W accelerate · S brake · A/D steer · Space drift', cx, 622);
  if (selection.bestText) {
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(selection.bestText, cx, 652);
  }
}

export function drawResults(ctx, world) {
  dim(ctx);
  const r = world.results;
  const cx = CONFIG.viewWidth / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.title;
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText(`FINISH — ${ordinal(r.position).toUpperCase()} PLACE`, cx, 130);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText(`Total time ${formatTime(r.totalTime)}   ·   Best lap ${formatTime(r.bestLap)}   ·   Overtakes ${r.overtakes}`, cx, 178);
  if (r.penalty > 0) {
    ctx.fillStyle = '#ff5a3c';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(`Includes a +${r.penalty}s jump-start penalty`, cx, 208);
  }
  // Standings.
  ctx.textAlign = 'left';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('FINAL STANDINGS', cx - 260, 258);
  r.order.forEach((entry, i) => {
    const y = 292 + i * 34;
    if (entry.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,62,0.16)';
      roundRect(ctx, cx - 270, y - 24, 540, 30, 8);
      ctx.fill();
    }
    ctx.fillStyle = entry.color;
    ctx.beginPath();
    ctx.arc(cx - 248, y - 10, 8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = entry.isPlayer ? PALETTE.hudAccent : PALETTE.hudText;
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(`${ordinal(i + 1)}`, cx - 228, y);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(entry.isPlayer ? `YOU — Car #${entry.number}` : `Rival #${entry.number}`, cx - 170, y);
    ctx.textAlign = 'right';
    ctx.fillText(entry.finished ? formatTime(entry.finishTime) : 'DNF', cx + 260, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('Press R to race again', cx, 560);
}

export function drawPaused(ctx) {
  dim(ctx);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 48px system-ui, sans-serif';
  ctx.fillText('PAUSED', CONFIG.viewWidth / 2, CONFIG.viewHeight / 2 - 10);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Press P to resume', CONFIG.viewWidth / 2, CONFIG.viewHeight / 2 + 34);
}
