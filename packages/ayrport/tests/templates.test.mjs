// The templates, and the commands that start a work and play it while it is made. What needs a browser needs one in
// CHROME, and what needs Godot its program in GODOT.
import Ajv from 'ajv/dist/2020.js';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { develop } from '../dist/commands/dev.js';
import { TEMPLATES } from '../dist/commands/new.js';
import { Tester } from '../dist/play/index.js';
import { begin, left, pointsOf, step } from '../templates/web-game/game.js';
import { firstList, merge, readList } from '../templates/web-app/list.js';
import { faultOf, placeIn, scenesBetween } from '../templates/story/reader/story.js';
import { folder } from './works.mjs';

const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const json = async (name) => JSON.parse(await readFile(path(name), 'utf8'));
const names = Object.keys(TEMPLATES);
const forWeb = names.filter((name) => !name.startsWith('godot-'));

const ayrport = (cwd, ...given) =>
  new Promise((done) =>
    execFile(process.execPath, [path('../dist/cli.js'), ...given], { cwd }, (error, out, wrong) =>
      done({ code: error?.code ?? 0, said: out + wrong })
    )
  );

/** A folder with the folder `work` in it, made from a template. */
async function made(name, ...given) {
  const cwd = await folder({});
  const { code, said } = await ayrport(cwd, 'new', name, 'work', ...given);
  assert.equal(code, 0, said);
  const list = JSON.parse(await readFile(join(cwd, 'work/ayr.json'), 'utf8'));
  return { cwd, said, list, at: (file) => join(cwd, 'work', file) };
}

const TITLE = 'Tea & “two” \\ "sugars" <b>';
const MAKER = "Mara O'Example";

describe('new', { concurrency: true }, () => {
  for (const name of forWeb)
    test(`makes a ${name} that can be packed without a change`, async () => {
      const { cwd, list } = await made(name, '--title', TITLE, '--by', MAKER);
      assert.deepEqual([list.title, list.creators[0].name], [TITLE, MAKER]);
      const { code, said } = await ayrport(cwd, 'pack', 'work', '--json');
      const { ok, problems, title } = JSON.parse(said);
      assert.deepEqual([code, ok, title], [0, true, TITLE], said);
      // Only the maker knows this, so no template says it (ACC-3).
      assert.deepEqual(
        problems.map(({ rule }) => rule),
        ['ACC-3']
      );
    });

  for (const name of names.filter((name) => !forWeb.includes(name)))
    test(`makes a ${name} project with everything in it`, async () => {
      const { cwd, said, at, list } = await made(name, '--title', TITLE, '--by', MAKER);
      assert.equal(list.title, TITLE);
      const project = await readFile(at('project.godot'), 'utf8');
      assert.ok(project.includes(`\nconfig/name=${JSON.stringify(TITLE)}\n`), project);
      for (const file of ['.gitignore', 'about/.gdignore', 'export_presets.cfg', 'game/main.tscn'])
        await stat(at(file));
      for (const file of ['LICENSE', 'plugin.cfg']) await stat(at(`addons/ayrport/${file}`));
      for (const { id } of list.previews) await stat(at(`previews/${id}.tscn`));
      const command = 'godot --headless --path work --export-release "Ayrport" work.ayr';
      assert.ok(said.includes(command), said);
      // Its web page isn't there before Godot has made it.
      for (const other of ['check', 'pack', 'dev']) {
        const { code, said } = await ayrport(cwd, other, 'work');
        assert.notEqual(code, 0);
        assert.match(said, /Godot makes the \.ayr file of it: godot --headless .* work\.ayr/);
      }
    });

  test('gives every work an ID, and leaves nothing of the template’s title and maker', async () => {
    const [one, other] = await Promise.all([made('poem', '--by', 'Someone'), made('story')]);
    assert.match(one.list.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4/);
    assert.notEqual(one.list.id, other.list.id);
    assert.equal(one.list.title, 'Work');
    assert.match(other.said, /Its maker is "Your name" for now/);
    for (const [{ cwd }, words] of [
      [one, /Night Ferry|Mara/],
      [other, /Fifth House|Mara/],
    ])
      for (const file of await readdir(join(cwd, 'work'), { recursive: true }))
        if (/\.(html|js|json)$/.test(file))
          assert.doesNotMatch(await readFile(join(cwd, 'work', file), 'utf8'), words, file);
  });

  test('never writes over a folder, and knows what there is to choose from', async () => {
    const { cwd, at } = await made('poem');
    const before = await readFile(at('ayr.json'), 'utf8');
    const again = await ayrport(cwd, 'new', 'track', 'work');
    assert.equal(again.code, 2);
    assert.match(again.said, /isn't empty/);
    assert.equal(await readFile(at('ayr.json'), 'utf8'), before);
    for (const wrong of ['novel', 'constructor']) {
      const { code, said } = await ayrport(cwd, 'new', wrong, 'other');
      assert.equal(code, 2);
      for (const name of names) assert.ok(said.includes(`  ${name} `), said);
    }
  });
});

test('the guide has a part for each template', async () => {
  const guide = await readFile(path('../templates/README.md'), 'utf8');
  for (const name of names)
    assert.ok(guide.toLowerCase().includes(`\n## ${name.replaceAll('-', ' ')}\n`), name);
});

test('the story follows its schema, and the reader finds what is wrong with one', async () => {
  const story = await json('../templates/story/story.json');
  const fits = new Ajv({ strictTypes: false }).compile(
    await json('../templates/story/reader/story.schema.json')
  );
  assert.ok(fits(story), JSON.stringify(fits.errors));
  assert.equal(faultOf(story), null);
  assert.match(faultOf({ ...story, start: 'cellar' }), /cellar/);
  const [first, ...others] = story.scenes;
  assert.match(faultOf({ ...story, scenes: [{ ...first, next: 'cellar' }, ...others] }), /cellar/);
  assert.match(faultOf({ ...story, scenes: [first, ...story.scenes] }), /Two scenes/);
  assert.deepEqual(
    scenesBetween(story, 'window', 'door').map(({ id }) => id),
    ['window', 'door']
  );
  for (const wrong of [
    ['cellar', 'door'],
    ['door', 'window'],
  ])
    assert.deepEqual(scenesBetween(story, ...wrong), []);
});

test('the story goes on where the person was, also in another version', async () => {
  const story = await json('../templates/story/story.json');
  const saved = { sceneId: 'bell', chapterId: 'bell', history: ['window', 'door'] };
  const place = placeIn(story, { ...saved, choiceIds: ['ring'], inspected: [] });
  assert.deepEqual([place.sceneId, place.choiceIds, place.moved], ['bell', ['ring'], undefined]);
  // A way that this version doesn't have.
  const moved = placeIn(story, { ...saved, choiceIds: ['climb'], inspected: [] });
  assert.deepEqual([moved.sceneId, moved.history, moved.moved], ['bell', [], true]);
  assert.equal(placeIn(story, { sceneId: 'cellar', chapterId: 'cellar' }), null);
  for (const nothing of [null, 7, 'bell', {}]) assert.equal(placeIn(story, nothing), null);
});

test('every night of the web game can be won, and is the same for everyone', async () => {
  const nights = await json('../templates/web-game/nights.json');
  for (const [i, plan] of nights.entries())
    for (const shape of [0.5, 1.8]) {
      const night = begin(plan, i + 1, shape);
      assert.deepEqual(night, begin(plan, i + 1, shape));
      assert.equal(left(night), plan.lanterns);
      let happened = [];
      const free = freePlaces(night);
      let steer;
      for (let i = 0; !happened.includes('won') && !happened.includes('lost'); i++) {
        if (i % 10 === 0) steer = wayTo(night, free);
        happened = step(night, 1 / 60, steer);
      }
      assert.ok(happened.includes('won'), `night ${i + 1} at ${shape}`);
      assert.ok(pointsOf(plan, night) > plan.lanterns * 10);
    }
});

/** The places on a grid of quarters where the boat touches neither a rock nor the edge. */
function freePlaces({ rocks, width, height }) {
  const free = new Set();
  for (let x = 2; x <= width * 4 - 2; x++)
    for (let y = 2; y <= height * 4 - 2; y++)
      if (rocks.every((rock) => Math.hypot(rock.x - x / 4, rock.y - y / 4) > rock.size + 0.6))
        free.add(`${x},${y}`);
  return free;
}

/** Steers along the shortest way to a lantern, around the rocks. */
function wayTo({ boat, lanterns, wind }, free) {
  const at = ({ x, y }) => [Math.round(x * 4), Math.round(y * 4)];
  // From the lanterns outwards, so each place knows how far it is to the nearest one.
  const far = new Map(lanterns.map((one) => [String(at(one)), 0]));
  for (const [key, steps] of far)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const [x, y] = key.split(',').map(Number);
      const next = `${x + dx},${y + dy}`;
      if (!far.has(next) && free.has(next)) far.set(next, steps + 1);
    }
  const [x, y] = at(boat);
  let goal = [Infinity];
  for (let dx = -4; dx <= 4; dx++)
    for (let dy = -4; dy <= 4; dy++) {
      const steps = far.get(`${x + dx},${y + dy}`) ?? Infinity;
      const away = Math.hypot(dx, dy);
      if (away <= 4 && steps + away / 9 < goal[0]) goal = [steps + away / 9, dx, dy];
    }
  // Half as fast as it could, to take the bends.
  const length = Math.hypot(goal[1], goal[2]) || 1;
  return { x: goal[1] / length / 2 - wind[0] / 24, y: goal[2] / length / 2 - wind[1] / 24 };
}

test('two windows of the web app keep what both changed', async () => {
  const start = firstList(await json('../templates/web-app/start.json'));
  const [one, other] = Object.keys(start);
  const change = (id, more, changed) => ({ ...start, [id]: { ...start[id], ...more, changed } });
  const ours = change(one, { packed: true }, 5);
  const theirs = change(other, { removed: true }, 4);
  for (const both of [merge(ours, theirs), merge(theirs, ours)])
    assert.deepEqual([both[one].packed, both[other].removed], [true, true]);
  // The later change of the same thing counts.
  assert.equal(merge(ours, change(one, { packed: false }, 6))[one].packed, false);
  assert.deepEqual(readList({ list: ours }), ours);
  for (const wrong of [null, 'list', {}, { list: 'no' }]) assert.equal(readList(wrong), null);
  assert.deepEqual(readList({ list: { a: null, b: { name: 7 } } }), {});
});

const browser = process.env.CHROME;
const noSandbox = process.getuid?.() === 0;

/** What went wrong, but not that the computer is slow. */
const problemsOf = (runs) =>
  runs
    .flatMap((run) => run.problems.map(({ kind, text }) => `${kind}: ${text}`))
    .filter((text) => !/^end: The preview took \d+ seconds/.test(text));

const launch = async () =>
  (await import('playwright-core')).chromium.launch({
    executablePath: browser,
    args: noSandbox ? ['--no-sandbox'] : [],
  });

describe('in a browser', { concurrency: 2, skip: browser ? false : 'CHROME is not set' }, () => {
  let tester;
  before(async () => {
    tester = await Tester.open({ browser, noSandbox });
  });
  after(() => tester?.close());

  for (const name of forWeb)
    for (const screen of ['wide', 'phone'])
      test(`the ${name} and its preview come to their end on the screen "${screen}"`, async () => {
        const { at } = await made(name, '--by', MAKER);
        const options = { screens: [screen], toTheEnd: true, previews: true, seconds: 300 };
        const { ok, runs } = await tester.test(at(''), options);
        assert.deepEqual(problemsOf(runs), []);
        assert.equal(ok, true);
        assert.ok(runs.some(({ preview }) => preview));
      });

  for (const name of names.filter((name) => !forWeb.includes(name)))
    test(
      `the ${name} becomes a file in Godot, and plays`,
      { skip: !process.env.GODOT },
      async () => {
        const { cwd } = await made(name, '--title', TITLE, '--by', MAKER);
        const given = ['--headless', '--path', 'work', '--export-release', 'Ayrport', 'work.ayr'];
        const said = await new Promise((done) =>
          execFile(process.env.GODOT, given, { cwd }, (_, out, wrong) => done(out + wrong))
        );
        const file = join(cwd, 'work/work.ayr');
        await stat(file).catch(() => assert.fail(said));
        const checked = JSON.parse((await ayrport(cwd, 'check', file, '--json')).said);
        assert.deepEqual([checked.ok, checked.title], [true, TITLE], JSON.stringify(checked));
        assert.deepEqual(
          checked.problems.map(({ rule }) => rule),
          ['ACC-3']
        );
        // Not to its end: nobody wins a whole game by pressing here and there.
        // The build machine has no graphics card, and draws a 3D scene for the first time in half a minute or more.
        const patience = { startWithin: 150, answerWithin: 60 };
        const whole = await tester.test(file, { seconds: 15, ...patience });
        const previews = { previews: true, onlyPreviews: true, seconds: 300, ...patience };
        const runs = [...whole.runs, ...(await tester.test(file, previews)).runs];
        assert.deepEqual(problemsOf(runs), []);
        assert.ok(runs.some(({ preview }) => preview));
      }
    );

  test('a script of the story reads in the page what the reader waits for', async () => {
    const { at } = await made('story');
    const html = await readFile(at('index.html'), 'utf8');
    const reader = '<script type="module" src="reader/reader.js">';
    assert.ok(html.includes(reader));
    await writeFile(
      at('index.html'),
      html.replace(reader, `<script src="own.js"></script>${reader}`)
    );
    // It turns the pages, decides, and says where that ends.
    await writeFile(
      at('own.js'),
      `const seen = [];
      const turning = setInterval(() => {
        const next = document.querySelector('#next');
        const { scene, paused } = document.querySelector('#reader').dataset;
        if (paused !== 'false') return;
        const { label } = next.dataset;
        if (seen.at(-1) !== label) seen.push(label);
        if (label === 'Choose') return document.querySelector('#choices button').click();
        if (label !== 'Replay') return next.click();
        clearInterval(turning);
        document.body.dataset.turned = scene + ': ' + seen.join(', ');
      }, 50);`
    );
    const chrome = await launch();
    const { page: address, close } = await develop(at(''), 0);
    try {
      const page = await chrome.newPage();
      await page.goto(address);
      const turned = page.frameLocator('iframe').locator('[data-turned]');
      assert.match(
        await turned.getAttribute('data-turned'),
        /^morning: .*Next, .*Choose, .*Replay$/
      );
    } finally {
      await chrome.close();
      await close();
    }
  });

  for (const name of ['track', 'story'])
    test(`the ${name} sounds when the first press is on a button of the player`, async () => {
      const { at, list } = await made(name);
      if (name === 'story') {
        const story = JSON.parse(await readFile(at('story.json'), 'utf8'));
        story.scenes[0].audio = 'audio/bell.mp3';
        await writeFile(at('story.json'), JSON.stringify(story));
        await writeFile(at('ayr.json'), JSON.stringify({ ...list, entry: 'index.html?listen' }));
      }
      const chrome = await launch();
      const { page: address, close } = await develop(at(''), 0);
      try {
        for (const button of ['#pause', '#silent']) {
          const page = await chrome.newPage();
          // The page says it by itself: the browser takes a question of Playwright's as a press.
          await page.addInitScript(() => {
            const { play } = HTMLMediaElement.prototype;
            HTMLMediaElement.prototype.play = function () {
              const playing = play.call(this);
              playing.then(
                () => this.muted || console.log('It sounds'),
                ({ name }) => console.log(name)
              );
              return playing;
            };
          });
          const says = (words) =>
            page.waitForEvent('console', { predicate: (message) => message.text() === words });
          const refused = says('NotAllowedError');
          await page.goto(address);
          await refused;
          const sounds = says('It sounds');
          await page.locator(button).click();
          await page.locator(button).click();
          await sounds;
          await page.close();
        }
      } finally {
        await chrome.close();
        await close();
      }
    });

  test('dev shows the work and what is wrong with it, and every change', async () => {
    const { at } = await made('gallery', '--title', 'Before', '--by', MAKER);
    const { page: address, close } = await develop(at(''), 0);
    const chrome = await launch();
    try {
      const page = await chrome.newPage();
      await page.goto(address);
      const shown = page.frameLocator('iframe').locator('h1');
      const log = page.locator('#log');
      await page.getByText('The whole work is ready.').waitFor();
      assert.equal(await shown.textContent(), 'Before');
      assert.match(await page.locator('#problems').textContent(), /\[ACC-3\]/);

      const html = await readFile(at('index.html'), 'utf8');
      await writeFile(at('index.html'), html.replace('<h1>Before', '<h1>After'));
      await page.frameLocator('iframe').locator('h1', { hasText: 'After' }).waitFor();

      // In the middle of a change, the page keeps the work and says why.
      const contents = await readFile(at('ayr.json'), 'utf8');
      await writeFile(at('ayr.json'), contents.slice(0, 40));
      await log.getByText('ayr.json').first().waitFor();
      assert.equal(await shown.textContent(), 'After');
      const list = JSON.parse(contents);
      await writeFile(at('ayr.json'), JSON.stringify({ ...list, version: 'one' }));
      await page.locator('#problems', { hasText: 'version' }).waitFor();

      await page.locator('#way').selectOption({ label: `Preview: ${list.previews[0].title}` });
      await page.getByText(`${list.previews[0].title} is ready.`).waitFor();
      assert.equal(await page.frameLocator('iframe').locator('figure').count(), 1);
    } finally {
      await chrome.close();
      await close();
    }
  });
});
