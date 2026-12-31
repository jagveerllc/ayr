// Weekend Bag: shows the list and keeps it. What is on it at first is in start.json, and what a list is in list.js.
import { connect } from './ayrport.js';
import { firstList, itemsOf, merge, readList } from './list.js';
import { WORDS } from './words.js';

// ?preview=papers&group=papers is one part of the list, for a list of works or a post. Nothing of it is kept.
const address = new URLSearchParams(location.search);
const preview = address.get('preview');
const [player, start] = await Promise.all([
  connect({ preview }),
  fetch('start.json').then((answer) => answer.json()),
]);
const groups = start.groups.filter(({ id }) => !preview || id === address.get('group'));
if (!groups.length) throw new Error(`start.json has no group "${address.get('group')}"`);
/** The part of the page for each group. */
const parts = new Map();

const find = (selector, inside = document) => inside.querySelector(selector);
const copy = (id) => find(id).content.firstElementChild.cloneNode(true);

let list = firstList({ groups });
let removed = null;

async function load() {
  if (preview) return;
  const save = await player.saves.load('list').catch(() => null);
  list = readList(save?.data) ?? list;
  done = true;
  show();
}

/** Keeps the list. When another window has saved in between, both become one list. */
async function save() {
  if (preview) return;
  let words = WORDS.saved;
  try {
    await player.saves.save('list', { list }).catch(async (error) => {
      if (error.code !== 'conflict') throw error;
      const other = await player.saves.load('list');
      list = merge(list, readList(other?.data) ?? {});
      show();
      words = WORDS.merged;
      await player.saves.save('list', { list });
    });
  } catch (error) {
    words = error.code === 'unavailable' ? WORDS.unsaved : WORDS.failed;
  }
  if (!removed) find('#note').textContent = words;
}

function change(id, changes) {
  list[id] = { ...list[id], ...changes, changed: Date.now() };
  show();
  save();
}

/** Takes an item off the list, with a way back. */
function remove(id) {
  removed = id;
  find('#note').textContent = WORDS.removed(list[id].name);
  change(id, { removed: true });
  find('#undo').focus();
}

/** Whether everything was packed at the last look. A list that is loaded as it was left is no news. */
let done = true;
function show() {
  let [all, packed] = [0, 0];
  for (const { id } of groups) {
    const items = itemsOf(list, id);
    all += items.length;
    packed += items.filter(([, item]) => item.packed).length;
    const rows = find('ul', parts.get(id));
    const old = new Map([...rows.children].map((row) => [row.dataset.id, row]));
    // A row that is there stays there, so the focus does too.
    for (const [i, [key, item]] of items.entries()) {
      const row = old.get(key) ?? rowOf(key, item);
      old.delete(key);
      find('input', row).checked = item.packed;
      if (!row.isConnected) rows.insertBefore(row, rows.children[i]);
    }
    for (const row of old.values()) row.remove();
  }
  find('#count').textContent = all && all === packed ? WORDS.done : WORDS.packed(packed, all);
  find('progress').max = all || 1;
  find('progress').value = packed;
  find('#undo').hidden = !removed;
  find('#unpack').hidden = Boolean(preview);
  find('#unpack').disabled = !packed;
  if (all && all === packed && !done) player.finished('completed');
  done = all > 0 && all === packed;
}

function rowOf(id, { name }) {
  const row = copy('#item');
  row.dataset.id = id;
  find('span', row).textContent = name;
  find('input', row).addEventListener('change', ({ target }) => {
    removed = null;
    change(id, { packed: target.checked });
  });
  find('button', row).setAttribute('aria-label', WORDS.remove(name));
  find('button', row).addEventListener('click', () => remove(id));
  return row;
}

for (const { id, title } of groups) {
  const part = copy('#group');
  parts.set(id, part);
  find('h2', part).textContent = title;
  const field = find('.add input', part);
  field.setAttribute('aria-label', WORDS.add(title));
  field.placeholder = WORDS.add(title);
  find('.add', part).addEventListener('submit', (event) => {
    // A work can't send anything, and without this line the browser would try to.
    event.preventDefault();
    const name = field.value.trim();
    field.value = '';
    field.focus();
    if (!name) return;
    removed = null;
    list[crypto.randomUUID()] = {
      group: id,
      name,
      packed: false,
      removed: false,
      changed: Date.now(),
    };
    show();
    save();
  });
  find('main').append(part);
}

find('#undo').addEventListener('click', () => {
  const id = removed;
  removed = null;
  change(id, { removed: false });
  find(`[data-id="${CSS.escape(id)}"] input`).focus();
});
find('#unpack').addEventListener('click', () => {
  removed = null;
  for (const [id, item] of Object.entries(list))
    if (item.packed) list[id] = { ...item, packed: false, changed: Date.now() };
  show();
  save();
});

show();
await load();
// A player can answer late, and then has another list than the browser.
player.on('welcome', load);
player.ready();
