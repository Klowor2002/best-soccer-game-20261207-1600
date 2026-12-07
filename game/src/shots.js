// shots.js — deterministic staged states for the screenshots.
// One job: put a fresh world (fixed seed) into the exact moment each
// screenshot names — kickoff, a through ball travelling, a rising shot
// with the keeper diving, and the goal itself — so ?shot=<name>&seed=7
// renders the same frame every time, in the browser and in the proof.

import { PITCH } from './config.js';
import { cy } from './world.js';

function place(world, team, idx, x, y, face, vx = 0, vy = 0) {
  const p = world.players.find((q) => q.team === team && q.idx === idx);
  if (!p) return null;
  p.x = x;
  p.y = y;
  p.face = face;
  p.vx = vx;
  p.vy = vy;
  return p;
}

function trail(world, points) {
  world.ball.trail = points.map(([x, y, z]) => ({ x, y, z: z || 0 }));
}

const SHOTS = {
  // Cover: kickoff under the lights, everything in formation, 0-0, 03:00.
  title(world) {
    world.kickoff(0);
    world.clock = 180;
    world.score = [0, 0];
    world.time = 1.2;
  },

  // A through ball has just been slipped between the Teal defenders; the
  // trail shows its travel and the Amber forward is running onto it.
  pass(world) {
    world.kickoff(0);
    world.clock = 137; // 02:17
    world.time = 42;
    place(world, 0, 3, 545, 428, 0.2, 30, -12); // Reza, the passer
    place(world, 0, 4, 838, 322, 0.1, 96, -18); // Elio running onto it
    place(world, 0, 2, 420, 300, 0.3);
    place(world, 0, 1, 330, 470, 0.2);
    place(world, 1, 2, 742, 300, Math.PI, -20, 10); // Teal defender, beaten
    place(world, 1, 1, 700, 486, Math.PI, -14, -8);
    place(world, 1, 3, 640, 380, Math.PI, -60, 6); // Teal midfielder pressing back
    place(world, 1, 4, 905, 452, Math.PI, -30, 0);
    const gk = place(world, 1, 0, 1152, 372, Math.PI);
    if (gk) gk.y = 372;
    const b = world.ball;
    b.owner = null;
    b.x = 716;
    b.y = 356;
    b.vx = 348;
    b.vy = -64;
    b.z = 0;
    b.spin = 2.4;
    trail(world, [
      [716, 356, 0], [694, 361, 0], [672, 366, 0], [650, 371, 0], [628, 376, 0],
      [606, 381, 0], [584, 386, 0], [562, 391, 0], [540, 396, 0],
    ]);
  },

  // The shot: struck from the edge of the box, rising toward the top of
  // the far corner, its shadow left behind on the grass, keeper diving.
  shot(world) {
    world.kickoff(0);
    world.clock = 64; // 01:04
    world.time = 96;
    place(world, 0, 4, 918, 452, -0.25, 40, -6); // Elio, the shooter
    place(world, 0, 3, 760, 330, 0.2, 55, 0);
    place(world, 0, 2, 560, 470, 0.1);
    place(world, 1, 2, 1006, 300, Math.PI, -10, 26);
    place(world, 1, 1, 1020, 520, Math.PI, -16, -20);
    place(world, 1, 3, 830, 520, Math.PI, -44, -14);
    const gk = place(world, 1, 0, 1158, 344, Math.PI, 0, 60);
    if (gk) {
      gk.dive = -1;
      gk.diveT = 0.5;
    }
    const b = world.ball;
    b.owner = null;
    b.x = 1064;
    b.y = 372;
    b.vx = 430;
    b.vy = -52;
    b.z = 76;
    b.vz = 120;
    b.spin = 5.2;
    trail(world, [
      [1064, 372, 76], [1038, 378, 62], [1012, 384, 48], [986, 390, 34],
      [960, 396, 21], [934, 402, 10], [912, 408, 2],
    ]);
  },

  // The goal: ball over the line and in the net, net rippling, confetti
  // in the air, the board already reading AMBER 1 - 0 TEAL.
  goal(world) {
    world.kickoff(0);
    world.clock = 38; // 00:38
    world.time = 141;
    world.score = [1, 0];
    world.phase = 'goal';
    world.phaseT = 0.7;
    world.lastScorer = 0;
    world.netSide = 1;
    world.netRipple = 0.72;
    world.stats.goals = 1;
    place(world, 0, 4, 1022, 420, 0, -12, 0); // scorer wheeling away
    place(world, 0, 3, 880, 330, 0.3, 50, 10); // Reza running in to celebrate
    place(world, 0, 2, 640, 480, 0.2, 30, 0);
    place(world, 1, 2, 1004, 306, Math.PI);
    place(world, 1, 1, 986, 512, Math.PI);
    const gk = place(world, 1, 0, 1146, 452, Math.PI);
    if (gk) {
      gk.dive = 1;
      gk.diveT = 0.4;
    }
    const b = world.ball;
    b.owner = null;
    b.x = PITCH.right + 18;
    b.y = cy - 12;
    b.vx = 0;
    b.vy = 0;
    b.z = 4;
    trail(world, [[PITCH.right + 18, cy - 12, 4], [PITCH.right - 6, cy - 10, 10], [PITCH.right - 30, cy - 8, 18]]);
    for (let i = 0; i < 80; i++) {
      world.confetti.push({
        x: PITCH.right + world.rng.range(-90, 30),
        y: cy + world.rng.range(-110, 90),
        vx: world.rng.range(-30, 30),
        vy: world.rng.range(-46, 20),
        rot: world.rng.range(0, Math.PI * 2),
        vr: world.rng.range(-4, 4),
        hue: world.rng.pick([46, 174, 0, 210, 330]),
        life: world.rng.range(1.2, 2.4),
      });
    }
  },
};

export function applyShot(world, name) {
  const fn = SHOTS[name] || SHOTS.title;
  fn(world);
  return name in SHOTS ? name : 'title';
}

export const SHOT_NAMES = Object.keys(SHOTS);
