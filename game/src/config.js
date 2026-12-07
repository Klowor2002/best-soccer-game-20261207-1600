// config.js — every tuning number, colour and team sheet for Floodlight Derby.
// One job: hold the constants the rest of the game reads, so a balance change
// is a one-line edit here and never a hunt through the physics or the art.

export const VIEW = { width: 1280, height: 720 };

// The pitch is drawn inside the stands. All world units are canvas pixels.
export const PITCH = {
  left: 96,
  right: 1184,
  top: 128,
  bottom: 664,
  goalDepth: 30,        // how far each goal box sticks out past the line
  goalMouth: 128,       // opening height of each goal
  boxDepth: 118,        // penalty box depth from each goal line
  boxHeight: 300,       // penalty box height
  sixDepth: 44,         // six-yard box depth
  sixHeight: 168,
  spotDist: 82,         // penalty spot distance from the line
  circleRadius: 74,     // centre circle
};

export const MATCH = {
  seconds: 180,         // a three-minute match, first whistle to full time
  goalCelebration: 2.6, // seconds the net ripples before the restart
  kickoffPause: 0.9,    // a breath at the centre spot after every goal
};

export const BALL = {
  radius: 10, // drawn at 10 px plus a halo, so it pops at contact-sheet size
  friction: 1.0,        // wet grass still bites: a driven pass slows enough
                        // for its receiver to run onto it (speed ~ e^-t)
  airDrag: 0.12,
  bounceKeep: 0.46,     // vertical speed kept when the ball lands
  gravity: 620,         // px/s^2 pulling a lifted ball back to the grass
  dribbleDist: 17,      // where the carrier keeps the ball, ahead of the feet
  pickupDist: 15,       // how close a player must be to collect a loose ball
};

export const PLAYER = {
  radius: 13,
  walk: 118,            // px/s, top speed without the ball
  carry: 104,           // px/s, top speed dribbling
  sprintBoost: 1.52,    // sprint multiplier while stamina lasts
  accel: 720,           // px/s^2 toward the desired velocity
  staminaDrain: 0.34,   // per second while sprinting
  staminaRegen: 0.16,   // per second while not sprinting
  staminaFloor: 0.12,   // an exhausted player still jogs
  tackleRange: 24,
  tackleCooldown: 1.1,
  passSpeed: 430,
  throughSpeed: 380,
  shotSpeed: 560,
};

export const PALETTE = {
  night: '#070d1a',
  standDark: '#0d1524',
  standRow: '#131e33',
  grassA: '#1d5c2e',
  grassB: '#175026',
  grassWet: '#2a7a3c',
  line: 'rgba(240,248,240,0.92)',
  flood: 'rgba(255,244,196,0.16)',
  amber: '#f5a301',
  amberDark: '#b97a00',
  teal: '#0fb5a8',
  tealDark: '#077a72',
  skinTones: ['#f2c79b', '#c98d5e', '#8a5a33', '#6e4525', '#ffd9ae'],
  board: '#0a1220',
  boardEdge: '#f5a301',
  chalk: '#f4f7f2',
};

// Two five-a-side sheets. Formation spots are fractions of the pitch:
// x 0 is the team's own goal line, x 1 the far one; y 0 top, y 1 bottom.
// Amber defends the left goal and attacks the right one.
export const TEAMS = [
  {
    id: 'amber',
    name: 'AMBER',
    shirt: PALETTE.amber,
    shirtDark: PALETTE.amberDark,
    shorts: '#15161c',
    socks: '#f5a301',
    keeperShirt: '#d8365d',
    players: [
      { num: 1, tag: 'KIP', role: 'gk', spot: [0.035, 0.50] },
      { num: 4, tag: 'BARA', role: 'df', spot: [0.24, 0.30] },
      { num: 5, tag: 'OKON', role: 'df', spot: [0.24, 0.70] },
      { num: 8, tag: 'REZA', role: 'mf', spot: [0.44, 0.50] },
      { num: 10, tag: 'ELIO', role: 'fw', spot: [0.485, 0.44] },
    ],
  },
  {
    id: 'teal',
    name: 'TEAL',
    shirt: PALETTE.teal,
    shirtDark: PALETTE.tealDark,
    shorts: '#eef2ee',
    socks: '#0fb5a8',
    keeperShirt: '#2745c9',
    players: [
      { num: 1, tag: 'SORA', role: 'gk', spot: [0.035, 0.50] },
      { num: 3, tag: 'VANE', role: 'df', spot: [0.24, 0.68] },
      { num: 6, tag: 'IBRA', role: 'df', spot: [0.24, 0.32] },
      { num: 7, tag: 'MILO', role: 'mf', spot: [0.44, 0.56] },
      { num: 9, tag: 'TARO', role: 'fw', spot: [0.485, 0.56] },
    ],
  },
];

export const CONTROLS_TEXT =
  'Move WASD / arrows · Sprint SHIFT · Pass SPACE · Through ball X or click · Shoot K · Tackle SPACE when defending · R restarts';
