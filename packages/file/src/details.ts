// What a picture, a sound, a film or a drawing tells about the person behind it without showing it (SEC-23): where it was made, who
// made it, with which device and in which folder. Somebody can want a name in there, so nothing goes before they say so.
import { member, objects } from './contents.js';
import { kindOf, typeOf } from './media.js';
import { type Hidden, quote } from './problem.js';
import { type Block, type Tag, blocksOf, markIn } from './tags.js';
import { SOURCE_TYPES } from './words.js';

interface Detail {
  kind: Hidden;
  /** The name, the folder, or where a number can be. A place and a number aren't repeated. */
  value: string;
}

// The add-on for Godot looks for the same with the same expressions. It takes only the flags g and i.
export const PLACE =
  /^(GPS(Latitude|Longitude)|City|State|Country(Name)?|Sub-?location|((Recording|Composition|Geo)_?)?Location(Created|Shown)?|com\.apple\.quicktime\.location\..*|\xa9xyz|loci)$/i;
/** The last one is how a recorder names a recording, with its own number in it. */
export const SERIAL = /^((Body|Lens|Camera)?Serial(Number)?|OriginatorReference)$/i;
/** Who made something. Behind them are the short names of ID3, of a WAV and of an MP4. */
export const NAME =
  /^(XP)?(By-?line|(Album_?)?Artist|Author|Originator|Creator|Contributor|Copyright|Rights|Credit|Contact|(Camera)?Owner(Name)?|Caption-?Writer|PersonDisplayName|PersonInImage|Performer|Composer|Lyricist|Conductor|Director|Engineer|com\.apple\.quicktime\.(author|artist|copyright)|T(PE[1-4]|P[1-4]|COM|CM|EXT|XT|OPE|OA|OWN|COP|CR)|IART|IENG|ICOP|ICMS|\xa9(ART|aut|wrt|cpy|dir|prf)|aART|auth|perf|cprt)$/i;

/** The home folder of a person on a computer. Those that nobody is behind have the same name everywhere. */
export const HOME =
  /(?<![\w.~%-])(?:\/(?:Users|home)\/|[a-z]:[\\/]{1,2}(?:Users|Documents and Settings)[\\/]{1,2})(?!(?:shared|public|default|all users|user|username|admin|runner|runneradmin|web_user|www|www-data|ubuntu|node|app|build|vscode)[\\/])(?! )[^\\/"'<>|:*?&;\0-\x1f]{1,60}(?=[\\/])/i;

/** What stands in the place of a name without being one: a license, or nothing in particular. */
export const NOBODY =
  /copyright|\(c\)|all rights reserved|public domain|\bcc[ -]?(?:by|0)\b[\w. -]*|creative commons.*|licensed .*|\b(?:unknown|none|n\/a|artist|author|various|artists)\b/gi;
const isName = (value: string) => /\p{L}/u.test(value.replace(NOBODY, ''));

function* detailsIn(tags: readonly Tag[]): Generator<Detail> {
  for (const { name, text } of tags) {
    const value = text
      .slice(0, 1000)
      .replace(/[\p{C}\s]+/gu, ' ')
      .trim();
    if (PLACE.test(name) && /[\p{L}1-9]/u.test(value)) yield { kind: 'place', value: '' };
    else if (SERIAL.test(name) && /[\p{L}1-9]/u.test(value)) yield { kind: 'serial', value: '' };
    else if (name === 'MakerNote' && text.length > 100 && !/^(Apple iOS|HDRP)/.test(text))
      yield { kind: 'serial', value: 'maker' };
    else if (NAME.test(name) && isName(value)) yield { kind: 'name', value };
    const [home] = HOME.exec(text) ?? [];
    if (home) yield { kind: 'home', value: home };
  }
}

const blocks = (name: string, bytes: Uint8Array): Block[] =>
  blocksOf(bytes, kindOf(bytes) ?? typeOf(name, bytes));

const isTelling = ({ tags }: Block) => !detailsIn(tags).next().done;

/** How a picture or a sound was made, in the words of the IPTC, when it says so itself (LIST-13). */
export function madeAs(bytes: Uint8Array): string | null {
  // Such data stands in the first or the last part of a file.
  const some = 2 ** 18;
  for (const part of [bytes.subarray(0, some), bytes.subarray(Math.max(0, bytes.length - some))]) {
    const word = markIn(new TextDecoder('latin1').decode(part));
    if (SOURCE_TYPES.includes(word)) return word;
  }
  return null;
}

/**
 * A copy of a picture, a sound, a film or a drawing without the place, the names, the serial numbers and the folders in it that
 * don't show. What it shows and plays stays as it is, byte for byte, and so does whether an AI model made it. Without such
 * details it gives the same bytes, and `null` when they can't be taken out safely.
 */
export function withoutDetails(name: string, bytes: Uint8Array): Uint8Array | null {
  const all = blocks(name, bytes);
  if (!all.some(isTelling)) return bytes;
  const made = madeAs(bytes);
  // `slice` of a Buffer of Node would be the same memory.
  const out = new Uint8Array(bytes);
  const seals = new Set<(out: Uint8Array) => void>();
  let end = bytes.length;
  try {
    for (const block of all) {
      const isTold = isTelling(block);
      if (!isTold && !block.whole) continue;
      try {
        block.clear(out);
      } catch (cause) {
        // Light with no room for a shorter packet can stay when nothing else is in there.
        if (isTold) throw cause;
      }
      block.seals?.forEach((seal) => seals.add(seal));
      end = Math.min(end, block.end ?? end);
    }
    for (const seal of seals) seal(out);
  } catch {
    return null;
  }
  const rest = end < out.length ? out.slice(0, end) : out;
  return blocks(name, rest).some(isTelling) || (made && madeAs(rest) !== made) ? null : rest;
}

/** What is hidden in a file, and the sentence about it, or `null`. The work tells the names in `known` itself. */
export function hiddenIn(
  name: string,
  bytes: Uint8Array,
  known: readonly string[]
): { hidden: Hidden[]; message: string } | null {
  const found = new Map<Hidden, Set<string>>();
  for (const { kind, value } of detailsIn(blocks(name, bytes).flatMap(({ tags }) => tags)))
    if (kind !== 'name' || !known.some((one) => isSame(one, value)))
      found.set(kind, (found.get(kind) ?? new Set()).add(value));
  const few = (kind: Hidden) => {
    const [first, ...others] = found.get(kind)!;
    return `${quote(first)}${others.length ? ` and ${others.length} more` : ''}`;
  };
  const WORDS: Record<Hidden, () => string> = {
    place: () => 'a place',
    name: () => `a name (${few('name')})`,
    serial: () =>
      found.get('serial')!.has('')
        ? 'the serial number of a device'
        : "notes of the camera's maker, which often have its serial number",
    home: () => `a folder on somebody's computer (${few('home')})`,
  };
  const hidden = (Object.keys(WORDS) as Hidden[]).filter((kind) => found.has(kind));
  if (!hidden.length) return null;
  const words = new Intl.ListFormat('en').format(hidden.map((kind) => WORDS[kind]()));
  return { hidden, message: `Hidden in it: ${words}. Everybody who gets the file can read that.` };
}

/** Whether one of two texts has the other in it, such as "© 2026 Mara Lind" and "Mara Lind". */
function isSame(one: string, other: string): boolean {
  const [short, long] = [one.toLowerCase(), other.toLowerCase()].sort(
    (a, b) => a.length - b.length
  );
  return short === long || (short!.length > 2 && long!.includes(short!));
}

/** The people that a contents list names: who made the work, its files and what it is based on. */
export function peopleIn(contents: unknown): string[] {
  const all = [
    contents,
    ...objects(member(contents, 'files')),
    ...objects(member(contents, 'basedOn')),
  ];
  return all
    .flatMap((of) => [
      ...objects(member(of, 'creators')).map((creator) => creator['name']),
      member(of, 'copyright'),
    ])
    .filter((name) => typeof name === 'string');
}
