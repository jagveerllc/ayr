// Contents lists, right and wrong ones. Also for the add-on for Godot, which checks them too.
import { readFileSync } from 'node:fs';

const { base, tests } = JSON.parse(
  readFileSync(new URL('../../../tests/lists.json', import.meta.url), 'utf8')
);

/** Changes one place in a value in one of many ways, always the same ones for the same number. */
function spoil(value, seed) {
  const random = (most) => (seed = (seed * 48271) % 0x7fffffff) % most;
  const copy = structuredClone(value);
  const places = [];
  const walk = (inside) => {
    for (const key of Object.keys(inside)) {
      places.push([inside, key]);
      if (inside[key] && typeof inside[key] === 'object') walk(inside[key]);
    }
  };
  walk(copy);
  const [inside, key] = places[random(places.length)];
  const old = inside[key];
  const ways = [
    () => (Array.isArray(inside) ? inside.splice(key, 1) : delete inside[key]),
    () => (inside[key] = [null, 1.5, -1, '', ' ', 'x', true, {}, [], 1e21][random(10)]),
    () => (inside[key] = [old]),
    () => (inside[key] = `${old} `),
    () => (inside[key] = `${old}\n`),
    () => (inside[key] = 'é'.repeat([64, 65, 200, 201, 5000][random(5)])),
    () => (inside['somethingNew'] = old),
    () => Array.isArray(old) && old.push(structuredClone(old[0] ?? 1)),
  ];
  ways[random(ways.length)]();
  return copy;
}

/** Those of the test collection, with what it says about each. */
export const listTests = tests.map(({ with: others, without = [], ...about }) => {
  const list = { ...base, ...others };
  for (const name of without) delete list[name];
  return { ...about, list };
});

/** The same lists, and as many more with one mistake or change each. */
export function everyList(more) {
  const lists = listTests.map(({ list }) => list);
  return [
    ...lists,
    ...Array.from({ length: more }, (_, i) => spoil(lists[i % lists.length], i + 1)),
  ];
}
