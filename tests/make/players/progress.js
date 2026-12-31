// Says whose progress it finds, and leaves its own. All of these files say that they are versions of one work.
import { check, end, is, that } from './check.js';
import { greet, player, welcome } from './player.js';

const { version, maker } = document.querySelector('ol').dataset;
const ME = `${version} by ${maker}`;
await greet();
const preview = new URLSearchParams(location.search).get('preview');
let found = null;
// In a frame of another website, a player gives no progress.
const none = !welcome?.services.includes('saves');
if (preview) {
  await check('ID-13', 'a preview begins without progress', () => that(none, 'it has saves'));
} else if (!none) {
  const saved = await player.ask('saves.load', { slot: 'main' });
  const { settings } = await player.ask('settings.load');
  const { best } = await player.ask('scores.mine', { board: 'points' });
  const { achievements } = await player.ask('achievements.list');
  found = saved && { from: saved.data.from, savedBy: saved.savedBy };
  await check('ID-7', 'what is there belongs together', () => {
    is(settings.from ?? null, found?.from ?? null, 'the owner of the settings');
    is(best !== null, Boolean(found), 'whether there is a score');
    is(achievements[0].unlockedAt !== null, Boolean(found), 'whether the achievement is unlocked');
    if (found) that(found.from.startsWith(`${found.savedBy} `), `savedBy is ${found.savedBy}`);
  });
  await check('MSG-13', 'the progress can be changed', async () => {
    await player.ask('saves.save', {
      slot: 'main',
      data: { from: ME },
      revision: saved?.revision ?? null,
    });
    await player.ask('settings.update', { changes: { from: ME } });
    await player.ask('scores.submit', { board: 'points', score: (best ?? 0) + 1 });
    await player.ask('achievements.unlock', { id: 'opened' });
  });
}
await end({ found: found?.from ?? null });
document.querySelector('h2').textContent = found
  ? `I am ${ME}, and I found the progress of ${found.from}`
  : `I am ${ME}, and ${none ? 'the player keeps no progress here' : 'I found no progress'}`;
