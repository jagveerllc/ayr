// Holds the conversations of messages.json with the player.
import { check, end, that } from './check.js';
import { Memory } from './values.js';

const { tests } = await (await fetch('messages.json')).json();
const preview = new URLSearchParams(location.search).get('preview');
const QUIET = 700;

let port = null;
let before = null;
let last = 0;
const nextId = () => (last += 1);
const inbox = [];

const wait = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));

/** Sends a hello and gives the first welcome, or `null` when nothing comes. */
function hello(message) {
  return new Promise((done) => {
    const listen = ({ source, data, ports }) => {
      if (source !== window.parent) return;
      removeEventListener('message', listen);
      done({ data, port: ports[0] ?? null });
    };
    addEventListener('message', listen);
    window.parent.postMessage(message, '*');
    setTimeout(() => {
      removeEventListener('message', listen);
      done(null);
    }, QUIET);
  });
}

function use(next) {
  before = port;
  port = next;
  port.onmessage = ({ data }) => inbox.push(data);
}

/** Everything that comes for some ids, until each has its answer or it is quiet for too long. */
async function answers(ids, seconds = 20) {
  const wanted = new Set(ids);
  const got = [];
  for (let i = 0; i < seconds * 100; i += 1) {
    for (const message of inbox.splice(0)) if (message?.event === undefined) got.push(message);
    if ([...wanted].every((id) => got.some((message) => message?.id === id))) break;
    await wait(10);
  }
  return got;
}

const one = (got, id) => {
  const all = got.filter((message) => message?.id === id);
  that(all.length === 1, `there are ${all.length} answers`);
  that(
    'result' in all[0] !== 'error' in all[0],
    'the answer has neither a result nor an error, or both'
  );
  return all[0];
};

/** Compares one answer with a step that asks. */
function compare(memory, step, answer) {
  if (answer.error) {
    if (step.error ? answer.error.code === step.error : step.or?.includes(answer.error.code))
      return;
    throw new Error(`${step.ask} failed with ${answer.error.code}: ${answer.error.message ?? ''}`);
  }
  that(!step.error, `${step.ask} worked and shouldn’t: ${step.error}`);
  const { result } = answer;
  if (/^saves\.(save|load)$/.test(step.ask))
    memory.revisions.set(step.with.slot, result?.revision ?? null);
  if (step.ask.startsWith('settings.')) memory.settings = result?.settings ?? {};
  const wanted = step.exact && step.ask === 'saves.load' ? step.result.data : step.result;
  const found = step.exact && step.ask === 'saves.load' ? result?.data : result;
  const other = memory.differs(found, wanted, step.exact, step.ask);
  that(!other, other);
  if (step.only) {
    const more = Object.keys(result).find((name) => !(name in step.result));
    that(!more, `the answer also has ${more}`);
  }
  if (step.ranks) ranked(result.entries, step.ranks);
}

function ranked(entries, order) {
  that(entries.length <= 50, `there are ${entries.length} entries`);
  that(entries.filter(({ me }) => me).length <= 1, 'more than one entry is the person’s own');
  for (const [i, { score, rank }] of entries.entries()) {
    const above = entries[i - 1];
    if (!above) continue;
    that(order === 'highest' ? score <= above.score : score >= above.score, 'they aren’t in order');
    that(
      rank === (score === above.score ? above.rank : i + entries[0].rank),
      `rank ${rank} is wrong`
    );
  }
}

async function run(memory, step) {
  memory.id = undefined;
  if ('wait' in step) return wait(step.wait);
  if ('inner' in step) {
    const frame = document.createElement('iframe');
    const answered = new Promise((done) => {
      addEventListener(
        'message',
        ({ source, data }) => source === frame.contentWindow && done(data)
      );
      setTimeout(done, 2 * QUIET, null);
    });
    frame.src = `inner.html#${encodeURIComponent(JSON.stringify(step.inner))}`;
    document.body.append(frame);
    const answer = await answered;
    frame.remove();
    return that(!answer, `the page in the frame got ${JSON.stringify(answer)}`);
  }
  if ('hello' in step) {
    const came = await hello(step.hello);
    if (step.welcome === null) return that(!came, 'there was an answer');
    that(came, 'there was no welcome');
    const other = memory.differs(came.data, step.welcome, false, 'the welcome');
    that(!other, other);
    if (step.only) {
      const more = Object.keys(came.data).find((name) => !(name in step.welcome));
      that(!more, `the welcome also has ${more}`);
    }
    that(
      Boolean(came.port) === step.port,
      step.port ? 'the welcome has no port' : 'the welcome has a port'
    );
    if (came.port) use(came.port);
    return;
  }
  if ('raw' in step || 'old' in step) {
    const message = memory.make(step.raw ?? step.old ?? null);
    inbox.length = 0;
    ('old' in step ? before : port).postMessage(message);
    if (step.answer === null) {
      await wait(QUIET / 2);
      const got = inbox.splice(0).filter((answer) => answer?.event === undefined);
      return that(!got.length, `there was an answer: ${JSON.stringify(got[0])}`);
    }
    const wanted = memory.make(step.answer);
    const other = memory.differs(one(await answers([wanted.id]), wanted.id), wanted);
    return that(!other, other);
  }
  // Requests: one, the same one several times, or several at once.
  const steps = step.together ?? Array.from({ length: step.times ?? 1 }, () => step);
  const ids = [];
  for (const { ask, with: about } of steps) {
    ids.push(nextId());
    port.postMessage({ id: ids.at(-1), request: ask, with: memory.make(about) });
  }
  const got = await answers(ids);
  for (const [i, asked] of steps.entries()) compare(memory, asked, one(got, ids[i]));
}

/** Deletes what a test saved. A player may have no room for more than 10 slots (MSG-14). */
async function empty({ revisions }) {
  const ids = [];
  for (const [slot, revision] of revisions) {
    if (revision === null) continue;
    ids.push(nextId());
    port?.postMessage({ id: ids.at(-1), request: 'saves.delete', with: { slot, revision } });
  }
  if (port && ids.length) await answers(ids, 5);
}

for (const test of tests) {
  if (test.for !== 'player' || (test.preview ?? null) !== preview) continue;
  await check(
    test.rules[0],
    `${test.id}: ${test.about}`,
    async () => {
      const memory = new Memory('1.0.0', nextId);
      try {
        for (const [i, step] of test.steps.entries()) {
          try {
            await run(memory, step);
          } catch (error) {
            throw new Error(`step ${i + 1}: ${error.message}`);
          }
        }
      } finally {
        await empty(memory);
      }
    },
    { seconds: 120 }
  );
}
// The checks have their own channel. The end goes through a new one.
await end();
