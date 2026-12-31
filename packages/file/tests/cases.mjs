// The cases of the test collection for readers, and what this package has to say about each.
import assert from 'node:assert/strict';
import { everyCase } from '../../../tests/make.mjs';

const all = everyCase();
export const small = all.filter(({ large }) => !large);
export const large = all.filter(({ large }) => large);

/** What grows without this program: vocabularies, and later versions of the format. It knows them as they were, and warns. */
const canBeNew = ({ level, rule }) =>
  level === 'warning' && ['LIST-9', 'VER-3', 'VER-10'].includes(rule);

/** Compares what `check` gave with the case. */
export function compare({ rules, valid, answer, advice, hidden }, checked) {
  const said = JSON.stringify(checked.problems);
  const named = checked.problems.filter(({ rule }) => rules.includes(rule));
  assert.ok(answer.includes(checked.answer), `${checked.answer} isn't ${answer}: ${said}`);
  if (['version', 'size'].includes(checked.answer)) assert.equal(checked.ok, false);
  else if (valid) {
    assert.ok(checked.ok, said);
    // What isn't hidden is as important, or people stop reading what they are told.
    if (hidden) {
      const found = checked.problems.filter((problem) => problem.hidden);
      assert.deepEqual(
        Object.fromEntries(found.map(({ entry, hidden }) => [entry, hidden])),
        hidden
      );
    }
    if (advice) assert.ok(named.length, `says nothing of ${rules}: ${said}`);
  } else if (checked.ok) assert.ok(checked.problems.some(canBeNew), `finds nothing: ${said}`);
  else assert.ok(named.length, `${rules} isn't in ${said}`);
}
