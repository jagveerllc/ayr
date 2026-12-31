// What an address of a work answers, and what a server for the player has to say.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageHeaders, slotHeaders, slotOrigin } from '../dist/hosting.js';
import { answerType, entryAddress, fileOf, rangeOf, reply, workHeaders } from '../dist/serving.js';

const player = 'https://player.example';
const headers = workHeaders(player);

test('answers ranges and types', () => {
  assert.equal(rangeOf(undefined, 10), null);
  assert.deepEqual(rangeOf('bytes=2-4', 10), [2, 4]);
  assert.deepEqual(rangeOf('bytes=2-', 10), [2, 9]);
  assert.deepEqual(rangeOf('bytes=-3', 10), [7, 9]);
  assert.deepEqual(rangeOf('bytes=5-99', 10), [5, 9]);
  assert.equal(rangeOf('bytes=10-', 10), 'none');
  assert.equal(rangeOf('bytes=-0', 10), 'none');
  assert.equal(rangeOf('bytes=0-1,4-5', 10), null);
  assert.equal(answerType('text/html'), 'text/html; charset=utf-8');
  assert.equal(answerType('application/xml'), 'application/xml; charset=utf-8');
  assert.equal(answerType('image/png'), 'image/png');
  assert.equal(answerType('text/pdf'), 'application/octet-stream');
});

test('answers with a file, a part of it, or nothing', () => {
  const file = { type: 'video/mp4', size: 10 };
  const get = { method: 'GET' };
  const all = reply(get, file, headers);
  assert.deepEqual([all.status, all.from, all.to], [200, 0, 10]);
  assert.equal(all.headers['Content-Length'], '10');
  const part = reply({ ...get, range: 'bytes=2-4' }, file, headers);
  assert.deepEqual([part.status, part.from, part.to], [206, 2, 5]);
  assert.equal(part.headers['Content-Range'], 'bytes 2-4/10');
  assert.equal(reply({ ...get, range: 'bytes=20-' }, file, headers).status, 416);
  const head = reply({ method: 'HEAD' }, file, headers);
  assert.deepEqual(
    [head.status, head.from, head.to, head.headers['Content-Length']],
    [200, 0, 0, '10']
  );
  const empty = reply(get, { ...file, size: 0 }, headers);
  assert.deepEqual([empty.status, empty.from, empty.to], [200, 0, 0]);
  for (const [status, asked, there] of [
    [404, get, null],
    [405, { method: 'POST' }, file],
    [404, { ...get, destination: 'document' }, file],
    [404, { ...get, destination: 'serviceworker' }, file],
    [404, { ...get, destination: 'sharedworker' }, file],
  ]) {
    const answer = reply(asked, there, headers);
    assert.equal(answer.status, status);
    // An answer without a policy of its own would be a way out (SEC-19).
    assert.equal(answer.headers['Content-Security-Policy'], "default-src 'none'; sandbox");
    assert.equal(answer.headers['Connection-Allowlist'], '(response-origin)');
  }
});

test('turns names into addresses and back', () => {
  for (const [entry, address] of [
    ['index.html', '/index.html'],
    ['pages/größe 1.html?mode=a b#top', '/pages/gr%C3%B6%C3%9Fe%201.html?mode=a b#top'],
    ['50%.html', '/50%25.html'],
  ])
    assert.equal(
      entryAddress('https://s0.player.example', entry),
      `https://s0.player.example${address}`
    );
  assert.equal(fileOf('/gr%C3%B6%C3%9Fe%201.html'), 'größe 1.html');
  assert.equal(fileOf('/%ff'), null);
});

test('lets only the addresses of works into the player’s page', () => {
  const page = pageHeaders(player, '/')['Content-Security-Policy'];
  assert.match(page, /frame-ancestors 'none'/);
  assert.match(page, /script-src 'self';/);
  for (let n = 0; n < 16; n++) assert.ok(page.includes(` ${slotOrigin(player, n)}`));
  assert.ok(!page.includes('s16.'));
  assert.equal(pageHeaders(player, '/')['Cache-Control'], 'no-cache');
  assert.match(pageHeaders(player, '/app-0123ABCD.js')['Cache-Control'], /immutable/);
});

test('has nothing of a work on the server', () => {
  for (const [path, status] of [
    ['/__ayr/keeper.html', 200],
    ['/__ayr/sw.js', 200],
    ['/__ayr/clear-1a2b', 204],
    ['/__ayr/wipe-1a2b', 404],
    ['/__ayr/', 404],
    ['/', 404],
    ['/index.html', 404],
  ]) {
    const answer = slotHeaders(player, path);
    assert.equal(answer.status, status, path);
    assert.ok(answer.headers['Content-Security-Policy'].startsWith("default-src 'none'"), path);
    assert.equal(answer.headers['Cache-Control'], 'no-store');
  }
});

test('has every host take away what works leave, and never what the player keeps', () => {
  const clears = ({ 'Clear-Site-Data': what }) => what;
  assert.equal(clears(slotHeaders(player, '/__ayr/clear-1a2b').headers), '"cookies"');
  const wipe = (method) => slotHeaders(player, '/__ayr/wipe-1a2b', method);
  assert.equal(clears(wipe('DELETE').headers), '"cookies", "storage"');
  // Another website can lead a browser here, but only with these.
  for (const method of ['GET', 'HEAD', 'POST', undefined])
    assert.deepEqual([wipe(method).status, clears(wipe(method).headers)], [404, undefined]);
  const page = pageHeaders(player, '/__ayr/clear-1a2b');
  assert.equal(clears(page), '"cookies"');
  assert.equal(page['Cache-Control'], 'no-store');
  for (const path of ['/', '/index.html', '/__ayr/wipe-1a2b'])
    assert.equal(clears(pageHeaders(player, path)), undefined, path);
});
