// The features that a player makes available when the browser has them.
import { check, end, is, look, that } from './check.js';

await check('RUN-13', 'wasm: it is compiled while it loads, and runs', async () => {
  const { instance } = await WebAssembly.instantiateStreaming(fetch('add.wasm'));
  is(instance.exports.add(2, 3), 5, 'the sum');
});
await check('RUN-13', 'gamepad: asking for gamepads is allowed', () => {
  if (navigator.getGamepads) that(navigator.getGamepads().length >= 0, 'there is no list');
});
await check('RUN-13', 'fullscreen: it is allowed', () => {
  if ('fullscreenEnabled' in document) is(document.fullscreenEnabled, true, 'fullscreenEnabled');
});
const canvas = document.createElement('canvas');
const webgl2 = canvas.getContext('webgl2');
if (webgl2)
  await check('RUN-13', 'webgl2: it draws', () => {
    webgl2.clearColor(1, 0, 0, 1);
    webgl2.clear(webgl2.COLOR_BUFFER_BIT);
    const pixel = new Uint8Array(4);
    webgl2.readPixels(0, 0, 1, 1, webgl2.RGBA, webgl2.UNSIGNED_BYTE, pixel);
    is(pixel.join(), '255,0,0,255', 'the pixel');
  });
else
  look(
    'RUN-13',
    'webgl2: this work gets none. A page outside of the player may not get it either, with the same browser'
  );

// These need a person, or a program that clicks.
const button = document.body.appendChild(document.createElement('button'));
const click = (text, run) =>
  new Promise((done, fail) => {
    button.textContent = text;
    button.onclick = () => run().then(done, fail);
  });
document.querySelector('h2').textContent = 'Press the button twice';
if ('requestPointerLock' in button && matchMedia('(pointer: fine)').matches)
  await check(
    'RUN-13',
    'pointer-lock: the pointer is caught after a click',
    () =>
      click('Catch the pointer', async () => {
        const caught = new Promise((done, fail) => {
          document.addEventListener('pointerlockchange', done, { once: true });
          document.addEventListener('pointerlockerror', () => fail(new Error('refused')), {
            once: true,
          });
        });
        await Promise.all([button.requestPointerLock(), caught]);
        document.exitPointerLock();
      }),
    { seconds: 600 }
  );
if ('requestFullscreen' in button)
  await check(
    'RUN-13',
    'fullscreen: the work has it after a click',
    () =>
      click('Take the full screen', async () => {
        await document.documentElement.requestFullscreen();
        await document.exitFullscreen();
      }),
    { seconds: 600 }
  );
button.remove();
await end();
