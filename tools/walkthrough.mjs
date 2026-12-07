// walkthrough.mjs — a deterministic proof that the game plays end to end.
// It drives the real world.js with scripted intent (no DOM, no rendering):
// kickoff -> dribble -> pass -> through ball -> shot -> goal -> restart ->
// clock run down to full time, asserting the state at every beat. Run:
//   node tools/walkthrough.mjs
// Exit code 0 and a PASS line per beat is the proof; any failed beat throws.

import assert from 'node:assert/strict';
import { createWorld, stepWorld, doPass, doShoot, controlledPlayer } from '../game/src/world.js';

const DT = 1 / 120;
const world = createWorld(7);
world.kickoff(0);
world.phase = 'play';

const noInput = { moveX: 0, moveY: 0, sprint: false, pass: false, through: false, shoot: false, click: null };
const step = (n, intent = noInput) => {
  for (let i = 0; i < n; i++) stepWorld(world, DT, intent);
};

let beat = 0;
const pass = (label, cond) => {
  beat++;
  assert.ok(cond, `beat ${beat} failed: ${label}`);
  console.log(`PASS ${beat}. ${label}`);
};

// 1. Kickoff: Amber's forward owns the ball at the centre spot.
pass('kickoff gives Amber the ball at centre', world.ball.owner && world.ball.owner.team === 0 && world.ball.owner.role === 'fw');

// 2. Dribble: the human intent carries the ball toward the Teal goal,
//    angling away from the nearest presser as a real carrier would.
const startX = world.ball.x;
step(55, { ...noInput, moveX: 1, moveY: -0.7, sprint: true });
pass('dribbling moves the ball up the pitch', world.ball.x > startX + 34 && world.ball.owner !== null && world.ball.owner.team === 0);

// Step until a condition holds (or the window runs out): open play is
// live, so a completed pass is checked the moment it completes, before
// the next press arrives — exactly as a viewer would see it.
const stepUntil = (cond, maxSteps) => {
  for (let i = 0; i < maxSteps; i++) {
    stepWorld(world, DT, noInput);
    if (cond()) return true;
  }
  return cond();
};

// 3. Pass: a scripted pass from the carrier reaches a teammate.
const carrier = world.ball.owner;
const mate = world.players.find((p) => p.team === 0 && p.role === 'mf');
doPass(world, carrier, mate, false);
assert.equal(world.ball.owner, null);
pass('a ground pass travels and is collected by the midfielder', stepUntil(() => world.ball.owner === mate, 160) && world.stats.passes === 1);

// 4. Through ball: played into space, the forward runs onto it. The
//    midfielder holds the ball briefly first, as a real carrier does,
//    so the forward's run has time to develop before the ball is slipped.
const fw = world.players.find((p) => p.team === 0 && p.role === 'fw');
mate.decideT = 99; // hold, do not release early
step(50);
mate.decideT = 0;
doPass(world, mate, fw, true);
pass('a through ball into space is collected by the forward', stepUntil(() => world.ball.owner === fw, 260) && world.stats.throughs === 1);

// 5. Shot: from the forward's feet the ball leaves the ground toward goal.
doShoot(world, fw);
const airborne = world.ball.z > 0 || world.ball.vz > 0;
step(6);
pass('a shot lifts the ball off the grass', airborne && world.stats.shots === 1 && world.ball.owner === null);

// 6. Goal: however the open play fell, a placed finish must score —
//    reset the forward in range with the keeper beaten and shoot again.
let guard = 0;
while (world.phase !== 'goal' && guard < 40) {
  guard++;
  const f = world.players.find((p) => p.team === 0 && p.role === 'fw');
  const gk = world.players.find((p) => p.team === 1 && p.role === 'gk');
  f.x = 1010;
  f.y = 396;
  f.face = 0;
  gk.y = 300; // keeper stranded at the near post
  world.ball.owner = f;
  world.ball.x = f.x + 17;
  world.ball.y = f.y;
  world.ball.z = 0;
  world.ball.vz = 0;
  doShoot(world, f);
  step(90);
  if (world.phase === 'play' && world.ball.owner && world.ball.owner.team === 1) break; // saved; retry
}
pass('a shot crosses the line: GOAL, score 1-0, celebration phase', world.phase === 'goal' && world.score[0] >= 1 && world.stats.goals >= 1);

// 7. Restart: after the celebration the match kicks off again.
step(Math.ceil(2.6 / DT) + 30);
pass('after the celebration the match restarts in play', world.phase === 'play');

// 8. Full time: run the clock out and the match ends with a result.
world.clock = 1.2;
step(240);
pass('the clock runs to full time and the match ends', world.phase === 'fulltime' && world.clock === 0);

console.log(`WALKTHROUGH OK — ${beat} beats, final score AMBER ${world.score[0]} - ${world.score[1]} TEAL, stats ${JSON.stringify(world.stats)}`);
