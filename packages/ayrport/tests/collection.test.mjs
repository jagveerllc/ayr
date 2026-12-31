// The works of the test collection that break one rule while they run: a test has to name the rule, or the reason is here
// why it can't. Needs a browser in CHROME.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Tester } from '../dist/play/index.js';

const collection = new URL('../../../tests/', import.meta.url);
const { tests } = JSON.parse(await readFile(new URL('works.json', collection), 'utf8'));
const browser = process.env.CHROME;

/** Nobody sees or hears it without a person, or without opening the work in another way than a player does. */
const UNNOTICED = {
  'frame-only': 'opens pages in a frame only',
  'player-needed': 'opens pages with a player only',
  'preview-by-the-welcome': 'opens pages with a player only',
  'sound-after-pause': 'can’t tell a silent sound output from one that sounds',
  'sound-while-off': 'can’t tell a silent sound output from one that sounds',
  'sound-off-at-the-start': 'can’t tell a silent sound output from one that sounds',
  'preview-with-a-menu': 'doesn’t know what a menu is',
  'saved-too-early': 'doesn’t know what the words on the screen say',
  'wasm-unnamed': 'sees only WebAssembly that is in a file',
  'keyboard-caught': 'doesn’t look where the focus goes',
  'motion-ignored': 'plays without the wish for less motion',
  'colour-only': 'needs an eye',
  flashes: 'needs an eye',
  font: 'needs an eye',
  download: 'the browser stops it without a word',
  'goes-back': 'the browser stops it without a word',
};
/** These don't get anywhere, and the report says so without the rule that is the reason. */
const NO_END = ['sound-first', 'origin-name', 'frame-never', 'webgpu', 'addition-in-uses'];

describe(
  'the test collection',
  { concurrency: 8, skip: browser ? false : 'CHROME is not set' },
  () => {
    let tester;
    before(async () => {
      tester = await Tester.open({ browser, noSandbox: process.getuid?.() === 0 });
    });
    after(() => tester?.close());

    for (const { id, file, rules, right, steps } of tests)
      test(id, async () => {
        const { preview, width } = Object.assign({}, ...steps);
        const report = await tester.test(fileURLToPath(new URL(file, collection)), {
          screens: [width ? `${width}x640` : 'wide'],
          ...(preview && { previews: [preview], onlyPreviews: true }),
          toTheEnd: true,
          seconds: 6,
        });
        const problems = report.runs.flatMap((run) => run.problems);
        const said = JSON.stringify(problems.map(({ rule, text }) => [rule, text]));
        if (right || id in UNNOTICED) return assert.deepEqual(problems, [], said);
        const wanted = NO_END.includes(id) ? ['MSG-25'] : rules;
        assert.ok(
          problems.some(({ rule }) => wanted.includes(rule)),
          `${wanted} isn't in ${said}`
        );
      });
  }
);
