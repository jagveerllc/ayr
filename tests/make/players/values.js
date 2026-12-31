// The words in <> of messages.json: what they stand for in what is sent, and what fits them in an answer.
const text = (length) => 'a'.repeat(length);
const deep = (depth) => {
  let value = [];
  for (let i = 1; i < depth; i += 1) value = [value];
  return value;
};
const loop = () => {
  const value = {};
  value.itself = value;
  return value;
};
const settings = () => {
  // 32 keys with 32 characters each, and 4,096 bytes of JSON together.
  const all = Object.fromEntries(
    Array.from({ length: 32 }, (_, i) => [`k${String(i).padStart(31, '0')}`, text(90)])
  );
  const last = Object.keys(all).at(-1);
  all[last] = text(90 + 4096 - JSON.stringify(all).length);
  return all;
};
const MIB = 2 ** 20;

const MADE = {
  '<NaN>': () => NaN,
  '<Infinity>': () => Infinity,
  '<undefined>': () => undefined,
  '<an object with undefined>': () => ({ a: undefined }),
  // eslint-disable-next-line no-sparse-arrays
  '<a list with a hole>': () => [1, , 3],
  '<a date>': () => new Date(0),
  '<a map>': () => new Map([['a', 1]]),
  '<bytes>': () => new Uint8Array(3),
  '<a loop>': loop,
  '<a BigInt>': () => 1n,
  '<half a moon>': () => '\ud83c',
  '<an object with half a moon as a name>': () => ({ '\ud83c': 1 }),
  '<names of JavaScript>': () =>
    JSON.parse(
      '{"__proto__":{"a":1},"constructor":2,"hasOwnProperty":3,"toString":4,"length":5,"0":6}'
    ),
  '<60 deep>': () => deep(60),
  '<2,000 deep>': () => deep(2000),
  '<1 MiB>': () => text(MIB - 2),
  '<1 MiB of moons>': () => '🌙'.repeat((MIB - 4) / 4) + 'aa',
  '<4 MiB>': () => text(4 * MIB - 2),
  '<32 settings>': settings,
};

const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const FITS = {
  '<text>': (found) => typeof found === 'string' && found !== '',
  '<text or null>': (found) => found === null || typeof found === 'string',
  '<number>': (found) => Number.isInteger(found),
  '<yes or no>': (found) => typeof found === 'boolean',
  '<time>': (found) =>
    typeof found === 'string' && TIME.test(found) && !Number.isNaN(Date.parse(found)),
};

/** What one conversation remembers: ids, revisions, times, and the settings that are there. */
export class Memory {
  #known = new Map();
  /** For each slot, the revision in the last answer about it. */
  revisions = new Map();
  settings = {};

  constructor(version, nextId) {
    this.version = version;
    this.nextId = nextId;
  }

  /** What is sent for something in messages.json. `slot` is the one that it is about. */
  make(value, slot = value?.slot ?? value?.with?.slot) {
    if (Array.isArray(value)) return value.map((inner) => this.make(inner, slot));
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value).map(([name, inner]) => [name, this.make(inner, slot)])
      );
    if (typeof value !== 'string' || !/^<.*>$/.test(value)) return value;
    if (MADE[value]) return MADE[value]();
    if (value === '<id>') return this.id ?? (this.id = this.nextId());
    if (value === '<revision>') return this.revisions.get(slot) ?? null;
    if (value === '<revision never>') return Number.MAX_SAFE_INTEGER;
    if (value === '<no settings>')
      return Object.fromEntries(Object.keys(this.settings).map((name) => [name, null]));
    if (this.#known.has(value)) return this.#known.get(value);
    return value;
  }

  /** Says what doesn't fit, or nothing. An object can have more members than the wanted one, unless it is `exact`. */
  differs(found, wanted, exact = false, where = 'the answer') {
    const no = `${where} is ${short(found)}, not ${short(wanted)}`;
    if (typeof wanted === 'string' && /^<.*>$/.test(wanted)) {
      if (FITS[wanted]) return FITS[wanted](found) ? null : no;
      if (wanted === '<version>') return found === this.version ? null : no;
      if (/^<(revision|time) \d+>$/.test(wanted)) return this.#numbered(found, wanted) ? null : no;
      wanted = this.make(wanted);
      exact = true;
    }
    if (Array.isArray(wanted)) {
      if (!Array.isArray(found)) return no;
      if (wanted[0] === '<these, in any order>')
        return wanted
          .slice(1)
          .every((one) => found.some((other) => !this.differs(other, one, exact)))
          ? null
          : no;
      if (wanted[0] === '<none of these>')
        return wanted.slice(1).some((one) => found.includes(one)) ? no : null;
      if (found.length !== wanted.length) return no;
      for (const [i, one] of wanted.entries()) {
        const other = this.differs(found[i], one, exact, `${where}[${i}]`);
        if (other) return other;
      }
      return null;
    }
    if (wanted && typeof wanted === 'object') {
      if (!found || typeof found !== 'object' || Array.isArray(found)) return no;
      for (const name of Object.keys(wanted)) {
        const other = this.differs(
          Object.hasOwn(found, name) ? found[name] : undefined,
          wanted[name],
          exact,
          `${where}.${name}`
        );
        if (other) return other;
      }
      const more = exact && Object.keys(found).find((name) => !Object.hasOwn(wanted, name));
      return more ? `${where} also has ${more}` : null;
    }
    return Object.is(found, wanted) ? null : no;
  }

  /** The same number stands for the same value. A higher one is a larger revision, or a time that isn't earlier. */
  #numbered(found, wanted) {
    const [, kind, number] = wanted.match(/^<(revision|time) (\d+)>$/);
    if (this.#known.has(wanted)) return this.#known.get(wanted) === found;
    if (kind === 'time' ? !FITS['<time>'](found) : !(Number.isSafeInteger(found) && found >= 1))
      return false;
    const before = this.#known.get(`<${kind} ${number - 1}>`);
    if (before !== undefined && kind === 'revision' && found <= before) return false;
    this.#known.set(wanted, found);
    return true;
  }
}

const short = (value) => {
  let all;
  try {
    all = JSON.stringify(value) ?? String(value);
  } catch {
    all = String(value);
  }
  return all.length > 80 ? `${all.slice(0, 80)}…` : all;
};
