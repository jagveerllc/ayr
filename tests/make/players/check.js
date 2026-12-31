// Runs checks one after the other, shows what they say, and tells the player and the person how it ended.
import { greet, player } from './player.js';

const list = document.querySelector('ol');
const checks = [];

const line = (kind, text) => {
  const item = document.createElement('li');
  item.className = kind;
  item.textContent = text;
  list.append(item);
  return item;
};

const inTime = (promise, seconds) =>
  Promise.race([
    promise,
    new Promise((_, fail) =>
      setTimeout(() => fail(new Error(`nothing after ${seconds} seconds`)), seconds * 1000)
    ),
  ]);

/** Runs one check, and says whether it is right. It is wrong when `run` throws, or takes longer than `seconds`. */
export async function check(rule, what, run, { seconds = 10, advice = false } = {}) {
  const item = line('open', `${rule}: ${what}`);
  let right = true;
  let why;
  try {
    await inTime(Promise.resolve().then(run), seconds);
  } catch (error) {
    right = false;
    why = String(error?.message ?? error);
  }
  item.className = right ? 'right' : advice ? 'advice' : 'wrong';
  if (why) item.textContent += ` — ${why}`;
  if (right || !advice) checks.push({ rule, what, right, why });
  return right;
}

/** Something that only somebody outside of the work can see. */
export const look = (rule, what) => line('look', `${rule}: ${what}`);

export function is(found, wanted, name = 'it') {
  if (!Object.is(found, wanted)) throw new Error(`${name} is ${show(found)}, not ${show(wanted)}`);
}

export function that(right, why) {
  if (!right) throw new Error(why);
}

const show = (value) => (typeof value === 'string' ? `“${value}”` : String(value));

/** Waits until `run` throws or its promise fails. */
export async function fails(run) {
  let answer;
  try {
    answer = await run();
  } catch {
    return;
  }
  throw new Error(`that worked: ${show(answer)}`);
}

/** The end: `won` when nothing was wrong. `more` goes into the details too. */
export async function end(more = {}) {
  const wrong = checks
    .filter(({ right }) => !right)
    .map(({ rule, what, why }) => ({ rule, what, why }));
  const right = checks.length - wrong.length;
  const result = wrong.length ? 'lost' : 'won';
  const head = document.querySelector('h2');
  head.textContent = wrong.length
    ? `${wrong.length} of ${checks.length} are wrong`
    : `All ${right} are right`;
  document.documentElement.dataset.result = result;
  // Details have at most 4 KiB.
  const details = { right, wrong, ...more };
  while (new Blob([JSON.stringify(details)]).size > 4000) wrong.pop();
  await greet();
  player?.say('finished', { result, details });
  return result;
}
