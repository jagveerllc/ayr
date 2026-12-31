// Checks a value against a JSON schema, and says in plain words what is wrong with it. It knows the part of JSON Schema that
// ayr.schema.json uses. No code is made from text, so it also runs where a page forbids that.
import { either, quote } from './problem.js';

type Type = 'object' | 'array' | 'string' | 'integer' | 'boolean';

export interface Schema {
  description?: string;
  $ref?: string;
  $defs?: Record<string, Schema>;
  type?: Type;
  const?: unknown;
  enum?: string[];
  required?: string[];
  properties?: Record<string, Schema>;
  additionalProperties?: Schema;
  propertyNames?: Schema;
  maxProperties?: number;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  if?: Schema;
  then?: Schema;
  anyOf?: Schema[];
}

type Members = Record<string, unknown>;
type Say = (what: string) => void;

const isObject = (value: unknown): value is Members =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const TYPES: Record<Type, [name: string, is: (value: unknown) => boolean]> = {
  object: ['an object', isObject],
  array: ['a list', Array.isArray],
  string: ['a text', (value) => typeof value === 'string'],
  integer: ['a whole number', Number.isInteger],
  boolean: ['true or false', (value) => typeof value === 'boolean'],
};

/** What a pattern asks for, by the name of its definition (`$line`) or of the member that has it. */
const FORMS: Record<string, string> = {
  $line: 'one line with something to read and without hidden characters',
  $text: 'a text with something to read and without hidden characters',
  $id: '1 to 64 letters, digits, "_" or "-", and begin with a letter or a digit',
  $name: 'a name such as "saves", or one behind the domain of its inventor: "example.com:rooms"',
  $language: 'a language such as "en" or "pt-BR"',
  $address: 'an address that begins with https:// or http://',
  $sha256: 'a SHA-256: 64 digits from 0 to f',
  $path: 'the name of a file, without \\ : * ? " < > | # %',
  $entry: 'the name of a page, such as "index.html" or "index.html?level=2"',
  format: 'a version that begins with 1, such as "1.0"',
  id: 'a UUID in small letters',
  version: 'a version of three numbers, such as "1.0.0"',
  date: 'a day such as "2026-12-31"',
  color: 'a color such as "#1f2937"',
  type: 'a media type in small letters, such as "image/png"',
  spdx: 'an expression of names from the SPDX License List, such as "CC-BY-4.0"',
  digitalSourceType: 'a word of the IPTC, such as "digitalCreation"',
};

const patterns = new Map<string, RegExp>();
function matches(pattern: string, text: string): boolean {
  const known = patterns.get(pattern) ?? new RegExp(pattern, 'u');
  patterns.set(pattern, known);
  return known.test(text);
}

export class Checker {
  /** What is wrong, each a sentence. */
  readonly wrong: string[] = [];
  /** Members that the schema doesn't name and that have no prefix, with those that it names there. */
  readonly unknown: { path: string; name: string; known: string[] }[] = [];

  constructor(private readonly root: Schema) {}

  /** `path` is how a person finds the value, and `form` says which of `FORMS` it has. */
  check(schema: Schema, value: unknown, path = '', form = ''): void {
    const say: Say = (what) => {
      this.wrong.push(`${path ? `"${path}"` : 'The list'} ${what}.`);
    };
    if (schema.$ref) {
      const { found, name } = this.#find(schema.$ref);
      this.check(found, value, path, name);
    }
    if (schema.type) {
      const [words, is] = TYPES[schema.type];
      if (!is(value)) return say(`has to be ${words}`);
    }
    if ('const' in schema && value !== schema.const) say(`has to be ${quote(schema.const)}`);
    if (schema.enum && !schema.enum.includes(value as string))
      say(`is ${quote(value)}. It can be ${either(schema.enum.map(quote))}`);
    if (typeof value === 'string') checkText(schema, value, form, say);
    if (typeof value === 'number') {
      const { minimum = -Infinity, maximum = Infinity } = schema;
      if (value < minimum || value > maximum)
        say(`is ${value}. It can be from ${minimum} to ${maximum}`);
    }
    if (Array.isArray(value)) {
      checkLength(schema, value, say);
      const { items } = schema;
      if (items) value.forEach((item, index) => this.check(items, item, `${path}[${index}]`, form));
    }
    if (isObject(value)) this.#members(schema, value, path, say);
    if (schema.if && schema.then && !this.#wrong(schema.if, value).length)
      this.wrong.push(...this.#wrong(schema.then, value, path));
    if (schema.anyOf?.every((one) => this.#wrong(one, value).length))
      say(
        `needs ${either(schema.anyOf.map(({ required = [] }) => required.map(quote).join(' and ')))}`
      );
  }

  #members(schema: Schema, value: Members, path: string, say: Say) {
    const {
      required = [],
      properties,
      additionalProperties,
      propertyNames,
      maxProperties,
    } = schema;
    const inside = (name: string) => `${path ? `${path}.` : ''}${name.slice(0, 60)}`;
    for (const name of required)
      if (!Object.hasOwn(value, name)) this.wrong.push(`"${inside(name)}" is missing.`);
    const names = Object.keys(value);
    if (maxProperties !== undefined && names.length > maxProperties)
      say(`has ${names.length} members. ${maxProperties} is the most`);
    for (const name of names) {
      if (propertyNames) this.check(propertyNames, name, inside(name), name);
      const known = properties && Object.hasOwn(properties, name) && properties[name];
      const next = known || additionalProperties;
      if (next) this.check(next, value[name], inside(name), name);
      else if (properties && !name.includes(':'))
        this.unknown.push({ path: inside(name), name, known: Object.keys(properties) });
    }
  }

  #wrong(schema: Schema, value: unknown, path?: string): string[] {
    const other = new Checker(this.root);
    other.check(schema, value, path);
    return other.wrong;
  }

  /** The schema at `#/$defs/line` or `#/properties/id`. */
  #find(ref: string): { found: Schema; name: string } {
    const parts = ref.split('/').slice(1);
    let found: unknown = this.root;
    for (const part of parts) found = (found as Members)[part];
    return { found: found as Schema, name: `${parts[0] === '$defs' ? '$' : ''}${parts.at(-1)}` };
  }
}

function checkText(schema: Schema, value: string, form: string, say: Say) {
  const { minLength = 0, maxLength = Infinity, pattern } = schema;
  // Lengths count characters of Unicode. A text has as many units as characters, or up to twice as many.
  const length = value.length > maxLength ? [...value].length : value.length;
  if (length > maxLength) say(`has ${length} characters. ${maxLength} is the most`);
  else if (length < minLength) say('is empty');
  else if (pattern && !matches(pattern, value))
    say(`is ${quote(value)}. It has to be ${FORMS[form] ?? 'in another form'}`);
}

function checkLength({ minItems = 0, maxItems, uniqueItems }: Schema, value: unknown[], say: Say) {
  if (value.length < minItems)
    say(minItems === 1 ? "can't be empty" : `needs ${minItems} members or more`);
  if (maxItems !== undefined && value.length > maxItems)
    say(`has ${value.length} members. ${maxItems} is the most`);
  if (!uniqueItems) return;
  const seen = new Set<string>();
  for (const item of value) {
    const text = JSON.stringify(item);
    if (seen.has(text)) say(`has ${quote(item)} twice`);
    seen.add(text);
  }
}
