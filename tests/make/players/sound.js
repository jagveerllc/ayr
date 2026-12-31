// Sounds as soon as the browser lets it: after the click that started the work, or after the first one inside.
import { check, end, is } from './check.js';

const context = new AudioContext();
const tone = context.createOscillator();
const quiet = context.createGain();
quiet.gain.value = 0.05;
tone.connect(quiet).connect(context.destination);
tone.start();
await check(
  'RUN-2',
  'the click that started the work counts in its frame, so it can sound at once',
  async () => {
    context.resume();
    await new Promise((done) => setTimeout(done, 500));
    is(context.state, 'running', 'the sound');
  },
  { advice: true }
);
setTimeout(() => context.close(), 1500);
await end({ sounds: context.state === 'running' });
