// The measurement is only worth something if its checks are right: each fails before its change and passes after it.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Tester } from '../packages/ayrport/dist/play/index.js';
import { changes } from './changes.mjs';
import { checkChange, ideas, reference, runChange, runIdea } from './run.mjs';

const browser = process.env.CHROME;
const works = [...new Set(changes.map(({ work }) => work))];

test('there are twenty ideas and twenty changes, five for each work', () => {
  assert.equal(new Set(ideas.map(({ id }) => id)).size, 20);
  assert.equal(new Set(changes.map(({ id }) => id)).size, 20);
  for (const name of works) assert.equal(changes.filter(({ work }) => work === name).length, 5);
});

describe('checks', { concurrency: 8, skip: browser ? false : 'CHROME is not set' }, () => {
  let tester, out;
  before(async () => {
    tester = await Tester.open({ browser, noSandbox: process.getuid?.() === 0 });
    out = await mkdtemp(join(tmpdir(), 'eval-'));
  });
  after(async () => {
    await tester?.close();
    if (out) await rm(out, { recursive: true, force: true });
  });
  const errors = ({ tries }) => tries.flatMap((one) => one.errors);

  for (const change of changes)
    test(`${change.id}: right after the change, and not before it`, async () => {
      const base = fileURLToPath(new URL(`works/${change.work}`, import.meta.url));
      const before = await checkChange(tester, change, base, { whole: false });
      assert.ok(before.length, 'the check finds nothing wrong before the change');
      assert.deepEqual(
        before.filter((text) => !text.startsWith('Not so: ')),
        []
      );
      const result = await runChange(tester, reference, change, join(out, change.id));
      assert.deepEqual(errors(result), []);
    });

  for (const idea of ideas.filter(({ work }) => work))
    test(`the idea "${idea.id}" is met by ${idea.work}`, async () => {
      assert.deepEqual(errors(await runIdea(tester, reference, idea, join(out, idea.id))), []);
    });
});
