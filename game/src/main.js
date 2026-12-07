// main.js — the loop and the screens around the match.
// One job: own the canvas, the fixed-timestep clock, and the flow between
// title, play and full time; feed input and sound events between the
// world (world.js), the ear (audio.js) and the eye (render.js).

import { VIEW } from './config.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { render } from './render.js';
import { applyShot } from './shots.js';
import { createWorld, stepWorld } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const shotName = params.get('shot');

const audio = createAudio();
const input = createInput(canvas);
const status = document.getElementById('status');

let world = createWorld(seed);
world.kickoff(0);

if (shotName) {
  // A staged screenshot: freeze the staged frame; render it once, exactly.
  const used = applyShot(world, shotName);
  render(ctx, world, { title: used === 'title' });
} else {
  runLive();
}

function announce(text) {
  if (status) status.textContent = text;
}

function runLive() {
  let started = false;
  world.phase = 'title';
  announce('Floodlight Derby. Press Enter to kick off.');

  const STEP = 1 / 120;
  let last = performance.now();
  let acc = 0;

  const frame = (now) => {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;

    const acts = input.poll();
    if (!started && (acts.start || input.click)) {
      started = true;
      world.phase = 'play';
      world.clock = 180;
      audio.unlock();
      audio.whistle(false);
      announce('Kick off. Amber to play.');
    }
    if (world.phase === 'fulltime' && acts.restart) {
      world = createWorld(seed);
      world.kickoff(0);
      world.phase = 'play';
      started = true;
      audio.whistle(false);
    }

    const intent = {
      moveX: input.moveX,
      moveY: input.moveY,
      sprint: input.sprint,
      pass: acts.pass,
      through: acts.through,
      shoot: acts.shoot,
      click: input.click,
    };
    input.click = null;

    while (acc >= STEP) {
      acc -= STEP;
      if (started) stepWorld(world, STEP, intent);
      else world.time += STEP;
      // Intent actions are single-fire: only the first sub-step may use them.
      intent.pass = false;
      intent.through = false;
      intent.shoot = false;
      intent.click = null;
      for (const ev of world.events) {
        if (ev.name === 'kick') audio.kick(ev.power);
        else if (ev.name === 'bounce') audio.bounce();
        else if (ev.name === 'whistle') audio.whistle(Boolean(ev.long));
        else if (ev.name === 'goal') {
          audio.roar();
          announce(ev.team === 0 ? 'Goal for Amber!' : 'Goal for Teal.');
        }
      }
      if (world.phase === 'fulltime') announce('Full time. Press R to play again.');
    }
    audio.setCrowd(world.phase === 'goal' ? 1 : 0.35);
    render(ctx, world, { title: !started });
  };
  requestAnimationFrame(frame);
}
