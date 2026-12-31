// Must never run here.
import { check, end, that } from './check.js';

const { missing } = document.querySelector('ol').dataset;
await check('VER-5', `the player doesn’t start a work that needs ${missing}`, () =>
  that(missing === 'threads' && crossOriginIsolated, 'it started')
);
await end();
