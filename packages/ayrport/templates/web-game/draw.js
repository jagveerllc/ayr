// Draws a night. Everything is drawn here, so there are no pictures to load.
import { SIZE } from './game.js';

const COLORS = {
  sea: '#16264a',
  deep: '#101b38',
  wave: '#2b4478',
  rock: '#4a3750',
  top: '#6b5168',
  foam: '#8fb3c7',
  boat: '#c9584c',
  deck: '#f4ead2',
  light: '#f6c85f',
};

export function drawing(canvas) {
  const paint = canvas.getContext('2d');
  let scale = 1;
  let night;

  /** Fits the bay into the window. */
  function fit() {
    const dots = Math.min(2, devicePixelRatio);
    canvas.width = Math.round(canvas.clientWidth * dots);
    canvas.height = Math.round(canvas.clientHeight * dots);
    if (night) scale = Math.min(canvas.width / night.width, canvas.height / night.height);
  }

  const middle = () => [
    (canvas.width - night.width * scale) / 2,
    (canvas.height - night.height * scale) / 2,
  ];

  function glow(x, y, size, strength) {
    const light = paint.createRadialGradient(x, y, 0, x, y, size);
    light.addColorStop(0, `rgb(246 200 95 / ${strength})`);
    light.addColorStop(1, 'rgb(246 200 95 / 0)');
    paint.fillStyle = light;
    paint.fillRect(x - size, y - size, 2 * size, 2 * size);
  }

  function rock({ x, y, size, turn }) {
    for (const [color, part, lift] of [
      [COLORS.foam, 1.12, 0],
      [COLORS.rock, 1, 0],
      [COLORS.top, 0.62, -0.18],
    ]) {
      paint.fillStyle = color;
      paint.beginPath();
      for (let i = 0; i < 9; i++) {
        const angle = turn + (i * Math.PI * 2) / 9;
        const far = size * part * (i % 2 ? 0.88 : 1.02);
        paint.lineTo(x + Math.cos(angle) * far, y + lift * size + Math.sin(angle) * far);
      }
      paint.fill();
    }
  }

  function boat({ x, y, angle }) {
    paint.save();
    paint.translate(x, y);
    paint.rotate(angle);
    paint.fillStyle = COLORS.boat;
    paint.beginPath();
    paint.moveTo(0.85, 0);
    paint.quadraticCurveTo(0.4, 0.5, -0.7, 0.36);
    paint.lineTo(-0.7, -0.36);
    paint.quadraticCurveTo(0.4, -0.5, 0.85, 0);
    paint.fill();
    paint.fillStyle = COLORS.deck;
    paint.fillRect(-0.5, -0.2, 0.6, 0.4);
    paint.restore();
  }

  function lantern({ x, y }, time) {
    const bob = Math.sin(time * 2 + x) * 0.08;
    glow(x, y, 1.6, 0.45);
    paint.fillStyle = COLORS.light;
    paint.beginPath();
    paint.roundRect(x - 0.28, y - 0.36 + bob, 0.56, 0.66, 0.2);
    paint.fill();
    paint.fillStyle = COLORS.boat;
    paint.fillRect(x - 0.2, y - 0.46 + bob, 0.4, 0.12);
    paint.fillRect(x - 0.2, y + 0.26 + bob, 0.4, 0.1);
  }

  return {
    fit,
    show(next) {
      night = next;
      fit();
    },
    /** From the pixels of the page to the units of the bay. */
    toBay(x, y) {
      const box = canvas.getBoundingClientRect();
      const dots = canvas.width / box.width;
      const [left, top] = middle();
      return {
        x: ((x - box.left) * dots - left) / scale,
        y: ((y - box.top) * dots - top) / scale,
      };
    },
    /** `time` moves the waves. It stands still for people who want less motion. */
    draw(time) {
      paint.setTransform(1, 0, 0, 1, 0, 0);
      paint.fillStyle = COLORS.deep;
      paint.fillRect(0, 0, canvas.width, canvas.height);
      if (!night) return;
      paint.setTransform(scale, 0, 0, scale, ...middle());
      paint.fillStyle = COLORS.sea;
      paint.beginPath();
      paint.roundRect(0, 0, night.width, night.height, 0.6);
      paint.fill();
      paint.save();
      paint.clip();
      paint.strokeStyle = COLORS.wave;
      paint.lineWidth = 0.07;
      paint.lineCap = 'round';
      const [windX, windY] = night.wind;
      for (let row = 0; row * 1.7 < night.height + 2; row++)
        for (let column = 0; column * 3.1 < night.width + 3; column++) {
          const wide = night.width + 3;
          const high = night.height + 2;
          const x = (column * 3.1 + (row % 2) * 1.5 + time * (0.15 + windX / 2) + wide * 99) % wide;
          const y = (row * 1.7 + (time * windY) / 2 + high * 99) % high;
          paint.beginPath();
          paint.moveTo(x - 1.6, y - 0.8);
          paint.quadraticCurveTo(x - 1.35, y - 1.05, x - 1.1, y - 0.8);
          paint.quadraticCurveTo(x - 0.85, y - 0.55, x - 0.6, y - 0.8);
          paint.stroke();
        }
      night.rocks.forEach(rock);
      for (const one of night.lanterns) lantern(one, time);
      glow(night.boat.x, night.boat.y, 2.6, 0.3);
      boat(night.boat);
      paint.restore();
    },
    size: SIZE,
  };
}
