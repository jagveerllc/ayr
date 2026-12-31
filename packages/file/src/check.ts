// Checks a whole file: everything that a reader checks, every content, and the advice for makers.
import { type Source, sourceOf } from './bytes.js';
import type { Contents } from './contents.js';
import { Look, lookAtContents } from './look.js';
import { type Answer, type Problem, Refused, warning } from './problem.js';
import { LIMITS, type Limits, examine } from './read.js';

export interface CheckOptions {
  /** Larger files get the answer `size`. Without it, everything that fits into memory is checked. */
  limits?: Limits;
  /** Is called with the number of bytes that were checked, and that of all. */
  onProgress?: (done: number, all: number) => void;
}

export interface Checked {
  /** Whether the file follows every rule that can be checked. It can still have warnings. */
  ok: boolean;
  answer: Answer;
  problems: Problem[];
  /** The version of the format that the file follows, as far as it could be read. */
  format: string | null;
  /** The contents list. When the answer isn't `open`, it is as somebody wrote it: any member can be missing or wrong. */
  contents: Partial<Contents> | null;
  /** The SHA-256 of `ayr.json`, which identifies this version of the work. */
  fingerprint: string | null;
}

/** As much as a program with enough memory can check. An entry has to fit into one piece of it. */
export const LARGE: Readonly<Limits> = {
  file: 2 ** 32,
  entries: 65_534,
  entry: 2 ** 31 - 1,
  unpacked: 2 ** 33,
};

export async function check(
  input: Blob | Uint8Array | Source,
  { limits = LARGE, onProgress }: CheckOptions = {}
): Promise<Checked> {
  const source = sourceOf(input);
  const { answer, problems, format, contents, fingerprint, file } = await examine(source, limits);
  const checked: Checked = {
    ok: false,
    answer,
    problems,
    format,
    contents: contents as Partial<Contents> | null,
    fingerprint,
  };
  // What another version asks for isn't known here.
  if (answer === 'version') return checked;
  if (contents) problems.push(...lookAtContents(contents));
  if (!file) return checked;

  problems.push(...sizeWarnings(source.size, [...file.entries.values()]));
  const listed = new Map(file.contents.files.map((entry) => [entry.path, entry]));
  const look = new Look(file.contents);
  const all = [...file.entries.values()].reduce((sum, { size }) => sum + size, 0);
  let done = 0;
  for (const [name, entry] of file.entries) {
    try {
      const bytes = await file.read(name);
      look.file(name, bytes, listed.get(name) ?? null, !entry.stored);
    } catch (cause) {
      if (!(cause instanceof Refused)) throw cause;
      problems.push(...cause.problems);
      // A reader that has no use for META-INF/ never sees that something in it is damaged.
      if (!name.startsWith('META-INF/')) checked.answer = 'damaged';
    }
    onProgress?.((done += entry.size), all);
  }
  problems.push(...look.end());
  checked.ok = !problems.some(({ level }) => level === 'error');
  return checked;
}

/** What makes a file larger than every reader has to open. Such a file is right, and some programs won't open it. */
export function sizeWarnings(file: number, entries: readonly { size: number }[]): Problem[] {
  const sizes = entries.map(({ size }) => size);
  const mib = (bytes: number) => `${Math.round(bytes / 2 ** 20)} MiB`;
  const unpacked = sizes.reduce((all, size) => all + size, 0);
  const largest = sizes.reduce((most, size) => Math.max(most, size), 0);
  return [
    file > LIMITS.file && `The file has ${mib(file)}, more than the ${mib(LIMITS.file)}`,
    sizes.length > LIMITS.entries &&
      `There are ${sizes.length} entries, more than the ${LIMITS.entries}`,
    largest > LIMITS.entry && `One entry has ${mib(largest)}, more than the ${mib(LIMITS.entry)}`,
    unpacked > LIMITS.unpacked &&
      `After unpacking there are ${mib(unpacked)}, more than the ${mib(LIMITS.unpacked)}`,
  ]
    .filter((text) => text !== false)
    .map((text) =>
      warning('ZIP-16', `${text} that every program has to open. On a phone it may not open.`)
    );
}
