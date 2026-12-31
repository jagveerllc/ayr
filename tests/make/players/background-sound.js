// Goes on sounding while the screen is locked or another tab is in front.
import { check, end, look, that } from './check.js';
import { greet, listen } from './player.js';

await greet();
const audio = new Audio('sound.wav');
audio.loop = true;
const button = document.body.appendChild(document.createElement('button'));
button.textContent = 'Play';
await new Promise((done) => (button.onclick = () => audio.play().then(done, done)));
button.remove();

let paused = false;
listen((event) => (paused ||= event === 'pause'));
const change = () =>
  new Promise((done) => document.addEventListener('visibilitychange', done, { once: true }));
look('MSG-30', 'Lock the screen or show another tab for ten seconds, and come back');
await check(
  'MSG-30',
  'the player and the browser let the sound go on while nobody saw the work',
  async () => {
    await change();
    let steps = 0;
    audio.addEventListener('timeupdate', () => steps++);
    await change();
    that(!paused, 'the player said pause');
    that(!audio.paused && steps > 1, 'the sound stopped');
  },
  { advice: true, seconds: 3600 }
);
audio.pause();
await end({ paused });
