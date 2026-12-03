// Apex Drift — every tuning number and colour in one place.
// The world is a fixed logical rectangle; the camera follows the player car
// and zooms out a little as speed rises. Physics runs on a fixed 1/60 s step.

export const CONFIG = {
  // World and view.
  worldWidth: 2400,
  worldHeight: 1600,
  viewWidth: 1280,
  viewHeight: 800,
  fixedDt: 1 / 60,
  trackWidth: 116,
  halfTrack: 58,

  // Race shape.
  laps: 3,
  cars: 6,
  countdownSeconds: 3,
  jumpStartPenaltySeconds: 3,

  // Player car (Falcon baseline; per-car multipliers live in CARS).
  topSpeed: 345, // px/s
  accel: 265, // px/s^2
  brake: 430, // px/s^2
  reverseTopSpeed: 90, // px/s
  steerRate: 2.9, // rad/s at full lock and full speed factor
  grip: 3.4, // 1/s — how fast lateral slip is scrubbed off
  driftGrip: 1.05, // 1/s while the handbrake is held
  driftSteerBoost: 1.35, // extra turn while drifting
  offTrackDrag: 0.55, // speed multiplier while on grass/runoff
  offTrackGrip: 1.6,
  collisionBounce: 0.45,

  // AI.
  aiSpeedFactor: [0.965, 0.945, 0.925, 0.905, 0.885], // per rival, fastest first
  aiCornerLookahead: 0.55, // seconds of travel to scan for curvature
  aiMistakeChance: 0.012, // per second, per rival: run wide for a while
  rubberBandBehind: 1.035, // rivals behind the player gain a little
  rubberBandAhead: 0.975, // rivals ahead of the player lose a little

  // Camera.
  zoomNear: 0.92,
  zoomFar: 0.66,
  cameraLerp: 5.0,

  // Particles.
  maxSkids: 700,
  maxSmoke: 220,
  maxSparks: 60,
  smokeLife: 0.9,
  sparkLife: 0.45,
};

// The three cars. Handling numbers multiply the Falcon baseline above.
export const CARS = [
  {
    id: 'falcon',
    name: 'Falcon',
    blurb: 'Balanced — the all-rounder',
    color: '#ff4d2e',
    dark: '#b3270f',
    topSpeed: 1.0,
    accel: 1.0,
    grip: 1.0,
    steer: 1.0,
  },
  {
    id: 'wasp',
    name: 'Wasp',
    blurb: 'Quick off the line, lower top speed',
    color: '#ffc233',
    dark: '#b57f00',
    topSpeed: 0.94,
    accel: 1.22,
    grip: 0.92,
    steer: 1.12,
  },
  {
    id: 'rhino',
    name: 'Rhino',
    blurb: 'Heavy — high top speed, slow to turn',
    color: '#3f8cff',
    dark: '#174a9e',
    topSpeed: 1.07,
    accel: 0.88,
    grip: 1.08,
    steer: 0.82,
  },
];

// Rival liveries (the player always drives the chosen car).
export const RIVAL_COLORS = ['#2fd67a', '#b46bff', '#ff7ad9', '#e8e8e8', '#22c8d8'];

export const TRACKS = [
  { id: 'ember', name: 'Ember Ring', blurb: 'Technical — two hairpins, one sweeper' },
  { id: 'coast', name: 'Coast Loop', blurb: 'Fast — long sweepers, flat out' },
];

// Palette: one cohesive dusk-race look, high contrast against the asphalt.
export const PALETTE = {
  grass: '#3f7a34',
  grassDark: '#356b2c',
  grassLight: '#4c8a3e',
  runoff: '#c9a86a',
  asphalt: '#3a3d44',
  asphaltEdge: '#2c2e34',
  kerbRed: '#d93b2b',
  kerbWhite: '#f2ede2',
  centreLine: '#e8c33a',
  racingLine: 'rgba(255,255,255,0.55)',
  startLine: '#ffffff',
  hudPanel: 'rgba(12,16,22,0.78)',
  hudText: '#f5f2e8',
  hudAccent: '#ffc233',
  hudDim: '#aab3c0',
  title: '#ffd23e',
  panel: 'rgba(10,14,20,0.88)',
  panelBorder: '#ffd23e',
  smoke: 'rgba(210,210,205,0.55)',
  dust: 'rgba(201,168,106,0.6)',
  spark: '#ffe066',
};
