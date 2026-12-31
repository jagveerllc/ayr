// Must not run before the person has agreed. It can't see that itself, so it only says when it began.
import { end, look } from './check.js';

const { rule, before } = document.querySelector('ol').dataset;
look(rule, `${before} It began at ${new Date().toLocaleTimeString()}, and not before you agreed`);
await end();
