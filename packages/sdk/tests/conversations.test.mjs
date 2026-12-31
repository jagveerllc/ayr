// The conversations of the test collection. Those for works are held by small works that use the SDK. Those for players
// about saves and settings hold for a work without a player too, because the SDK then keeps them itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conversations, hold, tests } from './hold.mjs';
import { open, rest } from './page.mjs';

/** Something that moves and sounds, as a work would. */
function clock({ page, player }) {
  const state = { time: 0, sounds: false };
  player.animate((seconds) => (state.time += seconds));
  player.follow(({ audible }) => (state.sounds = audible));
  return {
    state,
    /** Whether the time goes on. */
    goes() {
      const { time } = state;
      for (let i = 0; i < 3; i++) page.draw(20);
      return state.time > time;
    },
  };
}

/** What each conversation does and says in words, in their order. `work` has the page, and the player once it is there. */
const WORDS = {
  'says-hello': [({ page }) => assert.equal(page.greetings.length, 1)],
  'takes-the-first-welcome': [
    async ({ page, player }) => {
      assert.equal(player.language, 'de');
      assert.equal(player.welcome.language, 'de');
      player.ready();
      await rest();
      assert.deepEqual(page.said, [{ event: 'ready', with: {} }]);
    },
  ],
  'goes-on-alone': [
    async (work) => {
      assert.equal(work.player.welcome, null);
      const { saves } = work.player;
      assert.equal((await saves.save('main', { level: 2 })).revision, 1);
      work.player.ready();
    },
    async ({ page, player }) => {
      assert.equal(player.welcome.language, 'en');
      // What it said before is said again, and what it kept can be saved.
      assert.deepEqual(page.said, [{ event: 'ready', with: {} }]);
      void player.saves.load('main').catch(() => {});
      await rest();
      assert.deepEqual(page.said[1], { id: 1, request: 'saves.load', with: { slot: 'main' } });
    },
  ],
  'late-welcome-then-pause': [
    (work) => {
      work.clock = clock(work);
      assert.ok(work.clock.goes() && work.clock.state.sounds);
    },
    ({ clock }) => assert.ok(!clock.goes() && !clock.state.sounds),
    ({ clock }) => assert.ok(clock.goes() && clock.state.sounds),
  ],
  'goes-on-without-version': [
    ({ player }) => {
      assert.equal(player.welcome, null);
      assert.equal(player.has('saves'), true);
    },
  ],
  'new-ids': [
    ({ player }) => {
      for (let i = 0; i < 3; i++) player.settings.load().catch(() => {});
    },
    ({ page }) => {
      const ids = page.asked.map(({ id }) => id);
      assert.equal(new Set(ids).size, 3);
      assert.ok(ids.every((id) => Number.isSafeInteger(id) && id >= 0));
    },
  ],
  'unknown-things': [
    (work) => void work.player.saves.load('main').catch((error) => (work.failed = error)),
    async ({ sdk, failed, player }) => {
      assert.ok(failed instanceof sdk.RequestError);
      assert.equal(failed.code, 'too-tired');
      player.ready();
    },
  ],
  'answers-in-any-order': [
    (work) =>
      void (work.loading = Promise.all(['a', 'b'].map((slot) => work.player.saves.load(slot)))),
    async ({ loading }) => {
      const [a, b] = await loading;
      assert.equal(a, null);
      assert.equal(b.data, 'B');
    },
  ],
  'checks-what-it-loads': [
    (work) => void (work.loading = work.player.saves.load('main')),
    async ({ loading }) => {
      const { data, savedBy } = await loading;
      assert.equal(savedBy, '99.0.0');
      assert.equal(data.level ?? 1, 1);
    },
  ],
  'says-saved-after-the-answer': [
    (work) => {
      work.state = 'saving';
      work.player.saves.save('main', { level: 2 }).then(
        () => (work.state = 'saved'),
        () => (work.state = 'not saved')
      );
    },
    (work) => assert.equal(work.state, 'saving'),
    (work) => assert.equal(work.state, 'not saved'),
  ],
  'sends-a-lost-save-again': [
    async (work) => {
      work.first = work.player.saves.save('main', { level: 1 }).catch((error) => error.code);
    },
    async (work) => {
      assert.equal(await work.first, 'failed');
      work.second = [];
      void work.player.saves.save('main', { level: 2 }).then((saved) => work.second.push(saved));
    },
    ({ second }) => assert.equal(second[0].revision, 2),
  ],
  'follows-events': [
    ({ clock }) => assert.ok(!clock.goes() && !clock.state.sounds),
    ({ clock }) => assert.ok(clock.goes() && !clock.state.sounds),
    ({ clock }) => assert.ok(clock.goes() && clock.state.sounds),
  ],
  'begins-paused': [
    ({ clock }) => assert.ok(!clock.goes() && !clock.state.sounds),
    ({ clock }) => assert.ok(clock.goes() && !clock.state.sounds),
  ],
  'says-closed': [
    ({ player }) => void player.on('closing', () => player.saves.save('main', { level: 3 })),
    async () => {
      const page = await open();
      const player = page.sdk.connect();
      await page.welcome();
      await player;
      await page.tell({ event: 'closing', with: {} });
      assert.deepEqual(page.said, [{ event: 'closed', with: {} }]);
    },
  ],
  'says-error-without-text': [
    ({ page }) =>
      page.fire('error', {
        error: new TypeError('My name is Mara'),
        message: 'Uncaught TypeError: My name is Mara',
        filename: 'https://work.ayr-tests.example/scripts/main.js?level=2',
        lineno: 12,
        colno: 7,
      }),
    ({ page }) => {
      assert.doesNotMatch(JSON.stringify(page.said), /Mara/);
      assert.equal(page.heard.at(-1).with.file, 'scripts/main.js');
    },
  ],
  'says-finished': [({ player }) => player.finished('won')],
};

/** `<number 1>` and so on stand for the ids that the work chose. */
function fits(found, wanted, ids) {
  if (wanted === '<text>') return typeof found === 'string';
  if (wanted === '<number>') return Number.isSafeInteger(found);
  if (/^<number \d>$/.test(wanted)) {
    if (!ids.has(wanted)) ids.set(wanted, found);
    return ids.get(wanted) === found && Number.isSafeInteger(found);
  }
  if (Array.isArray(wanted))
    return found?.length === wanted.length && wanted.every((one, i) => fits(found[i], one, ids));
  if (typeof wanted !== 'object' || wanted === null) return found === wanted;
  return Object.entries(wanted).every(([name, value]) => fits(found?.[name], value, ids));
}

for (const { id, about, steps } of tests.filter((one) => one.for === 'work'))
  test(`${id}: ${about}`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const words = [...(WORDS[id] ?? assert.fail(`WORDS has nothing for ${id}`))];
    const page = Object.assign(await open(), { asked: [], heard: [] });
    const work = { page, sdk: page.sdk };
    const ids = new Map();
    const preview = steps.some(({ player }) => player?.preview) ? 'try' : null;

    for (const { do: does, work: says, player: tells, wait, then, ...more } of steps) {
      if (/^Open the page/.test(does ?? '')) {
        const connecting = page.sdk.connect({ preview });
        void connecting.then((player) => (work.player = player));
        continue;
      }
      if (wait) t.mock.timers.tick(wait);
      await rest();
      if (does || then) {
        await (words.shift() ?? assert.fail(`WORDS has nothing for: ${does ?? then}`))(work);
        await rest();
      } else if (says?.ayr) {
        const [{ data, target }] = page.greetings;
        assert.ok(fits(data, says, ids));
        assert.deepEqual(Object.keys(data), Object.keys(says));
        assert.equal(target, more.target);
      } else if (says) {
        const next = page.said.shift();
        assert.ok(fits(next, says, ids), JSON.stringify(next));
        (says.event ? page.heard : page.asked).push(next);
      } else if (tells?.ayr) {
        await page.welcome(tells, {
          withPort: more.port,
          ...(more.from && { from: { postMessage() {} } }),
        });
        if (['follows-events', 'begins-paused'].includes(id)) work.clock = clock(work);
      } else if (tells) {
        const message = typeof tells === 'string' ? tells : { ...tells };
        if (typeof message.id === 'string') message.id = ids.get(message.id);
        await page.tell(message);
      }
    }
    assert.deepEqual(words, []);
    assert.deepEqual(page.reported, []);
  });

test('answers without a player as one does', async (t) => {
  const page = await open({ alone: true });
  const player = await page.sdk.connect();
  const known = conversations(/^(saves|settings)\./);
  assert.ok(known.length > 10);
  for (const { id, about, steps } of known)
    await t.test(`${id}: ${about}`, () =>
      hold(steps, '0.0.0', async (request, given) => {
        try {
          return { result: await player.request(request, given) };
        } catch (error) {
          return { error };
        }
      })
    );
});
