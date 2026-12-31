// Where the person wants to go: with keys, a gamepad, a mouse or a finger.
const KEYS = {
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
};

export function steering(canvas, toBay) {
  const held = new Set();
  /** Where the finger is. After a tap, the boat goes on until it is there. */
  let finger = null;

  addEventListener('keydown', ({ code }) => {
    if (!(code in KEYS)) return;
    held.add(code);
    finger = null;
  });
  addEventListener('keyup', ({ code }) => held.delete(code));
  addEventListener('blur', () => held.clear());
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    finger = { id: event.pointerId, down: true, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (finger?.down && finger.id === event.pointerId)
      Object.assign(finger, { x: event.clientX, y: event.clientY });
  });
  for (const end of ['pointerup', 'pointercancel'])
    canvas.addEventListener(end, (event) => {
      if (finger?.id === event.pointerId) finger.down = false;
    });

  let pressed = [];
  return {
    /** The buttons of a gamepad that went down since the last time. */
    buttons() {
      const pad = navigator.getGamepads?.().find(Boolean);
      const now = pad?.buttons.flatMap(({ pressed }, i) => (pressed ? [i] : [])) ?? [];
      const down = now.filter((button) => !pressed.includes(button));
      pressed = now;
      return down;
    },
    /** From the boat: x and y from -1 to 1. */
    toward(boat) {
      let [x, y] = [0, 0];
      for (const code of held) [x, y] = [x + KEYS[code][0], y + KEYS[code][1]];
      if (finger) {
        const to = toBay(finger.x, finger.y);
        [x, y] = [(to.x - boat.x) / 1.5, (to.y - boat.y) / 1.5];
        if (!finger.down && Math.hypot(x, y) < 0.3) finger = null;
      }
      const pad = navigator.getGamepads?.().find(Boolean);
      if (pad) {
        const [stickX = 0, stickY = 0] = pad.axes;
        if (Math.hypot(stickX, stickY) > 0.2) [x, y] = [stickX, stickY];
        const down = (button) => Number(pad.buttons[button]?.pressed ?? false);
        x += down(15) - down(14);
        y += down(13) - down(12);
      }
      const length = Math.max(1, Math.hypot(x, y));
      return { x: x / length, y: y / length };
    },
    release() {
      held.clear();
      finger = null;
    },
  };
}
