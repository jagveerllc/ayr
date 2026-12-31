import { on, say, welcome } from './player.js';
import { words } from './words.js';

const tune = document.querySelector('#tune');
const play = document.querySelector('#play');
const place = document.querySelector('#place');
const time = document.querySelector('#time');

for (const [, text] of words) {
  const line = document.createElement('li');
  line.textContent = text;
  document.querySelector('#words').append(line);
}

play.addEventListener('click', () => (tune.paused ? tune.play() : tune.pause()));
for (const event of ['play', 'pause'])
  tune.addEventListener(event, () => (play.textContent = tune.paused ? 'Play' : 'Pause'));

tune.addEventListener('timeupdate', () => {
  place.value = tune.currentTime;
  time.textContent = `0:${String(Math.floor(tune.currentTime)).padStart(2, '0')}`;
});
place.addEventListener('input', () => (tune.currentTime = place.value));
tune.addEventListener('ended', () => say('finished', { result: 'completed' }));

on('pause', () => tune.pause());
on('sound', ({ on: wanted }) => (tune.muted = !wanted));

const player = await welcome;
if (player?.sound === false) tune.muted = true;
say('ready');
