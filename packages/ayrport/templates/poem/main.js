// Lays out the poem of index.html. Another poem needs no change here.
import { connect } from './ayrport.js';

const address = new URLSearchParams(location.search);
const preview = address.get('preview');
const find = (selector) => document.querySelector(selector);
const poem = find('.poem');

// A block for each line. The style sheet needs to know how far in it begins.
const lines = poem.innerHTML.trimEnd().split('\n');
poem.replaceChildren(
  ...lines.map((words) => {
    const line = document.createElement('span');
    line.innerHTML = `${words}\n`;
    line.style.setProperty('--indent', line.textContent.search(/\S|$/));
    return line;
  })
);

// A preview shows the lines that its address names, such as ?preview=excerpt&lines=4-7.
if (preview) {
  const [first, last = first] = (address.get('lines') ?? '1-4').split('-').map(Number);
  [...poem.children].forEach((line, i) => (line.hidden = i + 1 < first || i + 1 > last));
  find('footer').hidden = true;
}

const player = await connect({ preview });

// The size of the text and the line breaks, as the person likes them.
const look = { size: 1, keep: false };

function show() {
  poem.style.setProperty('--size', look.size);
  poem.classList.toggle('kept', look.keep);
  // Only what scrolls has to be reached with the keyboard.
  if (look.keep) poem.tabIndex = 0;
  else poem.removeAttribute('tabindex');
  find('#keep').setAttribute('aria-pressed', look.keep);
}

function change(changes) {
  Object.assign(look, changes);
  show();
  player.settings.update(look).catch(() => {});
}

const resize = (tenths) =>
  change({ size: Math.min(20, Math.max(8, Math.round(look.size * 10) + tenths)) / 10 });
find('#smaller').addEventListener('click', () => resize(-1));
find('#larger').addEventListener('click', () => resize(1));
find('#keep').addEventListener('click', () => change({ keep: !look.keep }));

async function load() {
  const { size, keep } = await player.settings.load().catch(() => ({}));
  if (size >= 0.8 && size <= 2) look.size = size;
  look.keep = keep === true;
  show();
}
player.on('welcome', load);
await load();
find('.tools').hidden = false;
player.ready();

// The poem is read when its end was on the screen for three seconds. A preview gives time to read all of it.
const visible = [...poem.children].filter((line) => !line.hidden);
const words = visible.map((line) => line.textContent).join(' ');
let seconds = preview ? Math.max(4, words.split(/\s+/).length / 3) : 3;
let atEnd = false;
new IntersectionObserver(([{ isIntersecting }]) => (atEnd = isIntersecting)).observe(
  visible.at(-1)
);
const stop = player.animate((passed) => {
  if (atEnd) seconds -= passed;
  if (seconds > 0) return;
  stop();
  player.finished('completed');
});
