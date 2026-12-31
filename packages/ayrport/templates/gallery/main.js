// Shows the pictures of index.html one at a time. Other pictures need no change here.
import { connect } from './ayrport.js';

const address = new URLSearchParams(location.search);
const preview = address.get('preview');
const find = (selector) => document.querySelector(selector);
const strip = find('.pictures');
const MOTION = 'animate, animateMotion, animateTransform, set';

// ?picture=2 starts with the second one. A preview shows only that one.
let here = Math.max(0, Number(address.get('picture') ?? 1) - 1);
if (preview) {
  [...strip.children].forEach((figure, i) => i !== here && figure.remove());
  find('footer').hidden = true;
  here = 0;
}

const [player, ...pictures] = await Promise.all([
  connect({ preview }),
  ...[...strip.children].map(prepare),
]);

/** Puts a picture into its frame, and finds out whether it moves. */
async function prepare(figure) {
  const image = figure.querySelector('img');
  const frame = document.createElement('div');
  frame.className = 'frame';
  let shape = image.getAttribute('width') / image.getAttribute('height');
  if (!(shape > 0 && shape < Infinity)) {
    await image.decode().catch(() => {});
    shape = image.naturalWidth / image.naturalHeight || 1;
  }
  frame.style.setProperty('--shape', shape);
  image.replaceWith(frame);
  frame.append(image);
  const picture = { figure, frame, image, seconds: 0 };
  if (/\.svg$/.test(new URL(image.src).pathname)) {
    const text = await fetch(image.src).then(
      (answer) => answer.text(),
      () => ''
    );
    const drawing = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
    if (drawing.querySelector(MOTION) || /@keyframes/.test(text)) {
      picture.drawing = drawing;
      image.src = stillOf(drawing);
    }
  }
  return picture;
}

/** The address of a drawing without its motion. */
function stillOf(drawing) {
  const still = drawing.cloneNode(true);
  for (const motion of still.querySelectorAll(MOTION)) motion.remove();
  const style = document.createElementNS(still.namespaceURI, 'style');
  style.textContent = '* { animation: none !important }';
  still.append(style);
  const text = new XMLSerializer().serializeToString(still);
  return URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
}

// The motion. The browser can't stop a drawing in an <img>, so one that moves is put into the page, in a tree of its own.
let moves = !player.reducedMotion;
let live = null;

function play({ drawing, image, frame }) {
  const host = document.createElement('div');
  host.role = 'img';
  host.ariaLabel = image.alt;
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `svg { display: block; width: 100%; height: 100% }
    :host(.stopped) * { animation-play-state: paused !important }`;
  const moving = document.importNode(drawing, true);
  root.append(style, moving);
  frame.replaceChildren(host);
  return { host, moving, end: () => frame.replaceChildren(image) };
}

function follow() {
  const picture = pictures[here];
  if (live && live.picture !== picture) {
    live.end();
    live = null;
  }
  if (moves && !live && picture.drawing) live = { picture, ...play(picture) };
  if (live) {
    const stopped = !moves || player.paused;
    live.host.classList.toggle('stopped', stopped);
    if (stopped) live.moving.pauseAnimations();
    else live.moving.unpauseAnimations();
  }
  find('#motion').hidden = !picture.drawing;
  const words = moves ? 'Pause animation' : 'Play animation';
  // Not without need: a press on words that are replaced meanwhile doesn't count in Safari.
  if (find('#motion').textContent !== words) find('#motion').textContent = words;
}

// The place in the strip.
const thumbs = pictures.length > 1 ? pictures.map(thumb) : [];
find('nav').append(...thumbs);

function thumb({ image }, i) {
  const button = document.createElement('button');
  button.ariaLabel = `Picture ${i + 1}`;
  const small = new Image();
  small.src = image.src;
  small.alt = '';
  button.append(small);
  button.addEventListener('click', () => go(i));
  return button;
}

function arrive(at) {
  if (at !== here) zoom(false);
  here = at;
  find('#place').textContent = `${here + 1} / ${pictures.length}`;
  thumbs.forEach((button, i) => button.toggleAttribute('aria-current', i === here));
  follow();
}

function go(to, behavior = player.reducedMotion ? 'instant' : 'smooth') {
  const at = (to + pictures.length) % pictures.length;
  if (Math.abs(at - here) > 1) behavior = 'instant';
  pictures[at].figure.scrollIntoView({ behavior, block: 'nearest', inline: 'center' });
  arrive(at);
}

// A swipe is over when the strip has stood still for a moment.
let settling;
strip.addEventListener('scroll', () => {
  clearTimeout(settling);
  settling = setTimeout(() => {
    arrive(Math.round(Math.abs(strip.scrollLeft) / strip.clientWidth));
  }, 150);
});
new ResizeObserver(() => go(here, 'instant')).observe(strip);

/** Shows the picture at twice its size, to move around in. */
function zoom(near = !pictures[here].frame.classList.contains('near')) {
  const { frame } = pictures[here];
  frame.classList.toggle('near', near);
  find('#zoom').textContent = near ? 'Fit' : 'Zoom';
  if (near) {
    frame.tabIndex = 0;
    frame.role = 'group';
    frame.ariaLabel = 'The picture at twice its size';
    frame.scrollTo(frame.clientWidth / 2, frame.clientHeight / 2);
  } else for (const name of ['tabindex', 'role', 'aria-label']) frame.removeAttribute(name);
}

const on = (selector, press) => find(selector).addEventListener('click', press);
on('#back', () => go(here - 1));
on('#next', () => go(here + 1));
on('#zoom', () => zoom());
on('#motion', () => {
  moves = !moves;
  follow();
});
on('#full', () =>
  (document.fullscreenElement
    ? document.exitFullscreen()
    : find('.stage').requestFullscreen()
  ).catch(() => {})
);
document.addEventListener('fullscreenchange', () => {
  find('#full').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen';
});
document.addEventListener('keydown', (event) => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
  // In a picture at twice its size, the arrows move around in it.
  if (event.target.closest('.near')) return;
  event.preventDefault();
  go(here + step);
});

find('.turn').hidden = pictures.length < 2;
find('nav').hidden = pictures.length < 2;
// What scrolls needs a place for the keyboard, which Safari doesn't give it by itself.
if (pictures.length > 1)
  Object.assign(strip, { tabIndex: 0, role: 'group', ariaLabel: 'The pictures, one at a time' });
find('#full').hidden = !document.fullscreenEnabled;
find('.tools').hidden = false;
go(here, 'instant');
player.follow(follow);
player.ready();

// All of it is seen when each picture was there for two seconds, and a preview after eight.
const stop = player.animate((passed) => {
  pictures[here].seconds += passed;
  if (pictures.some(({ seconds }) => seconds < (preview ? 8 : 2))) return;
  stop();
  player.finished('completed');
});
