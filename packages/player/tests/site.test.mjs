// The page of the player: what a person does with it besides playing. Needs a browser in CHROME. With BROWSER=firefox or webkit
// it is one of those.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import axe from 'axe-core';
import { BROWSER, Browser, skip } from './player.mjs';

const file = (name) =>
  fileURLToPath(new URL(`../../../tests/players/${name}.ayr`, import.meta.url));
const example = (name) =>
  fileURLToPath(new URL(`../dist/site/player/examples/${name}.ayr`, import.meta.url));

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

  test('says why a file doesn’t open', async () => {
    const [player, context] = await person();
    const { page } = player;
    const whole = await readFile(file('silent'));
    const made = (name, buffer) => ({ name, mimeType: '', buffer: Buffer.from(buffer) });
    for (const [what, text] of [
      [made('notes.txt', 'Only a text'), /^This isn’t an .ayr file: it is too short.$/],
      [made('photo.jpg', 'x'.repeat(99)), /^This isn’t an .ayr file: it isn’t a ZIP.$/],
      [made('half.ayr', whole.subarray(0, -100)), /file is incomplete.* Get it again/],
      [file('../files/ver-2-0-8'), /an older draft/],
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

  test('says what is so after a work was closed early or removed', async () => {
    const [player, context] = await person();
    const { page } = player;
    await player.choose(file('progress-1'));
    await player.start();
    await page.getByRole('button', { name: 'Close' }).first().click();
    await page.locator('.bar').waitFor({ state: 'detached' });
    await page.locator('#file, #start').first().waitFor({ state: 'attached' });
    assert.equal(await page.locator('.message').count(), 0);
    await player.choose(file('progress-1'));
    await player.start();
    assert.equal((await player.result()).result, 'won');
    await player.close();
    await page.locator('.card').first().click();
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
        await page.locator('.card').first().click();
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
    const said = () => page.evaluate(() => document.activeElement.innerText);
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

  test('says soon when nothing answers where works run', async () => {
    const [player, context] = await person();
    const { page } = player;
    await context.route(/\/\/s\d+\./, (route) => route.abort());
    await player.choose(file('silent'));
    const start = Date.now();
    await player.start();
    await page.getByText('The addresses where works run don’t answer').waitFor({ timeout: 45_000 });
    assert.ok(Date.now() - start < 40_000);
    await context.close();
  });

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
    const [saved] = await Promise.all([
      player.page.waitForEvent('download'),
      player.page.getByRole('button', { name: 'Save it as a file' }).click(),
    ]);
    const text = await readFile(await saved.path());
    await context.close();

    const [other, there] = await person();
    const progress = {
      name: saved.suggestedFilename(),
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
      await page.locator('summary').click();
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
      const [saved] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Save the page' }).click(),
      ]);
      const path = `${await saved.path()}.html`;
      await saved.saveAs(path);
      const alone = await context.newPage();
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
