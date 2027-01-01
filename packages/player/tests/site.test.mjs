// The page of the player: what a person does with it besides playing. Needs a browser in CHROME. With BROWSER=firefox or webkit
// it is one of those.
import assert from 'node:assert/strict';
import { readFile, rename } from 'node:fs/promises';
import { Server } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pack } from '@jagveerllc/ayrport-file';
import axe from 'axe-core';
import { BROWSER, Browser, isDesktop, skip } from './player.mjs';

const file = (name) =>
  fileURLToPath(new URL(`../../../tests/players/${name}.ayr`, import.meta.url));
const example = (name) =>
  fileURLToPath(new URL(`../dist/site/player/examples/${name}.ayr`, import.meta.url));

/** A small work with this page, as a file to choose. `list` is what its contents list has besides. */
async function workOf(list, page, more = {}) {
  const files = {
    'ayr.json': JSON.stringify({
      format: '1.0',
      id: '00000000-0000-4000-8000-5072657669aa',
      version: '1.0.0',
      title: 'A small work',
      description: 'A work of a test.',
      language: 'en',
      creators: [{ name: 'Mara Example' }],
      cover: { file: 'cover.webp', alt: 'A lamp' },
      entry: 'index.html',
      ...list,
    }),
    'index.html': `<!doctype html><html lang="en"><meta charset="utf-8"><title>A small work</title>${page}</html>`,
    'ayrport.js': await readFile(new URL('../../sdk/dist/ayrport.js', import.meta.url)),
    'cover.webp': await readFile(example('the-last-lamp').replace(/ayr$/, 'webp')),
    ...more,
  };
  const { parts, problems } = await pack(
    Object.entries(files).map(([name, all]) => ({ name, read: () => Buffer.from(all) }))
  );
  assert.ok(parts, JSON.stringify(problems));
  return { name: 'small.ayr', mimeType: '', buffer: Buffer.concat(parts) };
}

/** What the player's own database says about the addresses of works. */
const slots = ({ page }) =>
  page.evaluate(async () => {
    const request = indexedDB.open('ayrport-player', 1);
    await new Promise((done) => (request.onsuccess = done));
    const all = request.result.transaction('slots').objectStore('slots').getAll();
    await new Promise((done) => (all.onsuccess = done));
    request.result.close();
    return all.result.filter(({ key }) => key);
  });

const found = async ({ page }) => (await page.locator('.card strong').allInnerTexts()).join();

/** What axe finds wrong on the page now, and whether it has to be moved sideways. The work itself isn't part of it. */
async function look({ page }, name) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() =>
    window.axe.run(document, {
      iframes: false,
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
    })
  );
  const wrong = violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html)}`);
  assert.deepEqual(wrong, [], name);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, `${name} is ${wide} px too wide`);
}

describe(`the page of the player, in ${BROWSER}`, { concurrency: 4, skip }, () => {
  let browser;
  before(async () => (browser = await Browser.open()));
  after(() => browser?.close());
  const person = async (options) => {
    const context = await browser.person(options);
    return [await browser.page(context), context];
  };

  const ANDROID =
    'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1';
  const phone = (userAgent) =>
    person({ userAgent, viewport: { width: 390, height: 780 }, hasTouch: true });

  const inBrowsers = { skip: isDesktop && 'only in browsers' };

  test(
    'goes on the home screen of a phone, with the question of the browser',
    inBrowsers,
    async () => {
      const [player, context] = await phone(ANDROID);
      const { page } = player;
      const add = page.getByRole('button', { name: 'Add to home screen' });
      await add.waitFor();
      // Before the browser has a question of its own, it says how.
      await add.click();
      await page.getByRole('dialog').getByText('Open the menu of your browser').waitFor();
      await look(player, 'the steps on Android');
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
      await page.evaluate(() => {
        const event = new Event('beforeinstallprompt', { cancelable: true });
        event.prompt = async () => (window.asked = event.defaultPrevented);
        dispatchEvent(event);
      });
      await add.click();
      assert.equal(await page.evaluate(() => window.asked), true);
      assert.equal(await page.getByRole('dialog').count(), 0);
      await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
      await page.getByText('The player is on your home screen.').waitFor();
      assert.match(await page.evaluate(() => document.activeElement.innerText), /is on your home/);
      await page.reload();
      await page.getByRole('heading', { name: 'Try one' }).waitFor();
      assert.equal(await add.count(), 0);
      await context.close();
    }
  );

  test(
    'says how it goes on the home screen of an iPhone, and leaves people alone who don’t want it',
    inBrowsers,
    async () => {
      const [player, context] = await phone(IPHONE);
      const { page } = player;
      const add = page.getByRole('button', { name: 'Add to home screen' });
      const above = () =>
        page.evaluate(() => {
          const [one, other] = ['install', 'examples'].map((id) => document.getElementById(id));
          return Boolean(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
        });
      await add.click();
      await page.getByRole('dialog').getByText('“Add to Home Screen”').waitFor();
      await look(player, 'the steps on an iPhone');
      await page.keyboard.press('Escape');
      assert.equal(await above(), true);
      await page.getByRole('button', { name: 'Not now' }).click();
      await page.getByRole('button', { name: 'Not now' }).waitFor({ state: 'detached' });
      assert.equal(await above(), false);
      await page.reload();
      await add.waitFor();
      assert.equal(await above(), false);
      await context.close();
    }
  );

  test('offers a computer the app for its system', inBrowsers, async () => {
    const app = new URL('../../../apps/desktop/', import.meta.url);
    const { signed } = JSON.parse(await readFile(new URL('package.json', app), 'utf8'));
    assert.equal(
      /^## Not signed yet$/m.test(await readFile(new URL('README.md', app), 'utf8')),
      !signed
    );
    for (const [system, here, others, way] of [
      ['Macintosh; Intel Mac OS X 10_15_7', ['mac-arm64.dmg', 'mac-x64.dmg'], 3, /Open Anyway/],
      ['Windows NT 10.0; Win64; x64', ['windows-x64.exe'], 4, /Run anyway/],
      ['X11; Linux x86_64', ['linux-x64.deb', 'linux-x64.rpm'], 3],
      ['X11; CrOS x86_64 14541.0.0', [], 0],
    ]) {
      const [player, context] = await person({
        userAgent: `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36`,
      });
      const { page } = player;
      await page.getByRole('heading', { name: 'Try one' }).waitFor();
      const section = page.locator('.install');
      const files = await section
        .locator('.row a')
        .evaluateAll((links) => links.map((link) => link.href.split('/Ayrport-Player-').at(-1)));
      assert.deepEqual(files, here, system);
      assert.equal(await section.locator('.others a').count(), others, system);
      // What a system says about an app without a signature
      const pending = section.getByText('The signature is still pending');
      assert.equal(await pending.count(), way && !signed ? 1 : 0, system);
      if (way && !signed) {
        await section.locator('summary').click();
        assert.match(await section.locator('.steps').innerText(), way);
        await look(player, system);
        await section.locator('summary').click();
      }
      if (here.length) {
        const y = async () => (await section.boundingBox()).y;
        const before = await y();
        await section.getByRole('button', { name: 'Not now' }).click();
        await page.getByRole('button', { name: 'Not now' }).waitFor({ state: 'detached' });
        assert.ok((await y()) > before);
      }
      await context.close();
    }
  });

  test('says why a file doesn’t open', async () => {
    const [player, context] = await person();
    const { page } = player;
    const whole = await readFile(file('silent'));
    const made = (name, buffer) => ({ name, mimeType: '', buffer: Buffer.from(buffer) });
    for (const [what, text] of [
      [made('notes.txt', 'Only a text'), /^This isn’t an .ayr file: it is too short.$/],
      [made('photo.jpg', 'x'.repeat(99)), /^This isn’t an .ayr file: it isn’t a ZIP.$/],
      [made('half.ayr', whole.subarray(0, -100)), /file is incomplete.* Get it again/],
      [file('../files/ver-2-0-9'), /a draft of the format/],
      [file('../files/ver-2-2-0'), /A newer player opens it/],
    ]) {
      await player.choose(what);
      assert.match(await page.locator('.message').innerText(), text);
    }
    await context.close();
  });

  test('opens a dropped file', async () => {
    const [{ page }, context] = await person();
    await page.locator('#file').waitFor({ state: 'attached' });
    const text = (await readFile(file('silent'))).toString('base64');
    const drop = (count) =>
      page.evaluate(
        ([text, count]) => {
          const transfer = new DataTransfer();
          const bytes = Uint8Array.from(atob(text), (sign) => sign.charCodeAt(0));
          for (let n = 0; n < count; n++) transfer.items.add(new File([bytes], `silent-${n}.ayr`));
          document.body.dispatchEvent(
            new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true })
          );
        },
        [text, count]
      );
    await drop(2);
    assert.match(await page.locator('.message').innerText(), /one file at a time/);
    await drop(1);
    await page.locator('#start').waitFor();
    await context.close();
  });

  test('plays an example, keeps it, and removes it', async () => {
    const [player, context] = await person();
    const { page } = player;
    await page.getByRole('link', { name: 'Night Garden' }).click();
    await player.start();
    await player.work.getByRole('button', { name: 'Begin' }).click();
    await player.close();
    assert.match(await found(player), /^Night Garden,/);
    await page.getByRole('link', { name: 'Night Garden' }).first().click();
    await page.getByRole('button', { name: 'Remove from this device' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove the file' }).click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByRole('link', { name: 'Night Garden' }).count(), 1);
    await context.close();
  });

  test('asks before the way back leaves a work', async () => {
    const [player, context] = await person();
    const { page } = player;
    await player.choose(file('silent'));
    await player.start();
    assert.equal((await player.result()).result, 'won');
    await page.goBack();
    await page.getByRole('heading', { name: 'Paused' }).waitFor();
    await page.getByRole('button', { name: 'Go on' }).click();
    await page.getByRole('heading', { name: 'Paused' }).waitFor({ state: 'hidden' });
    await page.goBack();
    await page.getByRole('heading', { name: 'Paused' }).waitFor();
    await page.goBack();
    await page.locator('#start').waitFor();
    // The page of the work is where it was before, and in front of it the first one.
    await page.goBack();
    await page.locator('#file').waitFor({ state: 'attached' });
    // From a question, the way back leads to the work.
    await player.choose(file('mature'));
    await player.start();
    await page.getByRole('heading', { name: 'This work is for adults' }).waitFor();
    await page.goBack();
    await page.locator('#start').waitFor();
    await player.start();
    await page.locator('[data-answer=yes]').click();
    await player.result();
    await page.goBack();
    await page.goBack();
    await page.locator('#start').waitFor();
    await context.close();
  });

  test('has a way out for whoever only has a keyboard', async () => {
    const [player, context] = await person();
    const { page } = player;
    const paused = page.getByRole('heading', { name: 'Paused' });
    const see = (hidden) =>
      page.evaluate((hidden) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
        document.dispatchEvent(new Event('visibilitychange'));
        return document.activeElement.textContent;
      }, hidden);
    await player.choose(file('silent'));
    assert.match(await page.locator('#way-out').innerText(), /Shift\+Tab/);
    await player.start();
    await player.result();
    await page.locator('.loading').waitFor({ state: 'hidden' });
    // It comes back from another tab.
    await see(true);
    await paused.waitFor();
    assert.equal(await see(false), 'Go on');
    await page.keyboard.press('Enter');
    await paused.waitFor({ state: 'hidden' });
    if (await page.getByRole('button', { name: 'Full screen' }).count()) {
      await page.getByRole('button', { name: 'Full screen' }).click();
      await page.waitForFunction(() => document.fullscreenElement);
      await page.evaluate(() => document.exitFullscreen());
      await paused.waitFor();
    }
    // Nothing stops this one.
    await player.close();
    await player.choose(file('background-sound'));
    await player.start();
    await player.work.locator('h1').waitFor();
    await page.locator('.loading').waitFor({ state: 'hidden' });
    await see(true);
    assert.equal(await see(false), 'Pause');
    assert.equal(await paused.count(), 0);
    await context.close();
  });

  test('keeps the keyboard in a pause, also when the work takes it again and again', async () => {
    const [player, context] = await person();
    const { page } = player;
    const taking = (when) =>
      workOf(
        {},
        `<button>Mine</button><p></p><script>
          const mine = document.querySelector('button');
          let keys = 0;
          addEventListener('keydown', (event) => {
            event.preventDefault();
            // Of Shift+Tab, one can come here and the other not.
            if (event.key !== 'Shift') document.querySelector('p').textContent = ++keys + ' keys';
          });
          const take = () => { window.focus(); mine.blur(); mine.focus(); };
          ${when}
        </script>`
      );
    const paused = page.getByRole('heading', { name: 'Paused' });
    const focused = () => page.evaluate(() => document.activeElement.textContent);
    const start = async (work) => {
      await player.choose(work);
      await player.start();
      // A browser lets a work do this once a person has used it.
      await player.work.locator('button').click();
      await page.keyboard.press('a');
      await player.work.getByText('1 keys').waitFor();
      await page.getByRole('button', { name: 'Pause' }).click();
      await paused.waitFor();
    };

    await start(await taking('setInterval(take, 200)'));
    // A key that comes in the very moment in which the work has the focus is lost. A person presses it again.
    let lost = 0;
    for (const [key, there] of [
      ['Tab', 'Close'],
      ['Shift+Tab', 'Go on'],
    ]) {
      for (;;) {
        await page.keyboard.press(key);
        // Three times in this while, the work takes the focus and the player takes it back.
        await page.waitForTimeout(700);
        const here = await page.waitForFunction(
          () => document.activeElement.localName === 'button' && document.activeElement.textContent
        );
        if ((await here.jsonValue()) === there) break;
        assert.ok(++lost < 4, `${key} doesn’t lead to ${there}`);
      }
    }
    await page.waitForFunction(() => {
      if (document.activeElement.textContent !== 'Go on') return false;
      document.activeElement.click();
      return true;
    });
    await paused.waitFor({ state: 'hidden' });
    const keys = Number.parseInt(await player.work.locator('p').innerText(), 10);
    assert.ok(keys <= 1 + lost, `The work got ${keys} keys`);
    assert.ok(await player.work.locator('p').isVisible());
    await player.close();

    // In the very moment that the player takes it.
    await start(await taking(`addEventListener('blur', take)`));
    await page.waitForTimeout(700);
    assert.equal(await focused(), 'Go on');
    await player.close();
    // As fast as the player. Firefox gives it no focus at all then.
    await start(await taking(`addEventListener('blur', () => setTimeout(take))`));
    if (BROWSER === 'firefox') {
      await page.waitForTimeout(700);
      assert.equal(await focused(), 'Go on');
    } else {
      const alert = page.getByRole('alert');
      if (isDesktop) {
        await alert.getByText(/press (Alt\+←|⌘\[)\.$/).waitFor();
        const isMac = process.platform === 'darwin';
        assert.equal(await context.press('a'), false);
        await context.press(isMac ? '[' : 'ArrowLeft', { [isMac ? 'meta' : 'alt']: true });
      } else {
        await alert.getByText('go to another tab and come back').waitFor();
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      }
      await page.locator('#start').waitFor();
      await page.getByText('The work was closed because').waitFor();
    }
    await context.close();
  });

  test('lets a work draw while it loads', async () => {
    const [player, context] = await person();
    // Chrome gives a frame that nobody can see one picture in a second, and some works need many until they are ready.
    await player.choose(
      await workOf(
        {},
        `<p></p><script type="module">
          import { connect } from './ayrport.js';
          const player = await connect();
          const start = performance.now();
          player.loading(0);
          for (let n = 0; n < 20; n++) {
            document.querySelector('p').textContent = n;
            await new Promise(requestAnimationFrame);
          }
          document.querySelector('p').textContent = Math.round(performance.now() - start) + ' ms';
          player.ready();
        </script>`
      )
    );
    await player.start();
    const took = parseInt(await player.work.getByText(' ms').innerText({ timeout: 60_000 }));
    assert.ok(took < 5000, `${took} ms for 20 pictures`);
    await context.close();
  });

  test('lets a work draw while it closes', async () => {
    const [player, context] = await person();
    const { page } = player;
    await player.choose(
      await workOf(
        { uses: ['saves'] },
        `<p></p><b></b><script type="module">
          import { connect } from './ayrport.js';
          const player = await connect();
          const before = await player.saves.load('main').catch(() => null);
          document.querySelector('b').textContent = 'before: ' + JSON.stringify(before?.data ?? null);
          let n = 0;
          const draw = () => { document.querySelector('p').textContent = ++n; requestAnimationFrame(draw); };
          draw();
          player.on('closing', async () => {
            const from = performance.now();
            for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
            await player.saves.save('main', { took: performance.now() - from });
          });
          player.ready();
        </script>`
      )
    );
    await player.start();
    await player.work.getByText('before: null').waitFor();
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.waitForTimeout(1000);
    await page.locator('.over').getByRole('button', { name: 'Close' }).click();
    await page.locator('#start').click();
    await player.work.getByText('before: ').waitFor();
    assert.match(await player.work.locator('b').innerText(), /took/);
    await context.close();
  });

  test('says what is so after a work was closed early or removed', async () => {
    const [player, context] = await person();
    const { page } = player;
    await player.choose(file('progress-1'));
    await player.start();
    await page.getByRole('button', { name: 'Close' }).first().click();
    await page.locator('.bar').waitFor({ state: 'detached' });
    await page.locator('#file, #start').first().waitFor({ state: 'attached' });
    // Whether it had started by then is a matter of luck. There was room for it in any case.
    assert.doesNotMatch(await page.locator('main').innerText(), /had no room/);
    await player.choose(file('progress-1'));
    await player.start();
    assert.equal((await player.result()).result, 'won');
    await player.close();
    const openCard = async () => {
      await page.locator('.card').first().click();
      await page.locator('#start').waitFor();
    };
    await openCard();
    const address = page.url();
    for (const [choice, more] of [
      ['Remove the file, keep progress', /Your progress is still here/],
      ['Remove both', null],
    ]) {
      await player.choose(file('progress-1'));
      if (more === null) {
        await player.start();
        await player.result();
        await player.close();
        await openCard();
      }
      await page.getByRole('button', { name: 'Remove from this device' }).click();
      const dialog = page.getByRole('dialog');
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel');
      await dialog.getByRole('button', { name: choice }).click();
      await page.getByRole('alert').waitFor();
      await page.goto('about:blank');
      await page.goto(address);
      const said = await page.getByRole('alert').innerText();
      if (more) assert.match(said, more);
      else assert.doesNotMatch(said, /progress/);
    }
    await context.close();
  });

  test('asks before a file gets the progress of another one, and says what came of it', async () => {
    const [player, context] = await person();
    const { page } = player;
    await player.choose(file('progress-1'));
    await player.start();
    await player.result();
    await player.close();
    await player.choose(file('progress-old'));
    const take = page.getByRole('button', { name: 'Take it over' });
    await take.click();
    await page.locator('[data-asks=progress]').waitFor();
    await page.locator('[data-newer]').waitFor();
    // Nothing starts after it, so there is nothing to start fresh.
    assert.deepEqual(await page.locator('.question .row button').allInnerTexts(), [
      'Go on with a copy',
    ]);
    assert.match(
      await page.evaluate(() => {
        const yes = document.querySelector('[data-answer=yes]');
        return document.getElementById(yes.getAttribute('aria-describedby')).innerText;
      }),
      /Mara Example[^]*1\.0\.0[^]*Nobody has checked/
    );
    await page.getByRole('button', { name: 'Back' }).click();
    await take.click();
    await page.locator('[data-answer=yes]').click();
    // With a role of its own, a screen reader said that role and not the words.
    const said = () =>
      page.evaluate(() => {
        const { role, innerText } = document.activeElement;
        return role ?? innerText;
      });
    await page.getByText(/^This version has a copy/).waitFor();
    assert.match(await said(), /has a copy/);
    // Now it would replace something.
    await take.click();
    await page.getByText('gone then').waitFor();
    await page.goBack();
    await page.getByRole('button', { name: 'Delete it' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete progress' }).click();
    await page.getByText('The progress is deleted.').waitFor();
    assert.match(await said(), /is deleted/);
    await context.close();
  });

  test('goes on with the whole work after a preview', async () => {
    const [player, context] = await person();
    const { page } = player;
    await player.choose(file('previews'));
    await player.start({ preview: 'part' });
    await page.getByRole('button', { name: /the whole work$/ }).click({ timeout: 60_000 });
    await page.locator('.stage iframe[src$="/index.html#ending"]').waitFor();
    await context.close();
  });

  test('starts a preview again that has ended', async () => {
    const work = await workOf(
      {
        previews: [
          {
            id: 'press',
            mode: 'challenge',
            title: 'One press',
            objective: 'Press the right one.',
            seconds: 20,
            entry: 'index.html?preview=press',
          },
        ],
      },
      `<button>won</button><button>lost</button>
<script type="module">
import { connect } from './ayrport.js';
const player = await connect();
for (const button of document.querySelectorAll('button')) button.onclick = () => player.finished(button.textContent);
document.body.append('ready');
</script>`
    );
    const [player, context] = await person();
    const { page } = player;
    await player.choose(work);
    await player.start({ preview: 'press' });
    for (const [end, heading, again] of [
      ['lost', 'Not this time', 'Try again'],
      ['won', 'You made it', 'Start the preview again'],
      ['lost', 'Not this time', null],
    ]) {
      await player.work.getByText('ready').waitFor();
      await player.work.getByRole('button', { name: end }).click();
      await page.getByRole('heading', { name: heading }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Go on with the preview' }).count(), 0);
      if (!again) break;
      // Every work gets a new page.
      const fresh = page.waitForEvent('load');
      await page.getByRole('button', { name: again }).click();
      await fresh;
    }
    assert.ok(await page.getByText('Press the right one.').isVisible());
    await page.getByRole('button', { name: /the whole work$/ }).click();
    await page.locator('.stage iframe[src$="/index.html"]').waitFor();
    await context.close();
  });

  // In the app, no address can stay without an answer.
  test('says soon when nothing answers where works run', inBrowsers, async () => {
    const [player, context] = await person();
    const { page } = player;
    await context.route(/\/\/s\d+\./, (route) => route.abort());
    await player.choose(file('silent'));
    const start = Date.now();
    await player.start();
    await page.getByText('The addresses where works run don’t answer').waitFor({ timeout: 45_000 });
    assert.ok(Date.now() - start < 40_000);
    await page.getByRole('button', { name: 'Close' }).last().click();
    await page.getByText('keeps a file only when its work has started').waitFor();
    await context.close();
  });

  test(
    'keeps what a work leaves, also when a slow server takes away late what was there before',
    inBrowsers,
    async (t) => {
      if (process.env.PLAYER) return t.skip('its server is somewhere else');
      const own = await Browser.open();
      t.after(() => own.close());
      const { port } = new URL(own.server.address);
      const { emit } = Server.prototype;
      let answered;
      const answer = new Promise((done) => (answered = done));
      t.mock.method(Server.prototype, 'emit', function (event, ...about) {
        const go = () => emit.call(this, event, ...about);
        const [{ url }, response] = event === 'request' ? about : [{}];
        if (this.address()?.port !== Number(port) || !url?.startsWith('/__ayr/wipe-')) return go();
        response.once('close', answered);
        return setTimeout(go, 5000);
      });
      const player = await own.page(await own.person());
      await player.choose(file('silent'));
      await player.start();
      await player.page.locator('.loading').waitFor({ state: 'hidden' });
      const inside = player.work.locator('body');
      await inside.evaluate(() => localStorage.setItem('mine', 'yes'));
      await answer;
      await player.page.waitForTimeout(500);
      assert.equal(await inside.evaluate(() => localStorage.getItem('mine')), 'yes');
      const answers = await inside.evaluate(async () => (await fetch('/player.js')).status);
      assert.equal(answers, 200, 'the worker is gone');
    }
  );

  test('saves progress as a file, and brings it to another browser', async () => {
    const [player, context] = await person();
    await player.choose(file('progress-1'));
    await player.start();
    assert.equal((await player.result()).details.found, null);
    await player.close();
    await player.page
      .getByRole('link', { name: /progress/i })
      .first()
      .click();
    const saved = await player.saved(() =>
      player.page.getByRole('button', { name: 'Save it as a file' }).click()
    );
    const text = await readFile(saved.path);
    await context.close();

    const [other, there] = await person();
    const progress = {
      name: saved.name,
      mimeType: 'application/json',
      buffer: text,
    };
    await other.page.locator('#file').waitFor({ state: 'attached' });
    await other.page.setInputFiles('#file', progress);
    await other.page.getByRole('button', { name: 'Bring it in' }).click();
    await other.page.getByRole('alert').waitFor();
    await other.choose(file('progress-1'));
    await other.start();
    assert.equal((await other.result()).details.found, '1.0.0 by Mara Example');
    await other.close();
    // It is older now than what is here.
    const kept = other.page.locator('.card .small').first();
    await other.page.setInputFiles('#file', progress);
    const dialog = other.page.getByRole('dialog');
    await dialog.locator('[data-older]').waitFor();
    assert.equal(await other.page.evaluate(() => document.activeElement.textContent), 'Cancel');
    await dialog.getByRole('button', { name: 'Replace it with the older one' }).click();
    await other.page.getByRole('alert').waitFor();
    assert.match(await kept.innerText(), /progress of/);
    // Bringing it in doesn't make it newer, so now both are the same.
    await other.page.setInputFiles('#file', progress);
    await dialog.waitFor();
    assert.equal(await dialog.locator('[data-older]').count(), 0);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    // A file that somebody else changed
    await other.close();
    await other.page.setInputFiles('#file', {
      ...progress,
      buffer: Buffer.from(String(text).replace(/"savedAt": *"[^"]*"/, '"savedAt": 7')),
    });
    await other.page.getByRole('alert').filter({ hasText: 'isn’t right' }).waitFor();
    await there.close();
  });

  test('goes from the page into the work and back with the keyboard', async () => {
    const [player, context] = await person();
    const { page } = player;
    await player.choose(example('night-garden'));
    const focused = () =>
      page.evaluate(() => document.activeElement?.id || document.activeElement?.localName);
    for (let n = 0; n < 9 && (await focused()) !== 'start'; n++) await page.keyboard.press('Tab');
    assert.equal(await focused(), 'start');
    await page.keyboard.press('Enter');
    await player.work.getByRole('button', { name: 'Begin' }).waitFor();
    await page.waitForFunction(() => document.activeElement?.localName === 'iframe');
    // The work may have put it on something of its own already.
    for (let n = 0; n < 4 && (await focused()) === 'iframe'; n++)
      await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Full screen');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Paused' }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Go on');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.localName === 'iframe');
    await context.close();
  });

  for (const width of [320, 1000])
    test(`meets the rules for access at ${width} px`, async () => {
      const [player, context] = await person({
        viewport: { width, height: 640 },
        reducedMotion: 'reduce',
      });
      const { page } = player;
      await page.locator('.card').first().waitFor();
      // One more on a computer that gets the app with a warning. WebKit says that it is on a Mac.
      for (const one of await page.locator('summary').all()) await one.click();
      await look(player, 'the first page');
      for (const [name, asks] of [
        ['progress-1'],
        ['progress-2', 'progress'],
        ['mature', 'mature'],
        ['requires-addition'],
        ['previews'],
        ['german'],
      ]) {
        await player.choose(file(name));
        await look(player, `the page of ${name}`);
        if (!asks) {
          if (name !== 'progress-1') continue;
          await player.start();
          await player.result();
          continue;
        }
        await player.start();
        await page.locator(`[data-asks=${asks}]`).waitFor();
        await look(player, `the question about ${asks}`);
        await page.locator('[data-answer=yes]').click();
        await player.result();
        await look(player, 'a work that plays');
        await page.getByRole('button', { name: 'Pause' }).click();
        await look(player, 'a work that waits');
      }
      await player.close();
      await page.locator('.card').first().waitFor();
      await look(player, 'the first page with works');
      await page.locator('.card').first().click();
      await page.getByRole('button', { name: 'Save as a web page' }).click();
      await look(player, 'a dialog');
      await context.close();
    });

  // The storage of an address can be looked into only in browsers.
  test('leaves nothing of a work that is removed', inBrowsers, async () => {
    const work = await workOf(
      {
        uses: ['saves'],
        previews: [
          {
            id: 'part',
            mode: 'excerpt',
            title: 'A part',
            seconds: 20,
            entry: 'index.html?preview=part',
          },
        ],
      },
      `<script type="module">
import { connect } from './ayrport.js';
const before = localStorage.getItem('diary');
localStorage.setItem('diary', 'what a person wrote');
await new Promise((done) => (indexedDB.open('diary').onsuccess = done));
const player = await connect();
if (!location.search) await player.saves.save('main', { page: 1 }).catch(() => {});
document.body.append('before: ' + before);
</script>`
    );
    const [player, context] = await person();
    const { page } = player;
    const left = async () => {
      const { origins } = await context.storageState({ indexedDB: true });
      return origins
        .filter(({ origin }) => /\/\/s\d+\./.test(origin))
        .filter((one) => one.localStorage.length || one.indexedDB?.length);
    };
    const play = async (before, way) => {
      await player.start(way);
      await player.work.getByText(`before: ${before}`).waitFor();
      await page.getByRole('button', { name: 'Close' }).first().click();
      await page.locator('#start').waitFor();
    };
    const press = async (name, answer) => {
      await page.getByRole('button', { name }).click();
      await page.getByRole('dialog').getByRole('button', { name: answer }).click();
    };

    await player.choose(work);
    await play(null);
    assert.equal((await left()).length, 1);
    await play('what a person wrote');
    await press('Delete it', 'Delete progress');
    await page.getByText(/^The progress is deleted\.$/).waitFor();
    assert.deepEqual([await left(), await slots(player)], [[], []], 'without its progress');

    await play(null);
    await press('Remove from this device', 'Remove both');
    await page.getByText(/^The work is removed\.$/).waitFor();
    assert.deepEqual([await left(), await slots(player)], [[], []], 'removed');

    // Nothing stays of a preview, also when nobody removes it.
    await player.choose(work);
    await play(null, { preview: 'part' });
    const start = Date.now();
    while ((await slots(player)).length && Date.now() - start < 20_000)
      await page.waitForTimeout(200);
    assert.deepEqual([await left(), await slots(player)], [[], []], 'after a preview');

    // Another window has it.
    await player.start();
    await player.work.getByText('before: null').waitFor();
    const other = await browser.page(context);
    await other.page.locator('.card').first().click();
    await other.page.getByRole('button', { name: 'Remove from this device' }).click();
    await other.page.getByRole('dialog').getByRole('button', { name: 'Remove both' }).click();
    await other.page.getByText(/^The work is removed\. A part/).waitFor();
    assert.deepEqual(
      (await slots(player)).map(({ key, usedAt }) => [key, usedAt]),
      [['gone', '']]
    );
    await player.close();
    await page.waitForFunction(() => document.querySelector('.more'));
    const again = Date.now();
    while ((await slots(player)).length && Date.now() - again < 20_000)
      await page.waitForTimeout(200);
    assert.deepEqual([await left(), await slots(player)], [[], []], 'later');
    await other.page.close();

    await player.choose(work);
    await play(null);
    await player.choose(file('progress-1'));
    await player.start();
    await player.result();
    await player.close();
    assert.equal((await page.locator('.card strong').count()) > 2, true);
    await page.getByText('About this player').click();
    await look(player, 'about the player');
    await press('Remove everything from this device', 'Remove everything');
    await page.getByText(/^Everything is removed\.$/).waitFor();
    assert.deepEqual([await left(), await slots(player)], [[], []], 'everything');
    assert.equal(await page.getByRole('heading', { name: 'On this device' }).count(), 0);
    assert.equal(await page.getByRole('heading', { name: 'Progress of works' }).count(), 0);
    assert.deepEqual(
      await page.evaluate(async () => [
        localStorage.length,
        (await caches.keys()).filter((name) => name.startsWith('work-')),
      ]),
      [0, []]
    );
    await context.close();
  });

  test('names the Privacy Policy and the terms of whoever hosts it', inBrowsers, async () => {
    const [player, context] = await person({ serviceWorkers: 'block' });
    const { page } = player;
    const links = () => page.locator('.more a').evaluateAll((all) => all.map(({ href }) => href));
    const licenses = new URL('/licenses.txt', page.url()).href;
    const [body, headers] = await page.evaluate(async () => {
      const response = await fetch('/');
      return [await response.text(), Object.fromEntries(response.headers)];
    });
    // A player on a server can have its own.
    const bare = body.replace(/<link rel="(privacy-policy|terms-of-service)"[^>]*>/g, '');
    const given = [
      ['privacy-policy', 'https://player.example/privacy'],
      ['terms-of-service', 'https://player.example/terms'],
    ];
    for (const own of [[], given]) {
      const all = own.map(([rel, href]) => `<link rel="${rel}" href="${href}" />`);
      await page.route(page.url(), (route) =>
        route.fulfill({ headers, body: bare.replace('</head>', `${all.join('')}</head>`) })
      );
      await page.reload();
      await page.locator('.more').waitFor();
      assert.deepEqual(await links(), [...own.map(([, href]) => href), licenses]);
    }
    assert.equal(await page.evaluate(async (from) => (await fetch(from)).status, licenses), 200);
    await context.close();
  });

  test('says whose a work is and what it is made from, also in a saved page', async () => {
    const [player, context] = await person();
    const { page } = player;
    await player.choose(
      await workOf(
        {
          copyright: '© 2026 Mara Example',
          license: { name: 'House rules', file: 'rules.txt' },
          basedOn: [
            {
              title: 'The older one',
              creators: [{ name: 'Ed "Q" Example' }],
              license: { spdx: 'MIT OR CC-BY-4.0' },
              homepage: 'https://example.com/older',
            },
          ],
        },
        '<p>Here it is.</p>',
        { 'rules.txt': 'Be kind.\n<b>Always.</b>' }
      )
    );
    await page.getByRole('button', { name: 'Read it' }).click();
    const text = page.getByRole('dialog').getByText('Be kind.');
    assert.equal(await text.innerText(), 'Be kind.\n<b>Always.</b>');
    await look(player, 'the text of a license');
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    const addresses = await page.locator('dd a').evaluateAll((all) => all.map(({ href }) => href));
    assert.deepEqual(addresses, [
      'https://spdx.org/licenses/MIT.html',
      'https://spdx.org/licenses/CC-BY-4.0.html',
      'https://example.com/older',
    ]);
    await page.getByRole('button', { name: 'Save as a web page' }).click();
    const { path } = await player.saved(() =>
      page.getByRole('button', { name: 'Save the page' }).click()
    );
    const saved = await readFile(path, 'utf8');
    for (const part of [
      '<meta name="copyright" content="© 2026 Mara Example">',
      '<meta name="license" content="House rules">',
      '<meta name="based-on" content="The older one by Ed &#34;Q&#34; Example; MIT OR CC-BY-4.0; https://example.com/older">',
      'Licensed under the Apache License, Version 2.0',
    ])
      assert.ok(saved.includes(part), part);
    await context.close();
  });

  test('says which files an AI model made, and whose single files are', async () => {
    const [player, context] = await person();
    const { page } = player;
    const made = (path, digitalSourceType, more) => ({ path, digitalSourceType, ...more });
    const picture = await readFile(example('the-last-lamp').replace(/ayr$/, 'webp'));
    const cc = { creators: [{ name: 'Ed Example' }], license: { spdx: 'CC-BY-4.0' } };
    await player.choose(
      await workOf(
        {
          files: [
            made('cover.webp', 'trainedAlgorithmicMedia'),
            made('a.webp', 'trainedAlgorithmicMedia'),
            made('index.html', 'compositeSynthetic'),
            made('ayrport.js', 'compositeWithTrainedAlgorithmicMedia'),
            made('index.pck', 'compositeSynthetic'),
            made('story.json', 'trainedAlgorithmicMedia'),
            made('b.webp', 'digitalCreation', { ...cc, origin: 'https://example.com/b' }),
            made('c.webp', undefined, cc),
            made('d.txt', undefined, { copyright: '© 2026 Kim Example' }),
            made('e.woff2', undefined, { copyright: '© 2026 Kim Example' }),
          ],
        },
        '<p>Here it is.</p>',
        {
          'a.webp': picture,
          'b.webp': picture,
          'c.webp': picture,
          'd.txt': 'Hello',
          'index.pck': 'GDPC',
          'story.json': '{}',
          'e.woff2': 'wOF2',
        }
      )
    );
    await page.locator('#start').waitFor();
    const said = () =>
      page
        .locator('dl > div')
        .evaluateAll((all) =>
          Object.fromEntries(
            all.map((row) => [
              row.querySelector('dt').textContent,
              row.querySelector('dd').innerText.replace(/\s+/g, ' ').trim(),
            ])
          )
        );
    const closed = await said();
    assert.equal(closed['Made with AI'], '2 pictures, 1 text Show the files');
    assert.equal(closed['Partly made with AI'], 'The game itself, 1 page, the code Show the files');
    for (const one of await page.locator('dl summary').all()) await one.click();
    const open = await said();
    assert.equal(
      open['Made with AI'],
      '2 pictures, 1 text Show the files cover.webp a.webp story.json'
    );
    assert.equal(
      open['Single files'],
      '2 pictures by Ed Example License: CC-BY-4.0 Show the files b.webp, from https://example.com/b c.webp ' +
        '1 text, 1 typeface © 2026 Kim Example Show the files d.txt e.woff2'
    );
    await look(player, 'what an AI model made');
    await context.close();
  });

  test('says the language of every text of a work', async () => {
    const [player, context] = await person();
    const { page } = player;
    // Every text of the maker has "Wort" in it, and a number.
    let count = 0;
    const word = () => `Wort ${++count}.`;
    const work = await workOf(
      {
        title: word(),
        description: word(),
        language: 'de',
        creators: [{ name: 'Mara Example', role: word() }],
        cover: { file: 'cover.webp', alt: word() },
        copyright: word(),
        license: { name: word(), file: 'rules.txt' },
        changes: word(),
        content: { audience: 'mature', notes: [word()] },
        accessibility: {
          features: ['none'],
          hazards: ['none'],
          controls: ['none'],
          summary: word(),
        },
        display: { howTo: word() },
        chapters: [{ id: 'one', title: word(), entry: 'index.html?chapter=one' }],
        previews: [
          {
            id: 'press',
            mode: 'challenge',
            title: word(),
            objective: word(),
            seconds: 20,
            entry: 'index.html?preview=press',
          },
        ],
        basedOn: [{ title: 'The older one', creators: [{ name: 'Ed Example', role: word() }] }],
        uses: ['achievements', 'scores'],
        achievements: [{ id: 'lamp', title: word(), description: word(), hidden: false }],
        boards: [{ id: 'time', title: word(), order: 'lowest', format: 'number' }],
      },
      `<button>lost</button>
<script type="module">
import { connect } from './ayrport.js';
const player = await connect();
document.querySelector('button').onclick = () => player.finished('lost');
if (!location.search) {
  await player.scores.submit('time', 5);
  await player.achievements.unlock('lamp');
}
document.body.append('ready');
</script>`,
      { 'rules.txt': 'Be kind.' }
    );
    const seen = new Set();
    const listen = async () => {
      const all = await page.evaluate(() => {
        for (const one of document.querySelectorAll('details')) one.open = true;
        const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const found = [];
        while (texts.nextNode())
          found.push([texts.currentNode.data, texts.currentNode.parentElement]);
        for (const image of document.images) found.push([image.alt, image]);
        return found
          .filter(([text]) => text.includes('Wort'))
          .map(([text, element]) => [text, element.closest('[lang]').lang]);
      });
      for (const [text, language] of all) {
        assert.equal(language, 'de', text);
        for (const [found] of text.matchAll(/Wort \d+\./g)) seen.add(found);
      }
    };
    await player.choose(work);
    await page.locator('#start').waitFor();
    await listen();
    await page.locator('#start').click();
    await page.getByRole('heading', { name: 'This work is for adults' }).waitFor();
    await listen();
    await page.getByRole('button', { name: 'I am an adult, start it' }).click();
    await page.getByText('Unlocked:').waitFor();
    await listen();
    await player.work.getByText('ready').waitFor();
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('heading', { name: 'Your best' }).waitFor();
    await listen();
    await page.locator('.over').getByRole('button', { name: 'Close' }).click();
    await page.locator('#start').waitFor();
    await player.start({ preview: 'press' });
    await page.getByRole('button', { name: 'I am an adult, start it' }).click();
    await player.work.getByRole('button', { name: 'lost' }).click();
    await page.getByRole('heading', { name: 'Not this time' }).waitFor();
    await listen();
    assert.equal(seen.size, count);
    await context.close();
  });

  test('saves a work as a web page that plays without a player', async () => {
    const [player, context] = await person();
    const { page } = player;
    for (const [name, begin, then] of [
      ['night-garden', 'Begin', /Steps left/],
      ['the-last-lamp', null, /Marta/],
      ['nine-words', null, /rain/i],
      ['slow-train', null, /train/i],
    ]) {
      await player.choose(example(name));
      await page.getByRole('button', { name: 'Save as a web page' }).click();
      const saved = await player.saved(() =>
        page.getByRole('button', { name: 'Save the page' }).click()
      );
      const path = `${saved.path}.html`;
      await rename(saved.path, path);
      const alone = await browser.outside(context);
      const wrong = [];
      alone.on('pageerror', (error) => wrong.push(error.message));
      alone.on('console', (line) => line.type() === 'error' && wrong.push(line.text()));
      await alone.goto(pathToFileURL(path).href);
      if (begin) await alone.getByRole('button', { name: begin }).click();
      await alone.getByText(then).first().waitFor();
      const pictures = await alone.evaluate(() =>
        [...document.images]
          .filter((one) => one.complete && !one.naturalWidth)
          .map((one) => one.src)
      );
      assert.deepEqual([...wrong, ...pictures], [], name);
      await alone.close();
    }
    await context.close();
  });
});

describe(`without a network, in ${BROWSER}`, { skip }, () => {
  let browser;
  before(async () => (browser = await Browser.open()));
  after(() => browser?.close());

  test('the page opens, and a kept work and a new one play', async () => {
    const context = await browser.person();
    const player = await browser.page(context);
    const { page } = player;
    await player.choose(file('progress-1'));
    await player.start();
    assert.equal((await player.result()).result, 'won');
    await player.close();
    // The page of the player and the addresses for works are ready some seconds after the first visit.
    await page.waitForFunction(
      async () => {
        const request = indexedDB.open('ayrport-player', 1);
        await new Promise((done) => (request.onsuccess = done));
        const all = request.result.transaction('slots').objectStore('slots').getAll();
        await new Promise((done) => (all.onsuccess = done));
        request.result.close();
        const names = await caches.keys();
        return all.result.length === 16 && names.some((name) => name.startsWith('page-'));
      },
      null,
      { polling: 300, timeout: 60_000 }
    );
    await browser.offline(async () => {
      await page.goto(browser.server.address);
      await page
        .getByRole('link', { name: /progress/i })
        .first()
        .click();
      await player.start();
      assert.equal((await player.result()).details.found, '1.0.0 by Mara Example');
      await player.close();
      await player.choose(file('visitor-1'));
      await player.start();
      const { result, details } = await player.result();
      assert.equal(result, 'won', JSON.stringify(details));
      await player.close();
      await player.choose(file('visitor-2'));
      await player.start();
      const after = await player.result();
      assert.equal(after.result, 'won', JSON.stringify(after.details));
    });
    await context.close();
  });
});
