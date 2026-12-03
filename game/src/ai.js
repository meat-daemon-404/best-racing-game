// Rival drivers: follow the racing line, brake for curvature, make
// mistakes, and stay close to the player through mild rubber-banding.
// Returns steering/throttle inputs per rival per step. No drawing.

import { CONFIG } from './config.js';
import { pointAtDistance, curvatureAhead } from './track.js';

// One driver's persistent state: racing-line offset, jitter, mistake timer.
export function makeDriver(rng, speedFactor) {
  return {
    speedFactor,
    lineOffset: (rng() - 0.5) * 44, // preferred offset from the centreline
    jitter: rng() * Math.PI * 2,
    mistakeTimer: 0, // seconds left of "running wide"
    wideOffset: 0,
  };
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// Drive one rival for a step. `car` is the rival's state, `track` the circuit,
// `playerTotal` the player's total distance (for rubber-banding), `time` the
// race clock, `rng` the world's seeded rng.
export function driveAi(driver, car, track, playerTotal, time, rng, dt) {
  const spec = car.spec;
  const topSpeed = CONFIG.topSpeed * spec.topSpeed * driver.speedFactor;

  // Mild rubber-banding: rivals behind the player gain a little, rivals ahead
  // lose a little, so the pack stays tight to the flag.
  let band = 1;
  if (car.totalDistance < playerTotal) band = CONFIG.rubberBandBehind;
  else if (car.totalDistance > playerTotal + 400) band = CONFIG.rubberBandAhead;
  const cappedTop = topSpeed * band;

  // Occasional mistake: run wide for a couple of seconds.
  driver.mistakeTimer -= dt;
  if (driver.mistakeTimer <= 0 && rng() < CONFIG.aiMistakeChance * dt) {
    driver.mistakeTimer = 1.2 + rng() * 1.4;
    driver.wideOffset = (rng() < 0.5 ? -1 : 1) * (30 + rng() * 22);
  }
  const wide = driver.mistakeTimer > 0 ? driver.wideOffset : 0;

  // Aim at a point ahead on the racing line, with this driver's offset.
  const lookAhead = Math.max(90, Math.abs(car.speed) * 0.55);
  const ahead = pointAtDistance(track.points, track.length, car.totalDistance + lookAhead);
  const offset = driver.lineOffset + wide + Math.sin(time * 0.7 + driver.jitter) * 4;
  const nx = Math.cos(ahead.angle + Math.PI / 2);
  const ny = Math.sin(ahead.angle + Math.PI / 2);
  const tx = ahead.x + nx * offset;
  const ty = ahead.y + ny * offset;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const diff = angleDiff(wantAngle, car.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Corner speed from curvature ahead: brake early for hairpins.
  const curve = curvatureAhead(track, ahead.index, Math.abs(car.speed) * CONFIG.aiCornerLookahead);
  // Lateral grip allows v^2 * curvature ≈ 0.55 * topSpeed^2 * 0.004 — tune so
  // hairpins (~0.01) demand ~40% speed and sweepers (~0.002) stay flat out.
  const cornerSpeed = curve > 0.0004 ? Math.sqrt(260 / curve) : cappedTop;
  const targetSpeed = Math.min(cappedTop, cornerSpeed);

  let throttle = 0;
  let brake = 0;
  if (car.speed < targetSpeed) throttle = 1;
  else if (car.speed > targetSpeed + 12) brake = 1;
  else throttle = 0.35;

  return { throttle, brake, steer, handbrake: false };
}
