// Says how much is loaded, and after three seconds that it is ready.
import { end, look } from './check.js';
import { greet, player } from './player.js';

const wait = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));
await greet();
for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
  player?.say('loading', { progress });
  await wait(600);
}
player?.say('ready');
look(
  'RUN-20',
  'For three seconds the player showed that the work is loading, and since then it doesn’t any more'
);
await end();
