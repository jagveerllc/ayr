// The tests for players that need nobody to look: the test player has to pass what every player has to. Those about what a
// work can reach need a player of the real kind, with addresses of its own. Needs a browser in CHROME.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SCREENS, Tester, openWork } from '../dist/play/index.js';

const collection = new URL('../../../tests/', import.meta.url);
const { tests } = JSON.parse(await readFile(new URL('players.json', collection), 'utf8'));
const browser = process.env.CHROME;

const PLAYED = [
  'messages',
  'messages-preview',
  'preview',
  'preview-whole',
  'chapter-none',
  'chapter-one',
  'chapter-two',
  'progress',
  'closing',
  'loading',
  'silent',
];

describe(
  'the tests for players',
  { concurrency: 4, skip: browser ? false : 'CHROME is not set' },
  () => {
    let tester;
    before(async () => {
      tester = await Tester.open({ browser, noSandbox: process.getuid?.() === 0 });
    });
    after(() => tester?.close());

    for (const id of PLAYED)
      test(id, async () => {
        const { steps } = tests.find((one) => one.id === id);
        /** What each work has saved. */
        const progress = {};
        let session;
        let work;
        const close = async () => {
          if (!session) return;
          progress[work.name] = await session.close();
          await session.end('route', false);
          await work.close();
          session = undefined;
        };
        for (const { open, preview, chapter, result, details, close: closes } of steps) {
          if (closes || open) await close();
          if (open) {
            work = await openWork(fileURLToPath(new URL(`players/${open}.ayr`, collection)));
            session = await tester.play(work, {
              screen: SCREENS.wide,
              preview: work.contents.previews?.find((one) => one.id === preview) ?? null,
              chapter: chapter ?? null,
              progress: progress[work.name] ?? {},
            });
          }
          if (result) {
            const late = Date.now() + 60_000;
            while (!session.finished && Date.now() < late)
              await new Promise((done) => setTimeout(done, 50));
            assert.equal(session.finished?.result, result, JSON.stringify(session.finished));
            for (const [name, value] of Object.entries(details ?? {}))
              assert.deepEqual(session.finished.details[name], value);
          }
        }
        await close();
      });
  }
);
