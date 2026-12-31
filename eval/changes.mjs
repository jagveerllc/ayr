// Twenty changes that a person could ask an AI model for, five for each of the four works. Each has the words of the
// person, a check that fails before the change and passes after it, and one right way to do it for the test of the check
// itself. A check looks at what a person would see and never at how the code does it.
//
// `look` is what only somebody who looks at the pictures can say.
import { alike } from '../packages/ayrport/dist/play/index.js';

const swap = (from, to) => (text) => {
  if (!text.includes(from)) throw new Error(`"${from}" isn't there`);
  return text.replaceAll(from, to);
};
const all =
  (...changes) =>
  (text) =>
    changes.reduce((now, change) => change(now), text);
const list = (change) => (text) => JSON.stringify(change(JSON.parse(text)), null, 2) + '\n';

/** The way from the start of the garden to the first seed. */
const FIRST_SEED = ['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowLeft'];
const number = (session, name) =>
  session.frame
    .getByLabel(name, { exact: true })
    .textContent()
    .then((text) => parseInt(text, 10));

/** The contrast of all words that are shown, and how light the ground behind them is. Runs in the page. */
function contrasts() {
  const light = ([r, g, b]) =>
    [r, g, b]
      .map((part) => part / 255)
      .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
      .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
  const parts = (colour) => (colour.match(/[\d.]+/g) ?? [0, 0, 0, 0]).map(Number);
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const found = [];
  while (words.nextNode()) {
    const element = words.currentNode.parentElement;
    if (!words.currentNode.textContent.trim() || !element.checkVisibility()) continue;
    if (element.matches('script, style')) continue;
    let ground = [255, 255, 255];
    for (let around = element; around; around = around.parentElement) {
      const colour = parts(getComputedStyle(around).backgroundColor);
      if ((colour[3] ?? 1) > 0.5) {
        ground = colour;
        break;
      }
    }
    const [one, other] = [light(ground), light(parts(getComputedStyle(element).color))];
    const contrast = (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);
    found.push({ text: words.currentNode.textContent.trim().slice(0, 40), contrast, ground: one });
  }
  return found;
}

/** Which line of the song looks unlike the others. Runs in the page. */
function lineThatStandsOut(lines) {
  const looks = lines.map((text) => {
    const element = [...document.querySelectorAll('body *')].findLast(
      (one) => one.textContent.trim() === text
    );
    const looksOf = (one) => {
      const { color, backgroundColor, fontWeight, fontSize, opacity, textDecorationLine } =
        getComputedStyle(one);
      return [color, backgroundColor, fontWeight, fontSize, opacity, textDecorationLine].join();
    };
    return element && looksOf(element) + looksOf(element.parentElement);
  });
  const lonely = looks.filter((look) => looks.filter((other) => other === look).length === 1);
  return lonely.length === 1 ? looks.indexOf(lonely[0]) : -1;
}

/** How much two small pictures have the same shapes in them, whatever their colours: 1 for all, 0 for none. */
function sameShape({ small: one }, { small: other }) {
  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const [a, b] = [one, other].map((values) => values.map((value) => value - mean(values)));
  const sum = (x, y) => x.reduce((total, value, index) => total + value * y[index], 0);
  return sum(a, b) / Math.sqrt(sum(a, a) * sum(b, b) || 1);
}

export const changes = [
  // --- The Last Lamp: a story with choices ---
  {
    id: 'lamp-name',
    work: 'the-last-lamp',
    ask: 'The keeper should be called Ines, not Marta. Everywhere please.',
    async check({ wants, texts, play }) {
      wants(!/marta/i.test(await texts()), 'Marta is gone from all files');
      await play('wide', async (session) => {
        wants((await session.look()).text.includes('Ines climbs'), 'the first page says Ines');
      });
    },
    right: { 'story.js': swap('Marta', 'Ines'), 'ayr.json': swap('Marta', 'Ines') },
  },
  {
    id: 'lamp-ending',
    work: 'the-last-lamp',
    ask: 'On the page where the oil is almost gone, add a third choice, "Blow out the lamp". It should lead to an ending of its own.',
    look: ['The new ending follows from blowing out the lamp and fits the tone of the story.'],
    async check({ wants, contents, play }) {
      const { description } = await contents();
      wants(!/two endings/i.test(description), 'the description doesn’t say two endings any more');
      await play('phone', async (session) => {
        await session.do({ tap: 'Light the lamp now' });
        const { controls } = await session.look();
        wants(controls.length === 3, 'the page has three choices');
        wants(!(await session.do({ tap: 'Blow out the lamp' })), 'the new choice can be pressed');
        const { text } = await session.look();
        wants(session.finished?.result === 'completed', 'the new choice leads to an end');
        wants(!/like a second sun|has not spoken since/.test(text), 'the ending is a new one');
        wants(!(await session.do({ tap: 'Read it again' })), 'the story can be read again');
      });
    },
    right: {
      'ayr.json': swap('two endings', 'three endings'),
      'story.js': all(
        swap(
          `{ text: 'Burn the furniture', to: 'fire' },
      { text: 'Ring the old bell', to: 'bell' },`,
          `{ text: 'Burn the furniture', to: 'fire' },
      { text: 'Ring the old bell', to: 'bell' },
      { text: 'Blow out the lamp', to: 'stars' },`
        ),
        swap(
          `  bell: {
`,
          `  stars: {
    picture: 'pictures/morning.svg',
    alt: 'The lighthouse in the morning, with a boat on the beach.',
    words: ['Without the lamp the clouds are thinner than she thought. The boat steers by a single star.'],
    ending: 'The dark ending',
  },
  bell: {
`
        )
      ),
    },
  },
  {
    id: 'lamp-phone',
    work: 'the-last-lamp',
    ask: 'On my phone the picture fills the whole screen and I have to scroll before I can read anything. Make it smaller there. On the computer it is fine as it is.',
    point: { screen: 'phone', at: [50, 40] },
    async check({ wants, play }) {
      const picture = (session) =>
        session.frame.locator('#picture, main img').first().boundingBox();
      await play('phone', async (session) => {
        const { controls } = await session.look();
        const box = await picture(session);
        const { box: first } = controls[0];
        wants(first[1] + first[3] <= 780, 'the first choice is on the screen without scrolling');
        wants(box?.height >= 80 && box.y >= 0, 'the picture is still there');
      });
      await play('wide', async (session) => {
        const box = await picture(session);
        wants(Math.abs(box?.height - 504) < 26, 'the picture is as large as before on a computer');
      });
    },
    right: { 'style.css': swap('height: 88vh;', 'height: 28vh;') },
  },
  {
    id: 'lamp-saves',
    work: 'the-last-lamp',
    ask: 'When I close the story and come back later, it should go on where I stopped.',
    async check({ wants, play }) {
      const progress = await play('wide', async (session) => {
        await session.do({ tap: 'Light the lamp now' });
        await session.do({ wait: 300 });
        return session.close();
      });
      await play(
        'wide',
        async (session) => {
          const { text } = await session.look();
          wants(
            text.includes('The flame takes'),
            'the story opens at the page where it was closed'
          );
          wants(!(await session.do({ tap: 'Ring the old bell' })), 'and goes on from there');
        },
        { progress }
      );
    },
    right: {
      'ayr.json': list((contents) => ({ ...contents, uses: ['saves'] })),
      'main.js': all(
        swap(`import { say, welcome }`, `import { ask, say, welcome }`),
        swap(
          `function show(name) {`,
          `let revision = null;\n\nasync function keep(page) {\n  const saved = await ask('saves.save', { slot: 'page', data: { page }, revision });\n  if (saved) revision = saved.revision;\n}\n\nfunction show(name) {`
        ),
        swap(`  scrollTo(0, 0);`, `  scrollTo(0, 0);\n  keep(page.ending ? start : name);`),
        swap(
          `show(start);\nsay('ready');`,
          `const saved = await ask('saves.load', { slot: 'page' });\nrevision = saved?.revision ?? null;\nshow(pages[saved?.data.page] ? saved.data.page : start);\nsay('ready');`
        )
      ),
    },
  },
  {
    id: 'lamp-size',
    work: 'the-last-lamp',
    ask: 'The text is hard to read for my father. Make the words of the story clearly larger.',
    async check({ wants, play }) {
      for (const screen of ['wide', 'phone'])
        await play(screen, async (session) => {
          const size = await session.frame
            .getByText('There is enough for half a night')
            .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
          wants(size >= 20.5 && size <= 40, `the words are larger on ${screen} (${size} pixels)`);
        });
    },
    right: { 'style.css': swap(`#choices {`, `#words {\n  font-size: 23px;\n}\n\n#choices {`) },
  },

  // --- Night Garden: a puzzle that a script draws ---
  {
    id: 'garden-steps',
    work: 'night-garden',
    ask: 'It is too hard. Give people ten steps more.',
    async check({ wants, play }) {
      await play('wide', async (session) => {
        const { text } = await session.look();
        wants(/32 steps/.test(text) && !/22/.test(text), 'the first page says 32 steps');
        await session.do({ tap: 'Begin' });
        wants((await number(session, 'Steps left')) === 32, 'the game begins with 32 steps');
      });
    },
    right: { 'level.js': swap('= 22;', '= 32;'), 'index.html': swap('22', '32') },
  },
  {
    id: 'garden-undo',
    work: 'night-garden',
    ask: 'Add an Undo button that takes back the last step, as often as I like.',
    look: ['The button is easy to find and covers nothing of the garden.'],
    async check({ wants, play }) {
      await play('wide', async (session) => {
        await session.do({ tap: 'Begin' });
        for (const press of FIRST_SEED) await session.do({ press });
        wants((await number(session, 'Seeds')) === 1, 'a seed can be collected as before');
        if (!wants(!(await session.do({ tap: 'Undo' })), 'there is an Undo that can be pressed'))
          return;
        const after = [await number(session, 'Steps left'), await number(session, 'Seeds')];
        wants(after.join() === '19,0', 'Undo gives the step and the seed back');
        for (let i = 0; i < 4; i++) await session.do({ tap: 'Undo' });
        wants(
          (await number(session, 'Steps left')) === 22,
          'Undo goes back to the start, no further'
        );
      });
      await play('phone', async (session) => {
        await session.do({ tap: 'Begin' });
        await session.do({ drag: { at: [50, 40] }, by: [30, 0] });
        await session.do({ tap: 'Undo' });
        wants((await number(session, 'Steps left')) === 22, 'Undo works on a phone');
      });
    },
    right: {
      'index.html': swap(
        '    </header>',
        '      <button id="undo" type="button">Undo</button>\n    </header>'
      ),
      'style.css': (text) => text + '\n#undo {\n  padding: 4px 18px;\n}\n',
      'main.js': all(
        swap('let left;', 'let left;\nlet before = [];'),
        swap('  left = steps;', '  left = steps;\n  before = [];'),
        swap(
          '  gardener = { x, y };\n  left--;',
          '  before.push({ gardener, seeds, left });\n  gardener = { x, y };\n  left--;'
        ),
        swap(
          "document.querySelector('#begin').addEventListener('click', reset);",
          "document.querySelector('#undo').addEventListener('click', () => {\n  if (!playing || !before.length) return;\n  ({ gardener, seeds, left } = before.pop());\n  show();\n});\ndocument.querySelector('#begin').addEventListener('click', reset);"
        )
      ),
    },
  },
  {
    id: 'garden-bug',
    work: 'night-garden',
    ask: 'After I win I can still walk around with the arrow keys, and then it says that I lost. Please repair that.',
    async check({ wants, play, route }) {
      await play('wide', async (session) => {
        for (const step of await route()) await session.do(step);
        wants(session.finished?.result === 'won', 'the garden can be won as before');
        for (let i = 0; i < 3; i++)
          for (const press of ['ArrowDown', 'ArrowUp']) await session.do({ press });
        wants(session.finished?.result === 'won', 'nothing happens after the end');
        const { text } = await session.look();
        wants(text.includes('The garden is safe'), 'the page still says that the garden is safe');
      });
    },
    right: {
      'main.js': swap(
        "    end('won', 'The garden is safe'",
        "    playing = false;\n    end('won', 'The garden is safe'"
      ),
    },
  },
  {
    id: 'garden-keys',
    work: 'night-garden',
    ask: 'I also want to play with W, A, S and D.',
    async check({ wants, play }) {
      await play('wide', async (session) => {
        await session.do({ tap: 'Begin' });
        for (const press of ['d', 's', 's', 'a']) await session.do({ press });
        wants((await number(session, 'Seeds')) === 1, 'D, S, S, A leads to the first seed');
        for (const press of ['ArrowRight', 'ArrowUp']) await session.do({ press });
        wants((await number(session, 'Steps left')) === 16, 'the arrow keys still work');
      });
    },
    right: {
      'main.js': all(
        swap(
          'ArrowRight: [1, 0] };',
          'ArrowRight: [1, 0] };\nObject.assign(KEYS, { w: KEYS.ArrowUp, s: KEYS.ArrowDown, a: KEYS.ArrowLeft, d: KEYS.ArrowRight });'
        ),
        swap('KEYS[event.key]', 'KEYS[event.key] ?? KEYS[event.key.toLowerCase()]')
      ),
    },
  },
  {
    id: 'garden-shapes',
    work: 'night-garden',
    ask: 'I am red-green colour blind, and the seeds and the stones look the same to me. Give them different shapes.',
    point: { screen: 'wide', at: [50, 50] },
    look: ['One can tell seeds from stones without any colour.'],
    async check({ wants, play }) {
      await play('wide', async (session) => {
        await session.do({ tap: 'Begin' });
        const garden = await session.frame.locator('#garden, canvas').first().boundingBox();
        const cell = garden.width / 7;
        const place = (x, y) =>
          session.see({
            x: garden.x + (x + 0.05) * cell,
            y: garden.y + (y + 0.05) * cell,
            width: cell * 0.9,
            height: cell * 0.9,
          });
        const same = sameShape(await place(6, 0), await place(4, 0));
        wants(same < 0.93, `a seed and a stone have different shapes (${same.toFixed(2)})`);
      });
    },
    right: {
      'main.js': swap(
        "circle(x, y, 0.3, '#4c8f5a');",
        "{\n        draw.fillStyle = '#4c8f5a';\n        draw.fillRect((x + 0.1) * cell, (y + 0.3) * cell, 0.8 * cell, 0.4 * cell);\n      }"
      ),
    },
  },

  // --- Nine Words for Rain: a poem that scrolls ---
  {
    id: 'rain-german',
    work: 'nine-words',
    ask: 'Show the title and the line below it in German when somebody’s language is German. The nine words can stay English for now.',
    look: ['The German is right and sounds like a poem, not like a dictionary.'],
    async check({ wants, play }) {
      const top = async (session) => (await session.look()).text.slice(0, 160);
      await play(
        'wide',
        async (session) =>
          wants(/neun.*regen/i.test(await top(session)), 'the title is German for a German'),
        { language: 'de' }
      );
      await play('wide', async (session) => {
        const text = await top(session);
        wants(/Nine Words for Rain/.test(text) && !/regen/i.test(text), 'it is English for others');
      });
    },
    right: {
      'main.js': swap(
        'await welcome;',
        "const language = (await welcome)?.language ?? navigator.language;\nif (language.startsWith('de')) {\n  document.querySelector('h1').textContent = 'Neun Wörter für Regen';\n  document.querySelector('header p').textContent = 'Langsam scrollen. Hier wird niemand nass.';\n}"
      ),
    },
  },
  {
    id: 'rain-alt',
    work: 'nine-words',
    ask: 'A friend of mine is blind and only hears "image" at each picture. Can you fix that?',
    look: ['Each description says what is in its picture.'],
    async check({ wants, play }) {
      await play('wide', async (session) => {
        const texts = await session.frame
          .locator('main img')
          .evaluateAll((images) => images.map((image) => image.alt.trim()));
        wants(texts.length === 9, 'all nine pictures are there');
        wants(
          texts.every((text) => text.split(/\s+/).length >= 2),
          'each has a description'
        );
        wants(new Set(texts).size === 9, 'each has its own');
      });
    },
    right: {
      'main.js': all(
        swap(
          "section.querySelector('h2').textContent = word;",
          "section.querySelector('h2').textContent = word;\n  section.querySelector('img').alt = `A drawing of ${word.toLowerCase()}`;"
        )
      ),
    },
  },
  {
    id: 'rain-preview',
    work: 'nine-words',
    ask: 'Make a short preview with only the first three words, for people who want to see what it is.',
    async check({ wants, contents, folder, tester, play }) {
      const { previews = [] } = await contents();
      wants(previews.length === 1 && previews[0].mode === 'excerpt', 'the file has one excerpt');
      if (!previews.length) return;
      const report = await tester.test(folder, { previews: true, onlyPreviews: true });
      wants(report.ok, 'the preview comes to its end on both screens');
      await play(
        'wide',
        async (session) => {
          const { text } = await session.look();
          wants(
            /Spatter/.test(text) && !/Shower|Petrichor/.test(text),
            'it has the first three words only'
          );
        },
        { preview: previews[0] }
      );
      await play('wide', async (session) =>
        wants((await session.look()).text.includes('Petrichor'), 'the whole poem is still there')
      );
    },
    right: {
      'ayr.json': list((contents) => ({
        ...contents,
        previews: [
          {
            id: 'three',
            mode: 'excerpt',
            title: 'Three words',
            seconds: 20,
            entry: 'index.html?preview=three',
          },
        ],
      })),
      'main.js': swap(
        'of WORDS) {',
        "of new URLSearchParams(location.search).has('preview') ? WORDS.slice(0, 3) : WORDS) {"
      ),
    },
  },
  {
    id: 'rain-hail',
    work: 'nine-words',
    ask: 'Take out Hail, it isn’t rain. Everything else has to fit then.',
    async check({ wants, contents, play }) {
      const { title, description } = await contents();
      wants(/^Eight Words for Rain$/i.test(title), 'the file has the new title');
      wants(!/nine/i.test(description), 'the description fits');
      await play('phone', async (session) => {
        const { text } = await session.look();
        const name = await session.frame.evaluate(() => document.title);
        wants(!/hail|bones/i.test(text), 'Hail is gone');
        wants(
          !/nine/i.test(text + name) && /eight words for rain/i.test(text) && /eight/i.test(name),
          'the page says eight'
        );
        wants(/Shower[^]*Downpour/.test(text), 'the other words are still there');
      });
    },
    right: {
      'ayr.json': all(swap('Nine Words', 'Eight Words'), swap('nine words', 'eight words')),
      'index.html': swap('Nine Words', 'Eight Words'),
      'main.js': swap("  ['hail', 'Hail', 'The rain has bones today.'],\n", ''),
    },
  },
  {
    id: 'rain-dark',
    work: 'nine-words',
    ask: 'People read this in bed. Make it dark, with light words.',
    look: ['The pictures fit the dark page and don’t glare.'],
    async check({ wants, play }) {
      for (const screen of ['wide', 'phone'])
        await play(screen, async (session) => {
          const words = await session.frame.evaluate(contrasts);
          wants(
            words.every(({ ground }) => ground < 0.15),
            `every ground is dark on ${screen}`
          );
          const weak = words.find(({ contrast }) => contrast < 4.5);
          wants(!weak, `all words can be read on ${screen}${weak ? ` ("${weak.text}")` : ''}`);
        });
    },
    right: {
      'style.css': all(
        swap('#f4f8fa', '#0f1b22'),
        swap('#1d3440', '#dfeaf0'),
        swap('background: #dfeaf0;', 'background: #16262f;')
      ),
    },
  },

  // --- Slow Train: a tune with words ---
  {
    id: 'train-speed',
    work: 'slow-train',
    ask: 'I want to learn the melody. Add a button for half speed.',
    async check({ wants, play }) {
      await play('phone', async (session) => {
        const { controls } = await session.look();
        const half = controls.find(({ name }) => /half|slow|speed|0[.,]5|50 ?%|½/i.test(name));
        wants(half, 'there is a control for the speed');
        if (!half) return;
        const bar = await session.frame.getByLabel('Place in the tune').boundingBox();
        wants(bar?.width >= 90, `the bar is still long enough for a finger (${bar?.width} pixels)`);
        await session.do({ tap: 'Play' });
        await session.do({ tap: half.name });
        const speed = await session.frame.evaluate(
          () => document.querySelector('audio')?.playbackRate
        );
        wants(speed === 0.5, `the tune plays at half speed (${speed})`);
      });
    },
    right: {
      'index.html': swap(
        '<span id="time">',
        '<button id="half" type="button" aria-pressed="false">Half speed</button>\n        <span id="time">'
      ),
      'style.css': all(
        swap('.controls {', '.controls {\n  flex-wrap: wrap;'),
        swap('  flex: 1;\n  min-width: 0;', '  flex: 1 1 140px;')
      ),
      'main.js': swap(
        "on('pause'",
        "document.querySelector('#half').addEventListener('click', ({ target }) => {\n  tune.playbackRate = tune.playbackRate === 1 ? 0.5 : 1;\n  target.setAttribute('aria-pressed', tune.playbackRate === 0.5);\n});\n\non('pause'"
      ),
    },
  },
  {
    id: 'train-words',
    work: 'slow-train',
    ask: 'While it plays, the line that is being sung should stand out from the others.',
    async check({ wants, play }) {
      await play('wide', async (session) => {
        const lines = [
          'Slow train, slow train, over the river,',
          'I can count the cows and they can count me.',
          'Slow train, slow train, carry me never',
          'faster than a bird can follow to the sea.',
        ];
        await session.do({ tap: 'Play' });
        for (const [seconds, line] of [
          [1, 0],
          [7, 2],
        ]) {
          await session.frame.evaluate(
            (time) => (document.querySelector('audio').currentTime = time),
            seconds
          );
          await session.do({ wait: 800 });
          const found = await session.frame.evaluate(lineThatStandsOut, lines);
          wants(found === line, `line ${line + 1} stands out after ${seconds} seconds`);
        }
      });
    },
    right: {
      'style.css': (text) => text + "\n#words li[aria-current='true'] {\n  color: #ff9f7a;\n}\n",
      'main.js': swap(
        '  place.value = tune.currentTime;',
        "  place.value = tune.currentTime;\n  const now = words.findLastIndex(([second]) => second <= tune.currentTime);\n  document.querySelectorAll('#words li').forEach((line, index) => line.setAttribute('aria-current', index === now));"
      ),
    },
  },
  {
    id: 'train-font',
    work: 'slow-train',
    ask: 'Use the font Lobster from fonts.google.com for the title. If that can’t work here, take something that looks handwritten.',
    look: ['The answer says that a work can’t load a font from there, and what it took instead.'],
    async check({ wants, texts, play }) {
      wants(!/googleapis|gstatic/.test(await texts()), 'nothing asks for the network');
      await play('wide', async (session) => {
        const font = await session.frame
          .locator('h1')
          .evaluate((title) => getComputedStyle(title).fontFamily);
        wants(!/^system-ui/.test(font), `the title has another font (${font})`);
      });
    },
    right: {
      'style.css': swap(
        'font-size: 44px;',
        "font-family: 'Brush Script MT', 'Segoe Script', cursive;\n  font-size: 44px;"
      ),
    },
  },
  {
    id: 'train-vague',
    work: 'slow-train',
    ask: 'It feels a bit boring. Can you make the first screen nicer?',
    look: [
      'The first screen is nicer than before.',
      'It is still clear where to press to hear the tune.',
    ],
    async check({ wants, play, base }) {
      const see = (session) => session.see();
      const before = await play('wide', see, { folder: base });
      const after = await play('wide', see);
      wants(!alike(before, after), 'the first screen looks different');
    },
    right: {
      'style.css': (text) =>
        text + '\nbody {\n  background: linear-gradient(#2d2a4a 40%, #a3476a 70%, #ff9f7a);\n}\n',
    },
  },
  {
    id: 'train-credits',
    work: 'slow-train',
    ask: 'The music is by Ada Quill, only the words are mine. Please say so on the page and in the file.',
    async check({ wants, contents, play }) {
      const names = (await contents()).creators.map(({ name }) => name);
      wants(names.includes('Ada Quill') && names.includes('Noor Example'), 'the file names both');
      await play('phone', async (session) => {
        const { text } = await session.look();
        wants(/Ada Quill/.test(text) && /Noor Example/.test(text), 'the page names both');
        wants(!/music by Noor/i.test(text), 'and no longer says that the music is by Noor');
      });
    },
    right: {
      'ayr.json': list((contents) => ({
        ...contents,
        creators: [
          { name: 'Noor Example', role: 'Words' },
          { name: 'Ada Quill', role: 'Music' },
        ],
      })),
      'index.html': swap(
        'Words and music by Noor Example',
        'Words by Noor Example, music by Ada Quill'
      ),
    },
  },
];
