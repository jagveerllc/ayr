// What a program that checks a work looks for beyond the rules of a reader: the other rules for files, and advice.
import { type Contents, FORMAT, canRead, member, objects, texts } from './contents.js';
import { hiddenIn, peopleIn, withoutDetails } from './details.js';
import { licenseProblem } from './license.js';
import {
  type Links,
  isWaiting,
  linksOfPage,
  linksOfScript,
  linksOfStyle,
  target,
} from './links.js';
import {
  isCommon,
  isCompressed,
  isPicture,
  isStored,
  isText,
  pictureOf,
  typeProblem,
} from './media.js';
import { type Problem, error, quote, warning } from './problem.js';
import { SCHEMA } from './schema.data.js';
import { Checker } from './schema.js';
import { secretsIn } from './secrets.js';
import { compareVersions } from './versions.js';
import {
  ACCESS,
  ACTIONS,
  CATEGORIES,
  FEATURES,
  INPUTS,
  SERVICES,
  SOURCE_TYPES,
  meant,
} from './words.js';

const LIST = 'ayr.json';
/** The longer side of a cover (LIST-8). */
const COVER = { most: 4096, least: 1200 };

/** What can be said about a contents list by itself, whatever is wrong with its form. */
export function lookAtContents(contents: unknown): Problem[] {
  const problems: Problem[] = [];
  // What a later version has added is no mistake, and isn't known here (VER-3).
  const format = member(contents, 'format');
  const later =
    typeof format === 'string' && canRead(format) && compareVersions(format, FORMAT) > 0;
  if (later)
    problems.push(
      warning(
        'VER-3',
        `The file follows version ${quote(format)} of the format. This program knows ${FORMAT}, and checks only what that version has.`,
        LIST
      )
    );
  const [rule, unknown] = later ? (['VER-10', warning] as const) : (['VER-7', error] as const);
  const checker = new Checker(SCHEMA);
  checker.check(SCHEMA, contents);
  for (const { path, name, known } of checker.unknown) {
    const other = meant(name, known);
    const hint = other
      ? `Did you mean "${other}"?`
      : 'An addition begins with the domain of its inventor.';
    problems.push(unknown(rule, `"${path}" isn't a member that the format has. ${hint}`, LIST));
  }

  // The specification's own lists are closed until its next version. Others grow without it, so there a word can be new.
  const words = (where: string, all: string[], known: readonly string[], ours = true) => {
    for (const word of all) {
      if (known.includes(word) || word.includes(':')) continue;
      const other = meant(word, known);
      const hint = other ? ` Did you mean "${other}"?` : '';
      problems.push(
        ours
          ? unknown(
              rule,
              `"${where}" has ${quote(word)}, which isn't a word of the format.${hint}`,
              LIST
            )
          : warning(
              'VER-10',
              `"${where}" has ${quote(word)}, which isn't in the vocabulary of schema.org, as far as this program knows it.${hint}`,
              LIST
            )
      );
    }
  };
  const action = member(contents, 'action');
  const access = member(contents, 'accessibility');
  if (Object.keys(ACCESS).every((name) => String(member(access, name)) === 'unknown'))
    problems.push(warning('ACC-3', 'It says nothing about accessibility but "unknown".', LIST));
  const requires = texts(member(contents, 'requires'));
  const uses = texts(member(contents, 'uses'));
  words('action', typeof action === 'string' ? [action] : [], ACTIONS);
  words('categories', texts(member(contents, 'categories')), CATEGORIES);
  words('display.inputs', texts(member(member(contents, 'display'), 'inputs')), INPUTS);
  words('requires', requires, [...FEATURES, ...SERVICES]);
  words('uses', uses, [...FEATURES, ...SERVICES]);
  for (const name of ['features', 'hazards', 'controls'] as const)
    words(`accessibility.${name}`, texts(member(access, name)), ACCESS[name], false);
  for (const { path, digitalSourceType } of objects(member(contents, 'files')))
    if (typeof digitalSourceType === 'string' && !SOURCE_TYPES.includes(digitalSourceType)) {
      const other = meant(digitalSourceType, SOURCE_TYPES);
      const hint = other ? ` Did you mean "${other}"?` : '';
      problems.push(
        warning(
          'VER-10',
          `Its digitalSourceType ${quote(digitalSourceType)} isn't a word of the IPTC, as far as this program knows them.${hint}`,
          String(path)
        )
      );
    }

  for (const name of requires)
    if (uses.includes(name))
      problems.push(
        error(
          'LIST-11',
          `${quote(name)} is in "requires" and in "uses". It belongs into one of them.`,
          LIST
        )
      );
  if (requires.includes('webgpu'))
    problems.push(
      warning(
        'RUN-15',
        'The work requires WebGPU. Many devices have none, so it should also run without it.',
        LIST
      )
    );
  if (requires.includes('background-sound'))
    problems.push(
      warning(
        'RUN-15',
        'The work requires "background-sound". Not every player and browser has it, so it belongs into "uses".',
        LIST
      )
    );
  const inputs = texts(member(member(contents, 'display'), 'inputs'));
  if (inputs.includes('gamepad') && !requires.includes('gamepad') && !uses.includes('gamepad'))
    problems.push(
      error(
        'LIST-11',
        '"display.inputs" has "gamepad", and neither "requires" nor "uses" has it.',
        LIST
      )
    );
  if (requires.includes('threads'))
    problems.push(
      warning(
        'VER-5',
        'The work requires "threads", and most players don\'t offer them. They can\'t start it.',
        LIST
      )
    );

  const license = (where: string, of: unknown, entry = LIST) => {
    const text = member(member(of, 'license'), 'spdx');
    const problem = typeof text === 'string' ? licenseProblem(text) : null;
    if (problem)
      problems.push(
        (problem.unknown ? warning : error)('LIST-9', `${where}${problem.wrong}`, entry)
      );
  };
  license('', contents);
  objects(member(contents, 'basedOn')).forEach((work) => license('In "basedOn": ', work));
  for (const file of objects(member(contents, 'files'))) license('', file, String(file['path']));
  return problems;
}

/** Looks at the content of the files, one after the other, and says at the end what only all of them show. */
export class Look {
  readonly problems: Problem[] = [];
  readonly #cover: unknown;
  /** The list says that there are words for what is spoken, or that nothing sounds. */
  readonly #saysWords: boolean;
  readonly #people: string[];
  readonly #common = new Set<string>();
  readonly #uncommon: string[] = [];
  readonly #names: string[] = [];
  readonly #links = new Map<string, Pick<Links, 'addresses' | 'base'>>();
  /** Pages with a script that stops them, and files with such a script. In a worker it may, so it matters who loads the file. */
  readonly #waiting = { pages: new Set<string>(), scripts: new Set<string>() };

  constructor(private readonly contents: unknown) {
    this.#cover = member(member(contents, 'cover'), 'file');
    const features = texts(member(member(contents, 'accessibility'), 'features'));
    this.#saysWords =
      features.includes('captions') ||
      features.includes('transcript') ||
      member(member(contents, 'display'), 'sound') === 'none';
    this.#people = peopleIn(contents);
  }

  /** `listed` is the entry in `files`, or `null` for the source part and what else isn't in there. */
  file(
    path: string,
    bytes: Uint8Array,
    listed: Contents['files'][number] | null,
    deflated = false
  ) {
    const say = (problem: Problem) => this.problems.push(problem);
    for (const { message, allow } of secretsIn(path, bytes))
      say({ ...warning('SEC-23', message, path), allow });
    const found = hiddenIn(path, bytes, this.#people);
    if (found)
      say({
        ...warning('SEC-23', found.message, path),
        hidden: found.hidden,
        ...(withoutDetails(path, bytes) && { removable: true }),
      });
    if (!listed) return;
    const { type } = listed;
    this.#names.push(path);
    const wrong = typeProblem(type, bytes);
    if (wrong) say(error('LIST-12', wrong, path));
    if (isText(type) && !isUtf8(bytes)) say(error('LIST-12', "The text isn't in UTF-8.", path));
    if (deflated && isCompressed(type))
      say(warning('ZIP-4', 'It is compressed already, so it should be stored as it is.', path));
    this.#lookAtText(path, type, bytes);
    if (path === this.#cover) this.#lookAtCover(path, type, bytes);
    else if (isPicture(type) && !listed.description)
      say(warning('ACC-4', "The picture has no description for people who don't see it.", path));
    if (type.startsWith('video/') && !listed.transcript && !this.#saysWords)
      say(
        warning(
          'ACC-4',
          'If somebody speaks in this film, it needs a transcript, or captions. When it has them, write "captions" into the features of "accessibility".',
          path
        )
      );
    else if (isStored(type) && !listed.description && !listed.transcript)
      say(
        warning(
          'ACC-4',
          'It has no description and no transcript. If somebody speaks in it, it needs one, or captions.',
          path
        )
      );
    if (isPicture(type) || isStored(type)) {
      if (isCommon(type)) this.#common.add(stem(path));
      else this.#uncommon.push(path);
    }
  }

  end(): Problem[] {
    for (const path of this.#uncommon)
      if (!this.#common.has(stem(path)))
        this.problems.push(
          warning(
            'RUN-18',
            'Not every player can show or play this format, and there is no other version of it.',
            path
          )
        );
    const needs = [
      ...texts(member(this.contents, 'requires')),
      ...texts(member(this.contents, 'uses')),
    ];
    const wasm = this.#names.find((name) => name.endsWith('.wasm'));
    if (wasm && !needs.includes('wasm'))
      this.problems.push(
        error(
          'LIST-11',
          'There is WebAssembly in the file, and neither "requires" nor "uses" has "wasm".',
          LIST
        )
      );
    this.#follow();
    return this.problems;
  }

  #lookAtText(path: string, type: string, bytes: Uint8Array) {
    const text = () => new TextDecoder().decode(bytes);
    if (type === 'text/html') {
      const links = linksOfPage(text());
      this.#links.set(path, links);
      if (links.scripts.some(isWaiting)) this.#waiting.pages.add(path);
    } else if (type === 'text/css')
      this.#links.set(path, { addresses: [...linksOfStyle(text())], base: '' });
    else if (type === 'text/javascript') {
      const script = text();
      this.#links.set(path, { addresses: [...linksOfScript(script)], base: '' });
      if (isWaiting(script)) this.#waiting.scripts.add(path);
    }
  }

  /** Says what a page loads that it can't have. A script can still load more, which only shows when the work runs. */
  #follow() {
    const names = new Set(this.#names);
    const waiting = new Set(this.#waiting.pages);
    for (const [path, { addresses, base }] of this.#links) {
      const [far, gone] = [new Set<string>(), new Set<string>()];
      for (const address of addresses) {
        const { name, url } = target(address, path, base) ?? {};
        if (url) far.add(url);
        else if (name && !names.has(name)) gone.add(name);
        else if (name && this.#waiting.scripts.has(name)) waiting.add(name);
      }
      if (far.size)
        this.problems.push(
          warning(
            'SEC-5',
            `It loads ${few(far)} from the internet. A work has no network, so put everything that it needs into it.`,
            path
          )
        );
      if (gone.size) {
        const [first] = gone;
        const other = this.#names.find((name) => name.toLowerCase() === first!.toLowerCase());
        this.problems.push(
          warning(
            'RUN-6',
            `It loads ${few(gone)}, and there is no such file in the work.${other ? ` There is ${quote(other)}.` : ''}`,
            path
          )
        );
      }
    }
    for (const path of waiting)
      this.problems.push(
        warning(
          'RUN-24',
          'It has a request that stops the page until the answer is there. In some browsers the answer never comes. Use fetch().',
          path
        )
      );
  }

  #lookAtCover(path: string, type: string, bytes: Uint8Array) {
    const say = (problem: Problem) => this.problems.push(problem);
    if (!/^image\/(png|jpeg|webp)$/.test(type))
      return say(
        error('LIST-8', `The cover has to be a PNG, JPEG or WebP picture, and it is ${type}.`, path)
      );
    if (typeProblem(type, bytes)) return;
    const size = pictureOf(bytes);
    if (!size) return say(error('LIST-8', "The cover can't be read as a picture.", path));
    const { width, height, moves } = size;
    if (moves)
      say(error('LIST-8', 'The cover moves. It has to be a picture that holds still.', path));
    if (Math.max(width, height) > COVER.most)
      say(
        error(
          'LIST-8',
          `The cover has ${width} by ${height} pixels. ${COVER.most} by ${COVER.most} is the most.`,
          path
        )
      );
    else if (Math.max(width, height) < COVER.least)
      say(
        warning(
          'LIST-8',
          `The cover has ${width} by ${height} pixels. Its longer side should have ${COVER.least} or more.`,
          path
        )
      );
  }
}

/** The first of these, and how many there are besides. */
const few = ([first, ...others]: Iterable<string>) =>
  `${quote(first)}${others.length ? ` and ${others.length} more` : ''}`;

/** The name without its ending: two files with the same one are taken for two formats of one thing. */
const stem = (path: string) => path.replace(/\.[^./]*$/, '');

function isUtf8(bytes: Uint8Array): boolean {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}
