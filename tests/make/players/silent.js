// Says nothing about loading. A player takes its first page as ready once it has loaded.
import { end, look } from './check.js';

look('RUN-20', 'The player doesn’t show any more that something is loading');
await end();
