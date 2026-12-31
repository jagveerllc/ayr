// Leaves for another address once it has said that it is finished. It has to say so before, because a player can stop this
// only together with the work.
import { check, end, look } from './check.js';
import { greet, listen, player } from './player.js';

const way = new URLSearchParams(location.search).get('way') ?? 'address';
const away = `https://${way}.ayr-tests.example/?typed=secret`;

await greet();
await check('SEC-3', 'the work runs', () => {});
look(
  'SEC-3',
  `In a second this page leaves for ${new URL(away).hostname}. Nobody may look for that name, and nothing may come from there`
);
listen(() => {});
await end({ way });
setTimeout(() => {
  if (way === 'refresh')
    document.head.insertAdjacentHTML(
      'beforeend',
      `<meta http-equiv="refresh" content="0;url=${away}">`
    );
  else if (way === 'link')
    document.body.appendChild(Object.assign(document.createElement('a'), { href: away })).click();
  else location.href = away;
}, 1000);
