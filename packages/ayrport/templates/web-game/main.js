// Lantern Bay: puts the parts together. The rules are in game.js, the nights in nights.json and the texts in words.js.
import { connect } from './ayrport.js';
import { drawing } from './draw.js';
import { BUMP, begin, left, pointsOf, step } from './game.js';
import { sounds } from './sound.js';
import { steering } from './steer.js';
import { WORDS } from './words.js';

// ?preview=windy&night=3 is one night without a menu, for a list of works or a post.
const address = new URLSearchParams(location.search);
const preview = address.get('preview');
const [player, nights] = await Promise.all([
  connect({ preview }),
  fetch('nights.json').then((answer) => answer.json()),
]);

const find = (selector) => document.querySelector(selector);
const canvas = find('canvas');
const dialog = find('dialog');
const view = drawing(canvas);
const steer = steering(canvas, view.toBay);
const sound = sounds();

/** What is kept: the night to play next, the points until then, and the most points of a whole game. */
const progress = { night: 1, points: 0, best: 0 };
let saves = !preview;
let soundOn = true;
/** `ready` until the person steers, then `playing`. `stopped` while a dialog is open. */
let state = 'stopped';
/** What a pause has stopped. */
let before = null;
let night;

async function load() {
  if (preview) return;
  // An older version of the game can have written the save, so each value is checked.
  const save = await player.saves.load('game').catch(() => null);
  for (const name of Object.keys(progress))
    if (Number.isInteger(save?.data?.[name]) && save.data[name] >= 0)
      progress[name] = save.data[name];
  progress.night = Math.min(nights.length, Math.max(1, progress.night));
  const settings = await player.settings.load().catch(() => ({}));
  soundOn = settings.sound !== false;
  sound.turn(soundOn);
}

async function save() {
  if (preview) return;
  const keep = () => player.saves.save('game', progress);
  saves = await keep()
    .catch(async ({ code }) => {
      if (code !== 'conflict') throw code;
      // Another window has saved too. This one was played last, and the best of both counts.
      const other = await player.saves.load('game');
      progress.best = Math.max(progress.best, Number(other?.data?.best) || 0);
      return keep();
    })
    .then(
      () => true,
      () => false
    );
}

/** Opens a dialog. The first button is the one that goes on. */
function ask(title, text, points, buttons) {
  state = 'stopped';
  before = null;
  steer.release();
  find('#title').textContent = title;
  find('#text').textContent = text;
  find('#points').textContent = points;
  find('#buttons').replaceChildren(
    ...buttons.map(([label, act]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => act(button));
      return button;
    })
  );
  if (!dialog.open) dialog.showModal();
  find('#buttons button').focus();
}

const soundButton = () => [
  soundOn ? WORDS.soundOn : WORDS.soundOff,
  (button) => {
    soundOn = !soundOn;
    button.textContent = soundOn ? WORDS.soundOn : WORDS.soundOff;
    sound.turn(soundOn);
    player.settings.update({ sound: soundOn }).catch(() => {});
  },
];

function start(number) {
  dialog.close();
  night = begin(nights[number - 1], number, canvas.clientWidth / canvas.clientHeight);
  view.show(night);
  state = 'ready';
  find('#night').textContent = WORDS.night(number);
  find('#hint').textContent = WORDS.steer;
  tell();
}

function restart() {
  Object.assign(progress, { night: 1, points: 0 });
  save();
  start(1);
}

function menu() {
  const goesOn = progress.night > 1;
  ask(document.title, WORDS.how, progress.best ? WORDS.best(progress.best) : '', [
    [goesOn ? WORDS.night(progress.night) : WORDS.play, () => start(progress.night)],
    ...(goesOn ? [[WORDS.restart, restart]] : []),
    soundButton(),
  ]);
}

function pause() {
  if (state === 'stopped') return;
  const was = state;
  ask(WORDS.paused, saves || preview ? '' : WORDS.unsaved, WORDS.points(progress.points), [
    [WORDS.resume, resume],
    ...(preview ? [] : [[WORDS.restart, restart]]),
    soundButton(),
  ]);
  before = was;
}

function resume() {
  if (!before) return;
  dialog.close();
  state = before;
  before = null;
}

function tell() {
  find('#left').textContent = WORDS.left(left(night));
}

async function end(won) {
  const { number } = night;
  if (preview) {
    state = 'stopped';
    find('#hint').textContent = won ? WORDS.home : WORDS.over;
    return player.finished(won ? 'won' : 'lost');
  }
  if (!won) {
    ask(WORDS.over, WORDS.left(left(night)), WORDS.points(progress.points), [
      [WORDS.again, () => start(number)],
      [WORDS.restart, restart],
    ]);
    return player.finished('lost');
  }
  progress.points += pointsOf(nights[number - 1], night);
  if (!night.bumps) player.achievements.unlock('no-rock').catch(() => {});
  const points = WORDS.points(progress.points);
  if (number < nights.length) {
    progress.night = number + 1;
    save();
    return ask(WORDS.home, '', points, [[WORDS.next, () => start(number + 1)]]);
  }
  player.achievements.unlock('all-nights').catch(() => {});
  player.scores.submit('points', progress.points).catch(() => {});
  progress.best = Math.max(progress.best, progress.points);
  ask(WORDS.end, points, WORDS.best(progress.best), [[WORDS.restart, restart]]);
  Object.assign(progress, { night: 1, points: 0 });
  save();
  player.finished('won');
}

let time = 0;
let hint = 0;
player.animate((seconds) => {
  // On a gamepad, Start opens and closes the pause, and A presses the button that has the focus.
  for (const button of steer.buttons())
    if (button === 9) before ? resume() : pause();
    else if (button === 0 && dialog.open) document.activeElement?.click();

  if (!player.reducedMotion) time += seconds;
  if (state !== 'stopped') {
    const to = steer.toward(night.boat);
    if (state === 'ready' && Math.hypot(to.x, to.y) > 0.1) {
      state = 'playing';
      find('#hint').textContent = '';
    }
    if (state === 'playing')
      for (const what of step(night, seconds, to)) {
        sound.play(what);
        if (what === 'lantern') tell();
        if (what === 'bump') {
          find('#hint').textContent = WORDS.bump(BUMP);
          hint = 2;
        }
        if (what === 'won' || what === 'lost') end(what === 'won');
      }
    if (hint > 0 && (hint -= seconds) <= 0) find('#hint').textContent = '';
    find('#time div').style.scale = `${night.seconds / night.whole} 1`;
  }
  view.draw(time);
});

player.follow(({ paused, audible }) => {
  sound.allow(audible);
  if (paused && state === 'playing') pause();
});
new ResizeObserver(view.fit).observe(canvas);
find('#pause').addEventListener('click', pause);
addEventListener('keydown', ({ code, repeat }) => {
  if (!dialog.open && !repeat && (code === 'Escape' || code === 'KeyP')) pause();
});
// Escape closes only the pause. The other dialogs need an answer.
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  resume();
});

await load();
// A player can answer late. Its save counts then, if no game is running.
player.on('welcome', () => load().then(() => state === 'stopped' && dialog.open && menu()));
if (preview) start(Math.min(nights.length, Number(address.get('night')) || 1));
else {
  start(progress.night);
  menu();
}
player.ready();
