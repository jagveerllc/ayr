// The page of a preview that can load only its own files.
import { check, end, is, that } from './check.js';
import { greet, player, welcome } from './player.js';

const id = new URLSearchParams(location.search).get('preview');
await greet();
await check('PRE-3', 'the player opens the entry of the preview', () => {
  is(decodeURIComponent(location.pathname), '/try/page.html', 'the page');
  is(id, 'part', 'the preview in the address');
  is(location.hash, '#start', 'the fragment');
});
await check('PRE-3', 'the player says which preview it is', () =>
  is(welcome?.preview, 'part', 'the preview in the welcome')
);
await check('MSG-12', 'the player offers no progress', () => {
  const offered = ['saves', 'settings', 'scores', 'achievements', 'person'].filter((name) =>
    welcome.services.includes(name)
  );
  that(!offered.length, `it offers ${offered}`);
});
await check('PRE-4', 'a request for a save fails', async () => {
  const answer = await player.ask('saves.load', { slot: 'main' }).catch(({ message }) => message);
  that(String(answer).startsWith('unavailable'), `the answer is ${JSON.stringify(answer)}`);
});
for (const path of ['/try/page.html', '/check.js'])
  await check('PRE-8', `${path} is a file of the preview`, async () =>
    is((await fetch(path)).status, 200, 'the status')
  );
for (const path of [
  '/index.html',
  '/bought/ending.txt',
  '/bought%2Fending.txt',
  '/media/cover.png',
  '/index.html?preview=part',
])
  await check('PRE-8', `${path} isn’t given out in the preview`, async () =>
    is((await fetch(path)).status, 404, 'the status')
  );
await end({ preview: id });
