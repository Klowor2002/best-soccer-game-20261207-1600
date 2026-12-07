// world.js — the match itself: teams, ball physics, AI, stamina, clock.
// One job: advance a deterministic match state by fixed steps. It knows
// nothing about the DOM or drawing, so the walkthrough proof can play a
// whole match in Node and the renderer can stage any state it is given.
//
// Play model: Amber is the human side. The controlled Amber player is the
// carrier when Amber has the ball, else the Amber player nearest the ball.
// Everyone else follows a small role brain: keep formation, make a run when
// your side attacks, press the carrier when theirs does, and keepers guard
// their line and dive at shots.

import { BALL, MATCH, PITCH, PLAYER, TEAMS } from './config.js';
import { clamp, dist, makeRng } from './rng.js';

const cx = (PITCH.left + PITCH.right) / 2;
const cy = (PITCH.top + PITCH.bottom) / 2;
const mouthTop = cy - PITCH.goalMouth / 2;
const mouthBot = cy + PITCH.goalMouth / 2;

export function spotToXY(teamIdx, spot) {
  // Formation fractions are written from the team's own goal: mirror Teal.
  const fx = teamIdx === 0 ? spot[0] : 1 - spot[0];
  return {
    x: PITCH.left + fx * (PITCH.right - PITCH.left),
    y: PITCH.top + spot[1] * (PITCH.bottom - PITCH.top),
  };
}

export function createWorld(seed = 7) {
  const rng = makeRng(seed);
  const players = [];
  TEAMS.forEach((team, ti) => {
    team.players.forEach((sheet, pi) => {
      const home = spotToXY(ti, sheet.spot);
      players.push({
        team: ti,
        idx: pi,
        num: sheet.num,
        tag: sheet.tag,
        role: sheet.role,
        home,
        x: home.x,
        y: home.y,
        vx: 0,
        vy: 0,
        face: ti === 0 ? 0 : Math.PI, // radians, 0 = facing right
        stamina: 1,
        speedPhase: rng.range(0, Math.PI * 2),
        tackleCd: 0,
        dive: 0, // keepers: -1 dives up the screen, +1 down, 0 stays
        diveT: 0,
      });
    });
  });

  const world = {
    rng,
    players,
    ball: { x: cx, y: cy, vx: 0, vy: 0, z: 0, vz: 0, owner: null, trail: [], spin: 0 },
    score: [0, 0],
    clock: MATCH.seconds,
    phase: 'title', // title | play | goal | fulltime
    phaseT: 0,
    lastScorer: -1,
    netRipple: 0,
    netSide: 0,
    confetti: [],
    events: [], // drained by main.js for sound: kick, goal, whistle...
    stats: { passes: 0, throughs: 0, shots: 0, goals: 0 },
    touchCooldown: 0,
  };

  world.kickoff = (concedingTeam) => {
    players.forEach((p) => {
      p.x = p.home.x;
      p.y = p.home.y;
      p.vx = 0;
      p.vy = 0;
      p.dive = 0;
      p.diveT = 0;
    });
    // The side not taking the kickoff starts outside the centre circle,
    // as the laws require — no instant tackle off the restart.
    for (const p of players) {
      if (p.team === concedingTeam || p.role === 'gk') continue;
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < 92) {
        const s = 92 / Math.max(20, d);
        p.x = cx + dx * s;
        p.y = cy + dy * s;
      }
    }
    const b = world.ball;
    b.x = cx;
    b.y = cy;
    b.vx = 0;
    b.vy = 0;
    b.z = 0;
    b.vz = 0;
    b.trail.length = 0;
    // The side that conceded takes the restart: its forward owns the ball.
    const taker = players.find((p) => p.team === concedingTeam && p.role === 'fw');
    b.owner = taker || null;
    world.phase = 'play';
    world.phaseT = 0;
  };

  return world;
}

function emit(world, name, data) {
  world.events.push({ name, ...data });
}

function teamDir(team) {
  return team === 0 ? 1 : -1; // Amber attacks right, Teal left
}

function goalX(teamAttacking) {
  return teamAttacking === 0 ? PITCH.right : PITCH.left;
}

function ownGoalX(team) {
  return team === 0 ? PITCH.left : PITCH.right;
}

function nearestPlayer(world, team, x, y, exclude) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (p.team !== team || p === exclude || p.role === 'gk') continue;
    const d = dist(x, y, p.x, p.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

export function controlledPlayer(world) {
  // The human plays outfield only: the keeper is always the AI's, even
  // when he has the ball (he clears it himself, on his own timer).
  const b = world.ball;
  if (b.owner && b.owner.team === 0 && b.owner.role !== 'gk') return b.owner;
  return nearestPlayer(world, 0, b.x, b.y, null) || world.players[3];
}

function looseBallTarget(world, p) {
  // Intercept point: where the ball will be shortly, not where it is.
  // The lead uses the drag integral, so the prediction slows with the ball
  // instead of overshooting the point a driven pass actually reaches.
  const b = world.ball;
  const t = clamp(dist(p.x, p.y, b.x, b.y) / 240, 0, 0.95);
  const lead = (1 - Math.exp(-BALL.friction * t)) / BALL.friction;
  return { x: b.x + b.vx * lead, y: b.y + b.vy * lead };
}

function movePlayer(world, p, tx, ty, dt, wantSprint, topSpeed) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  let speed = 0;
  if (d > 3) {
    const sprinting = wantSprint && p.stamina > PLAYER.staminaFloor;
    speed = topSpeed * (sprinting ? PLAYER.sprintBoost : 1);
    speed *= 0.45 + 0.55 * p.stamina; // tired legs are slower legs
    if (sprinting && d > 26) p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
    const ux = dx / d;
    const uy = dy / d;
    p.vx += clamp(ux * speed - p.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
    p.vy += clamp(uy * speed - p.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
    p.face = Math.atan2(p.vy, p.vx);
  } else {
    p.vx *= Math.max(0, 1 - 10 * dt);
    p.vy *= Math.max(0, 1 - 10 * dt);
  }
  if (!wantSprint) p.stamina = Math.min(1, p.stamina + PLAYER.staminaRegen * dt);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = clamp(p.x, PITCH.left - 14, PITCH.right + 14);
  p.y = clamp(p.y, PITCH.top + 8, PITCH.bottom - 8);
  p.speedPhase += Math.hypot(p.vx, p.vy) * dt * 0.11;
  if (p.tackleCd > 0) p.tackleCd -= dt;
}

function kickBall(world, from, vx, vy, lift, statName) {
  const b = world.ball;
  b.owner = null;
  b.x = from.x + Math.cos(from.face) * (PLAYER.radius + 4);
  b.y = from.y + Math.sin(from.face) * (PLAYER.radius + 4);
  b.vx = vx;
  b.vy = vy;
  b.vz = lift;
  b.z = Math.max(b.z, 0.1);
  world.touchCooldown = 0.22;
  if (statName) world.stats[statName]++;
  emit(world, 'kick', { power: clamp(Math.hypot(vx, vy) / 600, 0.2, 1) });
}

export function doPass(world, carrier, target, through = false) {
  // A through ball is played into the space the receiver is running into,
  // a plain pass to his feet. Both travel visibly along the ground. The
  // aim point leads the receiver by the ball's own flight time, so the
  // pass arrives where he will be, not where he was when it was struck.
  const speed = through ? PLAYER.throughSpeed : PLAYER.passSpeed;
  const d0 = Math.max(24, dist(carrier.x, carrier.y, target.x, target.y));
  const leadT = d0 / speed + (through ? 0.16 : 0);
  const tx = target.x + target.vx * leadT + (through ? teamDir(carrier.team) * 26 : 0);
  const ty = target.y + target.vy * leadT;
  const d = Math.max(24, dist(carrier.x, carrier.y, tx, ty));
  const t = d / speed;
  kickBall(world, carrier, (tx - carrier.x) / t, (ty - carrier.y) / t, 0, through ? 'throughs' : 'passes');
  world.ball.intended = target;
}

export function doShoot(world, carrier) {
  const gx = goalX(carrier.team);
  const dir = teamDir(carrier.team);
  // Aim at the far corner the keeper is not covering.
  const keeper = world.players.find((p) => p.team !== carrier.team && p.role === 'gk');
  const aimY = keeper && keeper.y < cy ? mouthBot - 16 : mouthTop + 16;
  const dx = gx + dir * 12 - carrier.x;
  const dy = aimY - carrier.y;
  const d = Math.max(40, Math.hypot(dx, dy));
  const t = d / PLAYER.shotSpeed;
  kickBall(world, carrier, dx / t, dy / t, world.rng.range(150, 245), 'shots');
  world.ball.intended = null;
}

function aiFor(world, p, dt) {
  const b = world.ball;
  const myBall = b.owner && b.owner.team === p.team;
  const theirBall = b.owner && b.owner.team !== p.team;
  const dir = teamDir(p.team);

  if (p.role === 'gk') {
    const gx = ownGoalX(p.team);
    const threat = b.x * dir < cx * dir ? 1 : 0.35; // ball on my half?
    const ty = clamp(b.y, mouthTop + 6, mouthBot - 6);
    // Dive: a fast ball coming at my goal. The keeper commits to the
    // shot's crossing point on his line and throws himself at it at full
    // stretch — a dive is a lunge, not a jog, so it moves him directly.
    if (p.diveT <= 0 && Math.sign(b.vx) === -dir && Math.abs(b.vx) > 280 && Math.abs(b.x - gx) < 245) {
      const flight = Math.abs(b.x - gx) / Math.max(60, Math.abs(b.vx));
      p.diveTargetY = clamp(b.y + b.vy * flight, mouthTop + 4, mouthBot - 4);
      p.dive = p.diveTargetY > p.y ? 1 : -1;
      p.diveT = 0.62;
    }
    if (p.diveT > 0) {
      p.diveT -= dt;
      const dy = (p.diveTargetY ?? p.y) - p.y;
      p.y += clamp(dy, -335 * dt, 335 * dt);
      return { x: gx + dir * 10, y: p.y, sprint: false, speed: 60 };
    }
    p.dive = 0;
    // Step a little off the line toward an advancing ball to narrow the angle.
    const stepOut = Math.abs(b.x - gx) < 300 ? 22 : 10;
    return { x: gx + dir * stepOut, y: lerpHome(p, ty, threat), sprint: false, speed: 175 };
  }

  if (b.owner === p) {
    // Carrier: drive at goal; decide to release the ball on a timer the
    // caller (stepAI) manages through p.decideT.
    return { x: goalX(p.team), y: cy + Math.sin(p.idx * 2.1) * 60, sprint: true, speed: PLAYER.carry };
  }

  if (myBall) {
    // Make a run: forwards push into space ahead of the carrier, the other
    // midfielder offers a lane, defenders hold a high line.
    const ahead = p.role === 'df' ? 0.16 : 0.34;
    const tx = clamp(b.x + dir * (PITCH.right - PITCH.left) * ahead, PITCH.left + 30, PITCH.right - 30);
    const lane = p.role === 'fw' ? (p.idx % 2 === 0 ? -120 : 120) : (p.home.y - cy) * 0.7;
    return { x: tx, y: clamp(cy + lane + Math.sin(world.time * 0.7 + p.idx * 1.7) * 22, PITCH.top + 26, PITCH.bottom - 26), sprint: p.role !== 'df', speed: PLAYER.walk };
  }

  if (theirBall) {
    // Press: the nearest chases the carrier, the next screens the goal side,
    // the rest fall back toward their spots, shifted toward the ball.
    const carrier = b.owner;
    const mates = world.players.filter((q) => q.team === p.team && q.role !== 'gk')
      .sort((a, z) => dist(a.x, a.y, carrier.x, carrier.y) - dist(z.x, z.y, carrier.x, carrier.y));
    if (mates[0] === p) return { x: carrier.x, y: carrier.y, sprint: true, speed: PLAYER.walk };
    if (mates[1] === p) {
      const gx = ownGoalX(p.team);
      return { x: (carrier.x + gx) / 2, y: (carrier.y + cy) / 2, sprint: false, speed: PLAYER.walk };
    }
    return { x: p.home.x + (b.x - cx) * 0.22, y: p.home.y + (b.y - cy) * 0.22, sprint: false, speed: PLAYER.walk };
  }

  // Loose ball: the closest two on each side contest it.
  const mates = world.players.filter((q) => q.team === p.team && q.role !== 'gk')
    .sort((a, z) => dist(a.x, a.y, b.x, b.y) - dist(z.x, z.y, b.x, b.y));
  if (mates[0] === p || mates[1] === p) {
    const t = looseBallTarget(world, p);
    return { x: t.x, y: t.y, sprint: true, speed: PLAYER.walk };
  }
  return { x: p.home.x + (b.x - cx) * 0.18, y: p.home.y + (b.y - cy) * 0.18, sprint: false, speed: PLAYER.walk };
}

function lerpHome(p, ty, weight) {
  return p.home.y + (ty - p.home.y) * weight;
}

function carrierDecision(world, p, dt) {
  p.decideT = (p.decideT ?? world.rng.range(0.5, 1.1)) - dt;
  const gx = goalX(p.team);
  const distGoal = Math.abs(gx - p.x);
  const pressed = world.players.some((q) => q.team !== p.team && q.role !== 'gk' && dist(q.x, q.y, p.x, p.y) < 52);
  if (distGoal < 215 && world.rng.chance(0.03 + (pressed ? 0.02 : 0))) {
    doShoot(world, p);
    p.decideT = 1;
    return;
  }
  if (p.decideT <= 0) {
    p.decideT = world.rng.range(0.55, 1.25);
    // Prefer a forward teammate; a through ball when he runs beyond us.
    const mates = world.players.filter((q) => q.team === p.team && q !== p && q.role !== 'gk');
    mates.sort((a, z) => (z.x - p.x) * teamDir(p.team) - (a.x - p.x) * teamDir(p.team));
    const target = mates[0];
    if (target) {
      const beyond = (target.x - p.x) * teamDir(p.team) > 90;
      doPass(world, p, target, beyond && world.rng.chance(0.6));
    }
  }
}

function tryTackle(world, defender, carrier, dt) {
  if (carrier.role === 'gk') return; // a keeper in possession is never tackled
  if (defender.tackleCd > 0) return;
  if (dist(defender.x, defender.y, carrier.x, carrier.y) > PLAYER.tackleRange) return;
  defender.tackleCd = PLAYER.tackleCooldown;
  // A fair shoulder: success leans on stamina and the carrier's shielding.
  if (world.rng.chance(0.26 + defender.stamina * 0.16)) {
    world.ball.owner = defender;
    emit(world, 'kick', { power: 0.3 });
  } else {
    // Missed: the ball squirts loose.
    const b = world.ball;
    b.owner = null;
    b.vx = defender.vx * 1.6 + world.rng.range(-40, 40);
    b.vy = defender.vy * 1.6 + world.rng.range(-40, 40);
    world.touchCooldown = 0.3;
  }
}

// Step the whole match by dt seconds. intent is the human input for Amber:
// {moveX, moveY, sprint, pass, through, shoot, click:{x,y}|null}
export function stepWorld(world, dt, intent) {
  world.time = (world.time || 0) + dt;
  world.events.length = 0;
  const b = world.ball;

  if (world.phase === 'goal') {
    world.phaseT += dt;
    world.netRipple = Math.max(0, 1 - world.phaseT / MATCH.goalCelebration);
    updateConfetti(world, dt);
    driftPlayers(world, dt);
    if (world.phaseT >= MATCH.goalCelebration) {
      world.kickoff(world.lastScorer === 0 ? 1 : 0);
      emit(world, 'whistle', {});
    }
    return;
  }
  if (world.phase !== 'play') return;

  world.clock -= dt;
  if (world.clock <= 0) {
    world.clock = 0;
    world.phase = 'fulltime';
    emit(world, 'whistle', { long: true });
    return;
  }
  if (world.touchCooldown > 0) world.touchCooldown -= dt;

  const human = controlledPlayer(world);
  const humanHasBall = b.owner === human || (b.owner && b.owner.team === 0);

  // --- every player moves ---
  for (const p of world.players) {
    if (p === human) {
      const hasBall = b.owner === p;
      if (intent && (intent.moveX || intent.moveY)) {
        movePlayer(world, p, p.x + intent.moveX * 60, p.y + intent.moveY * 60, dt, intent.sprint, hasBall ? PLAYER.carry : PLAYER.walk);
      } else if (hasBall) {
        movePlayer(world, p, p.x, p.y, dt, false, PLAYER.carry);
      } else {
        const t = looseBallTarget(world, p);
        movePlayer(world, p, t.x, t.y, dt, intent ? intent.sprint : false, PLAYER.walk);
      }
      continue;
    }
    const plan = aiFor(world, p, dt);
    movePlayer(world, p, plan.x, plan.y, dt, plan.sprint, plan.speed);
    if (b.owner === p && p.team === 1) carrierDecision(world, p, dt);
    else if (b.owner === p && p.team === 0) carrierDecision(world, p, dt * 0.4); // AI mates are patient
    if (b.owner && b.owner.team !== p.team && p.role !== 'gk') tryTackle(world, p, b.owner, dt);
  }

  // --- human actions ---
  if (intent && b.owner && b.owner.team === 0) {
    const carrier = b.owner;
    if (intent.shoot) doShoot(world, carrier);
    else if (intent.through || intent.click) {
      // Through ball: to the click point, or ahead of the best runner.
      if (intent.click) {
        const ghost = { x: intent.click.x, y: intent.click.y, vx: 0, vy: 0, face: carrier.face };
        const mates = world.players.filter((q) => q.team === 0 && q !== carrier && q.role !== 'gk')
          .sort((a, z) => dist(a.x, a.y, ghost.x, ghost.y) - dist(z.x, z.y, ghost.x, ghost.y));
        if (mates[0]) doPass(world, carrier, mates[0], true);
      } else {
        const mates = world.players.filter((q) => q.team === 0 && q !== carrier && q.role !== 'gk')
          .sort((a, z) => (z.x - carrier.x) - (a.x - carrier.x));
        if (mates[0]) doPass(world, carrier, mates[0], true);
      }
    } else if (intent.pass) {
      // Pass to the mate best placed in the carrier's facing / move direction.
      const mates = world.players.filter((q) => q.team === 0 && q !== carrier && q.role !== 'gk');
      let best = null;
      let bestScore = -Infinity;
      for (const m of mates) {
        const ang = Math.atan2(m.y - carrier.y, m.x - carrier.x);
        const align = Math.cos(ang - carrier.face);
        const score = align * 120 - dist(carrier.x, carrier.y, m.x, m.y) * 0.35 + (m.x - carrier.x) * 0.22;
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
      if (best) doPass(world, carrier, best, false);
    }
  } else if (intent && intent.pass && !humanHasBall) {
    // Defending press: the controlled player lunges at the carrier.
    const carrier = b.owner;
    if (carrier && dist(human.x, human.y, carrier.x, carrier.y) < PLAYER.tackleRange + 8) {
      human.tackleCd = 0;
      tryTackle(world, human, carrier, dt);
    }
  }

  stepBall(world, dt);
  updateConfetti(world, dt);
}

function driftPlayers(world, dt) {
  // During a celebration everyone jogs back toward their spots, scorers first.
  for (const p of world.players) movePlayer(world, p, p.home.x, p.home.y, dt, false, PLAYER.walk * 0.7);
}

function stepBall(world, dt) {
  const b = world.ball;

  if (b.owner) {
    const o = b.owner;
    const fx = o.x + Math.cos(o.face) * BALL.dribbleDist;
    const fy = o.y + Math.sin(o.face) * BALL.dribbleDist;
    b.x = fx;
    b.y = fy;
    b.vx = o.vx;
    b.vy = o.vy;
    b.z = 0;
    b.vz = 0;
    pushTrail(world);
    return;
  }

  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (b.z > 0 || b.vz > 0) {
    b.z += b.vz * dt;
    b.vz -= BALL.gravity * dt;
    if (b.z <= 0) {
      b.z = 0;
      if (Math.abs(b.vz) > 120) {
        b.vz = -b.vz * BALL.bounceKeep;
        emit(world, 'bounce', {});
      } else b.vz = 0;
    }
  }
  const drag = Math.exp(-(b.z > 1 ? BALL.airDrag : BALL.friction) * dt);
  b.vx *= drag;
  b.vy *= drag;
  b.spin += Math.hypot(b.vx, b.vy) * dt * 0.05;
  pushTrail(world);

  // Goals: past either line, inside the mouth, and under the bar. A ball
  // still high at the line is over the bar: a goal kick, not a goal.
  if (b.x > PITCH.right + 4 && b.y > mouthTop && b.y < mouthBot) {
    if (b.z < 44) return goal(world, 0);
    return goalKick(world, 1);
  }
  if (b.x < PITCH.left - 4 && b.y > mouthTop && b.y < mouthBot) {
    if (b.z < 44) return goal(world, 1);
    return goalKick(world, 0);
  }

  // Goal lines and posts: a shot can cannon back off the woodwork.
  if ((b.x > PITCH.right - 3 && Math.abs(b.vx) > 0 && (Math.abs(b.y - mouthTop) < 7 || Math.abs(b.y - mouthBot) < 7)) ||
      (b.x < PITCH.left + 3 && (Math.abs(b.y - mouthTop) < 7 || Math.abs(b.y - mouthBot) < 7))) {
    b.vx = -b.vx * 0.55;
    b.x = clamp(b.x, PITCH.left - 2, PITCH.right + 2);
    emit(world, 'kick', { power: 0.7 });
  }
  if (b.x > PITCH.right + PITCH.goalDepth) { b.x = PITCH.right + PITCH.goalDepth; b.vx = -Math.abs(b.vx) * 0.3; }
  if (b.x < PITCH.left - PITCH.goalDepth) { b.x = PITCH.left - PITCH.goalDepth; b.vx = Math.abs(b.vx) * 0.3; }

  // Touchlines: keep the game flowing with a soft bounce back in.
  if (b.y < PITCH.top + 4) { b.y = PITCH.top + 4; b.vy = Math.abs(b.vy) * 0.4; }
  if (b.y > PITCH.bottom - 4) { b.y = PITCH.bottom - 4; b.vy = -Math.abs(b.vy) * 0.4; }
  if ((b.x > PITCH.right && !(b.y > mouthTop && b.y < mouthBot)) || (b.x < PITCH.left && !(b.y > mouthTop && b.y < mouthBot))) {
    // Behind the goal but not in it: goal kick, ball to the other keeper.
    const keeperTeam = b.x > PITCH.right ? 1 : 0;
    const keeper = world.players.find((p) => p.team === keeperTeam && p.role === 'gk');
    if (keeper && b.z < 2) {
      b.owner = keeper;
      b.vx = 0;
      b.vy = 0;
      keeper.decideT = 0.4;
    }
  }

  // Collection: the intended receiver gets a head start on everyone else,
  // and a keeper can claim a ball far higher than an outfield boot can.
  if (world.touchCooldown <= 0 && b.z < 42) {
    let collector = null;
    let bestD = BALL.pickupDist;
    for (const p of world.players) {
      if (p.role !== 'gk' && b.z >= 26) continue;
      // Keepers claim with their gloves: a wider reach, wider still mid-dive.
      const gkReach = p.role === 'gk' ? BALL.pickupDist + (p.dive !== 0 ? 22 : 12) : BALL.pickupDist;
      const reach = p === b.intended ? BALL.pickupDist + 17 : gkReach;
      const d = dist(p.x, p.y, b.x, b.y);
      if (d < reach && d - (p === b.intended ? 17 : 0) < bestD + 17) {
        if (!collector || d < dist(collector.x, collector.y, b.x, b.y)) collector = p;
      }
    }
    if (collector) {
      b.owner = collector;
      b.intended = null;
      b.vx = 0;
      b.vy = 0;
      b.z = 0;
      b.vz = 0;
      // A keeper clears his lines quickly; an outfielder may dwell.
      collector.decideT = collector.role === 'gk' ? 0.3 : world.rng.range(0.5, 1.1);
    }
  }
}

function pushTrail(world) {
  const b = world.ball;
  b.trail.unshift({ x: b.x, y: b.y, z: b.z });
  if (b.trail.length > 14) b.trail.length = 14;
}

function goalKick(world, keeperTeam) {
  // Over the bar or wide of the post: the defending keeper restarts play.
  const keeper = world.players.find((p) => p.team === keeperTeam && p.role === 'gk');
  if (!keeper) return;
  const b = world.ball;
  b.owner = keeper;
  b.vx = 0;
  b.vy = 0;
  b.z = 0;
  b.vz = 0;
  keeper.decideT = 0.5;
}

function goal(world, scoringTeam) {
  const b = world.ball;
  world.score[scoringTeam]++;
  world.stats.goals++;
  world.lastScorer = scoringTeam;
  world.phase = 'goal';
  world.phaseT = 0;
  world.netSide = scoringTeam === 0 ? 1 : -1;
  world.netRipple = 1;
  b.vx *= 0.12;
  b.vy *= 0.12;
  b.x = clamp(b.x, PITCH.left - PITCH.goalDepth + 6, PITCH.right + PITCH.goalDepth - 6);
  // Confetti over the goal that was scored in.
  const gx = scoringTeam === 0 ? PITCH.right : PITCH.left;
  for (let i = 0; i < 90; i++) {
    world.confetti.push({
      x: gx + world.rng.range(-70, 70),
      y: b.y + world.rng.range(-90, 90),
      vx: world.rng.range(-36, 36),
      vy: world.rng.range(-70, -8),
      rot: world.rng.range(0, Math.PI * 2),
      vr: world.rng.range(-4, 4),
      hue: world.rng.pick([46, 174, 0, 210, 330]),
      life: world.rng.range(1.4, 2.6),
    });
  }
  emit(world, 'goal', { team: scoringTeam });
  emit(world, 'whistle', {});
}

function updateConfetti(world, dt) {
  for (const c of world.confetti) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 130 * dt;
    c.vx *= 0.99;
    c.rot += c.vr * dt;
    c.life -= dt;
  }
  world.confetti = world.confetti.filter((c) => c.life > 0 && c.y < PITCH.bottom + 30);
}

export function clockText(world) {
  const s = Math.max(0, Math.ceil(world.clock));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export { mouthTop, mouthBot, cx, cy };
