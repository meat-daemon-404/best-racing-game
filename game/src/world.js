// Rules and state only: cars, laps, positions, timers, countdown,
// jump-start penalty, wrong-way detection, results. No drawing, no browser
// APIs. `step(dt, input)` advances one fixed step and returns event flags.
// Nothing allocates after creation (particle pools are pre-sized and reused).

import { CONFIG, CARS, RIVAL_COLORS } from './config.js';
import { buildTrack, nearestSample, pointAtDistance } from './track.js';
import { makeCarState, stepCar, collideCars } from './physics.js';
import { makeDriver, driveAi } from './ai.js';
import { makeRng } from './random.js';

export const EVENTS = {
  OVERTAKE: 1,
  LAP: 2,
  FINISH: 4,
  CONTACT: 8,
  OFFTRACK: 16,
  PENALTY: 32,
  POSITION: 64,
  COUNTDOWN_GO: 128,
};

export function createWorld(trackId, carId, seed) {
  const rng = makeRng(seed);
  const track = buildTrack(trackId);
  const playerSpec = CARS.find((c) => c.id === carId) ?? CARS[0];
  const cars = [];
  const drivers = [];
  // Grid: rivals take slots 0-4, the player starts last (slot 5).
  const rivalSpecs = [CARS[1], CARS[2], CARS[0], CARS[1], CARS[2]];
  for (let i = 0; i < CONFIG.cars; i++) {
    const slot = track.gridSlots[i];
    const isPlayer = i === CONFIG.cars - 1;
    const spec = isPlayer ? playerSpec : rivalSpecs[i];
    const car = makeCarState(spec, slot.x, slot.y, slot.angle);
    car.slot = i;
    car.isPlayer = isPlayer;
    car.color = isPlayer ? playerSpec.color : RIVAL_COLORS[i];
    car.dark = isPlayer ? playerSpec.dark : '#222222';
    car.number = i + 1;
    car.sampleIndex = slot.index;
    car.totalDistance = -(55 + Math.floor(i / 2) * 52);
    car.lapStartTime = 0;
    car.nextCheckpoint = 0; // absolute distance of the next sector gate
    cars.push(car);
    drivers.push(isPlayer ? null : makeDriver(rng, CONFIG.aiSpeedFactor[i]));
  }

  const world = {
    track,
    trackId,
    carId,
    seed,
    cars,
    drivers,
    rng,
    phase: 'countdown', // countdown | race | finished
    countdown: CONFIG.countdownSeconds,
    countdownShown: 3,
    raceTime: 0,
    penalty: 0,
    penaltyApplied: false,
    playerPosition: CONFIG.cars,
    playerOvertakes: 0,
    gapAhead: 0,
    gapBehind: 0,
    results: null,
    // Particles (pre-sized pools, reused, never reallocated mid-race).
    skids: [],
    smoke: [],
    sparks: [],
    smokeCursor: 0,
    sparkCursor: 0,
    wrongWayTimer: 0,
    prevPlayerLap: 1,
    prevPlayerPosition: CONFIG.cars,
    stepCount: 0,
  };
  for (let i = 0; i < CONFIG.maxSmoke; i++) world.smoke.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 8, dust: false });
  for (let i = 0; i < CONFIG.maxSparks; i++) world.sparks.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1 });
  return world;
}

function spawnSmoke(world, x, y, dust) {
  const p = world.smoke[world.smokeCursor];
  world.smokeCursor = (world.smokeCursor + 1) % world.smoke.length;
  p.x = x;
  p.y = y;
  p.vx = (world.rng() - 0.5) * 40;
  p.vy = (world.rng() - 0.5) * 40 - 12;
  p.life = p.max = dust ? 0.7 : CONFIG.smokeLife;
  p.size = dust ? 7 + world.rng() * 8 : 9 + world.rng() * 10;
  p.dust = dust;
}

function spawnSparks(world, x, y) {
  for (let k = 0; k < 5; k++) {
    const p = world.sparks[world.sparkCursor];
    world.sparkCursor = (world.sparkCursor + 1) % world.sparks.length;
    const a = world.rng() * Math.PI * 2;
    const sp = 90 + world.rng() * 160;
    p.x = x;
    p.y = y;
    p.vx = Math.cos(a) * sp;
    p.vy = Math.sin(a) * sp;
    p.life = p.max = CONFIG.sparkLife;
  }
}

function addSkid(world, car) {
  // A short segment under each rear wheel, left as the car slides.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const nx = -fy;
  const ny = fx;
  for (const side of [-1, 1]) {
    const rx = car.x - fx * 13 + nx * side * 8;
    const ry = car.y - fy * 13 + ny * side * 8;
    world.skids.push({ x1: rx, y1: ry, x2: rx - fx * car.speed * 0.016, y2: ry - fy * car.speed * 0.016, life: 5 });
  }
  if (world.skids.length > CONFIG.maxSkids) world.skids.splice(0, world.skids.length - CONFIG.maxSkids);
}

// Rank cars: finished cars first by finish time, then by distance driven.
function rankCars(world) {
  const order = [...world.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalDistance - a.totalDistance;
  });
  return order;
}

export function stepWorld(world, input, dt) {
  let events = 0;
  world.stepCount++;
  const track = world.track;
  const player = world.cars[world.cars.length - 1];
  const sampleStep = track.length / track.count;

  // --- countdown ------------------------------------------------------------
  if (world.phase === 'countdown') {
    world.countdown -= dt;
    const shown = Math.ceil(world.countdown);
    if (shown !== world.countdownShown) world.countdownShown = shown;
    // Jump start: throttle before the lights go out.
    if (!world.penaltyApplied && input.throttle > 0) {
      world.penaltyApplied = true;
      world.penalty = CONFIG.jumpStartPenaltySeconds;
      events |= EVENTS.PENALTY;
    }
    if (world.countdown <= 0) {
      world.phase = 'race';
      events |= EVENTS.COUNTDOWN_GO;
    }
    // Cars stay on the grid during the countdown.
    return events;
  }
  if (world.phase === 'finished') return events;

  world.raceTime += dt;

  // --- drive every car ------------------------------------------------------
  for (let i = 0; i < world.cars.length; i++) {
    const car = world.cars[i];
    if (car.finished) continue;
    let carInput = input;
    if (!car.isPlayer) {
      carInput = driveAi(world.drivers[i], car, track, player.totalDistance, world.raceTime, world.rng, dt);
    }
    const near = nearestSample(track, car.x, car.y);
    const drifting = stepCar(car, carInput, !near.offTrack, dt);

    // Progress along the track: nearest-sample delta, clamped so a wild
    // nearest-point jump (cutting the infield, teleporting) cannot fake a lap.
    const after = nearestSample(track, car.x, car.y);
    let d = after.index - car.sampleIndex;
    if (d < -track.count / 2) d += track.count;
    if (d > track.count / 2) d -= track.count;
    if (Math.abs(d) <= 4 && after.radial < 260) {
      car.totalDistance += d * sampleStep;
    }
    car.sampleIndex = after.index;

    // Lap counting: a lap is a full track length of driven distance.
    const lap = Math.min(CONFIG.laps, Math.floor(car.totalDistance / track.length) + 1);
    if (lap > car.lap) {
      car.lastLapTime = world.raceTime - car.lapStartTime;
      if (car.bestLapTime === 0 || car.lastLapTime < car.bestLapTime) car.bestLapTime = car.lastLapTime;
      car.lapStartTime = world.raceTime;
      car.lap = lap;
      if (car.isPlayer) events |= EVENTS.LAP;
    }
    // Checkpoints, in order, for the HUD sector dots: absolute gates every
    // eighth of a lap, so a lap is only ever completed by driving it.
    if (car.totalDistance >= car.nextCheckpoint) {
      car.checkpointsHit++;
      car.nextCheckpoint += track.length / 8;
    }

    // Wrong-way: driving backwards along the circuit.
    if (car.isPlayer) {
      if (d < 0 && car.speed > 80) world.wrongWayTimer += dt;
      else world.wrongWayTimer = Math.max(0, world.wrongWayTimer - dt * 2);
      car.wrongWay = world.wrongWayTimer > 0.8;
    }

    // Finish: cross the line after the final lap.
    if (car.totalDistance >= CONFIG.laps * track.length) {
      car.finished = true;
      car.finishTime = world.raceTime + (car.isPlayer ? world.penalty : 0);
      if (car.isPlayer) {
        world.phase = 'finished';
        events |= EVENTS.FINISH;
        world.results = buildResults(world);
      }
    }

    // Effects: skid marks and smoke while drifting, dust off-track.
    if (car.drifting && Math.abs(car.speed) > 60) {
      addSkid(world, car);
      spawnSmoke(world, car.x, car.y, false);
    }
    if (car.offTrack && Math.abs(car.speed) > 90 && world.stepCount % 3 === 0) {
      spawnSmoke(world, car.x, car.y, true);
      if (car.isPlayer) events |= EVENTS.OFFTRACK;
    }
    if (car.sparkTimer > 0) car.sparkTimer -= dt;
  }

  // --- car-car contact ------------------------------------------------------
  for (let i = 0; i < world.cars.length; i++) {
    for (let j = i + 1; j < world.cars.length; j++) {
      const a = world.cars[i];
      const b = world.cars[j];
      if (a.finished || b.finished) continue;
      if (collideCars(a, b)) {
        events |= EVENTS.CONTACT;
        spawnSparks(world, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
    }
  }

  // --- positions, gaps, overtakes -------------------------------------------
  const order = rankCars(world);
  const playerRank = order.indexOf(player) + 1;
  if (playerRank !== world.playerPosition) {
    if (playerRank < world.playerPosition) {
      world.playerOvertakes++;
      events |= EVENTS.OVERTAKE;
    }
    world.playerPosition = playerRank;
    events |= EVENTS.POSITION;
  }
  const ahead = order[playerRank - 2];
  const behind = order[playerRank];
  const pSpeed = Math.max(60, Math.abs(player.speed));
  world.gapAhead = ahead ? (ahead.totalDistance - player.totalDistance) / pSpeed : 0;
  world.gapBehind = behind ? (player.totalDistance - behind.totalDistance) / pSpeed : 0;

  // --- particles age ---------------------------------------------------------
  for (const s of world.skids) s.life -= dt;
  while (world.skids.length > 0 && world.skids[0].life <= 0) world.skids.shift();
  for (const p of world.smoke) {
    if (p.life <= 0) continue;
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.size += 14 * dt;
  }
  for (const p of world.sparks) {
    if (p.life <= 0) continue;
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  return events;
}

function buildResults(world) {
  const order = rankCars(world);
  const player = world.cars[world.cars.length - 1];
  return {
    position: order.indexOf(player) + 1,
    totalTime: player.finishTime,
    bestLap: player.bestLapTime,
    lastLap: player.lastLapTime,
    overtakes: world.playerOvertakes,
    penalty: world.penalty,
    order: order.map((c) => ({
      isPlayer: c.isPlayer,
      number: c.number,
      color: c.color,
      finishTime: c.finishTime,
      finished: c.finished,
    })),
  };
}

// Stage a finished race (for the results screenshot): assign finish times so
// the player lands in `playerPosition`, and park the cars just past the line.
export function stageResults(world, playerPosition) {
  const track = world.track;
  const player = world.cars[world.cars.length - 1];
  const others = world.cars.filter((c) => !c.isPlayer);
  const base = 118 + world.rng() * 2;
  const seq = [];
  let oi = 0;
  for (let pos = 1; pos <= CONFIG.cars; pos++) {
    if (pos === playerPosition) seq.push(player);
    else seq.push(others[oi++]);
  }
  seq.forEach((car, i) => {
    car.finished = true;
    car.finishTime = base + i * (1.1 + world.rng() * 1.2);
    car.lap = CONFIG.laps;
    car.totalDistance = CONFIG.laps * track.length + 15 + i * 8;
    car.lastLapTime = 37 + world.rng() * 4;
    car.bestLapTime = car.lastLapTime - 1 - world.rng();
    const at = pointAtDistance(track.points, track.length, 15 + i * 8);
    const nx = Math.cos(at.angle + Math.PI / 2);
    const ny = Math.sin(at.angle + Math.PI / 2);
    const side = (i % 3 - 1) * 26;
    car.x = at.x + nx * side;
    car.y = at.y + ny * side;
    car.angle = at.angle;
    car.speed = 55 + world.rng() * 35;
    car.sampleIndex = at.index;
    car.lapStartTime = 0;
  });
  world.playerOvertakes = 4;
  world.phase = 'finished';
  world.raceTime = seq[playerPosition - 1].finishTime;
  world.playerPosition = playerPosition;
  const playerCar = world.cars[world.cars.length - 1];
  playerCar.lapStartTime = world.raceTime - playerCar.lastLapTime;
  world.results = buildResults(world);
}

// Lap time formatter: m:ss.mmm
export function formatTime(t) {
  if (!t || t <= 0 || !Number.isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t - Math.floor(t)) * 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

// Where a car sits on the track, for the minimap and the racing line.
export function carTrackPoint(world, car) {
  return pointAtDistance(world.track.points, world.track.length, car.totalDistance);
}
