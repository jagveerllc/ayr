// Opens an .ayr file as the specification asks of every reader (ZIP-19, ZIP-20): it refuses what breaks a rule before it uses
// anything of it, and gives no byte of an entry before it has compared all of them.
import { PIECE, type Source, crc32, readAhead, sha256, sourceOf } from './bytes.js';
import {
  type Contents,
  FORMAT,
  canRead,
  type SourceList,
  contentsProblems,
  isUnlisted,
  member,
  objects,
  sourceProblems,
} from './contents.js';
import { readJson } from './json.js';
import { namesProblems } from './names.js';
import { type Answer, type Problem, Refused, error, quote } from './problem.js';
import { Sha256 } from './sha256.js';
import { type Entry, MEDIA_TYPE, locate, readDirectory, unpack } from './zip.js';

/** The largest file that a reader opens, in bytes and entries (ZIP-16). `entry` and `unpacked` count after unpacking. */
export interface Limits {
  file: number;
  entries: number;
  entry: number;
  unpacked: number;
}

/** What every reader has to open. */
export const LIMITS: Readonly<Limits> = {
  file: 256 * 2 ** 20,
  entries: 2000,
  entry: 256 * 2 ** 20,
  unpacked: 512 * 2 ** 20,
};

export interface OpenOptions {
  /** Larger files get the answer `size`. Without it, `LIMITS`. */
  limits?: Limits;
}

/** How large an entry can be that `part` compares as a whole. */
const SMALL = 16 * 2 ** 20;

/** An .ayr file that follows every rule that a reader checks. */
export interface AyrFile {
  contents: Contents;
  /** The SHA-256 of `ayr.json`, which identifies this version of the work. */
  fingerprint: string;
  /** The list of the source part, or `null` when there is none in the file. */
  source: SourceList | null;
  /** All entries by their names, in their order. */
  entries: ReadonlyMap<string, Entry>;
  /**
   * The content of an entry. It fails with `damaged` when that isn't what the list says, and gives nothing of it then. What
   * is in `META-INF/` is in no list, so only the ZIP says something about it.
   */
  read(name: string): Promise<Uint8Array>;
  /**
   * The bytes of an entry from `from` up to `to`, for a film that is too large to be in memory as a whole. The first call
   * compares all of the entry, piece by piece, and fails like `read`. The next ones read their bytes only, so nobody else may
   * be able to change the file (ZIP-20). An entry that isn't `stored` is unpacked as a whole each time.
   */
  part(name: string, from: number, to: number): Promise<Uint8Array>;
}

/** All that could be found out about a file. `file` is there when the answer is `open`. */
export interface Examined {
  answer: Answer;
  problems: Problem[];
  /** The version that the file follows, when it says so. */
  format: string | null;
  /** The contents list as it is in the file. When the answer isn't `open`, nobody has checked its form. */
  contents: unknown;
  fingerprint: string | null;
  file?: AyrFile;
}

/** Opens a file, or fails with `Refused`, which says why. */
export async function open(
  input: Blob | Uint8Array | Source,
  options: OpenOptions = {}
): Promise<AyrFile> {
  const { answer, problems, format, file } = await examine(sourceOf(input), options.limits);
  if (file) return file;
  throw new Refused(answer as Exclude<Answer, 'open'>, problems, format);
}

export async function examine(whole: Source, limits: Limits = LIMITS): Promise<Examined> {
  const source = readAhead(whole);
  const { records, problems } = await readDirectory(source);
  const found: Examined = {
    answer: 'refuse',
    problems,
    format: null,
    contents: null,
    fingerprint: null,
  };
  if (!records) return found;

  // The first two entries come before everything else, because they say which version's rules the file follows (VER-2). There,
  // a wrong CRC-32 of the first one changes nothing.
  const located = new Map<unknown, Awaited<ReturnType<typeof locate>>>();
  const place = async (record: (typeof records)[number]) => {
    const found = await locate(source, record);
    located.set(record, found);
    return found?.entry;
  };
  const [first, second] = records;
  let type: string | null = null;
  if (first?.name === 'mimetype' && first.method === 0 && first.packedSize < 200) {
    const entry = await place(first);
    const bytes = entry && (await source.read(entry.at, entry.at + entry.packedSize));
    // Every byte is a character here, so that nothing in front of the text goes unseen.
    type = bytes ? new TextDecoder('latin1').decode(bytes) : null;
    if (bytes && type === MEDIA_TYPE && crc32(bytes) !== first.crc)
      problems.push(error('ZIP-10', "The CRC-32 isn't that of the content.", 'mimetype'));
  }
  const firstIsRight = type === MEDIA_TYPE;
  if (first?.name !== 'mimetype')
    problems.push(
      error('ZIP-1', `The first entry has to be "mimetype". Ordinary ZIP programs don't write it.`)
    );
  else if (!firstIsRight)
    problems.push(
      error(
        'ZIP-1',
        `It has to be stored without compression, and to say ${MEDIA_TYPE} without a line break.`,
        'mimetype'
      )
    );
  let list: Uint8Array | null = null;
  if (second?.name !== 'ayr.json' || second.method !== 0)
    problems.push(
      error('ZIP-2', 'The second entry has to be "ayr.json", stored without compression.')
    );
  else {
    const entry = second.size <= 2 ** 20 ? await place(second) : undefined;
    list = entry ? await unpack(source, entry) : null;
    if (!list)
      problems.push(
        second.size > 2 ** 20
          ? error('LIST-1', 'It is larger than 1 MiB.', 'ayr.json')
          : error('ZIP-10', "The CRC-32 isn't that of the content.", 'ayr.json')
      );
  }
  const read = list && readJson(list);
  if (read && 'wrong' in read) problems.push(error('LIST-1', read.wrong, 'ayr.json'));
  const value = read && 'value' in read ? read.value : null;
  if (list && value) {
    found.contents = value;
    found.fingerprint = await sha256(list);
    const format = member(value, 'format');
    if (typeof format === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(format)) {
      found.format = format;
      if (!canRead(format) && firstIsRight) {
        const message = `The file follows version ${quote(format)} of the format, and this program knows ${FORMAT}.`;
        return { ...found, answer: 'version', problems: [error('VER-2', message)] };
      }
    }
  }

  const large = tooLarge(source.size, records, limits);
  if (large)
    return problems.length
      ? found
      : { ...found, answer: 'size', problems: [error('ZIP-17', large)] };

  problems.push(...namesProblems(records.map(({ name }) => name)));
  const entries = new Map<string, Entry>();
  for (const record of records) {
    const place = located.get(record) ?? (await locate(source, record));
    if (!place)
      problems.push(
        error('ZIP-6', "The entry isn't where the list of the entries says.", record.name)
      );
    else {
      problems.push(...place.problems);
      entries.set(record.name, place.entry);
    }
  }
  if (!value) return found;
  const sizes = new Map(records.map(({ name, size }) => [name, size]));
  problems.push(...contentsProblems(value, sizes));
  for (const { path, type } of objects(member(value, 'files')))
    if (/^(audio|video)\//.test(String(type)) && entries.get(String(path))?.stored === false)
      problems.push(
        error('ZIP-3', 'Sounds and films have to be stored without compression.', String(path))
      );
  if (problems.length) return found;

  const contents = value as unknown as Contents;
  const sourceList = await readSource(source, entries, contents, sizes);
  if (Array.isArray(sourceList)) return { ...found, problems: sourceList };
  const hashes = new Map(contents.files.map((file) => [file.path, file.sha256]));
  for (const file of sourceList?.files ?? []) hashes.set(`source/${file.path}`, file.sha256);
  hashes.set('ayr.json', found.fingerprint!);
  if (sourceList) hashes.set('source/source.json', contents.source!.sha256);

  const find = (name: string): Entry => {
    const entry = entries.get(name);
    if (!entry) throw new Error(`There is no ${quote(name)} in the file.`);
    return entry;
  };
  /** Fails when an entry isn't what the lists say. `hash` is its SHA-256, or `null` when the ZIP already says something else. */
  const compare = (name: string, hash: string | null) => {
    const damaged = (rule: string, message: string) =>
      new Refused('damaged', [error(rule, message, name)]);
    if (hash === null)
      throw damaged('ZIP-10', "The entry is damaged. It doesn't unpack to what the ZIP says.");
    if (hash !== (hashes.get(name) ?? hash))
      throw damaged(
        'ZIP-20',
        "The entry is damaged, or was changed. Its SHA-256 isn't the one in the list."
      );
  };

  /** The entries that `part` has compared, or is comparing. */
  const compared = new Map<string, Promise<void>>();
  const compareInPieces = async (name: string, { at, size, packedSize, crc }: Entry) => {
    const hash = new Sha256();
    let sum = 0;
    for (let done = 0; done < packedSize; done += PIECE) {
      const piece = await whole.read(at + done, at + Math.min(done + PIECE, packedSize));
      sum = crc32(piece, sum);
      hash.add(piece);
    }
    compare(name, size === packedSize && sum === crc ? hash.end() : null);
  };

  const file: AyrFile = {
    contents,
    fingerprint: found.fingerprint!,
    source: sourceList,
    entries,
    async read(name) {
      const bytes = await unpack(whole, find(name));
      compare(name, bytes && (await sha256(bytes)));
      return bytes!;
    },
    async part(name, from, to) {
      const entry = find(name);
      if (!(from >= 0 && from <= to && to <= entry.size))
        throw new RangeError(`${quote(name)} has ${entry.size} bytes, not ${from} to ${to}.`);
      if (!entry.stored) return (await file.read(name)).subarray(from, to);
      let right = compared.get(name);
      if (!right) {
        // What is small goes through the browser's own SHA-256, which is many times as fast.
        right =
          entry.size > SMALL ? compareInPieces(name, entry) : file.read(name).then(() => undefined);
        compared.set(name, right);
        // It can also fail because the file couldn't be read, and that may work the next time.
        right.catch(() => compared.delete(name));
      }
      await right;
      return whole.read(entry.at + from, entry.at + to);
    },
  };
  return { ...found, answer: 'open', file };
}

/** The first limit that the file is beyond, as a sentence. */
function tooLarge(
  file: number,
  records: readonly { size: number }[],
  limits: Limits
): string | null {
  const size = (bytes: number) => `${(bytes / 2 ** 20).toFixed(1).replace('.0', '')} MiB`;
  const most = (what: string, limit: string) =>
    `The file is too large for this program: ${what}, and ${limit} is the most.`;
  const unpacked = records.reduce((all, { size }) => all + size, 0);
  const largest = records.reduce((most, { size }) => Math.max(most, size), 0);
  if (file > limits.file) return most(`it has ${size(file)}`, size(limits.file));
  if (records.length > limits.entries)
    return most(`it has ${records.length} entries`, String(limits.entries));
  if (largest > limits.entry)
    return most(`one entry has ${size(largest)} after unpacking`, size(limits.entry));
  if (unpacked > limits.unpacked)
    return most(`it has ${size(unpacked)} after unpacking`, size(limits.unpacked));
  return null;
}

/** The list of the source part, `null` without one, or what is wrong with it. */
async function readSource(
  source: Source,
  entries: ReadonlyMap<string, Entry>,
  contents: Contents,
  sizes: ReadonlyMap<string, number>
): Promise<SourceList | null | Problem[]> {
  const name = 'source/source.json';
  const no = (message: string) => [error('SRC-1', message, name)];
  if (![...entries.keys()].some((name) => name.startsWith('source/'))) return null;
  const entry = entries.get(name);
  if (!entry)
    return [
      error('SRC-1', 'There are files in source/, and no source/source.json that lists them.'),
    ];
  if (entry.size > 2 ** 20) return no('It is larger than 1 MiB.');
  const bytes = await unpack(source, entry);
  if (!bytes) return no("It is damaged. It doesn't unpack to what the ZIP says.");
  if (contents.source?.sha256 !== (await sha256(bytes)))
    return no('Its SHA-256 isn\'t in "source" of ayr.json.');
  const read = readJson(bytes);
  if ('wrong' in read) return no(read.wrong);
  const problems = sourceProblems(read.value, sizes);
  return problems.length ? problems : (read.value as unknown as SourceList);
}

/** The names of all files that play, without those that are only for programs. */
export const played = (file: AyrFile): string[] =>
  [...file.entries.keys()].filter((name) => !isUnlisted(name));
