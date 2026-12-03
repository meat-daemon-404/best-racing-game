// Car physics only: acceleration, steering, grip and drift, off-track drag,
// car-car contact. Pure functions over plain state; no drawing, no browser APIs.

import { CONFIG } from './config.js';

// A fresh car state. `spec` holds the per-car multipliers from config.js.
export function makeCarState(spec, x, y, angle) {
  return {
    spec,
    x,
    y,
    angle,
    speed: 0, // forward speed along the heading, px/s
    slip: 0, // lateral velocity, px/s (positive = sliding left)
    steer: 0, // -1..1, current steering input
    throttle: 0,
    brake: 0,
    handbrake: false,
    drifting: false,
    offTrack: false,
    // Race progress, maintained by the world module.
    sampleIndex: 0,
    totalDistance: 0,
    lap: 1,
    finished: false,
    finishTime: 0,
    lastLapTime: 0,
    bestLapTime: 0,
    lapStartTime: 0,
    checkpointsHit: 0,
    wrongWay: false,
    // Visual effects state.
    sparkTimer: 0,
  };
}

// One fixed step of driving. `input` is { throttle: 0..1, brake: 0..1,
// steer: -1..1, handbrake: bool }. `onTrack` comes from the track module.
// Returns true while the car is drifting (for smoke/skids).
export function stepCar(car, input, onTrack, dt) {
  const spec = car.spec;
  const topSpeed = CONFIG.topSpeed * spec.topSpeed;
  const accel = CONFIG.accel * spec.accel;
  const gripBase = CONFIG.grip * spec.grip;
  const steerRate = CONFIG.steerRate * spec.steer;

  car.throttle = input.throttle;
  car.brake = input.brake;
  car.handbrake = input.handbrake;
  car.steer = input.steer;

  // Longitudinal: accelerate, brake, or roll back in reverse.
  if (input.throttle > 0) {
    car.speed += accel * input.throttle * dt;
  }
  if (input.brake > 0) {
    if (car.speed > 5) car.speed -= CONFIG.brake * input.brake * dt;
    else car.speed -= accel * 0.55 * input.brake * dt; // reverse
  }
  // Natural drag and rolling resistance.
  car.speed -= car.speed * 0.22 * dt;
  if (car.speed > topSpeed) car.speed = topSpeed;
  if (car.speed < -CONFIG.reverseTopSpeed) car.speed = -CONFIG.reverseTopSpeed;
  if (!input.throttle && !input.brake && Math.abs(car.speed) < 4) car.speed = 0;

  // Off-track drag: grass and runoff kill speed hard.
  car.offTrack = !onTrack;
  if (car.offTrack) {
    const target = car.speed * CONFIG.offTrackDrag;
    car.speed += (target - car.speed) * Math.min(1, 3.2 * dt);
  }

  // Steering: turn rate scales with speed so the car cannot spin on the spot,
  // and reverses when backing up.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 140);
  const drifting = input.handbrake && Math.abs(car.speed) > 60;
  car.drifting = drifting;
  const grip = car.offTrack ? CONFIG.offTrackGrip : drifting ? CONFIG.driftGrip : gripBase;
  const turn = input.steer * steerRate * speedFactor * (drifting ? CONFIG.driftSteerBoost : 1);
  car.angle += turn * dt * (car.speed >= 0 ? 1 : -1);

  // Lateral slip: steering at speed throws the tail out; grip scrubs it off.
  // The handbrake keeps the slip alive — that is the drift.
  car.slip += -turn * car.speed * 0.35 * dt * (drifting ? 1.6 : 1);
  car.slip -= car.slip * grip * dt;
  if (Math.abs(car.slip) > 190) car.slip = Math.sign(car.slip) * 190;

  // Integrate: forward motion plus the sideways slide.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const nx = -fy;
  const ny = fx;
  car.x += (fx * car.speed + nx * car.slip) * dt;
  car.y += (fy * car.speed + ny * car.slip) * dt;

  // Keep the car inside the world.
  const m = 30;
  if (car.x < m) { car.x = m; car.slip = 0; }
  if (car.x > CONFIG.worldWidth - m) { car.x = CONFIG.worldWidth - m; car.slip = 0; }
  if (car.y < m) { car.y = m; car.slip = 0; }
  if (car.y > CONFIG.worldHeight - m) { car.y = CONFIG.worldHeight - m; car.slip = 0; }

  return drifting;
}

// Simple circle contact between two cars: push apart, scrub speed, spark.
// Returns true when they actually touched this step.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  const min = 36; // two car bodies
  if (d2 >= min * min || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const push = (min - d) / 2;
  const ux = dx / d;
  const uy = dy / d;
  a.x -= ux * push;
  a.y -= uy * push;
  b.x += ux * push;
  b.y += uy * push;
  // The slower car loses more; both lose a little speed.
  const rel = Math.abs(a.speed - b.speed);
  a.speed *= 1 - 0.06 - Math.min(0.12, rel / 2400);
  b.speed *= 1 - 0.06 - Math.min(0.12, rel / 2400);
  a.slip += -uy * 30;
  b.slip += uy * 30;
  a.sparkTimer = 0.25;
  b.sparkTimer = 0.25;
  return true;
}
