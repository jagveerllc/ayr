// The tests for players of the test collection, in the player as a person uses it. What only a person can see is in site.test.mjs,
// as far as a program can see it. Needs a browser in CHROME. With BROWSER=firefox or webkit it is one of those.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BROWSER, Browser, isDesktop, skip } from './player.mjs';

const collection = new URL('../../../tests/', import.meta.url);
const { tests } = JSON.parse(await readFile(new URL('players.json', collection), 'utf8'));
const work = (name) => fileURLToPath(new URL(`players/${name}.ayr`, collection));

/** What a person does before some tests. */
const BEFORE = {
  events: (player) => player.page.evaluate(() => localStorage.setItem('silent', 'true')),
};
const PERSON = { events: { reducedMotion: 'reduce', colorScheme: 'dark' } };

/** Only a window that has the focus can catch the mouse, so nothing else runs beside this one. WebKit needs SHOW=1 for it. */
const ALONE = ['features'];

for (const alone of [false, true])
  describe(`the tests for players, in ${BROWSER}`, { concurrency: alone ? 1 : 4, skip }, () => {
    let browser;
    before(
      async () => (browser = await Browser.open({ log: BROWSER === 'chromium' || isDesktop }))
    );
    after(async () => {
      const reached = await browser?.close();
      assert.deepEqual(reached, [], 'a work reached another computer');
    });
    for (const one of tests)
      if (ALONE.includes(one.id) === alone) test(one.id, () => play(browser, one));
  });

async function play(browser, { id, steps }) {
  const context = await browser.person(PERSON[id]);
  let player = await browser.page(context);
  await BEFORE[id]?.(player);
  for (const step of steps) {
    const { page } = player;
    if (step.beside) player = await browser.page(context);
    if (step.open) {
      await player.choose(work(step.open));
      if (await player.page.locator('#start').count()) await player.start(step);
    } else if (step.close) await player.close();
    else if (step.asks) {
      await page.locator(`[data-asks=${step.asks}]`).waitFor();
      if (step.from) await page.getByText(`Version ${step.from}`, { exact: true }).waitFor();
      assert.equal(await page.locator('[data-newer]').count(), step.newer ? 1 : 0);
      await page.locator(`[data-answer=${step.say}]`).click();
    } else if (step.refuses) {
      const text = await page.locator('[role=alert]').innerText();
      assert.ok(!(await page.locator('#start').count()), text);
      for (const name of step.refuses) if (name.includes(':')) assert.ok(text.includes(name));
    } else if (step.result) {
      const { result, details, text } = await player.result();
      if (step.or === 'damaged' && /damaged/.test(text)) continue;
      assert.equal(result, step.result, text ?? JSON.stringify(details));
      for (const [name, value] of Object.entries(step.details ?? {}))
        assert.deepEqual(details[name], value, name);
    } else if (step.click) {
      const button = player.work.getByRole('button', { name: step.click });
      if (
        await button.waitFor({ timeout: 5000 }).then(
          () => true,
          () => false
        )
      )
        await button.click();
    } else if (step.alone) {
      const [address] = page
        .frames()
        .filter(
          (frame) =>
            frame.parentFrame() === page.mainFrame() &&
            /\/\/s\d+\./.test(frame.url()) &&
            !frame.url().includes('__ayr')
        );
      const other = await context.newPage();
      // The browser shows its own page about an answer that has nothing in it.
      const answer = await other.goto(new URL(step.alone, address.url()).href).catch(() => null);
      assert.equal(answer?.status() ?? 404, 404);
      assert.equal(await other.locator('h2, ol').count(), 0);
      await other.close();
    } else if (step.reaches) await page.waitForTimeout(step.after * 1000);
    else if (step.frame)
      for (const [name, value] of Object.entries(step.frame))
        assert.equal(await page.locator('.stage iframe').getAttribute(name), value);
  }
  assert.deepEqual(player.errors, []);
  await context.close();
}
