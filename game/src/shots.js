// Deterministic screenshot scenes. Each scene builds a fresh world with a
// fixed seed, then plays the real rules forward with a simple autopilot (or a
// scripted setup where the autopilot cannot guarantee the frame), so every
// screenshot is what real play looks like and the same seed always gives the
// same frame. Picked with `?shot=<name>&seed=1`.

import { CONFIG } from './config.js';
import { createWorld, stepWorld, stageResults } from './world.js';
import { pointAtDistance, nearestSample, curvatureAhead } from './track.js';
import { makeDriver, driveAi } from './ai.js';

// The player's autopilot: the same racing-line driver the rivals use, plus
// a handbrake drift when a tight corner is coming up at speed.
function autopilot(world, car, driver, dt) {
  const input = driveAi(driver, car, world.track, car.totalDistance, world.raceTime, world.rng, dt);
  const curve = curvatureAhead(world.track, car.sampleIndex, Math.abs(car.speed) * 0.6);
  input.handbrake = curve > 0.006 && Math.abs(car.speed) > 140;
  return input;
}

function placeCar(world, car, totalDistance, lateral, speed, lap) {
  const track = world.track;
  const at = pointAtDistance(track.points, track.length, totalDistance);
  const nx = Math.cos(at.angle + Math.PI / 2);
  const ny = Math.sin(at.angle + Math.PI / 2);
  car.x = at.x + nx * lateral;
  car.y = at.y + ny * lateral;
  car.angle = at.angle;
  car.speed = speed;
  car.slip = 0;
  car.totalDistance = totalDistance;
  car.lap = lap;
  car.sampleIndex = at.index;
  const cp = track.length / 8;
  car.checkpointsHit = Math.floor(totalDistance / cp) + 1;
  car.nextCheckpoint = (Math.floor(totalDistance / cp) + 1) * cp;
  car.lapStartTime = world.raceTime - 12;
}

function playerOf(world) {
  return world.cars[world.cars.length - 1];
}

function hairpinDistance(track) {
  // Tightest corner of the lap, excluding the start/finish straight itself
  // (a kink there would stage the shot on the line, not in a corner).
  let best = 0;
  let bestC = 0;
  for (const p of track.points) {
    if (p.dist < 350 || p.dist > track.length - 350) continue;
    if (p.curvature > bestC) {
      bestC = p.curvature;
      best = p.dist;
    }
  }
  return best;
}

// Title: the whole Ember Ring from above, six cars on the grid, the
// checkered line visible, HUD at LAP 1/3, speed 0, 6th/6.
function stageTitle() {
  const world = createWorld('ember', 'falcon', 1);
  return {
    world,
    screen: 'title',
    camera: { x: CONFIG.worldWidth / 2, y: 690, zoom: 0.48 },
    selection: { carId: 'falcon', trackId: 'ember', bestText: 'Best result: — · First race? Pick a car and a track, then START RACE.' },
    message: null,
  };
}

// Mid-race, lap 2: the player drifting through the tightest hairpin with
// smoke and skid marks, two rivals close behind, position 3/6.
function stageCorner() {
  const world = createWorld('ember', 'falcon', 1);
  world.phase = 'race';
  world.raceTime = 48;
  const track = world.track;
  const hair = hairpinDistance(track);
  const player = playerOf(world);
  const driver = makeDriver(world.rng, 1.0);
  // Player on the hairpin approach, lap 2, flat out; two rivals ahead of
  // them, three behind — position 3/6.
  placeCar(world, player, track.length + hair - 180, -8, 300, 2);
  const offsets = [260, 540, -140, -260, -430];
  world.cars.forEach((car, i) => {
    if (car.isPlayer) return;
    placeCar(world, car, track.length + hair - 180 + offsets[i], (i % 2 === 0 ? 18 : -18), 265 + i * 6, 2);
  });
  // Drive the real rules forward for 0.8 s: the player brakes, drifts the
  // hairpin, and leaves smoke and skid marks behind them.
  for (let s = 0; s < 48; s++) {
    const input = autopilot(world, player, driver, CONFIG.fixedDt);
    stepWorld(world, input, CONFIG.fixedDt);
  }
  const speedRatio = Math.abs(player.speed) / (CONFIG.topSpeed * player.spec.topSpeed);
  const cam = followCamera(world, speedRatio);
  cam.zoom = 0.85; // tighter on the corner so the drift reads
  return {
    world,
    screen: 'race',
    camera: cam,
    selection: null,
    message: null,
  };
}

// Late race, lap 3: three cars side by side on the main straight, closing on
// the checkered line at near top speed, position 2/6, gap shown.
function stageBattle() {
  const world = createWorld('ember', 'falcon', 1);
  world.phase = 'race';
  world.raceTime = 118;
  const track = world.track;
  const player = playerOf(world);
  const finishDist = 3 * track.length - 250;
  placeCar(world, player, finishDist, 0, 330, 3);
  player.bestLapTime = 38.412;
  player.lastLapTime = 39.105;
  // Leader just ahead on the inside, third car on the outside, all three
  // abreast; the other rivals are a long way back.
  const rivals = world.cars.filter((c) => !c.isPlayer);
  placeCar(world, rivals[0], finishDist + 55, -35, 332, 3);
  placeCar(world, rivals[1], finishDist - 35, 35, 328, 3);
  placeCar(world, rivals[2], finishDist - 420, -15, 310, 3);
  placeCar(world, rivals[3], finishDist - 700, 15, 305, 3);
  placeCar(world, rivals[4], finishDist - 980, 0, 300, 3);
  // A few real steps so the HUD gaps and positions settle from the rules.
  const driver = makeDriver(world.rng, 1.0);
  for (let s = 0; s < 6; s++) {
    const input = autopilot(world, player, driver, CONFIG.fixedDt);
    stepWorld(world, input, CONFIG.fixedDt);
  }
  const speedRatio = Math.abs(player.speed) / (CONFIG.topSpeed * player.spec.topSpeed);
  return {
    world,
    screen: 'race',
    camera: followCamera(world, speedRatio),
    selection: null,
    message: 'FINAL LAP — 3-WAY BATTLE!',
  };
}

// Results: 2nd place, cars crossing the line behind the panel.
function stageFinish() {
  const world = createWorld('ember', 'falcon', 1);
  stageResults(world, 2);
  return {
    world,
    screen: 'results',
    camera: { x: world.track.points[0].x + 200, y: world.track.points[0].y - 100, zoom: 0.85 },
    selection: null,
    message: null,
  };
}

function followCamera(world, speedRatio) {
  const player = playerOf(world);
  const zoom = CONFIG.zoomNear + (CONFIG.zoomFar - CONFIG.zoomNear) * Math.min(1, speedRatio);
  return { x: player.x, y: player.y, zoom };
}

export function stageShot(name, seed) {
  void seed; // the scenes are fixed; the seed keeps the URL shape stable.
  if (name === 'title') return stageTitle();
  if (name === 'corner') return stageCorner();
  if (name === 'battle') return stageBattle();
  if (name === 'finish') return stageFinish();
  return null;
}
