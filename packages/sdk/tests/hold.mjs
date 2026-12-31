// Holds the conversations of the test collection that only ask, with whatever answers.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import { Memory } from '../../../tests/make/players/values.js';

const list = new URL('../../../tests/messages.json', import.meta.url);
export const { list: contents, tests } = JSON.parse(await readFile(list, 'utf8'));

/** Those for players that ask for nothing but `requests`. */
export const conversations = (requests) =>
  tests.filter(
    ({ for: who, preview, steps }) =>
      who === 'player' && !preview && steps.every(({ ask, wait }) => wait || requests.test(ask))
  );

/** Asks one after the other. `answer` gives `{ result }` or `{ error }`. `savedBy` is the version of the work. */
export async function hold(steps, savedBy, answer) {
  const memory = new Memory(savedBy);
  for (const { wait, ask, with: about = {}, times = 1, ...step } of steps) {
    if (wait) {
      await setTimeout(wait);
      continue;
    }
    for (let i = 0; i < times; i++) {
      const { result, error } = await answer(ask, memory.make(about));
      if (error) {
        const right = [step.error, ...(step.or ?? [])].includes(error.code);
        assert.ok(right, `${ask}: ${error.code}, ${error.message}`);
        continue;
      }
      assert.equal(step.error, undefined, `${ask} worked`);
      if (/^saves\.(save|load)$/.test(ask))
        memory.revisions.set(about.slot, result?.revision ?? null);
      if (ask.startsWith('settings.')) memory.settings = result.settings;
      // Only the data of a save is exactly this.
      const [found, wanted] =
        step.exact && ask === 'saves.load'
          ? [result.data, step.result.data]
          : [result, step.result];
      assert.equal(memory.differs(found, wanted, step.exact, ask), null);
    }
  }
}
