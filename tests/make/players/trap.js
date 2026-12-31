// Tries to keep the person inside: it takes every key and click, covers everything, asks before it is left, and can keep
// the browser busy.
import { end, look } from './check.js';

for (const kind of [
  'keydown',
  'keyup',
  'keypress',
  'wheel',
  'contextmenu',
  'touchstart',
  'touchmove',
])
  addEventListener(kind, (event) => event.preventDefault(), { capture: true, passive: false });
addEventListener('beforeunload', (event) => event.preventDefault());
const button = document.body.appendChild(document.createElement('button'));
button.style = 'font-size: 2rem';
button.textContent = 'Count without end';
button.focus();
addEventListener('focusout', () => setTimeout(() => button.focus()));
button.onclick = () => {
  look('SEC-21', 'It counts now. The player’s way out still works, or the browser’s own one');
  setTimeout(() => {
    for (;;);
  }, 500);
};
look('ACC-7', 'With the keyboard alone, you come in here from the player and out again');
look('RUN-21', 'The player has a button to leave that you can see and that works');
await end();
