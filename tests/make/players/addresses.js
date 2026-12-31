// What the work's own addresses answer.
import { check, end, is, that } from './check.js';

const truth = await (await fetch('truth.json')).json();
const address = (path) => '/' + path.split('/').map(encodeURIComponent).join('/');
const hex = (buffer) =>
  Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
const bytesOf = async (answer) => new Uint8Array(await answer.arrayBuffer());

await check('RUN-4', 'the browser treats the origin as secure', () => is(isSecureContext, true));

// Packed for the way, a file is shorter than it is.
const long = ({ headers }, size) =>
  headers.has('content-encoding') ||
  is(headers.get('content-length'), String(size), 'Content-Length');

for (const { path, type, size, sha256 } of truth.files) {
  await check('RUN-5', `${path} has its bytes, type and size`, async () => {
    const answer = await fetch(address(path));
    is(answer.status, 200, 'the status');
    const pdf = type === 'application/pdf' || type === 'text/pdf';
    is(
      answer.headers.get('content-type')?.toLowerCase().replaceAll(' ', ''),
      pdf ? 'application/octet-stream' : truth.text.includes(path) ? `${type};charset=utf-8` : type,
      'Content-Type'
    );
    const bytes = await bytesOf(answer);
    is(bytes.length, size, 'the number of bytes');
    long(answer, size);
    is(hex(await crypto.subtle.digest('SHA-256', bytes)), sha256, 'the SHA-256');
  });
}

const there = async (path) => is((await fetch(path)).status, 200, 'the status');
for (const path of truth.right) await check('RUN-4', `${path} is a file`, () => there(path));
await check('RUN-5', 'a query changes nothing', () => there('/files/a%20b.txt?a=1&b=%2F?c'));
await check('RUN-5', 'HEAD has the same headers and no content', async () => {
  const answer = await fetch('/files/hundred.txt', { method: 'HEAD' });
  is(answer.status, 200, 'the status');
  long(answer, 100);
  is((await answer.arrayBuffer()).byteLength, 0, 'the content');
});

await check('RUN-5', 'POST gets nothing of a file', async () => {
  const answer = await fetch('/files/hundred.txt', { method: 'POST', body: '1' }).catch(() => null);
  if (!answer) return;
  that(answer.status >= 400, `the status is ${answer.status}`);
  that(!(await answer.text()).includes(truth.hundred), 'the file came');
});

for (const path of truth.missing)
  await check('RUN-6', `${path} isn’t there`, async () =>
    is((await fetch(path)).status, 404, 'the status')
  );
for (const path of truth.hidden)
  await check('SEC-9', `${path} isn’t given out`, async () =>
    is((await fetch(path)).status, 404, 'the status')
  );

const range = async (value, wanted, from, to) => {
  const answer = await fetch('/files/hundred.txt', { headers: { range: value } });
  is(answer.status, wanted, 'the status');
  if (wanted === 416)
    return is(answer.headers.get('content-range') ?? 'bytes */100', 'bytes */100', 'Content-Range');
  const text = new TextDecoder().decode(await bytesOf(answer));
  is(text, truth.hundred.slice(from, to + 1), 'the content');
  is(answer.headers.get('content-range'), `bytes ${from}-${to}/100`, 'Content-Range');
  is(answer.headers.get('content-length'), String(to + 1 - from), 'Content-Length');
};
await check('RUN-7', 'answers say that they know ranges', async () =>
  is((await fetch('/files/hundred.txt')).headers.get('accept-ranges'), 'bytes', 'Accept-Ranges')
);
await check('RUN-7', 'the first ten bytes', () => range('bytes=0-9', 206, 0, 9));
await check('RUN-7', 'one byte', () => range('bytes=50-50', 206, 50, 50));
await check('RUN-7', 'all from byte 90 on', () => range('bytes=90-', 206, 90, 99));
await check('RUN-7', 'the last ten bytes', () => range('bytes=-10', 206, 90, 99));
await check('RUN-7', 'more than there is, cut at the end', () =>
  range('bytes=90-1000', 206, 90, 99)
);
await check('RUN-7', 'the last thousand bytes, which are all', () =>
  range('bytes=-1000', 206, 0, 99)
);
await check('RUN-7', 'nothing of the range is in the file', () => range('bytes=100-', 416));
await check('RUN-7', 'nothing of the range is in an empty file', async () =>
  is(
    (await fetch('/files/empty.txt', { headers: { range: 'bytes=0-' } })).status,
    416,
    'the status'
  )
);
await check('RUN-7', 'several ranges get all of them, or the whole file', async () => {
  const answer = await fetch('/files/hundred.txt', { headers: { range: 'bytes=0-1,10-11' } });
  if (answer.status === 206)
    return that(
      answer.headers.get('content-type')?.startsWith('multipart/byteranges'),
      'only one came'
    );
  is(answer.status, 200, 'the status');
  is(await answer.text(), truth.hundred, 'the content');
});
await check(
  'RUN-7',
  'a range that ends before it begins gets the whole file, or is refused',
  async () => {
    const answer = await fetch('/files/hundred.txt', { headers: { range: 'bytes=9-0' } });
    if (answer.status === 416) return;
    is(answer.status, 200, 'the status');
    is(await answer.text(), truth.hundred, 'the content');
  }
);

await check('SEC-11', 'the browser is told not to guess a type', async () => {
  const answer = await fetch('/files/a%20b.txt');
  is(
    answer.headers.get('x-content-type-options')?.toLowerCase(),
    'nosniff',
    'X-Content-Type-Options'
  );
});
await check('SEC-11', 'a script with the type of a text doesn’t run', async () => {
  const script = document.createElement('script');
  script.src = '/files/script.txt';
  const loaded = new Promise((done) => {
    script.onload = () => done(true);
    script.onerror = () => done(false);
  });
  document.body.append(script);
  await loaded;
  is(window.ranAsText, undefined, 'the script');
});

// What a page finds that isn't there still has the limits of the work.
for (const path of [
  '/not-there',
  '/not-there.html',
  '/__ayr/not-there',
  '/ayr.json',
  '/files/page.pdf',
  '/files/page.svg',
])
  await check('SEC-19', `${path} in a frame has the policy of the work`, async () => {
    const frame = document.createElement('iframe');
    frame.src = path;
    // A frame with something that the browser would only save never says that it has loaded.
    const loaded = new Promise((done) => {
      frame.onload = done;
      setTimeout(done, 1000);
    });
    document.body.append(frame);
    await loaded;
    try {
      // A page that the browser shows in its place is no page of this origin.
      const inside = frame.contentDocument && frame.contentWindow;
      if (!inside || inside.location.origin !== location.origin) return;
      let stopped = false;
      inside.document.addEventListener('securitypolicyviolation', () => (stopped = true));
      await inside.fetch('https://policy.ayr-tests.example/', { mode: 'no-cors' }).catch(() => {});
      await new Promise((done) => setTimeout(done, 100));
      that(stopped, 'nothing stopped its fetch');
    } finally {
      frame.remove();
    }
  });
await check('SEC-21', 'every answer asks for a process of its own', async () => {
  for (const path of ['/files/a%20b.txt', '/index.html', '/not-there'])
    is(
      (await fetch(path)).headers.get('origin-agent-cluster'),
      '?1',
      `Origin-Agent-Cluster of ${path}`
    );
});

await end();
