// input.js — keyboard and mouse state for the human's Amber side.
// One job: turn raw DOM events into a plain intent object the world reads
// each tick (a move vector, sprint, and edge-triggered pass/through/shoot
// presses, plus the last mouse click on the pitch for a through ball).

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const state = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    click: null, // {x, y} in canvas pixels, consumed by the world once
  };

  const down = (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!keys.has(k)) pressed.add(k);
    keys.add(k);
  };
  const up = (e) => keys.delete(e.key.toLowerCase());
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    state.click = {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  });

  // Read once per tick: movement is level-triggered, actions edge-triggered.
  state.poll = () => {
    const left = keys.has('a') || keys.has('arrowleft');
    const right = keys.has('d') || keys.has('arrowright');
    const upKey = keys.has('w') || keys.has('arrowup');
    const downKey = keys.has('s') || keys.has('arrowdown');
    state.moveX = (right ? 1 : 0) - (left ? 1 : 0);
    state.moveY = (downKey ? 1 : 0) - (upKey ? 1 : 0);
    const len = Math.hypot(state.moveX, state.moveY) || 1;
    state.moveX /= len;
    state.moveY /= len;
    state.sprint = keys.has('shift');
    const out = {
      pass: pressed.has(' ') || pressed.has('j'),
      through: pressed.has('x'),
      shoot: pressed.has('k') || pressed.has('l'),
      start: pressed.has('enter') || pressed.has(' '),
      restart: pressed.has('r'),
    };
    pressed.clear();
    return out;
  };

  return state;
}
