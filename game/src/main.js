// Boot and the one loop: read input every frame, advance the world in fixed
// 1/60 s steps, paint. Screens: title/select, countdown, race, paused,
// results. `?shot=` stages a deterministic screenshot scene instead of
// normal play; painting twice then setting window.__shotReady signals the
// screenshot tool. Best result persists in localStorage.

import { CONFIG, CARS, TRACKS } from './config.js';
import { createWorld, stepWorld, formatTime, EVENTS } from './world.js';
import { createInput, inside } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';
import {
  drawWorld,
  drawHud,
  drawCountdown,
  drawSpeedLines,
  drawTitle,
  drawResults,
  drawPaused,
} from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = createInput();
input.attach(canvas);
const audio = createAudio();

const BEST_KEY = 'apex-drift-best-v1';

// --- screens ---------------------------------------------------------------

let screen = 'title'; // title | race | paused | results
let selection = { carId: 'falcon', trackId: 'ember', carRects: [], trackRects: [], startRect: null, bestText: '' };
let world = createWorld('ember', 'falcon', 20261203);
let camera = { x: CONFIG.worldWidth / 2, y: CONFIG.worldHeight / 2, zoom: 0.6 };
let titleCamera = { x: CONFIG.worldWidth / 2, y: CONFIG.worldHeight / 2, zoom: 0.48 };
let accumulator = 0;
let lastTime = 0;
let message = null;
let messageTimer = 0;
let lastCountdownShown = 3;
let shot = null; // staged scene, when ?shot= is present

function loadBestText() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return '';
    const best = JSON.parse(raw);
    return `Best result: ${best.position} place on ${best.trackName} — ${formatTime(best.totalTime)}`;
  } catch {
    return '';
  }
}

function saveBest() {
  if (!world.results) return;
  try {
    const trackName = TRACKS.find((t) => t.id === world.trackId)?.name ?? world.trackId;
    const prev = JSON.parse(localStorage.getItem(BEST_KEY) ?? 'null');
    const cur = { position: world.results.position, totalTime: world.results.totalTime, trackName };
    if (!prev || cur.position < prev.position || (cur.position === prev.position && cur.totalTime < prev.totalTime)) {
      localStorage.setItem(BEST_KEY, JSON.stringify(cur));
    }
  } catch {
    // Best-result persistence is a nicety; never break the race for it.
  }
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function flash(text, seconds = 2) {
  message = text;
  messageTimer = seconds;
}

function startRace() {
  audio.ensure();
  audio.resume();
  world = createWorld(selection.trackId, selection.carId, (Math.random() * 0xffffffff) >>> 0);
  screen = 'race';
  accumulator = 0;
  lastCountdownShown = 3;
  camera.x = world.cars[world.cars.length - 1].x;
  camera.y = world.cars[world.cars.length - 1].y;
  camera.zoom = CONFIG.zoomNear;
  announce(`Race started on ${TRACKS.find((t) => t.id === selection.trackId)?.name}. Three laps, six cars. Good luck.`);
}

// --- title-screen input ------------------------------------------------------

function cycle(list, current, dir) {
  const i = list.findIndex((c) => c.id === current);
  return list[(i + dir + list.length) % list.length].id;
}

function previewSelection(carId, trackId) {
  selection.carId = carId;
  selection.trackId = trackId;
  world = createWorld(trackId, carId, 20261203);
  const car = CARS.find((c) => c.id === carId);
  const track = TRACKS.find((t) => t.id === trackId);
  announce(`${car.name} on ${track.name} selected.`);
}

function titleInput() {
  const click = input.takeClick();
  if (click) {
    for (let i = 0; i < selection.carRects.length; i++) {
      if (inside(click, selection.carRects[i])) {
        previewSelection(CARS[i].id, selection.trackId);
        audio.ensure();
        return;
      }
    }
    for (let i = 0; i < selection.trackRects.length; i++) {
      if (inside(click, selection.trackRects[i])) {
        previewSelection(selection.carId, TRACKS[i].id);
        return;
      }
    }
    if (inside(click, selection.startRect)) {
      startRace();
      return;
    }
  }
  let { carId, trackId } = selection;
  if (input.wasPressed('ArrowLeft', 'a')) carId = cycle(CARS, carId, -1);
  if (input.wasPressed('ArrowRight', 'd')) carId = cycle(CARS, carId, 1);
  if (input.wasPressed('ArrowUp', 'w')) trackId = cycle(TRACKS, trackId, -1);
  if (input.wasPressed('ArrowDown', 's')) trackId = cycle(TRACKS, trackId, 1);
  if (carId !== selection.carId || trackId !== selection.trackId) previewSelection(carId, trackId);
  if (input.wasPressed(' ', 'Enter')) startRace();
}

// --- race input and events ---------------------------------------------------

function raceInput() {
  if (input.wasPressed('p', 'P', 'Escape')) {
    screen = 'paused';
    announce('Paused.');
    return;
  }
  if (input.wasPressed('m', 'M')) {
    const muted = audio.toggleMute();
    announce(muted ? 'Sound muted.' : 'Sound on.');
  }
}

function handleEvents(events) {
  const player = world.cars[world.cars.length - 1];
  if (events & EVENTS.COUNTDOWN_GO) {
    audio.countdown(true);
    announce('Go!');
  }
  if (events & EVENTS.PENALTY) {
    flash(`JUMP START — +${world.penalty}s PENALTY`, 3);
    announce(`Jump start. ${world.penalty} second penalty.`);
  }
  if (events & EVENTS.LAP) {
    flash(`LAP ${player.lap} — last ${formatTime(player.lastLapTime)}`, 2);
    announce(`Lap ${player.lap} of ${CONFIG.laps}.`);
  }
  if (events & EVENTS.OVERTAKE) {
    flash(`P${world.playerPosition} — OVERTAKE!`, 1.6);
    announce(`Now in position ${world.playerPosition}.`);
  }
  if (events & EVENTS.CONTACT) audio.thud();
  if (events & EVENTS.FINISH) {
    screen = 'results';
    audio.fanfare();
    saveBest();
    selection.bestText = loadBestText();
    announce(`Finished ${world.results.position} of ${CONFIG.cars} in ${formatTime(world.results.totalTime)}.`);
  }
}

// --- camera ------------------------------------------------------------------

function updateCamera(dt) {
  const player = world.cars[world.cars.length - 1];
  const speedRatio = Math.min(1, Math.abs(player.speed) / (CONFIG.topSpeed * player.spec.topSpeed));
  const targetZoom = CONFIG.zoomNear + (CONFIG.zoomFar - CONFIG.zoomNear) * speedRatio;
  const k = Math.min(1, CONFIG.cameraLerp * dt);
  camera.x += (player.x - camera.x) * k;
  camera.y += (player.y - camera.y) * k;
  camera.zoom += (targetZoom - camera.zoom) * k;
}

// --- paint -------------------------------------------------------------------

function paint() {
  ctx.clearRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  if (screen === 'title') {
    // Wide shot of the circuit as the backdrop.
    drawWorld(ctx, world, titleCamera);
    selection.bestText = loadBestText();
    drawTitle(ctx, world, selection, { x: input.mouseX, y: input.mouseY });
    drawHud(ctx, world, null);
    return;
  }
  const player = world.cars[world.cars.length - 1];
  const speedRatio = Math.min(1, Math.abs(player.speed) / (CONFIG.topSpeed * player.spec.topSpeed));
  drawWorld(ctx, world, camera);
  drawSpeedLines(ctx, speedRatio);
  drawHud(ctx, world, message);
  if (screen === 'race') drawCountdown(ctx, world);
  if (screen === 'paused') drawPaused(ctx);
  if (screen === 'results') drawResults(ctx, world);
}

// --- frame -------------------------------------------------------------------

function frame(time) {
  const dt = Math.min(0.1, (time - lastTime) / 1000 || 0);
  lastTime = time;
  if (messageTimer > 0) {
    messageTimer -= dt;
    if (messageTimer <= 0) message = null;
  }

  if (screen === 'title') {
    titleInput();
  } else if (screen === 'race') {
    raceInput();
    if (screen === 'race') {
      // Countdown beeps on each light.
      if (world.phase === 'countdown' && world.countdownShown !== lastCountdownShown) {
        lastCountdownShown = world.countdownShown;
        if (world.countdownShown > 0) audio.countdown(false);
      }
      accumulator += dt;
      while (accumulator >= CONFIG.fixedDt) {
        accumulator -= CONFIG.fixedDt;
        const events = stepWorld(world, input.drive(), CONFIG.fixedDt);
        handleEvents(events);
        if (screen !== 'race') break;
      }
      updateCamera(dt);
      const player = world.cars[world.cars.length - 1];
      audio.update(Math.min(1, Math.abs(player.speed) / (CONFIG.topSpeed * player.spec.topSpeed)), player.drifting);
    }
  } else if (screen === 'paused') {
    if (input.wasPressed('p', 'P', 'Escape')) {
      screen = 'race';
      announce('Resumed.');
    }
  } else if (screen === 'results') {
    if (input.wasPressed('r', 'R')) startRace();
    if (input.wasPressed('Escape')) screen = 'title';
  }
  if (input.wasPressed('m', 'M') && screen !== 'race') {
    const muted = audio.toggleMute();
    announce(muted ? 'Sound muted.' : 'Sound on.');
  }

  paint();
  input.endFrame();
  requestAnimationFrame(frame);
}

// Pause when the tab hides mid-race.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'race') {
    screen = 'paused';
    announce('Paused.');
  }
});

// --- boot ----------------------------------------------------------------------

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
if (shotName) {
  shot = stageShot(shotName, Number(params.get('seed') ?? 1));
  if (shot) {
    world = shot.world;
    screen = shot.screen === 'title' ? 'title' : shot.screen === 'results' ? 'results' : 'race';
    camera = shot.camera;
    if (shot.screen === 'title') titleCamera = shot.camera;
    selection = { ...selection, ...shot.selection };
    message = shot.message;
    // Paint twice, then signal the screenshot tool.
    paint();
    paint();
    window.__shotReady = true;
  } else {
    requestAnimationFrame(frame);
  }
} else {
  selection.bestText = loadBestText();
  requestAnimationFrame(frame);
}
