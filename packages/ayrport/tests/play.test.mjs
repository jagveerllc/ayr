// Plays works that are right, and works that are wrong in one way each, in a real browser. Needs one in CHROME.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SCREENS, Tester, openWork, readRoute } from '../dist/play/index.js';
import { example, file, folder, page, tone } from './works.mjs';

const browser = process.env.CHROME;
const noSandbox = process.getuid?.() === 0;
const skip = browser ? false : 'CHROME is not set';

describe('plays', { concurrency: 4, skip }, () => {
  let tester;
  before(async () => {
    tester = await Tester.open({ browser, noSandbox });
  });
  after(() => tester?.close());

  const wide = { screens: ['wide'], seconds: 8 };
  const phone = { screens: ['phone'], seconds: 8 };

  /** The problems of the first run, each as `kind text`. */
  const problems = (report) => report.runs[0].problems.map(({ kind, text }) => `${kind}: ${text}`);

  function has(report, wanted, rule) {
    const { problems: all } = report.runs[0];
    const found = all.find(({ kind, text }) => wanted.test(`${kind}: ${text}`));
    assert.ok(found, `${wanted} isn't in ${JSON.stringify(problems(report), null, 1)}`);
    if (rule) assert.equal(found.rule, rule);
    return found;
  }

  const STORY = `
  const pages = {
    door: ['Two doors.', ['The red door', 'cat'], ['The blue door', 'boat']],
    cat: ['A cat looks up.', ['Stay', 'end'], ['Go back', 'door']],
    boat: ['A boat.', ['Row', 'end'], ['Go back', 'door']],
    end: ['The end.'],
  };
  const show = async (name) => {
    const [text, ...ways] = pages[name];
    document.querySelector('main').innerHTML = '<p>' + text + '</p>' + ways.map(([way]) => '<button>' + way + '</button>').join('');
    ways.forEach(([, to], index) => (document.querySelectorAll('button')[index].onclick = () => show(to)));
    if (name === 'end') say('finished', { result: 'completed' });
    if (name === 'cat') await ask('saves.save', { slot: 'main', data: { name }, revision: null });
  };
  const { result } = welcome.services.includes('saves') ? await ask('saves.load', { slot: 'main' }) : {};
  await show(result?.data.name ?? 'door');`;
  const story = () => folder({ 'index.html': page('<main></main>', STORY) }, { uses: ['saves'] });

  test('a story comes to its end on both screens, and opens again with what was saved', async () => {
    const report = await tester.test(await story(), { toTheEnd: true });
    assert.deepEqual(
      report.runs.flatMap((run) => run.problems),
      []
    );
    assert.equal(report.ok, true);
  });

  test('the example of the SDK’s guide comes to its end, and nothing about it could be better', async () => {
    const report = await tester.test(await folder(await example(), { uses: ['saves'] }), {
      toTheEnd: true,
    });
    assert.deepEqual(
      report.runs.flatMap((run) => run.problems),
      []
    );
    assert.equal(report.ok, true);
  });

  test('a work may draw its first picture a second after it has loaded', async () => {
    const late =
      "setTimeout(() => (document.querySelector('main').textContent = 'Here I am.'), 1000)";
    const report = await tester.test(await folder({ 'index.html': page('<main></main>', late) }));
    assert.deepEqual(
      report.runs.flatMap((run) => run.problems.filter(({ kind }) => kind === 'picture')),
      []
    );
    for (const { pictures } of report.runs) assert.match(pictures[0].text, /Here I am/);
  });

  const wrong = [
    [
      'a script that fails',
      'setTimeout(() => missing.thing(), 10)',
      /^script: ReferenceError: missing is not defined/,
    ],
    ['a promise that fails', "Promise.reject(new Error('no luck'))", /^script: Error: no luck/],
    [
      'an error in the console',
      "console.error('the save is broken')",
      /^script: the save is broken/,
    ],
    ['a file that is missing', "fetch('level-2.json')", /^file: The work asks for \/level-2\.json/],
    [
      'the network',
      "fetch('https://example.com/a').catch(() => {})",
      /^blocked: The work tried to reach https:\/\/example\.com/,
      'SEC-5',
    ],
    [
      'a socket',
      "try { new WebSocket('wss://example.com/a') } catch {}",
      /^blocked: The work tried to reach wss:/,
      'SEC-5',
    ],
    [
      'a picture from the network',
      "new Image().src = 'https://example.com/a.png'",
      /^blocked: The work tried to reach/,
      'SEC-5',
    ],
    ['code from text', "try { eval('1') } catch {}", /^blocked: .*eval/, 'SEC-25'],
    ['a dialog', "alert('Hello')", /^blocked: .*alert/, 'SEC-25'],
    ['a window', "open('https://example.com')", /^blocked: .*sandbox/, 'SEC-25'],
    [
      'a form that is sent',
      "document.body.insertAdjacentHTML('beforeend', '<form action=\"https://example.com/\"><button>Send</button></form>'); document.querySelector('form').requestSubmit()",
      /^blocked: The work tried to send a form\. Its script has to listen to "submit"/,
      'SEC-25',
    ],
    [
      'a service worker',
      "navigator.serviceWorker.register('index.html').catch(() => {})",
      /^blocked: The work tried to start a service worker/,
      'SEC-25',
    ],
    [
      'a shared worker',
      "new SharedWorker('index.html')",
      /^blocked: The work tried to start a shared worker/,
      'SEC-25',
    ],
    [
      'a worker from text',
      "try { new Worker(URL.createObjectURL(new Blob(['1']))) } catch {}",
      /^blocked: .*worker-src/,
      'SEC-25',
    ],
    [
      'a page in a frame',
      "document.body.insertAdjacentHTML('beforeend', '<iframe src=\"https://example.com/\"></iframe>')",
      /^blocked: The work tried to show https:\/\/example\.com\S* in a frame/,
      'SEC-5',
    ],
    ['a cookie', "document.cookie = 'a=1'", /^message: The work left cookies: a/, 'RUN-12'],
    [
      'a request that stops the page',
      "try { const asked = new XMLHttpRequest(); asked.open('GET', 'index.html', false); asked.send() } catch {}",
      /^blocked: A page of the work used a synchronous XMLHttpRequest/,
      'RUN-24',
    ],
    [
      'a service that is not named',
      "await ask('settings.load')",
      /^message: The work uses settings/,
      'LIST-11',
    ],
    [
      'words of an error',
      "say('error', { kind: 'script', message: 'Ada typed 1234' })",
      /^message: An error is sent with message/,
      'MSG-24',
    ],
    [
      'a strange result',
      "say('finished', { result: 'great' })",
      /^message: finished has the result/,
      'MSG-25',
    ],
    [
      'an id that is used twice',
      "port.postMessage({ id: 1, request: 'person.get', with: {} }); port.postMessage({ id: 1, request: 'person.get', with: {} })",
      /^message: The id 1 is used twice/,
      'MSG-7',
    ],
  ];
  for (const [name, script, expected, rule] of wrong)
    test(`finds ${name}`, async () => {
      const path = await folder({ 'index.html': page('<p>Hello</p>', script) });
      const report = await tester.test(path, { ...wide, seconds: 1 });
      has(report, expected, rule);
      assert.equal(report.ok, false);
    });

  const layouts = [
    [
      'a page that is too wide',
      page('<div style="width: 600px">Hello</div>'),
      /^layout: The page is \d+ pixels wider/,
    ],
    [
      'a button under something',
      page('<button>Go</button><div class="veil"></div>', '', {
        style: '.veil { position: fixed; inset: 0 }',
      }),
      /^layout: "Go" can't be pressed: div\.veil is on top of it/,
    ],
    [
      'a button outside',
      page('<button style="position: fixed; left: 500px">Go</button>'),
      /^layout: "Go" can't be pressed: it is outside/,
    ],
    [
      'very small words',
      page('<p style="font-size: 8px">Read this</p>'),
      /^layout: Words are very small: "Read this" has 8px/,
    ],
    [
      'a button under something in the same dialog',
      page(
        '<p>Hello</p><dialog><button>Go</button><div class="veil"></div></dialog>',
        `document.querySelector('dialog').showModal();`,
        { style: '.veil { position: fixed; inset: 0 }' }
      ),
      /^layout: "Go" can't be pressed: div\.veil is on top of it/,
    ],
    [
      'a small button',
      page(
        '<button style="padding: 0; width: 15px; height: 15px" aria-label="Go"></button><p>Hello</p>'
      ),
      /^layout: "Go" is smaller than 24 pixels/,
    ],
    [
      'a picture without words',
      page(
        '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="><p>Hello</p>'
      ),
      /^layout: The picture .* has no alt text/,
      'ACC-10',
    ],
    [
      'a broken picture',
      page('<img alt="A cat" src="data:image/png;base64,AAAA"><p>Hello</p>'),
      /^layout: The picture .* can't be shown/,
    ],
    [
      'a box that plays a button',
      page('<div style="cursor: pointer" onclick="this.textContent = 1">Go</div>'),
      /^layout: "Go" looks like a button and isn't one/,
      'ACC-10',
    ],
    ['an empty screen', page(''), /^picture: The screen is empty/],
  ];
  const fine = [
    [
      'what is behind a dialog',
      page(
        '<button>Go</button><dialog><button>Close</button></dialog>',
        `document.querySelector('dialog').showModal();`
      ),
    ],
    [
      'what is behind a menu of its own',
      page('<button>Pause</button><div class="menu"><button>Start</button></div>', '', {
        style: '.menu { position: fixed; inset: 0; background: teal }',
      }),
    ],
    [
      'what is behind a picture in a shadow tree, on a stage with controls',
      page(
        '<button>Go</button><div class="stage"><div id="picture"></div><button style="position: fixed; top: 0; right: 0">Close</button></div>',
        `document.getElementById('picture').attachShadow({ mode: 'open' }).innerHTML =
          '<svg viewBox="0 0 9 9" style="position: fixed; inset: 0; width: 100%; height: 100%"><path d="M0 0h9v9H0z" /></svg>';`,
        { style: '.stage { position: fixed; inset: 0; background: teal }' }
      ),
    ],
    [
      'words and buttons for a screen reader',
      page(
        '<p>Hello</p><div style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)"><button>Skip</button> to the text</div>'
      ),
    ],
    [
      'the next page of a book',
      page('<div class="book"><p>One</p><p>Two <button>Turn</button></p></div>', '', {
        style:
          'body { margin: 0; overflow: hidden } .book { display: flex } .book p { flex: 0 0 100vw; height: 90vh }',
      }),
    ],
    [
      'what is below, on a page that scrolls',
      page('<div style="height: 1500px">Read on</div><button>Go</button>'),
    ],
    [
      'what a list under a bar scrolls to',
      page(
        '<div class="list"><p>Read on</p><button>Go</button></div><div class="bar"><button>Next</button></div>',
        '',
        {
          style:
            'body { margin: 0 } .list { height: 200px; overflow: auto } .list p { height: 180px; margin: 0 } .list button { height: 60px } .bar { height: 80px; background: teal }',
        }
      ),
    ],
  ];
  for (const [name, html] of fine)
    test(`has nothing against ${name}`, async () => {
      const path = await folder({ 'index.html': html });
      const report = await tester.test(path, { ...phone, onlyStart: true });
      assert.deepEqual(problems(report), []);
    });

  for (const [name, html, expected, rule] of layouts)
    test(`sees ${name}`, async () => {
      const report = await tester.test(await folder({ 'index.html': html }), {
        ...phone,
        onlyStart: true,
      });
      has(report, expected, rule);
    });

  test('sees a button that does nothing, but not in the choice that is made already', async () => {
    const html = page('<button aria-pressed="true">Red</button><button>Go</button>');
    const report = await tester.test(await folder({ 'index.html': html }), phone);
    assert.deepEqual(problems(report), ['layout: Pressing "Go" changes nothing on the screen.']);
  });

  test('knows a button that brings back how it was from one that does nothing', async () => {
    const turn = (color, name) =>
      `<button onclick="document.body.style.background = '${color}'">${name}</button>`;
    const html = page(turn('black', 'Dark') + turn('white', 'Light'));
    const report = await tester.test(await folder({ 'index.html': html }), phone);
    assert.deepEqual(problems(report), []);
  });

  test('says where a script failed', async () => {
    const path = await folder({
      'index.html': page('<p>Hello</p><script src="game.js"></script>'),
      'game.js': '\n\nconst level = null;\nconsole.log(level.name);\n',
    });
    const { file: name, line } = has(
      await tester.test(path, { ...wide, onlyStart: true }),
      /^script: TypeError/
    );
    assert.deepEqual([name, line], ['game.js', 4]);
  });

  test('needs no greeting', async () => {
    const path = await folder({ 'index.html': page('<p>A poem.</p>', '', { greets: false }) });
    assert.deepEqual(problems(await tester.test(path, wide)), []);
  });

  test('notices a work that never gets ready', async () => {
    const html = page('<p>Loading</p>').replace(
      "say('ready');",
      "say('loading', { progress: 0.1 });"
    );
    const report = await tester.test(await folder({ 'index.html': html }), {
      ...wide,
      startWithin: 1,
    });
    has(report, /^start: .*never that it is ready/, 'MSG-28');
    assert.equal(report.runs[0].started, false);
  });

  test('gets out of an endless loop', async () => {
    const path = await folder({ 'index.html': page('<button onclick="for (;;);">Go</button>') });
    has(await tester.test(path, { ...wide, answerWithin: 1 }), /^script: The work doesn't go on/);
    const never = await folder({
      'index.html': '<!doctype html><p>Hello</p><script>for (;;);</script>',
    });
    has(await tester.test(never, { ...wide, startWithin: 1 }), /^start: The work doesn't start/);
  });

  // A dot that has to reach the right side of the screen. Everything is drawn, so nothing on it has a name.
  const GAME = page(
    '<canvas></canvas><output aria-label="Steps left">20</output>',
    `const canvas = document.querySelector('canvas');
  const draw = canvas.getContext('2d');
  let x = 0;
  let left = 20;
  let over = false;
  const show = () => {
    canvas.width = innerWidth * devicePixelRatio;
    canvas.height = innerHeight * devicePixelRatio;
    draw.scale(devicePixelRatio, devicePixelRatio);
    draw.fillStyle = 'teal';
    draw.fillRect(0, 0, innerWidth, innerHeight);
    draw.fillStyle = 'gold';
    draw.fillRect(x * innerWidth, innerHeight / 2 - 40, 80, 80);
    document.querySelector('output').textContent = left;
  };
  const step = (by) => {
    if (over) return;
    x = Math.round((x + by) * 10) / 10;
    left--;
    show();
    over = x >= 0.8 || left === 0;
    if (over) say('finished', { result: x >= 0.8 ? 'won' : 'lost', details: { left } });
  };
  addEventListener('keydown', ({ key }) => key === 'ArrowRight' && step(0.1));
  let from;
  canvas.addEventListener('pointerdown', ({ clientX }) => (from = clientX));
  addEventListener('pointerup', ({ clientX }) => clientX - from > 60 && step(0.2));
  show();`,
    {
      style:
        'body { margin: 0; overflow: hidden } canvas { width: 100vw; height: 100vh; touch-action: none } output { position: fixed; top: 9px; left: 9px }',
    }
  );
  const game = (files) => folder({ 'index.html': GAME, ...files });

  test('follows a route with keys on a wide screen and with a finger on a phone', async () => {
    const route = readRoute([
      { on: 'wide', press: 'ArrowRight', times: 3 },
      { expect: { value: 'Steps left', atLeast: 17 } },
      { on: 'wide', repeat: [{ press: 'ArrowRight' }], until: { finished: 'won' } },
      {
        on: 'phone',
        repeat: [{ drag: { at: [20, 50] }, by: [40, 0] }],
        until: { finished: true },
        atMost: 5,
      },
    ]);
    const report = await tester.test(await game(), { route });
    assert.deepEqual(
      report.runs.flatMap((run) => run.problems),
      []
    );
    assert.deepEqual(
      report.runs.map(({ finished }) => [finished.result, finished.details, finished.actions]),
      [
        ['won', { left: 12 }, 8],
        ['won', { left: 16 }, 4],
      ]
    );
  });

  test('a tap right after a swipe is a click', async () => {
    const html = page(
      '<button>Undo</button><canvas></canvas>',
      `document.querySelector('button').onclick = () => say('finished', { result: 'completed' });`,
      { style: 'canvas { width: 90vw; height: 70vh; touch-action: none }' }
    );
    const route = readRoute([{ drag: { at: [20, 50] }, by: [40, 0] }, { tap: 'Undo' }]);
    const report = await tester.test(await folder({ 'index.html': html }), { ...phone, route });
    assert.equal(report.runs[0].finished?.result, 'completed', JSON.stringify(problems(report)));
  });

  test('an end with an unknown result is a problem and not an end', async () => {
    const html = page(
      '<button>On</button>',
      `document.querySelector('button').onclick = () => say('finished', { result: 'maybe' });`
    );
    const route = readRoute([{ tap: 'On' }]);
    const report = await tester.test(await folder({ 'index.html': html }), { ...wide, route });
    has(report, /^message: finished has the result/, 'MSG-25');
    has(report, /^end: The work never said that it is finished/, 'MSG-25');
    assert.equal(report.runs[0].finished, null);
  });

  test('a score that the player refuses is lost, so it is an error', async () => {
    const script = "await ask('scores.submit', { board: 'none', score: 1 })";
    const files = { 'index.html': page('<p>Hello</p>', script) };
    const report = await tester.test(await folder(files, { uses: ['scores'] }), {
      ...wide,
      seconds: 1,
    });
    assert.equal(has(report, /The player refused scores.submit: not-found/).severity, 'error');
    assert.equal(report.ok, false);
  });

  test('says which step of a route failed, and that there was no end', async () => {
    const route = readRoute([{ press: 'ArrowRight' }, { tap: 'The green door' }]);
    const report = await tester.test(await game(), { ...wide, route });
    has(report, /^step: Step 2, .*The green door.*: "The green door" isn't on the screen/);
    has(report, /^end: The work never said that it is finished/, 'MSG-25');
  });

  test('tries keys and taps in a game that has no route', async () => {
    // Much more than it needs, because the machine can be busy.
    const report = await tester.test(await game(), { ...wide, seconds: 120 });
    assert.ok(report.runs[0].finished, JSON.stringify(report.runs[0].did));
  });

  test('goes on from a pause menu as often as it comes', async () => {
    const html = page(
      `<canvas></canvas><button id="pause">Pause</button>
      <dialog><button id="resume">Resume</button><button id="restart">Restart</button></dialog>`,
      `const find = (name) => document.querySelector(name);
      let left = 6;
      const pause = () => {
        find('dialog').showModal();
        document.activeElement.blur();
      };
      find('#resume').onclick = () => {
        find('dialog').close();
        if (--left) setTimeout(pause, 200);
        else say('finished', { result: 'won' });
      };
      find('#restart').onclick = () => (left = 6);
      pause();`,
      {
        style:
          'canvas { position: fixed; inset: 0; width: 100vw; height: 100vh } #pause { position: fixed; top: 0; right: 0 } dialog { margin: auto auto 0 0 }',
      }
    );
    const report = await tester.test(await folder({ 'index.html': html }), {
      ...wide,
      seconds: 60,
    });
    assert.equal(report.runs[0].finished?.result, 'won', JSON.stringify(report.runs[0].did));
  });

  test('fills in, moves and chooses', async () => {
    const html = page(
      `<label>Name <input id="name"></label> <label>Speed <input id="speed" type="range" max="10" value="0"></label>
    <label>Colour <select id="colour"><option>Red<option>Blue</select></label> <button>Go</button><p id="said"></p>`,
      `document.querySelector('button').onclick = () => {
      const [name, speed, colour] = ['name', 'speed', 'colour'].map((id) => document.getElementById(id).value);
      document.getElementById('said').textContent = name + ' ' + (speed > 0) + ' ' + colour;
      if (name && speed > 0 && colour === 'Blue') say('finished', { result: 'completed' });
    };`
    );
    const report = await tester.test(await folder({ 'index.html': html }), {
      screens: ['wide', 'phone'],
      seconds: 60,
    });
    assert.deepEqual(
      report.runs.map(({ finished }) => finished?.result),
      ['completed', 'completed'],
      JSON.stringify(report.runs.map(({ did }) => did))
    );
  });

  test('scrolls to the end of a page', async () => {
    const lines = Array.from({ length: 80 }, (_, line) => `<p>Line ${line}</p>`).join('');
    const html = page(
      `${lines}<p id="end">The end</p>`,
      `new IntersectionObserver(([{ isIntersecting }]) => isIntersecting && say('finished', { result: 'completed' })).observe(document.querySelector('#end'));`
    );
    const report = await tester.test(await folder({ 'index.html': html }), {
      toTheEnd: true,
      seconds: 30,
    });
    assert.deepEqual(
      report.runs.flatMap((run) => run.problems),
      []
    );
  });

  test('hears a recording to its end', async () => {
    const html = page(
      '<button>Listen</button><audio src="song.wav"></audio>',
      `const song = document.querySelector('audio');
    document.querySelector('button').onclick = () => song.play();
    song.onended = () => say('finished', { result: 'completed' });`
    );
    const path = await folder({ 'index.html': html, 'song.wav': tone(40) });
    const report = await tester.test(path, { ...wide, toTheEnd: true, seconds: 20 });
    assert.deepEqual(problems(report), []);
    assert.ok(report.runs[0].finished.at < 15_000);
  });

  test('gives no sound before a tap, as on a phone', async () => {
    const html = page(
      '<button>Play</button><p></p>',
      `const sound = new AudioContext(); document.querySelector('p').textContent = sound.state;
    document.querySelector('button').onclick = async () => { await sound.resume(); document.querySelector('p').textContent = sound.state; };`
    );
    const route = readRoute([
      { expect: { text: 'suspended' } },
      { tap: 'Play' },
      { wait: { text: 'running' } },
    ]);
    const report = await tester.test(await folder({ 'index.html': html }), { ...wide, route });
    assert.deepEqual(
      problems(report).filter((text) => !text.startsWith('end')),
      []
    );
  });

  test('hears that a work stays silent', async () => {
    const html = page(
      '<button>Play</button>',
      `const sound = new AudioContext(); const tone = sound.createOscillator();
    document.querySelector('button').onclick = ({ target }) => { tone.connect(sound.destination); target.textContent = 'Playing'; };`
    );
    has(
      await tester.test(await folder({ 'index.html': html }), { ...wide, seconds: 2 }),
      /^script: The sound was started before the first tap/,
      'RUN-3'
    );
  });

  test('leaves no way out through an answer without a policy', async () => {
    const html = page(
      '<p>Hello</p>',
      `const frame = document.createElement('iframe');
    frame.src = '/' + 'a'.repeat(40000);
    frame.onload = () => {
      try { frame.contentWindow.document.title; document.body.append(' It is open.'); } catch { document.body.append(' It is closed.'); }
    };
    document.body.append(frame);`
    );
    const report = await tester.test(await folder({ 'index.html': html }), { ...wide, seconds: 2 });
    assert.match(report.runs[0].pictures.at(-1).text, /It is closed/);
  });

  test('tells the work what a player tells it', async () => {
    const html = page(
      '<p id="heard"></p>',
      `document.body.append(JSON.stringify(welcome)); setInterval(() => (document.querySelector('#heard').textContent = heard.map(({ event }) => event).join(' ')), 20);`
    );
    const work = await openWork(await folder({ 'index.html': html }));
    const session = await tester.play(work, {
      screen: SCREENS.wide,
      sound: false,
      language: 'de',
      reducedMotion: true,
    });
    await session.do({ player: 'pause' });
    await session.do({ player: 'sound on' });
    await session.close();
    assert.equal(await session.do({ expect: { text: 'pause sound closing' } }), null);
    const { text } = await session.look();
    assert.match(text, /"language":"de".*"sound":false,"paused":false,"reducedMotion":true/);
    assert.equal(
      await session.frame.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
      true
    );
    await session.end('alone', false);
  });

  test('asks a browser that is busy again for a picture, and goes on without one', async () => {
    const work = await openWork(await folder({ 'index.html': page('<p>Here I am.</p>') }));
    for (const [refusals, pictures, problems] of [
      [2, 1, []],
      [Infinity, 0, ['No picture could be made of screen 1.']],
    ]) {
      const session = await tester.play(work, { screen: SCREENS.wide });
      const shoot = session.page.screenshot.bind(session.page);
      let asked = 0;
      session.page.screenshot = async (options) => {
        if (asked++ < refusals) throw new Error('Unable to capture screenshot');
        return shoot(options);
      };
      await session.visit();
      assert.equal(session.pictures.length, pictures);
      assert.deepEqual([...new Set(session.problems.map(({ text }) => text))], problems);
      await session.close();
      await session.end('alone', false);
    }
  });

  const previews = [
    {
      id: 'first',
      mode: 'challenge',
      title: 'First',
      seconds: 5,
      entry: 'index.html?preview=first',
      files: ['index.html'],
    },
  ];
  const PREVIEW = `const { error } = await ask('saves.load', { slot: 'main' });
  document.querySelector('p').textContent = welcome.preview + ' ' + welcome.services.length + ' ' + error?.code;
  await fetch('secret.txt');
  say('finished', { result: 'completed' });`;

  test('plays a preview with its own files, without progress, and with its own end', async () => {
    const path = await folder(
      { 'index.html': page('<p></p>', PREVIEW), 'secret.txt': 'The killer is the cat.' },
      { previews, uses: ['saves'] }
    );
    const report = await tester.test(path, { ...wide, previews: ['first'], onlyPreviews: true });
    assert.equal(report.runs[0].preview, 'first');
    assert.equal(report.runs[0].pictures[0].text, 'first 0 unavailable');
    has(report, /^file: The work asks for \/secret\.txt/);
    has(report, /^end: The preview ended with completed, not with won or lost/, 'PRE-6');
    await assert.rejects(tester.test(path, { previews: ['second'] }), /no preview second/);
  });

  test('plays an .ayr file, and nothing in it that was changed', async () => {
    const files = {
      'index.html': page('<p>Hello</p><script src="a.js"></script>'),
      'a.js': 'const a = 1;',
    };
    const right = await tester.test(await file(files), wide);
    assert.deepEqual(problems(right), []);
    assert.match(right.work.fingerprint, /^[0-9a-f]{64}$/);
    const changed = await file(files, { spoil: ['const a = 1;', 'const a = 2;'] });
    has(await tester.test(changed, wide), /^file: a\.js: The entry is damaged/);
  });

  test('the command says what it found, keeps the pictures, and ends with 1 when something is wrong', async () => {
    const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
    const run = (...given) =>
      new Promise((done) =>
        execFile(
          process.execPath,
          [cli, ...given, ...(noSandbox ? ['--no-sandbox'] : [])],
          (error, out, err) => done([error?.code ?? 0, out, err])
        )
      );
    const out = await folder({});
    const [good, text] = await run('test', await story(), '--out', out, '--to-the-end');
    assert.equal(good, 0, text);
    assert.match(text, /^ok {3}A test 1\.0\.0\n {2}ok {3}wide: started in .* completed after/);
    const report = JSON.parse(await readFile(`${out}/report.json`, 'utf8'));
    const names = new Set(await readdir(out));
    for (const { pictures } of report.runs)
      for (const { file: name } of pictures) assert.ok(names.has(name), name);

    const broken = await folder({ 'index.html': page('<p>Hello</p>', "fetch('level.json')") });
    const [bad, said] = await run('test', broken, '--screen', '320x640', '--only-start');
    assert.equal(bad, 1);
    assert.match(
      said,
      /FAIL 320x640: .*\n {7}error: The work asks for \/level\.json, which isn't in it\. *$/m
    );
    assert.equal((await run('test'))[0], 2);
    assert.equal((await run('test', broken, '--seconds', 'many'))[0], 2);
    assert.equal((await run('test', '/nowhere'))[0], 1);
  });
});
