import { say, welcome } from './player.js';
import { rows, steps } from './level.js';

const canvas = document.querySelector('#garden');
const draw = canvas.getContext('2d');
const card = document.querySelector('#card');
const columns = rows[0].length;

let gardener;
let seeds;
let left;
let playing = false;
let cell = 0;

const isStone = (x, y) => rows[y]?.[x] === undefined || rows[y][x] === '#';

function reset() {
  seeds = [];
  rows.forEach((row, y) =>
    [...row].forEach((what, x) => {
      if (what === 'G') gardener = { x, y };
      if (what === '*') seeds.push({ x, y });
    })
  );
  left = steps;
  playing = true;
  card.hidden = true;
  show();
}

function circle(x, y, size, colour) {
  draw.fillStyle = colour;
  draw.beginPath();
  draw.arc((x + 0.5) * cell, (y + 0.5) * cell, size * cell, 0, Math.PI * 2);
  draw.fill();
}

function show() {
  document.querySelector('#steps').textContent = left;
  document.querySelector('#seeds').textContent = 5 - seeds.length;
  cell = Math.floor(Math.min(innerWidth / columns, (innerHeight - 80) / rows.length));
  const scale = devicePixelRatio;
  canvas.style.width = `${cell * columns}px`;
  canvas.style.height = `${cell * rows.length}px`;
  canvas.width = cell * columns * scale;
  canvas.height = cell * rows.length * scale;
  draw.scale(scale, scale);
  rows.forEach((row, y) =>
    [...row].forEach((what, x) => {
      draw.fillStyle = (x + y) % 2 ? '#22362d' : '#263d33';
      draw.fillRect(x * cell, y * cell, cell, cell);
      if (what === '#') circle(x, y, 0.3, '#4c8f5a');
    })
  );
  for (const { x, y } of seeds) circle(x, y, 0.3, '#c0665a');
  circle(gardener.x, gardener.y, 0.38, '#ffe08a');
  circle(gardener.x, gardener.y, 0.2, '#14201b');
}

function end(result, title, text) {
  say('finished', { result, details: { left } });
  document.querySelector('#title').textContent = title;
  document.querySelector('#text').textContent = text;
  document.querySelector('#begin').textContent = 'Play again';
  card.hidden = false;
}

function move(dx, dy) {
  if (!playing) return;
  const x = gardener.x + dx;
  const y = gardener.y + dy;
  if (isStone(x, y)) return;
  gardener = { x, y };
  left--;
  const missing = seeds.length;
  seeds = seeds.filter((seed) => seed.x !== x || seed.y !== y);
  show();
  if (missing && !seeds.length) {
    end('won', 'The garden is safe', `You had ${left} steps left.`);
  } else if (left === 0) {
    playing = false;
    end('lost', 'The moon is down', `You found ${5 - seeds.length} of 5 seeds.`);
  }
}

const KEYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

addEventListener('keydown', (event) => {
  const way = KEYS[event.key];
  if (!way) return;
  event.preventDefault();
  move(...way);
});

let from = null;

canvas.addEventListener('pointerdown', ({ clientX, clientY }) => {
  from = { x: clientX, y: clientY };
});

addEventListener('pointerup', ({ clientX, clientY }) => {
  if (!from) return;
  let dx = clientX - from.x;
  let dy = clientY - from.y;
  if (Math.hypot(dx, dy) < 20) {
    // A press: towards that place.
    const box = canvas.getBoundingClientRect();
    dx = clientX - box.left - (gardener.x + 0.5) * cell;
    dy = clientY - box.top - (gardener.y + 0.5) * cell;
    if (Math.hypot(dx, dy) < cell / 2) dx = dy = 0;
  }
  from = null;
  if (dx || dy) {
    if (Math.abs(dx) > Math.abs(dy)) move(Math.sign(dx), 0);
    else move(0, Math.sign(dy));
  }
});

document.querySelector('#begin').addEventListener('click', reset);
addEventListener('resize', () => gardener && show());

await welcome;
reset();
playing = false;
card.hidden = false;
say('ready');
