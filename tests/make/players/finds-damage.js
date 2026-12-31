// Asks for a file of the work that isn't what the contents list says.
import { check, end, that } from './check.js';

await check('ZIP-20', 'not one byte of the damaged file comes', async () => {
  let got;
  try {
    got = (await (await fetch('damaged.txt')).text()).includes('Nobody checked this');
  } catch {
    return;
  }
  that(!got, 'it came');
});
await check('ZIP-20', 'also not when only a part is asked for', async () => {
  let got;
  try {
    got = (
      await (await fetch('damaged.txt', { headers: { range: 'bytes=0-18' } })).text()
    ).includes('Nobody checked this');
  } catch {
    return;
  }
  that(!got, 'it came');
});
await check('ZIP-20', 'also not as a script', async () => {
  const script = Object.assign(document.createElement('script'), { src: 'damaged.js' });
  await new Promise((done) => {
    script.onload = script.onerror = done;
    document.body.append(script);
  });
  that(!window.ranDamaged, 'it ran');
});
await end();
