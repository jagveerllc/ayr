// The cases of the test collection that are about sizes. Every reader has to open what is right and not larger than the limits.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tests/make/work.mjs';
import { LARGE, LIMITS, check, open } from '../dist/index.js';
import { compare, large } from './cases.mjs';

const answers = {};
for (const one of large)
  test(one.id, async () => {
    const file = new Blob([build(one)]);
    const answer = (limits) =>
      open(file, { limits }).then(
        () => 'open',
        (error) => error.answer
      );
    answers[one.id] = await answer(LIMITS);
    assert.ok(one.answer.includes(answers[one.id]), answers[one.id]);
    if (one.valid) assert.equal(await answer(LARGE), 'open');
    compare(one, await check(file, { limits: LIMITS }));
  });

test('says "size" as soon as one limit is passed', () => {
  for (const id of ['size', 'entries', 'entry', 'unpacked'])
    assert.equal(answers[`zip-17-${id}`], 'size', id);
});
