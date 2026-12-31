// The commands as a person types them. What makes a file right or wrong has its tests in packages/file.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COVER } from '../../../tests/make/picture.mjs';
import { FINISHED, file, folder } from './works.mjs';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const collection = fileURLToPath(new URL('../../../tests/files/', import.meta.url));

/** Runs the command in a folder, and gives its exit code and everything that it printed. */
const ayrport = (cwd, ...given) =>
  new Promise((done) =>
    execFile(process.execPath, [cli, ...given], { cwd }, (error, stdout, stderr) =>
      done({ code: error?.code ?? 0, said: stdout + stderr })
    )
  );

/** A folder with the folder `moon` in it, which can be packed. */
async function moon(files = {}, contents = {}) {
  const path = await folder(
    Object.fromEntries(
      Object.entries({ 'index.html': '<!doctype html>Hi', 'cover.png': COVER, ...files }).map(
        ([name, text]) => [`moon/${name}`, text]
      )
    )
  );
  await rm(join(path, 'ayr.json'));
  const list = { version: '1.0.0', title: 'Moon', language: 'en', entry: 'index.html' };
  const change = (more) =>
    writeFile(join(path, 'moon/ayr.json'), JSON.stringify({ ...FINISHED, ...list, ...more }));
  await change(contents);
  return { path, change };
}

test('check says what is wrong with a file, and ends with 1', async () => {
  const run = (...given) => ayrport(collection, 'check', ...given);
  const right = await run('right-everything.ayr');
  assert.equal(right.code, 0, right.said);
  assert.match(right.said, /^ok {3}.*\(right-everything\.ayr\)/);
  const both = await run('right-everything.ayr', 'zip-1-line-break.ayr');
  assert.equal(both.code, 1);
  assert.match(both.said, /\nFAIL zip-1-line-break .*\n {5}error: mimetype: .* \[ZIP-1\]/);
  const { said } = await run('--json', 'acc-4-picture.ayr');
  const { file, ok, answer, problems } = JSON.parse(said);
  assert.deepEqual([file, ok, answer], ['acc-4-picture.ayr', true, 'open']);
  assert.deepEqual(
    problems.map(({ rule, entry }) => [rule, entry]),
    [['ACC-4', 'media/moon.png']]
  );
});

test('says what is hidden before it writes, and takes it out only when asked', async () => {
  const photo = await readFile(join(collection, '../make/details/exif.jpg'));
  const { path } = await moon({ 'photo.jpg': photo });
  const hidden =
    /warning: photo\.jpg: Hidden in it: a place, a name \("Jane Example"\), and .*\[SEC-23\]/;
  const checked = await ayrport(path, 'check', 'moon');
  assert.equal(checked.code, 0);
  assert.match(checked.said, hidden);
  assert.match(checked.said, /ayrport pack --without-details takes that out/);
  const { code, said } = await ayrport(path, 'pack', 'moon');
  assert.equal(code, 0, said);
  assert.ok(said.search(hidden) < said.search(/^ok {3}Moon/m), said);
  assert.equal(said.split('Hidden in it').length, 2);
  const clean = await ayrport(path, 'pack', 'moon', '--without-details', '--replace');
  assert.doesNotMatch(clean.said, /Hidden in it/);
  assert.match(clean.said, /without what was hidden in: photo\.jpg/);
  assert.deepEqual(await readFile(join(path, 'moon/photo.jpg')), photo);
  assert.doesNotMatch((await ayrport(path, 'check', 'moon.ayr')).said, /Hidden in it/);
});

test('says what could be better in works that are right (warnings)', async () => {
  const names = ['acc-4-picture.ayr', 'acc-4-speech.ayr', 'run-18-avif.ayr'];
  const { code, said } = await ayrport(collection, 'check', ...names);
  assert.equal(code, 0, said);
  for (const name of ['media/moon.png', 'media/voice.mp3', 'media/picture.avif'])
    assert.match(said, new RegExp(`warning: ${name}: `));
});

test('check looks at a folder as if it were packed, and writes nothing', async () => {
  const { path, change } = await moon();
  assert.equal((await ayrport(path, 'check', 'moon')).code, 0);
  await change({ entry: 'gone.html' });
  const { code, said } = await ayrport(path, 'check', 'moon');
  assert.equal(code, 1);
  assert.match(said, /gone\.html/);
  assert.deepEqual(await readdir(path), ['moon']);
});

test('pack makes the same file twice, and leaves the folder as it is', async () => {
  const { path } = await moon({ 'a.txt': 'a'.repeat(2000) });
  const list = await readFile(join(path, 'moon/ayr.json'));
  const first = await ayrport(path, 'pack', 'moon');
  assert.equal(first.code, 0, first.said);
  assert.match(first.said, /^ok {3}Moon 1\.0\.0: moon\.ayr, /);
  const bytes = await readFile(join(path, 'moon.ayr'));
  assert.equal((await ayrport(path, 'pack', 'moon')).code, 0);
  assert.deepEqual(await readFile(join(path, 'moon.ayr')), bytes);
  assert.deepEqual(await readFile(join(path, 'moon/ayr.json')), list);
  // In the folder itself, the file from the last time doesn't go into the next one.
  for (const time of [1, 2])
    assert.equal((await ayrport(join(path, 'moon'), 'pack', '.')).code, 0, time);
  assert.deepEqual(await readFile(join(path, 'moon/moon.ayr')), bytes);
  assert.equal((await ayrport(path, 'check', 'moon.ayr')).code, 0);
  assert.deepEqual((await readdir(path)).sort(), ['moon', 'moon.ayr']);
});

test('pack asks for a new version when something is different', async () => {
  const { path, change } = await moon();
  await ayrport(path, 'pack', 'moon');
  const before = await readFile(join(path, 'moon.ayr'));
  await change({ description: 'A work for b test.' });
  const stopped = await ayrport(path, 'pack', 'moon');
  assert.equal(stopped.code, 1);
  assert.match(stopped.said, /same version 1\.0\.0.*\n {5}Nothing was written\./);
  assert.deepEqual(await readFile(join(path, 'moon.ayr')), before);
  assert.equal((await ayrport(path, 'pack', 'moon', '--replace')).code, 0);
  await change({ version: '1.0.1' });
  assert.equal((await ayrport(path, 'pack', 'moon')).code, 0);
  // An older one, such as from another copy of the folder, doesn't take the place of a newer one.
  const newer = await readFile(join(path, 'moon.ayr'));
  await change({ version: '1.0.1-beta' });
  const older = await ayrport(path, 'pack', 'moon');
  assert.equal(older.code, 1);
  assert.match(
    older.said,
    /is the newer version 1\.0\.1\. Use --replace to go back to 1\.0\.1-beta\./
  );
  assert.deepEqual(await readFile(join(path, 'moon.ayr')), newer);
  await change({ id: '3b1f8a52-7c4e-4d0a-9f26-5e8c1a7d4b91' });
  assert.match((await ayrport(path, 'pack', 'moon')).said, /is another work: "Moon"/);
  await writeFile(join(path, 'notes.ayr'), 'x');
  const other = await ayrport(path, 'pack', 'moon', '--out', 'notes.ayr');
  assert.match(other.said, /isn't an \.ayr file/);
  assert.equal(await readFile(join(path, 'notes.ayr'), 'utf8'), 'x');
  for (const [out, why] of [
    ['notes.txt', /has to end with \.ayr/],
    ['nowhere/moon.ayr', /There is no folder nowhere/],
  ]) {
    const { code, said } = await ayrport(path, 'pack', 'moon', '--out', out);
    assert.equal(code, 2);
    assert.match(said, why);
  }
});

test('pack stops at keys, and says what it left out', async () => {
  const { path } = await moon({ 'index.js.map': '{}', '.env': 'A=1', 'node_modules/a/b.js': '1' });
  await symlink('/etc/hostname', join(path, 'moon/link.txt'));
  const stopped = await ayrport(path, 'pack', 'moon');
  assert.equal(stopped.code, 1);
  assert.match(stopped.said, /error: index\.js\.map: .*\[SEC-23\]/);
  const [, allow] = /\[SEC-23\] --allow (source-map:[0-9a-f]{8})\n/.exec(stopped.said);
  assert.match(stopped.said, /goes in with the --allow that stands behind it/);
  assert.deepEqual(await readdir(path), ['moon']);
  const { code, said } = await ayrport(path, 'pack', 'moon', '--allow', allow);
  assert.equal(code, 0, said);
  assert.match(said, /warning: index\.js\.map: .*\[SEC-23\]\n/);
  assert.equal((await ayrport(path, 'check', 'moon')).code, 1);
  assert.equal((await ayrport(path, 'check', 'moon', '--allow', allow)).code, 0);
  const [, out] = /left out: (.*)/.exec(said);
  assert.deepEqual(out.split(', ').sort(), ['.env', 'link.txt (a link)', 'node_modules/']);
});

test('pack says that everybody can read the source, and leaves it out when asked to (source-put-in)', async () => {
  const { path } = await moon({ 'source/source.json': '{"kind":"web"}', 'source/a.txt': 'a' });
  assert.match((await ayrport(path, 'pack', 'moon')).said, /Everybody who gets the file can read/);
  const nowhere = await ayrport(path, 'pack', 'moon.ayr', '--without-source');
  assert.equal(nowhere.code, 2);
  assert.match(nowhere.said, /--out/);
  const args = ['--without-source', '--out', 'lean.ayr', '--json'];
  const lean = JSON.parse((await ayrport(path, 'pack', 'moon.ayr', ...args)).said);
  assert.deepEqual([lean.ok, lean.file, lean.sourceFiles], [true, 'lean.ayr', 0]);
  const checked = await ayrport(path, 'check', '--json', 'moon.ayr', 'lean.ayr');
  const [one, two] = checked.said
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(one.fingerprint, two.fingerprint);
});

test('shows characters that would steer a terminal as their numbers', async () => {
  const { path } = await moon({}, { title: 'Moon\u001b[31m\u202e' });
  for (const args of [
    ['check', 'moon'],
    ['check', '--json', 'moon'],
    ['pack', 'moon'],
  ]) {
    const { said } = await ayrport(path, ...args);
    assert.doesNotMatch(said, /[\u001b\u202e]/);
    assert.match(said, /Moon\\u001b\[31m\\u202e/);
  }
});

test('says which names a work has in another form than the disk', async () => {
  // The first two have the accent as a character of its own, as a Mac can write it.
  const names = ['media/cafe\u0301.txt', '.e\u0301.txt', 'media/th\u00e9.txt'];
  const { path } = await moon(Object.fromEntries(names.map((name) => [name, 'tea'])));
  for (const args of [
    ['check', 'moon'],
    ['pack', 'moon'],
  ]) {
    const { code, said } = await ayrport(path, ...args);
    assert.equal(code, 0, said);
    assert.match(
      said,
      /\n {5}warning: media\/caf\u00e9\.txt: In the file this name .* \[ZIP-12\]\n/
    );
    assert.equal(said.match(/ZIP-12/g).length, 1);
  }
  const { problems } = JSON.parse((await ayrport(path, 'check', 'moon.ayr', '--json')).said);
  assert.ok(!problems.some(({ rule }) => rule === 'ZIP-12'));
});

test('explains itself, and ends with 2 when it can’t run', async () => {
  const path = await folder({});
  for (const [args, code, words] of [
    [[], 2, /check <file or folder>/],
    [['--help'], 0, /pack <folder>/],
    [['pack', '--help'], 0, /--without-source/],
    [['test', '--help'], 0, /--route/],
    [['check'], 2, /ayrport check/],
    [['--version'], 0, /^\d+\.\d+\.\d+\S*\s$/],
    [['unpack'], 2, /no command "unpack"/],
    [['toString'], 2, /no command/],
    [['check', 'nothing.ayr'], 2, /isn't there/],
    [['pack', '.', '--fast'], 2, /--fast/],
  ]) {
    const { code: ended, said } = await ayrport(path, ...args);
    assert.equal(ended, code, args.join(' '));
    assert.match(said, words);
  }
});

test('a file that breaks a rule can’t be packed again', async () => {
  const wrong = await file({ 'index.html': '' }, { spoil: ['mimetype', 'mimetypo'] });
  const path = await folder({});
  await mkdir(join(path, 'out'));
  const { code, said } = await ayrport(join(path, 'out'), 'pack', wrong, '--out', 'a.ayr');
  assert.equal(code, 1);
  assert.match(said, /^FAIL .*\n {5}error: .*\[ZIP-\d+\]\n {5}Nothing was written\./);
  assert.deepEqual(await readdir(join(path, 'out')), []);
});

test('play serves the player and the file, until Ctrl+C', { timeout: 20_000 }, async () => {
  const play = spawn(
    process.execPath,
    [cli, 'play', 'right-everything.ayr', '--no-open', '--port=0'],
    {
      cwd: collection,
    }
  );
  const ended = once(play, 'exit');
  const [said] = await once(play.stdout, 'data');
  const [, address, given] = /(http:\/\/\S+)#open=(\S+)/.exec(said);
  const { host, port } = new URL(address);
  const ask = async (path) => {
    const [answer] = await once(
      get({ host: '127.0.0.1', port, path, headers: { host } }),
      'response'
    );
    return { status: answer.statusCode, body: Buffer.concat(await answer.toArray()) };
  };
  assert.match(String((await ask('/')).body), /<title>Ayrport Player<\/title>/);
  assert.deepEqual(await ask(given), {
    status: 200,
    body: await readFile(join(collection, 'right-everything.ayr')),
  });
  play.kill('SIGINT');
  assert.deepEqual(await ended, [0, null]);
});

test('play says why it has nothing to open', async () => {
  const { path } = await moon();
  const run = (...given) => ayrport(path, 'play', ...given);
  assert.match((await run('moon')).said, /moon is a folder\. `ayrport pack` makes/);
  assert.equal((await run('moon')).code, 2);
  assert.match((await run('none.ayr')).said, /none\.ayr isn't there/);
  assert.equal((await run('--port', 'x')).code, 2);
  const { code, said } = await run('--help');
  assert.equal(code, 0);
  assert.match(said, /^ayrport play \[file\]/);
});
