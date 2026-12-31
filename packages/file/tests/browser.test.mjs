// The same package in a browser: every case gives the same answer there, word for word, and the same files make the same bytes.
// Needs a browser in CHROME.
import { build as bundle } from 'esbuild';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build } from '../../../tests/make/work.mjs';
import { check, checkDraft, open, pack } from '../dist/index.js';
import { large, small } from './cases.mjs';

const executablePath = process.env.CHROME;
const details = new URL('../../../tests/make/', import.meta.url);
const cases = new Map([...small, ...large].map((one) => [one.id, one]));
/** Where a JSON is wrong, each engine says in its own words. */
const same = (json) =>
  JSON.parse(json, (name, value) =>
    name === 'message' && value.startsWith("It isn't JSON: ") ? "It isn't JSON" : value
  );

describe('in a browser', { skip: executablePath ? false : 'CHROME is not set' }, () => {
  let browser, server, page;
  before(async () => {
    const { outputFiles } = await bundle({
      entryPoints: [fileURLToPath(new URL('../dist/index.js', import.meta.url))],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      write: false,
    });
    server = createServer(({ url }, response) => {
      const id = url.slice(1);
      // Nothing here may need more than what a strict page allows.
      response.setHeader('Content-Security-Policy', "default-src 'self'");
      if (id === 'file.js')
        response.setHeader('Content-Type', 'text/javascript').end(outputFiles[0].text);
      else if (url.startsWith('/details/')) response.end(readFileSync(new URL(id, details)));
      else if (cases.has(id)) response.end(build(cases.get(id)));
      else response.setHeader('Content-Type', 'text/html').end('<!doctype html>');
    }).listen(0, 'localhost');
    await new Promise((listens) => server.once('listening', listens));
    browser = await chromium.launch({ executablePath, chromiumSandbox: process.getuid?.() !== 0 });
    page = await browser.newPage();
    await page.goto(`http://localhost:${server.address().port}/`);
  });
  after(async () => {
    await browser?.close();
    server?.close();
  });

  const there = (id) =>
    page.evaluate(async (id) => {
      const { check } = await import('/file.js');
      const blob = await (await fetch(`/${id}`)).blob();
      const seen = [];
      const checked = await check(blob, { onProgress: (done, all) => seen.push([done, all]) });
      return { json: JSON.stringify(checked), last: seen.at(-1) };
    }, id);

  test('every case gives the same answer', async () => {
    for (const one of small) {
      const { json, last } = await there(one.id);
      assert.deepEqual(same(json), same(JSON.stringify(await check(build(one)))), one.id);
      if (last) assert.equal(last[0], last[1], one.id);
    }
  });

  test('the largest file that everybody has to open is right there too', async () => {
    for (const id of ['zip-16-size', 'zip-16-entries', 'zip-16-entry', 'zip-16-unpacked'])
      assert.equal(JSON.parse((await there(id)).json).ok, true, id);
  });

  test('a large film can be read in parts, and only when all of it is right', async () => {
    const answers = await page.evaluate(async () => {
      const { open, pack } = await import('/file.js');
      const work = await open(await (await fetch('/right-everything')).blob());
      const film = new Uint8Array(40 * 2 ** 20).map((_, i) => i >> 3);
      film.set([0x1a, 0x45, 0xdf, 0xa3]);
      const files = [...work.entries.keys()].map((name) => ({ name, read: () => work.read(name) }));
      const { parts } = await pack([...files, { name: 'film.webm', read: () => film }]);
      const { at } = (await open(new Blob(parts))).entries.get('film.webm');
      const part = async (blob) => {
        const work = await open(blob);
        const bytes = await work.part('film.webm', 30_000_000, 30_000_003).catch((error) => error);
        return bytes.answer ?? String([...bytes]);
      };
      const whole = new Blob(parts);
      const wrong = new Blob([whole.slice(0, at + 9), new Uint8Array([7]), whole.slice(at + 10)]);
      return [await part(whole), await part(wrong)];
    });
    const byte = (30_000_000 >> 3) & 0xff;
    assert.deepEqual(answers, [String([byte, byte, byte]), 'damaged']);
  });

  test('pictures and sounds without their hidden details look and sound the same', async () => {
    const names = readdirSync(new URL('details/', details));
    const pictures = names.filter((name) => /\.(jpg|png|webp|avif|gif)$/.test(name));
    const sounds = names.filter((name) => /\.(mp3|wav|ogg)$/.test(name));
    for (const name of [...pictures, ...sounds]) {
      const [before, after, isNew] = await page.evaluate(
        async ([name, isSound]) => {
          const { withoutDetails } = await import('/file.js');
          const bytes = new Uint8Array(await (await fetch(`/details/${name}`)).arrayBuffer());
          const clean = withoutDetails(name, bytes);
          const seen = async (bytes) => {
            if (isSound) {
              const sound = new OfflineAudioContext(1, 1, 48000);
              return [...(await sound.decodeAudioData(bytes.slice().buffer)).getChannelData(0)];
            }
            const picture = await createImageBitmap(new Blob([bytes]));
            const { width, height } = picture;
            const canvas = new OffscreenCanvas(width, height).getContext('2d');
            canvas.drawImage(picture, 0, 0);
            return [width, height, ...canvas.getImageData(0, 0, width, height).data];
          };
          return [await seen(bytes), await seen(clean), clean !== bytes];
        },
        [name, sounds.includes(name)]
      );
      assert.ok(before.length > 500, name);
      assert.deepEqual(after, before, name);
      assert.equal(isNew, name !== 'nothing.jpg', name);
    }
  });

  test('the same files make the same bytes', async () => {
    for (const id of ['right-everything', 'right-source', 'right-sound']) {
      const file = await open(build(cases.get(id)));
      const names = [...file.entries.keys()];
      const files = names.map((name) => ({ name, read: () => file.read(name) }));
      const allow = (await checkDraft(files)).problems.flatMap(({ allow }) => allow ?? []);
      const { parts } = await pack(files, { allow });
      const hash = createHash('sha256');
      for (const part of parts) hash.update(part);
      const other = await page.evaluate(
        async ([id, names, allow]) => {
          const { open, pack } = await import('/file.js');
          const file = await open(await (await fetch(`/${id}`)).blob());
          const files = names.map((name) => ({ name, read: () => file.read(name) })).reverse();
          const { parts } = await pack(files, { allow });
          const bytes = await new Blob(parts).arrayBuffer();
          return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).toHex();
        },
        [id, names, allow]
      );
      assert.equal(other, hash.digest('hex'), id);
    }
  });
});
