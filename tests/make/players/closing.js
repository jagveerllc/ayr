// Saves when the player says that the work goes away, and finds that when it is opened again.
import { check, end, is, look } from './check.js';
import { greet, listen, player } from './player.js';

await greet();
const saved = await player.ask('saves.load', { slot: 'closing' });
listen(async (event) => {
  if (event !== 'closing') return;
  // A second is less than the two that a player waits.
  await new Promise((done) => setTimeout(done, 1000));
  await player.ask('saves.save', {
    slot: 'closing',
    data: 'saved at the last moment',
    revision: saved?.revision ?? null,
  });
  player.say('closed');
});
if (saved)
  await check(
    'MSG-22',
    'what the work saved while it was closed is there',
    () => is(saved.data, 'saved at the last moment', 'the save'),
    { advice: true }
  );
else look('MSG-22', 'Close this work in the player, and open it again');
await end({ found: saved?.data ?? null });
