// `ayrport publish` against a small server that answers as Ayrport does. Ayrport's own tests run it against the real one.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { open } from '@jagveerllc/ayrport-file';
import { file } from './works.mjs';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const KEY = `ayrport_${'pat'}_${'k'.repeat(43)}`;
const TYPE = 'application/vnd.ayrport.ayr+zip';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** An Ayrport with one title, or none yet. `before` sees every request first, and may answer it: `[status, body, headers]`. */
async function ayrport({ versions = [], active = null, live = false, before = () => {} } = {}) {
  const [asked, parts] = [[], new Map()];
  const all = versions.map((version) => ({ id: `r-${version}`, version }));
  const title = { id: 't-1', audience: live ? 'Public' : 'Private', isPublished: live };
  title.activeReleaseId = active && `r-${active}`;
  let state = 1;
  const add = async (bytes) => {
    const read = async (from, to) => bytes.subarray(from, to);
    const { version } = (await open({ size: bytes.length, read })).contents;
    if (!all.some((one) => one.version === version)) all.push({ id: `r-${version}`, version });
    return [202, { id: `u-${version}`, status: 'Pending' }];
  };
  const answer = (method, path, bytes, type) => {
    const given = () => JSON.parse(bytes);
    const [, , , workspace, ...rest] = path.split('/');
    if (path === '/api/artifacts/v1') return [200, { version: 1, file: TYPE }];
    if (path === '/api/api-keys/current') return [200, { workspaceId: 'w-1' }];
    assert.equal(workspace, 'w-1', path);
    const [what, id, change] = rest;
    if (what === 'uploads' && method === 'POST') {
      assert.equal(type, TYPE);
      return add(bytes);
    }
    if (what === 'uploads')
      return [200, { id, status: 'Ready', workId: 't-1', releaseId: id.replace('u', 'r') }];
    if (what === 'upload-parts' && !id) {
      const partId = randomUUID();
      parts.set(partId, bytes);
      return [200, { partId, bytes: bytes.length, sha256: sha256(bytes) }];
    }
    if (what === 'upload-parts') {
      const whole = Buffer.concat(given().partIds.map((part) => parts.get(part)));
      assert.equal(given().sha256, sha256(whole));
      return add(whole);
    }
    if (change === 'releases') return [200, all];
    if (method === 'PUT') {
      const { stateToken, releaseId, audience, published } = given();
      if (stateToken !== `s-${state}`)
        return [409, { code: 'work-conflict', detail: 'It changed.' }];
      state++;
      title.activeReleaseId = releaseId ?? title.activeReleaseId;
      title.audience = audience ?? title.audience;
      title.isPublished = published ?? title.isPublished;
    }
    return [200, { ...title, stateToken: `s-${state}` }];
  };
  const server = createServer(async (request, response) => {
    const bytes = Buffer.concat(await Array.fromAsync(request));
    const { method, url, headers } = request;
    asked.push({ what: `${method} ${url}`, key: headers.authorization });
    const [status, body, more] =
      before(`${method} ${url}`, () => state++) ??
      (await answer(method, url, bytes, headers['content-type']));
    response.writeHead(status, { 'Content-Type': 'application/json', ...more });
    response.end(JSON.stringify(body));
  }).listen(0, '127.0.0.1');
  after(() => server.close());
  await once(server, 'listening');
  const address = `http://127.0.0.1:${server.address().port}`;
  const run = (args, env = { AYRPORT_API_KEY: KEY, AYRPORT_URL: address }) =>
    new Promise((done) =>
      execFile(process.execPath, [cli, 'publish', ...args], { env }, (error, said, told) =>
        done({ code: error?.code ?? 0, said, told })
      )
    );
  const count = (what) => asked.filter((one) => one.what.startsWith(what)).length;
  return { run, asked, count, title, address };
}

const work = (version = '1.0.0', files = {}) =>
  file({ 'index.html': '<!doctype html>Hi', ...files }, { contents: { version } });

test('sends a new work, and publishes it only for whom the maker names', async () => {
  const { run, title, address } = await ayrport();
  const path = await work();
  const first = await run([path]);
  assert.equal(first.code, 0, first.told);
  assert.match(first.said, /^ok {3}A test 1\.0\.0 .* only its editors can open it/);
  assert.deepEqual([title.activeReleaseId, title.isPublished], ['r-1.0.0', false]);
  const second = await run([path, '--to', 'unlisted']);
  assert.equal(second.said, `ok   A test 1.0.0 (${path}): ${address}/artifacts/t-1\n`);
  assert.deepEqual([title.audience, title.isPublished], ['Unlisted', true]);
});

test('a new version of a live title is what people get at once, but not as a draft', async () => {
  const { run, title, count } = await ayrport({ versions: ['1.0.0'], active: '1.0.0', live: true });
  const path = await work('1.1.0');
  const draft = await run([path, '--draft', '--json']);
  assert.equal(JSON.parse(draft.said).live, false);
  assert.equal(count('PUT'), 0);
  const { said, code } = await run([path, '--json']);
  const { ok, live, version, release } = JSON.parse(said);
  assert.deepEqual([code, ok, live, version, release], [0, true, true, '1.1.0', 'r-1.1.0']);
  assert.equal(title.activeReleaseId, 'r-1.1.0');
  assert.equal(count('PUT'), 1);
});

test('goes back to an older version only with --replace', async () => {
  const { run, title } = await ayrport({ versions: ['1.10.0'], active: '1.10.0', live: true });
  const path = await work('1.9.0');
  const { code, said } = await run([path]);
  assert.equal(code, 1);
  assert.match(said, /^FAIL .*\n {5}error: People have 1\.10\.0, which is newer\./);
  assert.equal(title.activeReleaseId, 'r-1.10.0');
  assert.equal((await run([path, '--replace'])).code, 0);
  assert.equal(title.activeReleaseId, 'r-1.9.0');
});

test('sends a large file in parts, and only a lost part again', async () => {
  let lost = false;
  const { run, count } = await ayrport({
    before(what) {
      if (lost || !what.endsWith('/upload-parts')) return;
      lost = true;
      return [502, null];
    },
  });
  const { code, told } = await run([await work('1.0.0', { 'big.bin': randomBytes(9 * 2 ** 20) })]);
  assert.equal(code, 0, told);
  assert.equal(count('POST /api/workspaces/w-1/upload-parts'), 4);
  assert.equal(count('POST /api/workspaces/w-1/uploads'), 0);
});

test('waits when the server asks for it, and tries again after a change by somebody else', async () => {
  let [slow, changed] = [false, false];
  const { run, title } = await ayrport({
    before(what, change) {
      if (what.endsWith('/uploads') && !slow) {
        slow = true;
        return [429, { detail: 'Slow down.' }, { 'Retry-After': '1' }];
      }
      if (what.startsWith('PUT') && !changed) {
        changed = true;
        change();
      }
    },
  });
  const { code, told } = await run([await work()]);
  assert.equal(code, 0, told);
  assert.ok(slow && changed);
  assert.equal(title.activeReleaseId, 'r-1.0.0');
  const never = await ayrport({
    before: (what) => (/uploads$/.test(what) ? [429, null] : undefined),
  });
  const { told: why, code: ended } = await never.run([await work(), '--timeout', '3']);
  assert.equal(ended, 2);
  assert.match(why, /It takes too long\./);
});

test('says why the server refuses a file, and goes on with the next one', async () => {
  const refused = {
    status: 'Failed',
    errorCode: 'version-exists',
    detail: 'It has \u001b[2J that one.',
  };
  const { run } = await ayrport({
    before: (what) => (/u-1\.0\.0$/.test(what) ? [200, refused] : undefined),
  });
  const { code, said } = await run([await work(), await work('2.0.0')]);
  assert.equal(code, 1);
  assert.match(
    said,
    /^FAIL .*\n {5}error: It has \\u001b\[2J that one\. \[version-exists\]\nok {3}A test 2\.0\.0/
  );
});

test('sends nothing of a file that breaks a rule', async () => {
  const { run, asked } = await ayrport();
  const wrong = fileURLToPath(
    new URL('../../../tests/files/zip-1-line-break.ayr', import.meta.url)
  );
  const { code, said } = await run([wrong]);
  assert.equal(code, 1);
  assert.match(said, /\[ZIP-1\]\n {5}Nothing was sent\./);
  assert.deepEqual(asked, []);
});

test('the key goes only to a server that takes .ayr files, over TLS, and to no other address', async () => {
  const path = await work();
  const other = await ayrport({ before: () => [200, { hello: 'you' }] });
  const { code, told } = await other.run([path]);
  assert.equal(code, 2);
  assert.match(told, /doesn't take \.ayr files/);
  assert.deepEqual(other.asked, [{ what: 'GET /api/artifacts/v1', key: undefined }]);

  const next = await ayrport();
  const leads = await ayrport({
    before: (what) => (/current$/.test(what) ? [307, null, { Location: next.address }] : undefined),
  });
  assert.equal((await leads.run([path, '--timeout', '3'])).code, 2);
  assert.deepEqual(next.asked, []);

  const unknown = await ayrport({
    before: (what) => (/current$/.test(what) ? [401, null] : undefined),
  });
  assert.match((await unknown.run([path])).told, /doesn't know this key/);

  for (const [args, env, why] of [
    [['--url', 'http://example.com'], {}, /has to begin with https/],
    [['--url', 'https://me:secret@example.com'], {}, /a name or a password/],
    [['--url', 'example'], {}, /isn't an address/],
    [[], {}, /--url has to say/],
    [['--url', next.address], { AYRPORT_API_KEY: '' }, /AYRPORT_API_KEY has to have/],
    [['--url', next.address], { AYRPORT_API_KEY: 'a key\n' }, /isn't an API key/],
    [['--to', 'everyone'], {}, /--to is public/],
    [['--to', 'public', '--draft'], {}, /has no meaning/],
    [['--timeout', 'long'], {}, /number of seconds/],
  ]) {
    const { code, told } = await next.run([path, ...args], { AYRPORT_API_KEY: KEY, ...env });
    assert.equal(code, 2);
    assert.match(told, why);
    assert.ok(!told.includes(KEY));
  }
  assert.deepEqual(next.asked, []);
});
