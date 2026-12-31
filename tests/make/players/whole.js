// The whole work beside its preview.
import { check, end, is } from './check.js';
import { greet, welcome } from './player.js';

await greet();
await check('PRE-3', 'the player says that this is no preview', () =>
  is(welcome?.preview, null, 'the preview in the welcome')
);
await check('PRE-8', 'the whole work has all of its files', async () =>
  is((await fetch('/bought/ending.txt')).status, 200, 'the status')
);
await end({ preview: null });
