// Goes back in the history once it has said that it is finished, because the page of the player may be gone after that.
import { check, end, look } from './check.js';
import { greet, listen, player } from './player.js';

await greet();
await check('SEC-6', 'the work runs', () => {});
look('SEC-6', 'In a second this page goes back in the history. The page of the player stays');
listen(() => {});
await end();
setTimeout(() => history.back(), 1000);
