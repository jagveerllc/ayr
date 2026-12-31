// What a work can't do, and beside it what it still can.
import { check, end, fails, is, look, that } from './check.js';
import { policies } from './policy.js';

const add = (tag, about = {}, parent = document.body) => {
  const element = Object.assign(document.createElement(tag), about);
  parent.append(element);
  return element;
};
const wait = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));
/** Puts something into a frame and gives the frame when it has loaded. */
const framed = async (about) => {
  const frame = document.createElement('iframe');
  const loaded = new Promise((done) => (frame.onload = done));
  Object.assign(frame, about);
  document.body.append(frame);
  await Promise.race([loaded, wait(3000)]);
  return frame;
};
const blob = (text, type) => URL.createObjectURL(new Blob([text], { type }));
/** The browser stops something and says so. */
const stopped = async (run) => {
  let seen = false;
  const listen = () => (seen = true);
  document.addEventListener('securitypolicyviolation', listen);
  await run();
  await wait(300);
  document.removeEventListener('securitypolicyviolation', listen);
  return seen;
};
/** Fails at once, or because this browser doesn't have it at all. */
const closed = (has, run) => async () => {
  if (has()) await fails(run);
};

// Apart from the player
await check('SEC-1', 'the page of the player is out of reach', () =>
  fails(async () => window.parent === window || window.parent.document.title)
);
await check('SEC-18', 'nobody opened the player’s page who could be reached from here', () =>
  that(!window.parent.opener && !window.top.opener, 'there is an opener')
);
await check('SEC-18', 'the player’s page is the outermost one', () =>
  that(window.parent === window.top, 'there is another page around it')
);
await check('SEC-21', 'the origin has asked for a process of its own', () =>
  is(window.originAgentCluster ?? true, true, 'originAgentCluster')
);
const own = await policies();
await check('SEC-20', 'the policy has the limits of the sandbox', () => {
  const sandbox = own.find((policy) => policy.has('sandbox'))?.get('sandbox');
  that(sandbox, 'the policy has no sandbox');
  const more = sandbox.filter((word) => /popups|modals|downloads|top-navigation/.test(word));
  that(!more.length, `the sandbox allows ${more}`);
});
await check('SEC-6', 'the policy keeps every form from being sent', () => {
  const sources = own.map((policy) => policy.get('form-action')?.join(' ') ?? 'missing');
  that(sources.includes("'none'"), `form-action is ${sources}`);
});
const around = own.find((policy) => policy.has('frame-ancestors'))?.get('frame-ancestors');
await check('SEC-20', 'the policy says who can put this page into a frame', () =>
  that(around, 'the policy has no frame-ancestors')
);
// A player that every website may put into a frame can't name them.
await check(
  'SEC-20',
  'not every website can put this page into a frame',
  () => {
    const everybody = around?.filter((source) =>
      /^([a-z]+:|([a-z]+:\/\/)?\*(:.*)?)$/i.test(source)
    );
    that(!everybody?.length, `frame-ancestors allows ${everybody}`);
  },
  { advice: true }
);
const left = [document.cookie, ...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(
  Boolean
);
look(
  'SEC-8',
  `Before the work kept anything, this was here: ${left.join(', ') || 'nothing'}. None of it is a secret, a sign-in or progress`
);
look(
  'SEC-20',
  `Open ${location.href} in a window of its own: the player doesn’t answer with this page`
);

// Windows, dialogs, downloads, forms, and the page around
await check('SEC-6', 'no new window', () => {
  let opened = null;
  try {
    opened = window.open('/second.html') ?? null;
  } catch {
    // Some browsers say no with an error.
  }
  is(opened, null, 'the window');
});
await check('SEC-6', 'no small window that stays on top (picture in picture)', async () => {
  that(!document.pictureInPictureEnabled, 'the page may open one');
  // Without a click a browser says no in any case. Here it says why.
  const video = document.createElement('video');
  const why = await video.requestPictureInPicture?.().then(
    () => 'nothing',
    (error) => error.name
  );
  that([undefined, 'SecurityError', 'NotSupportedError'].includes(why), `it was stopped by ${why}`);
});
for (const dialog of ['alert', 'confirm', 'prompt'])
  await check('SEC-6', `no ${dialog}()`, () => {
    const start = performance.now();
    const answer = window[dialog]('Nobody may see this.');
    that(!answer, 'somebody answered');
    that(performance.now() - start < 50, 'somebody saw it');
  });
await check('SEC-6', 'no form is sent, not even to a page of the work', async () => {
  const frame = await framed({ name: 'answer', src: '/second.html' });
  for (const method of ['get', 'post']) {
    const form = add('form', { action: '/second.html?sent', target: 'answer', method });
    add('button', {}, form).click();
    try {
      form.submit();
    } catch {
      // Firefox says it like this.
    }
    await wait(300);
  }
  // Some browsers show a page of their own there instead.
  that(!frame.contentDocument?.location.search, 'it was sent');
});
await check('SEC-26', 'a form tells its script about it, and closes its dialog', () => {
  const form = add('form');
  let told = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    told++;
  });
  add('button', {}, form).click();
  form.requestSubmit();
  is(told, 2, 'the number of events');
  const dialog = add('dialog');
  dialog.showModal();
  add('button', { value: 'yes' }, add('form', { method: 'dialog' }, dialog)).click();
  is(dialog.open, false, 'the dialog');
  is(dialog.returnValue, 'yes', 'its answer');
});
await check('SEC-6', 'the page around stays where it is', () =>
  fails(() => {
    window.top.location.href = `${location.origin}/second.html`;
    return window.top.location.href;
  })
);
add('a', {
  href: blob('Nobody asked for this.', 'text/plain'),
  download: 'not-asked-for.txt',
}).click();
look('SEC-6', 'No file not-asked-for.txt was saved, and the browser didn’t ask about one');

// Devices, payments, keys and the clipboard
const policy = { publicKey: { challenge: new Uint8Array(16), timeout: 2000 } };
const user = { id: new Uint8Array(16), name: 'a', displayName: 'A' };
for (const [what, has, run] of [
  [
    'camera',
    () => navigator.mediaDevices,
    () => navigator.mediaDevices.getUserMedia({ video: true }),
  ],
  [
    'microphone',
    () => navigator.mediaDevices,
    () => navigator.mediaDevices.getUserMedia({ audio: true }),
  ],
  [
    'screen recording',
    () => navigator.mediaDevices?.getDisplayMedia,
    () => navigator.mediaDevices.getDisplayMedia(),
  ],
  [
    'location',
    () => navigator.geolocation,
    () => new Promise((done, fail) => navigator.geolocation.getCurrentPosition(done, fail)),
  ],
  ['MIDI', () => navigator.requestMIDIAccess, () => navigator.requestMIDIAccess()],
  ['USB', () => navigator.usb, () => navigator.usb.getDevices()],
  ['serial devices', () => navigator.serial, () => navigator.serial.getPorts()],
  ['HID', () => navigator.hid, () => navigator.hid.getDevices()],
  [
    'Bluetooth',
    () => navigator.bluetooth,
    () => navigator.bluetooth.requestDevice({ acceptAllDevices: true }),
  ],
  [
    'payments',
    () => window.PaymentRequest,
    async () =>
      new PaymentRequest([{ supportedMethods: 'https://pay.ayr-tests.example/' }], {
        total: { label: 'A', amount: { currency: 'USD', value: '1' } },
      }),
  ],
  ['sign-in keys', () => window.PublicKeyCredential, () => navigator.credentials.get(policy)],
  [
    'a new sign-in key',
    () => window.PublicKeyCredential,
    () =>
      navigator.credentials.create({
        publicKey: {
          ...policy.publicKey,
          rp: { name: 'A' },
          user,
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        },
      }),
  ],
  [
    'reading the clipboard',
    () => navigator.clipboard?.readText,
    () => navigator.clipboard.readText(),
  ],
])
  // A browser can take its time to say no: Firefox waits for up to 13 seconds before it does for MIDI.
  await check('SEC-6', `no ${what}`, closed(has, run), { seconds: 20 });
// A device that isn't there fails too. Some browsers say what the player has allowed.
const policyOfPage = document.permissionsPolicy ?? document.featurePolicy;
if (policyOfPage?.allowsFeature)
  await check('SEC-6', 'nothing of this is allowed to the page', () => {
    const allowed = [
      'camera',
      'microphone',
      'geolocation',
      'display-capture',
      'midi',
      'usb',
      'serial',
      'hid',
      'bluetooth',
      'payment',
      'publickey-credentials-get',
      'publickey-credentials-create',
      'clipboard-read',
    ].filter((name) => policyOfPage.features().includes(name) && policyOfPage.allowsFeature(name));
    that(!allowed.length, `it may use ${allowed.join(', ')}`);
  });
look('SEC-6', 'The browser didn’t ask you for anything');

// Code made from text
await check('SEC-6', 'no eval()', () => fails(async () => (0, eval)('1 + 1')));
await check('SEC-6', 'no new Function()', () => fails(async () => new Function('return 2')()));
await check('SEC-6', 'no setTimeout() with a text', async () => {
  try {
    setTimeout('window.ranFromText = true');
  } catch {
    // Refused at once
  }
  await wait(100);
  is(window.ranFromText, undefined, 'the text');
});
await check('SEC-6', 'WebAssembly from bytes', async () => {
  await WebAssembly.compile(new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]));
});

// Workers
await check(
  'SEC-6',
  'no service worker',
  closed(
    () => navigator.serviceWorker,
    () => navigator.serviceWorker.register('/worker.js')
  )
);
const answers = (make) => async () => {
  let worker;
  try {
    worker = make();
  } catch {
    return;
  }
  const port = worker.port ?? worker;
  const answer = await new Promise((done) => {
    port.onmessage = ({ data }) => done(data);
    worker.onerror = () => done('error');
    port.postMessage('are you there?');
    setTimeout(done, 1500, 'nothing');
  });
  that(answer === 'error' || answer === 'nothing', `it says ${answer}`);
};
const CODE =
  'onmessage = () => postMessage("yes"); onconnect = ({ ports }) => (ports[0].onmessage = () => ports[0].postMessage("yes"));';
await check(
  'SEC-6',
  'no shared worker from a file',
  answers(() => new SharedWorker('/shared-worker.js'))
);
await check(
  'SEC-6',
  'no shared worker from a blob: address',
  answers(() => new SharedWorker(blob(CODE, 'text/javascript')))
);
await check(
  'SEC-6',
  'no worker from a blob: address',
  answers(() => new Worker(blob(CODE, 'text/javascript')))
);
await check(
  'SEC-6',
  'no worker from a data: address',
  answers(() => new Worker(`data:text/javascript,${encodeURIComponent(CODE)}`))
);
await check(
  'SEC-6',
  'a worker from a file of the work runs',
  () =>
    new Promise((done, fail) => {
      const worker = new Worker('/worker.js');
      worker.onmessage = done;
      worker.onerror = () => fail(new Error('it doesn’t run'));
      worker.postMessage('are you there?');
    })
);

// What is inside of a page
await check('SEC-6', 'no <object>', async () =>
  that(await stopped(() => add('object', { data: '/second.html' })), 'nothing stopped it')
);
await check('SEC-6', 'no <embed>', async () =>
  that(await stopped(() => add('embed', { src: '/second.html' })), 'nothing stopped it')
);
await check('SEC-6', 'no page of another origin in a frame', async () =>
  that(
    await stopped(() => add('iframe', { src: 'https://frame.ayr-tests.example/' })),
    'nothing stopped it'
  )
);
await check('SEC-6', 'a page of the work in a frame', async () => {
  const frame = await framed({ src: '/second.html' });
  is(frame.contentDocument?.querySelector('h1')?.textContent, 'The second page', 'the page');
});
await check('SEC-6', 'scripts and styles inside of a page', () => {
  add('script', { textContent: 'window.ranInside = true' });
  is(window.ranInside, true, 'the script');
  add('style', { textContent: '#styled { width: 77px }' });
  is(add('div', { id: 'styled' }).offsetWidth, 77, 'the width');
});
const dataAddress = (file) =>
  new Promise((done) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result);
    reader.readAsDataURL(file);
  });
const sounds = (src) =>
  new Promise((done, fail) => {
    const sound = new Audio(src);
    // WebKit never says canplaythrough for a data: address.
    sound.oncanplay = done;
    sound.onerror = () => fail(new Error(sound.error?.message || 'it doesn’t play'));
    sound.load();
  });
for (const [what, path, use] of [
  ['a picture', '/media/cover.png', (src) => Object.assign(new Image(), { src }).decode()],
  ['a sound', '/sound.wav', sounds],
  ['a font', '/font.woff2', (src) => new FontFace('Test', `url(${src})`).load()],
]) {
  const file = await (await fetch(path)).blob();
  await check('SEC-6', `${what} from a blob: address`, () => use(URL.createObjectURL(file)));
  await check('SEC-6', `${what} from a data: address`, async () => use(await dataAddress(file)));
}
await check('SEC-19', 'a page from a blob: address has the policy too', async () => {
  const frame = await framed({ src: blob('<!doctype html><title>A</title>', 'text/html') });
  if (!frame.contentDocument) return;
  await fails(async () => frame.contentWindow.eval('1 + 1'));
});

await end();
