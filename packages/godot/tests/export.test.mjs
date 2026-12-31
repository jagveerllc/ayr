// Exports a game with the real Godot, and plays it in a player and without one. Needs Godot with its export templates for Web
// in GODOT, which `node tools/godot.mjs` in the root of the repository fetches. For playing it needs a Chromium in CHROME, or
// BROWSER=firefox or webkit for one of those.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { check } from '@jagveerllc/ayrport-file';
import { build } from 'esbuild';
import * as playwright from 'playwright-core';
import { openWork } from '../../ayrport/dist/play/index.js';

const { GODOT, CHROME, BROWSER = 'chromium' } = process.env;
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
/** A picture or a sound that says more than it shows. */
const telling = (name) => readFile(here(`../../../tests/make/details/${name}`));

/** Runs Godot in a project, and gives what it says and whether it went well. */
const godot = (project, ...given) =>
  new Promise((done) => {
    const all = ['--headless', '--path', project, ...given];
    execFile(GODOT, all, { maxBuffer: 2 ** 26 }, (error, stdout, stderr) =>
      done({ ok: !error, said: `${stdout}\n${stderr}` })
    );
  });

async function exportGame(project, file, kind = 'release') {
  const { ok, said } = await godot(project, `--export-${kind}`, 'Ayrport', file);
  if (ok) assert.doesNotMatch(said, /SCRIPT ERROR|Parse Error/);
  return { ok, said };
}

const checked = async (file) => {
  const { problems } = await check(new Blob([await readFile(file)]));
  return problems.map(({ level, rule, message, entry }) => `${level} ${rule} ${entry}: ${message}`);
};

describe('the export', { skip: GODOT ? false : 'GODOT is not set' }, () => {
  let folder;
  let game;
  const file = () => join(folder, 'game.ayr');

  before(async () => {
    folder = await mkdtemp(join(tmpdir(), 'ayrport-godot-'));
    game = join(folder, 'game');
    await cp(here('game'), game, { recursive: true });
    await cp(here('../addons'), join(game, 'addons'), { recursive: true });
    const { ok, said } = await exportGame(game, file());
    assert.ok(ok, said);
    assert.doesNotMatch(said, /Ayrport \(\.ayr\): /);
  });
  after(() => rm(folder, { recursive: true, force: true }));

  test('makes a file that keeps every rule', async () => {
    assert.deepEqual(await checked(file()), []);
    // What the project says about a file stays, and the export adds the rest.
    const work = await openWork(file());
    const cover = work.contents.files.find(({ path }) => path === 'about/cover.png');
    // The list is in the file once, and not in the game too.
    const pack = Buffer.from(await work.read('index.pck'));
    assert.ok(pack.includes('project.binary') && !pack.includes('ayr.json'));
    await work.close();
    assert.partialDeepStrictEqual(cover, {
      type: 'image/png',
      description: 'A square, drawn by a program',
      digitalSourceType: 'digitalCreation',
    });
    // The same project gives the same file, also where Godot has imported nothing yet.
    const clean = await changed('clean', {});
    await rm(join(clean, '.godot'), { recursive: true });
    const { ok, said } = await exportGame(clean, join(folder, 'again.ayr'));
    assert.ok(ok, said);
    assert.deepEqual(await readFile(join(folder, 'again.ayr')), await readFile(file()));
  });

  /** A copy of the game with other files. A function gets the content of the file, and null takes it away. */
  async function changed(name, changes) {
    const project = join(folder, name);
    await cp(game, project, { recursive: true });
    for (const [path, change] of Object.entries(changes)) {
      const at = join(project, path);
      if (change === null) await rm(at);
      else
        await writeFile(
          at,
          change instanceof Function ? change(await readFile(at, 'utf8')) : change
        );
    }
    return project;
  }
  /** What the export has to say when it refuses. */
  async function refused(name, changes) {
    const { ok, said } = await exportGame(await changed(name, changes), `${name}.ayr`);
    assert.equal(ok, false, said);
    await assert.rejects(readFile(join(folder, name, `${name}.ayr`)));
    return said;
  }
  /** Changes the contents list. */
  const list = (change) => ({
    'ayr.json': (text) => {
      const contents = JSON.parse(text);
      change(contents);
      return JSON.stringify(contents);
    },
  });

  test('says what is wrong with a contents list', async () => {
    const [form, json, id, cover, small, name, names, member, scene] = await Promise.all([
      refused(
        'form',
        list((one) => {
          one.format = '0.9';
          one.previews[0].seconds = 'five';
          one.categories = ['musik'];
        })
      ),
      refused('json', { 'ayr.json': '{\n  "id": 5,\n  oops\n}' }),
      refused(
        'id',
        list((one) => delete one.id)
      ),
      refused('cover', { 'about/cover.png': null }),
      refused('small', { 'about/cover.png': 'not a picture' }),
      refused(
        'name',
        list((one) => (one.license.file = '../license.txt'))
      ),
      refused(
        'names',
        list((one) => (one.files = ['about/cover.png']))
      ),
      refused(
        'member',
        list((one) => (one.files[0].descripton = 'A square'))
      ),
      refused('scene', {
        'project.godot': (text) => text.replace(/^run\/main_scene=.*$/m, ''),
      }),
    ]);
    assert.match(form, /"format" is "0\.9", and this add-on writes version 1\.0/);
    assert.match(form, /In ayr\.json: "previews\[0\]\.seconds" has to be a whole number/);
    assert.match(form, /"categories" has "musik", .* Did you mean "music"\?/);
    assert.match(json, /Line 3 of ayr\.json/);
    assert.match(id, /ayr\.json has no ID\. .*"id": "[0-9a-f-]{36}"/);
    assert.doesNotMatch(id, /is missing/);
    assert.match(cover, /"about\/cover\.png", and the project doesn't have it/);
    assert.match(small, /cover about\/cover\.png has to be a PNG, JPEG or WebP picture/);
    assert.match(name, /"\.\.\/license\.txt"/);
    assert.match(names, /"files" has to be a list of objects, each with a "path"/);
    assert.match(member, /descripton" isn't a member .* Did you mean "description"/);
    assert.match(scene, /The game has no scene to begin with/);
  });

  test("refuses a game with a script that can't run", async () => {
    /** A scene with a script inside of it. */
    const scene = (line) =>
      `[gd_scene format=3]\n\n[sub_resource type="GDScript" id="GDScript_1"]\nscript/source = "extends Node\n\n${line}\n"\n\n` +
      '[node name="A" type="Node"]\nscript = SubResource("GDScript_1")\n';
    const said = await refused('broken', {
      'broken.gd': 'extends Node\n\nvar x := nothing\n',
      'broken.tscn': scene('var x := nothing'),
      'lost.tscn':
        '[gd_scene format=3]\n\n[ext_resource type="PackedScene" path="res://gone.tscn" id="1"]\n\n' +
        '[node name="A" type="Node"]\n\n[node name="B" parent="." instance=ExtResource("1")]\n',
      'whole.tscn': scene('const Main := preload(\\"main.gd\\")'),
    });
    assert.match(said, /res:\/\/broken\.gd has a mistake/);
    assert.match(said, /A script in res:\/\/broken\.tscn has a mistake/);
    assert.match(said, /res:\/\/lost\.tscn needs res:\/\/gone\.tscn, which isn't there/);
    assert.doesNotMatch(said, /(main\.gd|early\.gd|whole\.tscn) has a mistake|main\.tscn needs/);
  });

  test('refuses a game with a password or a key in it, until somebody allows it', async () => {
    const script = { 'key.gd': `extends Node\n\nconst API_KEY := "${'k7Qw2ZpX'.repeat(4)}"\n` };
    const table = {
      'texts.csv': `keys,en\nHELLO,Hello\nTOKEN,ghp_${'k7Qw2ZpX'.repeat(5).slice(4)}\n`,
    };
    const said = await refused('key', { ...script, ...table });
    assert.match(said, /res:\/\/texts\.csv: There is .* in line 3/);
    assert.match(said, /res:\/\/key\.gd: There is a value named "API_KEY" .* in line 3/);
    const [permission] = /named-key:[0-9a-f]{8}/.exec(said);
    const allowed = await changed('allowed', {
      ...script,
      ...list((one) => one.accessibility.controls.push('telepathy')),
      'export_presets.cfg': (text) =>
        `${text}passwords_and_keys/allow=PackedStringArray("${permission}")\n`,
    });
    const { ok, said: more } = await exportGame(allowed, 'allowed.ayr');
    assert.ok(ok, more);
    // This vocabulary grows without the format.
    assert.match(more, /WARNING: .*"accessibility\.controls" has "telepathy"/);
  });

  test('tells what is hidden in pictures and sounds, and takes nothing out', async () => {
    const [photo, voice, noise, cover] = await Promise.all([
      telling('exif.jpg'),
      telling('tags.mp3'),
      telling('info.wav'),
      readFile(join(game, 'about/cover.png')),
    ]);
    const note = Buffer.from('tEXtAuthor\0Jane Example');
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(note.length - 4);
    sum.writeUInt32BE(crc32(note));
    const signed = Buffer.concat([cover.subarray(0, 33), size, note, sum, cover.subarray(33)]);
    const files = {
      'about/cover.png': signed,
      // Godot makes the first one anew. The second one goes into the game as it is.
      'photo.jpg': photo,
      'kept.jpg': photo,
      'kept.jpg.import': '[remap]\n\nimporter="keep"\n',
      'voice.mp3': voice,
      'noise.wav': noise,
    };
    const told = (said) =>
      said.match(/(?<=\(\.ayr\): )res:.* Hidden in it: .*(?=\. Every)/g).sort();
    const { ok, said } = await exportGame(await changed('hidden', files), 'hidden.ayr');
    assert.ok(ok, said);
    const name = 'a name ("Jane Example")';
    const folderOf = (path) => `a folder on somebody's computer ("${path}")`;
    assert.deepEqual(told(said), [
      `res://about/cover.png: Hidden in it: ${name}`,
      `res://kept.jpg: Hidden in it: a place, ${name}, and the serial number of a device`,
      `res://noise.wav: Hidden in it: ${name} and ${folderOf('C:\\Users\\janeexample')}`,
      `res://voice.mp3: Hidden in it: ${name} and ${folderOf('/Users/janeexample')}`,
    ]);
    const work = await openWork(join(folder, 'hidden/hidden.ayr'));
    assert.deepEqual(Buffer.from(await work.read('about/cover.png')), signed);
    // It is right about the game: each of the three is in there with the name.
    const pack = Buffer.from(await work.read('index.pck')).toString('latin1');
    await work.close();
    assert.equal(pack.split('Jane Example').length - 1, 3);

    // Who made it is no secret when the list says so.
    const named = { ...files, ...list((one) => one.creators.push({ name: 'Jane Example' })) };
    const { said: less } = await exportGame(await changed('named', named), 'named.ayr');
    assert.deepEqual(
      told(less).map((text) => text.split(':')[1]),
      ['//kept.jpg', '//noise.wav', '//voice.mp3']
    );
    assert.doesNotMatch(less, /a name \(/);
  });

  test('knows a pack that has the settings of another game', async () => {
    const work = await openWork(file());
    const own = Buffer.from(await work.read('index.pck'));
    await work.close();
    // Two exports at the same time can do both of this to each other.
    const name = "The add-on's test";
    const at = own.indexOf(name, own.indexOf('ECFG'));
    assert.ok(at > 0);
    const [other, empty] = [Buffer.from(own), Buffer.from(own)];
    other.write('Another game here', at);
    empty.fill(0, empty.indexOf('ECFG'), at + name.length);
    const packs = [own, other, empty].map((pack, i) => [join(folder, `${i}.pck`), pack]);
    for (const pack of packs) await writeFile(...pack);
    const { said } = await godot(
      ...[game, '--script', here('whole.gd'), '--'],
      ...packs.map(([path]) => path)
    );
    assert.deepEqual(said.match(/(?<=whole: )\w+/g), ['true', 'false', 'false']);
  });

  test('makes a new project ready, and gives the game one ID for good', async () => {
    const project = join(folder, 'new');
    await cp(here('../addons'), join(project, 'addons'), { recursive: true });
    await writeFile(
      join(project, 'project.godot'),
      'config_version=5\n\n[application]\n\nconfig/name="Rae \\"Lucky\\" Day"\nrun/main_scene="res://main.tscn"\n'
    );
    await writeFile(
      join(project, 'main.tscn'),
      '[gd_scene format=3]\n\n[node name="Main" type="Node2D"]\n'
    );
    const setup = ['--script', 'res://addons/ayrport/setup.gd'];
    for (let i = 0; i < 2; i++) assert.ok((await godot(project, ...setup)).ok);
    const presets = await readFile(join(project, 'export_presets.cfg'), 'utf8');
    assert.equal(presets.split('platform="Ayrport (.ayr)"').length, 2);

    const ids = [];
    for (const kind of ['release', 'debug']) {
      const { ok, said } = await exportGame(project, 'hello.ayr', kind);
      assert.ok(ok, said);
      assert.equal(/so there is one now/.test(said), kind === 'release');
      const made = join(project, 'hello.ayr');
      // Only its maker can say more.
      assert.deepEqual(await checked(made), [
        'warning ACC-3 ayr.json: It says nothing about accessibility but "unknown".',
      ]);
      const work = await openWork(made);
      const { id, title, version, uses, requires } = work.contents;
      assert.match(
        Buffer.from(await work.read('index.html')).toString(),
        / aria-label="Rae &quot;Lucky&quot; Day"/
      );
      await work.close();
      assert.deepEqual(
        { title, version, uses, requires },
        {
          title: 'Rae "Lucky" Day',
          version: '1.0.0',
          uses: ['saves'],
          requires: ['wasm', 'webgl2'],
        }
      );
      ids.push(id);
    }
    assert.equal(ids[0], ids[1]);

    // The cover comes from the icon, and nothing says so when there is none.
    const alt = async () => JSON.parse(await readFile(join(project, 'ayr.json'), 'utf8')).cover.alt;
    assert.equal(await alt(), 'An empty area');
    await rm(join(project, 'ayr.json'));
    await rm(join(project, 'about'), { recursive: true });
    await cp(join(project, 'addons/ayrport/icon.svg'), join(project, 'icon.svg'));
    const settings = join(project, 'project.godot');
    const text = await readFile(settings, 'utf8');
    await writeFile(
      settings,
      text.replace('[application]\n', '[application]\n\nconfig/icon="res://icon.svg"')
    );
    const { ok, said } = await exportGame(project, 'icon.ayr');
    assert.ok(ok, said);
    assert.doesNotMatch(said, /empty area/);
    assert.equal(await alt(), 'The icon of Rae "Lucky" Day');
  });

  describe(
    `in ${BROWSER}`,
    { skip: CHROME || BROWSER !== 'chromium' ? false : 'CHROME is not set' },
    () => {
      let browser;
      let server;
      let site;
      let work;
      let page;
      let frame;
      /** What the parts that make sound wait for. */
      let sound;
      /** The same for the first script, and who hears which files a page asks for. */
      let start;
      let asked;

      before(async () => {
        const [player, opened] = await Promise.all([
          build({
            stdin: { contents: PLAYER, resolveDir: here('.') },
            bundle: true,
            format: 'esm',
            write: false,
          }),
          openWork(file()),
        ]);
        work = opened;
        server = createServer(async ({ url, headers }, response) => {
          const name = url.slice(1).replace(/\?.*/, '');
          const answer = (type, body) => response.setHeader('Content-Type', type).end(body);
          asked?.(name);
          if (name.endsWith('.worklet.js')) await sound;
          if (name === 'play.js') await start;
          if (headers.host.startsWith('work.'))
            return work.types.has(name)
              ? answer(work.types.get(name), await work.read(name))
              : response.writeHead(404).end();
          if (name === 'player.js')
            return answer('text/javascript', player.outputFiles[0].contents);
          answer('text/html', '<!doctype html><script type="module" src="player.js"></script>');
        });
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        site = `player.localhost:${server.address().port}`;
        browser = await playwright[BROWSER].launch(
          BROWSER === 'chromium'
            ? {
                executablePath: CHROME,
                chromiumSandbox: process.getuid?.() !== 0,
                args: ['--enable-unsafe-swiftshader'],
              }
            : {}
        );
      });
      after(async () => {
        await browser?.close();
        server?.close();
        await work?.close();
      });

      /** Opens the game in a new player, with what a player before it kept. */
      async function open({ before, ...options } = {}, viewport = { width: 640, height: 360 }) {
        await page?.context().close();
        page = await browser.newPage({ viewport });
        page.setDefaultTimeout(30_000);
        page.on('pageerror', (error) => assert.fail(error));
        // Sees what sounds, before the page of the game does.
        await page.addInitScript(watchSound);
        if (before) await page.addInitScript(before);
        await page.goto(`http://${site}/`);
        await page.waitForFunction(() => window.player);
        const { contents } = work;
        await page.evaluate((given) => window.player.open(given), {
          origin: `http://work.${site}`,
          contents,
          entry: 'index.html',
          kept: [],
          ...options,
        });
        await heard('ready');
        frame = page.frames().find((one) => one.url().includes('//work.'));
        return frame;
      }

      /** Waits for the next thing of this kind that the player hears. */
      const heard = (name) => page.evaluate((name) => window.player.next(name), name);
      const call = (name, ...given) =>
        page.evaluate(([name, given]) => window.player[name](...given), [name, given]);

      /** Presses a key of the game, and gives what it says. */
      async function press(key) {
        const said = heard('finished');
        await frame.locator('canvas').press(key);
        return (await said).details;
      }

      test('begins, and knows about its player', async () => {
        await open({ language: 'de', reducedMotion: true, entry: 'index.html?chapter=two' });
        const state = await press('l');
        assert.partialDeepStrictEqual(state, {
          count: 0,
          locale: 'de',
          chapter: 'two',
          preview: '',
          has_player: true,
          model: true,
          reduced_motion: true,
        });
        assert.equal(await frame.title(), "The add-on's test");
      });

      test("says that it can't start or that it ended, and doesn't try for ever", async () => {
        await open({ entry: 'index.html?chapter=leaves' });
        await frame.getByText('The game has ended.').waitFor();
        await open({ entry: 'index.html?chapter=ends' });
        await frame.getByText("The game can't start.").waitFor();
        await frame.evaluate(() => (window.isTheSame = true));
        await page.waitForTimeout(1500);
        assert.ok(await frame.evaluate(() => window.isTheSame));
        await frame.getByRole('button', { name: 'Start again' }).click();
        await frame.waitForFunction(() => !window.isTheSame);
      });

      test('ends also when its sound was not there yet', async () => {
        const { promise, resolve } = Promise.withResolvers();
        sound = promise;
        await open({ entry: 'index.html?chapter=leaves' });
        await page.waitForTimeout(1000);
        resolve();
        await frame.getByText('The game has ended.').waitFor();
      });

      test('has its files again', async () => {
        await open();
        await press('c');
        await press('c');
        await press('p');
        assert.equal((await heard('saves.save')).files['count.json'], '{"count":2}');
        const kept = await call('close');

        await open({ kept });
        const state = await press('l');
        assert.partialDeepStrictEqual(state, { count: 2, photo: [0, 1, 254, 255], last: 'bye' });
        // A script that comes before the add-on finds them too.
        assert.equal(state.early, '{"count":2}');
        await press('d');
        await heard('saves.save');

        await open({ kept: await call('close') });
        assert.partialDeepStrictEqual(await press('l'), { count: 0, photo: [0, 1, 254, 255] });
      });

      test('stands still while it is paused', async () => {
        // Without a loudspeaker, as in a container, Firefox plays nothing.
        const running = BROWSER === 'firefox' ? 'suspended' : 'running';
        await open();
        const before = await press('l');
        await page.waitForTimeout(500);
        const moving = await press('l');
        assert.ok(moving.ticks > before.ticks && moving.frames > before.frames);

        await press('m');
        await page.waitForTimeout(200);
        assert.deepEqual(await frame.evaluate(() => window.sound()), {
          state: running,
          volume: 1,
        });
        const last = await press('l');
        await call('pause');
        await frame.locator('canvas').press('x');
        await page.waitForTimeout(1500);
        assert.deepEqual(await frame.evaluate(() => window.sound()), {
          state: 'suspended',
          volume: 1,
        });
        await call('resume');
        const next = await press('l');
        assert.ok(next.clock - last.clock < 1000, `${next.clock - last.clock} ms went by`);
        assert.ok(next.ticks - last.ticks < 20, `${next.ticks - last.ticks} ticks`);
        assert.deepEqual(next.heard, ['paused', 'resumed']);

        await call('sound', false);
        await page.waitForTimeout(200);
        assert.deepEqual(await frame.evaluate(() => window.sound()), {
          state: running,
          volume: 0,
        });
      });

      test('asks for scores, achievements and a name', async () => {
        await open();
        const { answers: scores } = await press('s');
        assert.deepEqual(scores[0], { ok: true, value: { best: 120, improved: true }, code: '' });
        assert.equal(scores[1].value.best, 120);
        assert.equal(scores[2].value[0].score, 120);
        const { answers: unlocked } = await press('a');
        assert.equal(unlocked[0].value.new, true);
        assert.equal(unlocked[1].value[0].id, 'first');
        assert.partialDeepStrictEqual(unlocked[2], { ok: false, value: null });
        const { answers } = await press('n');
        assert.deepEqual(answers, [{ ok: true, value: 'Mara', code: '' }]);
      });

      test('is a preview, which keeps nothing', async () => {
        const kept = shelfWith({ 'count.json': '{"count":7}' });
        await open({ kept, preview: 'square', entry: 'index.html?preview=square' });
        const { result, details } = await call('last', 'finished');
        assert.equal(result, 'won');
        assert.partialDeepStrictEqual(details, { preview: 'square', count: 0 });
        await press('c');
        const { answers } = await press('s');
        assert.equal(answers[0].code, 'unavailable');
        await page.waitForTimeout(1500);
        assert.equal(await call('last', 'saves.save'), undefined);
      });

      test('is ready when its second picture is there', async () => {
        await open({ before: countPictures });
        assert.equal(await frame.evaluate(() => window.drawnWhenReady), 2);
      });

      test('asks for its scripts at once, and for each only once', async () => {
        const { promise, resolve } = Promise.withResolvers();
        const names = [];
        start = promise;
        asked = (name) => {
          names.push(name);
          if (['ayrport.js', 'index.js'].every((one) => names.includes(one))) resolve();
        };
        // Without that it would wait for ever, because the first script names the others.
        await open();
        asked = null;
        const scripts = names.filter((name) => /^(play|ayrport|index)\.js$/.test(name)).sort();
        assert.deepEqual(scripts, ['ayrport.js', 'index.js', 'play.js']);
      });

      test('says how much is loaded, and never less than before', async () => {
        // This game says for itself that a half is there, before the engine tells of its own progress.
        await open({ entry: 'index.html?chapter=ends', before: drawLate });
        const parts = await call('every', 'loading');
        assert.deepEqual(parts, parts.toSorted());
        assert.deepEqual([parts[0], parts.at(-1)], [0, 0.95]);
      });

      test('hears the very first key', async () => {
        await open({ before: focusAsInWebKit });
        await page.evaluate(() => document.querySelector('iframe').focus());
        const said = heard('finished');
        await page.keyboard.press('l');
        await said;
      });

      test('hears the keys again when the player had the focus', async () => {
        await open();
        await page.evaluate(() => {
          const button = document.body.appendChild(document.createElement('button'));
          button.focus();
          button.remove();
          document.querySelector('iframe').focus();
        });
        const said = heard('finished');
        await page.keyboard.press('l');
        await said;
      });

      test('lets a person out of it with the keyboard', async () => {
        await open();
        await page.evaluate(() => document.body.prepend(document.createElement('button')));
        await frame.locator('canvas').focus();
        const focused = () => page.evaluate(() => document.activeElement.localName);
        await page.keyboard.press('Tab');
        assert.equal(await focused(), 'iframe');
        await page.keyboard.press('Shift+Tab');
        assert.equal(await focused(), 'button');
        await page.keyboard.press('Tab');
        const said = heard('finished');
        await page.keyboard.press('l');
        // The end of Shift was outside of the game.
        assert.equal((await said).details.shift, false);
      });

      test('says when its files are too large, and when they are saved again', async () => {
        // The files that are too large, and those that get too large on their way.
        for (const key of ['b', 'v']) {
          await open();
          await press(key);
          await page.waitForTimeout(1500);
          // It isn't said again when they changed and are still too large.
          await press('c');
          await page.waitForTimeout(1500);
          const { heard: said, saves } = await press('l');
          assert.deepEqual([said, saves], [['not saved: too-large'], 0]);
          const saved = heard('saves.save');
          await press(key);
          await saved;
          assert.equal((await press('l')).saves, 1);
        }
      });

      test('asks where to go on when somebody else saved', async () => {
        await open();
        await press('c');
        await heard('saves.save');
        await call('saveElsewhere', { files: { 'count.json': '{"count":50}' } });
        await press('c');
        const dialog = frame.locator('dialog');
        await dialog.waitFor();
        const saved = heard('saves.save');
        await dialog.getByRole('button', { name: 'This one' }).click();
        assert.equal((await saved).files['count.json'], '{"count":2}');
        assert.equal((await press('l')).count, 2);

        await call('saveElsewhere', { files: { 'count.json': '{"count":60}' } });
        await press('c');
        const again = heard('ready');
        await dialog.getByRole('button', { name: 'The other one' }).click();
        await again;
        assert.equal((await press('l')).count, 60);
      });

      test('lets the game put both together, and waits for it', async () => {
        await open();
        await press('k');
        await press('c');
        await heard('saves.save');
        await call('saveElsewhere', { files: { 'count.json': '{"count":50}' } });
        const saved = heard('saves.save');
        await press('c');
        // The page looks for new files once a second. This one is new while the game decides.
        await page.waitForTimeout(1200);
        await press('c');
        assert.equal((await saved).files['count.json'], '{"count":53}');
        const state = await press('l');
        assert.equal(state.count, 53);
        assert.deepEqual(state.heard, []);
      });

      test('begins again when it quits', async () => {
        await open();
        const again = heard('ready');
        await frame.locator('canvas').press('q');
        await again;
        assert.equal((await press('l')).last, 'quit');
      });

      test('plays on a website without a player', async () => {
        await page?.context().close();
        page = await browser.newPage();
        const start = async () => {
          await page.goto(`http://work.${site}/index.html`);
          await page.locator('progress').waitFor({ state: 'hidden', timeout: 30_000 });
        };
        await start();
        await page.locator('canvas').press('c');
        await page.waitForFunction(() => JSON.stringify(localStorage).includes('count.json'));
        await start();
        await page.waitForTimeout(1500);
        assert.match(await page.evaluate(() => window.ayrportGodot.state), /count.*1/);
      });

      // Without a player, because Chromium gives a frame a wrong width when it only pretends to have such a screen.
      const isNoPhone = BROWSER === 'firefox' && 'Playwright has no phone with Firefox';
      test('draws two pixels for each of the page on a phone', { skip: isNoPhone }, async () => {
        await page?.context().close();
        const screen = { width: 390, height: 844 };
        page = await browser.newPage({
          viewport: screen,
          deviceScaleFactor: 3,
          isMobile: true,
          hasTouch: true,
        });
        await page.goto(`http://work.${site}/index.html`);
        await page.locator('progress').waitFor({ state: 'hidden', timeout: 30_000 });
        const drawn = (width, height) =>
          page.waitForFunction(
            (is) => {
              const { width, height, clientWidth, clientHeight } = document.querySelector('canvas');
              return is === [width, height, clientWidth, clientHeight].join();
            },
            [width * 2, height * 2, width, height].join(),
            { timeout: 5000 }
          );
        await drawn(390, 844);
        await page.setViewportSize({ width: screen.height, height: screen.width });
        await drawn(844, 390);
      });
    }
  );
});

/** A shelf with a save. */
const shelfWith = (files) => [
  ['revision', 1],
  ['save/game', { revision: 1, savedAt: new Date(0).toISOString(), savedBy: '1.2.0', sent: null }],
  ['data/game', { files }],
];

const PLAYER = `
import { Host, deviceServices, memoryShelf } from '@jagveerllc/ayrport-player/messages';
const all = [];
const waiting = [];
let host, values, services;
function hear(name, about = null) {
  all.push([name, about]);
  for (const one of waiting.splice(0)) if (one.name === name) one.done(about); else waiting.push(one);
}
window.player = {
  /** The next one of this name. */
  next: (name) => new Promise((done, fail) => {
    waiting.push({ name, done });
    setTimeout(() => fail(new Error('no ' + name + ' after ' + JSON.stringify(all.slice(-5)))), 20_000);
  }),
  every: (name) => all.filter(([other]) => other === name).map(([, value]) => value),
  last: (name) => all.findLast(([other]) => other === name)?.[1],
  open({ origin, contents, entry, kept, preview = null, ...more }) {
    const frame = document.createElement('iframe');
    frame.sandbox = 'allow-scripts allow-same-origin allow-forms allow-pointer-lock';
    frame.allow = 'autoplay; gamepad; fullscreen';
    frame.style = 'position: fixed; inset: 0; width: 100%; height: 100%; border: 0';
    document.body.append(frame);
    values = new Map(kept);
    services = deviceServices(memoryShelf(values), contents);
    const { saves } = services;
    host = new Host({
      frame, origin, preview, lists: contents, language: 'en', chapter: new URLSearchParams(entry.split('?')[1]).get('chapter'),
      player: { name: 'Test', version: '1.0.0' },
      services: {
        ...services,
        saves: { ...saves, save: async (slot, data, revision) => { const info = await saves.save(slot, data, revision); hear('saves.save', data); return info; } },
        person: { get: () => ({ name: 'Mara' }) },
      },
      on: {
        ready: (said) => hear(said ? 'ready' : 'silent'), loading: (part) => hear('loading', part), finished: (end) => hear('finished', end),
        wrong: (rule, text) => { throw new Error(rule + ' ' + text); },
        error: (error) => { throw new Error(JSON.stringify(error)); },
      },
      ...more,
    });
    frame.src = new URL(entry, origin).href;
  },
  async close() {
    await host.close();
    return [...values];
  },
  async saveElsewhere(data) {
    const { revision } = await services.saves.load('game');
    await services.saves.save('game', data, revision);
  },
  pause: () => host.pause(),
  resume: () => host.resume(),
  sound: (on) => void (host.sound = on),
};`;

/**
 * A work can't take the focus in WebKit before the person has pressed something in it. Playwright hides that, because there each look
 * into a page counts as a person's.
 */
function focusAsInWebKit() {
  if (window === top) return;
  const { focus } = HTMLElement.prototype;
  let isUsed = false;
  addEventListener('keydown', () => (isUsed = true), true);
  HTMLElement.prototype.focus = function (...options) {
    if (isUsed) focus.apply(this, options);
  };
}

/** Draws nothing until the game says how much is there, like a page that is too busy with a large game. */
function drawLate() {
  const draw = requestAnimationFrame.bind(window);
  let waiting = [];
  window.requestAnimationFrame = (step) => (waiting ? waiting.push(step) : draw(step));
  let given;
  Object.defineProperty(window, 'ayrportGodot', {
    get: () => given,
    set(page) {
      const { loading } = page;
      page.loading = (part) => {
        loading(part);
        waiting?.forEach(draw);
        waiting = null;
      };
      given = page;
    },
  });
}

/** Keeps how many pictures the game had drawn when it said that it is there. The game counts them. */
function countPictures() {
  window.drawn = 0;
  let given;
  Object.defineProperty(window, 'ayrportGodot', {
    get: () => given,
    set(page) {
      const { loading } = page;
      page.loading = (part) => {
        if (part === 1) window.drawnWhenReady = window.drawn;
        loading(part);
      };
      given = page;
    },
  });
}

/** Runs in every page. `sound()` says whether the sound goes on and how loud what comes out is. */
function watchSound() {
  const { connect } = AudioNode.prototype;
  const outputs = [];
  AudioNode.prototype.connect = function (to, ...more) {
    if (to instanceof AudioDestinationNode) outputs.push(this);
    return connect.call(this, to, ...more);
  };
  window.sound = () => {
    const [{ context, gain }] = outputs;
    return { state: context.state, volume: gain.value };
  };
}
