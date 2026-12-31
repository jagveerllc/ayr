// What a player keeps on the device, in memory here. browser.test.mjs keeps it in a browser's database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAnswers } from '@jagveerllc/ayrport-sdk/messages';
import { deviceServices, memoryShelf } from '../dist/messages/index.js';
import { contents, conversations, hold } from '../../sdk/tests/hold.mjs';

const answers = (values, { lists = contents, version = '1.0.0' } = {}) =>
  createAnswers(deviceServices(memoryShelf(values), { version }), { lists });

test('holds the conversations of the test collection', async (t) => {
  const { answer } = answers();
  const known = conversations(/^(saves|settings|scores|achievements)\./);
  assert.ok(known.length > 25);
  for (const { id, about, steps } of known)
    await t.test(`${id}: ${about}`, () => hold(steps, '1.0.0', answer));
});

test('has everything again with the same values', async () => {
  const values = new Map();
  const one = answers(values);
  await one.answer('saves.save', { slot: 'main', data: { level: 2 }, revision: null });
  await one.answer('scores.submit', { board: 'lowest', score: 7 });
  await one.answer('achievements.unlock', { id: 'second' });
  const two = answers(new Map(JSON.parse(JSON.stringify([...values]))), { version: '1.1.0' });
  const { result } = await two.answer('saves.load', { slot: 'main' });
  assert.deepEqual([result.data, result.savedBy], [{ level: 2 }, '1.0.0']);
  assert.equal((await two.answer('scores.submit', { board: 'lowest', score: 9 })).result.best, 7);
  assert.equal((await two.answer('achievements.unlock', { id: 'second' })).result.new, false);
});

test('takes names that a program has for itself', async () => {
  const lists = { boards: [{ id: 'constructor' }], achievements: [{ id: 'constructor' }] };
  const { answer } = answers(undefined, { lists });
  const best = await answer('scores.mine', { board: 'constructor' });
  assert.deepEqual(best.result, { best: null, rank: null });
  const { result } = await answer('achievements.list');
  assert.deepEqual(result.achievements, [{ id: 'constructor', unlockedAt: null }]);
  assert.equal((await answer('achievements.unlock', { id: 'toString' })).error.code, 'not-found');
});

test('has 50 slots, and none of them is lost to one more', async () => {
  const { answer } = answers();
  const save = (slot, revision = null) =>
    answer('saves.save', { slot: `slot-${slot}`, data: slot, revision });
  for (let i = 0; i < 50; i++) await save(i);
  assert.equal((await save(50)).error.code, 'full');
  assert.equal((await save(3, 4)).result.revision, 51);
  await answer('saves.delete', { slot: 'slot-0', revision: 1 });
  assert.equal((await save(50)).result.revision, 52);
});
