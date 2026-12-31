// Every case of the test collection, read and checked in Node. The large ones are in large.test.mjs.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { build } from '../../../tests/make/work.mjs';
import { Refused, check, open } from '../dist/index.js';
import { compare, small } from './cases.mjs';

describe('the test collection', { concurrency: 8 }, () => {
  for (const one of small)
    test(one.id, async () => {
      const bytes = build(one);
      const checked = await check(bytes);
      compare(one, checked);
      const opened = await open(new Blob([bytes])).then(
        () => 'open',
        (error) => {
          assert.ok(error instanceof Refused, error);
          return error.answer;
        }
      );
      // What is wrong with the content of a file shows when that is read.
      assert.ok(opened === checked.answer || (opened === 'open' && checked.answer === 'damaged'));
    });
});
