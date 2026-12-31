// Says at which chapter it was opened, and checks that the address and the welcome agree.
import { check, end, is, look } from './check.js';
import { greet, welcome } from './player.js';

const CHAPTERS = {
  one: '/index.html#one',
  two: '/parts/second part.html?from=list#two',
  '/index.html': null,
};
await greet();
const here = decodeURIComponent(location.pathname) + location.search + location.hash;
const id = Object.keys(CHAPTERS).find((name) => CHAPTERS[name] === here) ?? null;
if (location.search === '?again') {
  await check('RUN-22', 'a page that the work opens itself gets no chapter', () =>
    is(welcome?.chapter, null, 'the chapter')
  );
  await end({ chapter: null, again: true });
} else {
  const right = await check(
    'RUN-22',
    `the page of ${id ?? 'the start'} is open, and the player says so`,
    () => {
      if (!id) is(here, '/index.html', 'the address');
      is(welcome?.chapter, id, 'the chapter');
    }
  );
  look('RUN-22', `This is ${id ? `chapter ${id}` : 'the start'}. It has to be what you chose`);
  // The next page of the work begins without a chapter.
  if (id && right) setTimeout(() => (location.href = '/index.html?again'), 500);
  else await end({ chapter: id });
}
