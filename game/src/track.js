// Circuit definitions and geometry only: centreline sampling, curvature,
// nearest-point lookup, start grid, finish line. No drawing, no browser APIs.
// The centreline is a closed Catmull-Rom spline through control points; it is
// resampled into evenly spaced points so distance along the track is trivial.

import { CONFIG } from './config.js';

// Control points for each circuit. Point 0 sits on the start/finish straight
// and cars leave it heading roughly east (+x).
const CONTROL_POINTS = {
  ember: [
    [1000, 300],
    [700, 330],
    [480, 520],
    [560, 850],
    [900, 950],
    [1200, 1120],
    [1750, 1150],
    [2050, 950],
    [1980, 700],
    [2120, 480],
    [1900, 300],
    [1350, 280],
  ],
  coast: [
    [1200, 310],
    [900, 300],
    [560, 500],
    [480, 800],
    [500, 1150],
    [1200, 1230],
    [1900, 1150],
    [2120, 850],
    [2000, 500],
    [1600, 320],
  ],
};

const SAMPLES_PER_SEGMENT = 24;

// One Catmull-Rom point between p1 and p2, with p0 and p3 as neighbours.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function sampleLoop(control) {
  const raw = [];
  const n = control.length;
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      raw.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  // Resample to even spacing so "distance along track" is uniform.
  const total = raw.length;
  const segLen = [];
  let length = 0;
  for (let i = 0; i < total; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % total];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segLen.push(d);
    length += d;
  }
  const step = length / total;
  const points = [];
  let acc = 0;
  let j = 0;
  for (let i = 0; i < total; i++) {
    const target = i * step;
    while (acc + segLen[j] < target) {
      acc += segLen[j];
      j = (j + 1) % total;
    }
    const a = raw[j];
    const b = raw[(j + 1) % total];
    const f = segLen[j] === 0 ? 0 : (target - acc) / segLen[j];
    points.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, dist: target });
  }
  // Heading and curvature per point.
  for (let i = 0; i < total; i++) {
    const prev = points[(i - 1 + total) % total];
    const next = points[(i + 1) % total];
    points[i].angle = Math.atan2(next.y - prev.y, next.x - prev.x);
  }
  for (let i = 0; i < total; i++) {
    const prev = points[(i - 1 + total) % total];
    const next = points[(i + 1) % total];
    let d = next.angle - prev.angle;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    // Curvature ~ radians per pixel; a hairpin is ~0.01, a sweeper ~0.002.
    points[i].curvature = Math.abs(d) / (2 * step);
  }
  return { points, length };
}

// Build one circuit: sampled centreline, finish line, grid, checkpoints.
export function buildTrack(trackId) {
  const control = CONTROL_POINTS[trackId] ?? CONTROL_POINTS.ember;
  const { points, length } = sampleLoop(control);
  const count = points.length;
  const start = points[0];
  // Start grid: two columns, staggered, behind the line.
  const gridSlots = [];
  for (let i = 0; i < CONFIG.cars; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const back = 55 + row * 52;
    const side = col === 0 ? -24 : 24;
    const at = pointAtDistance(points, length, length - back);
    const nx = Math.cos(at.angle + Math.PI / 2);
    const ny = Math.sin(at.angle + Math.PI / 2);
    gridSlots.push({
      x: at.x + nx * side,
      y: at.y + ny * side,
      angle: at.angle,
      index: at.index,
    });
  }
  // Eight checkpoints, evenly spaced, gate the lap in the world module.
  const checkpoints = [];
  for (let k = 0; k < 8; k++) checkpoints.push((length * k) / 8);
  return {
    id: trackId,
    points,
    length,
    count,
    width: CONFIG.trackWidth,
    halfWidth: CONFIG.halfTrack,
    start: { x: start.x, y: start.y, angle: start.angle },
    gridSlots,
    checkpoints,
  };
}

// The centreline point at a given distance along the track (wraps).
export function pointAtDistance(points, length, distance) {
  const d = ((distance % length) + length) % length;
  const step = length / points.length;
  const fi = d / step;
  const i0 = Math.floor(fi) % points.length;
  const i1 = (i0 + 1) % points.length;
  const f = fi - Math.floor(fi);
  const a = points[i0];
  const b = points[i1];
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    angle: a.angle,
    curvature: a.curvature,
    index: i0,
  };
}

// Nearest centreline sample to (x, y): index, distance, and signed lateral offset
// (positive = left of the direction of travel).
export function nearestSample(track, x, y) {
  let best = 0;
  let bestD2 = Infinity;
  const pts = track.points;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const p = pts[best];
  const nx = Math.cos(p.angle + Math.PI / 2);
  const ny = Math.sin(p.angle + Math.PI / 2);
  return {
    index: best,
    dist: p.dist,
    lateral: (x - p.x) * nx + (y - p.y) * ny,
    offTrack: Math.sqrt(bestD2) > track.halfWidth,
    radial: Math.sqrt(bestD2),
  };
}

// Curvature a given distance ahead of a sample index (worst of the window).
export function curvatureAhead(track, index, aheadPx) {
  const step = track.length / track.count;
  const steps = Math.max(1, Math.round(aheadPx / step));
  let worst = 0;
  for (let s = 0; s <= steps; s++) {
    const c = track.points[(index + s) % track.count].curvature;
    if (c > worst) worst = c;
  }
  return worst;
}
