import { randomBytes } from 'node:crypto';
import { open as openFile, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { LARGE, type Packed, Refused, compareVersions, open, pack } from '@jagveerllc/ayrport-file';
import { type Folder, addFolder, fileAt, filesIn } from '../disk.js';
import {
  RULES,
  hiddenLines,
  json,
  line,
  problemLines,
  say,
  sizeOf,
  some,
  titleOf,
} from '../print.js';

export const HELP = `ayrport pack <folder>

Makes an .ayr file from a folder that has an ayr.json and everything the work needs. It checks the work first and writes nothing when
something is wrong. In the contents list it fills in the files, with their types, sizes and SHA-256. The folder stays as it is.
The same files always give the same .ayr file. It also takes an .ayr file, to pack it again.

  --out <file>        where to write it. Without it, <name of the folder>.ayr in the folder where you are
  --without-source    leave out source/, what the work was made from. Everybody who has the file can read what is in there
  --allow <finding>   let in one thing that looks like a password, a key or a source map. The command says what to write here.
                      May be repeated
  --without-details   take out what pictures, sounds, films and drawings say without showing it: the place, names, serial numbers
                      and home folders. They look and sound the same
  --replace           write over a file that is another work, a newer version, or the same version with something else in it
  --json              print the result as JSON`;

export async function run(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      'without-source': { type: 'boolean' },
      allow: { type: 'string', multiple: true },
      'without-details': { type: 'boolean' },
      replace: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [path, ...others] = positionals;
  if (values.help || !path || others.length) {
    say(HELP);
    return values.help ? 0 : 2;
  }
  const from = await filesOf(path).catch((error) => {
    if (error instanceof Refused) return error;
    throw error;
  });
  if (from instanceof Refused) {
    const { problems } = from;
    say(
      values.json
        ? json({ ok: false, file: null, problems })
        : [`FAIL ${line(path)}`, ...problemLines(problems), NOTHING, RULES].join('\n')
    );
    return 1;
  }
  try {
    const out = values.out ?? (from.isFolder ? `${basename(resolve(path))}.ayr` : null);
    if (out === null) throw new Error('--out has to say where the new file goes.');
    if (!/[^/\\]\.ayr$/i.test(out))
      throw new Error(`The name of the file has to end with .ayr: ${out}`);
    if (!(await stat(dirname(resolve(out))).catch(() => null)))
      throw new Error(`There is no folder ${dirname(out)} for the file.`);
    const packed = await pack(from.files, {
      withoutSource: values['without-source'] ?? false,
      allow: values.allow ?? [],
      withoutDetails: values['without-details'] ?? false,
    });
    addFolder(packed, from);
    const refusal = packed.parts && !values.replace ? await isInTheWay(out, packed) : null;
    // What is hidden has to be said before the file is there (SEC-23).
    const hidden = packed.problems.filter((problem) => problem.hidden);
    if (packed.parts && !refusal && !values.json && hidden.length) {
      packed.problems = packed.problems.filter((problem) => !problem.hidden);
      say([`${nameOf(path, packed)} says more than it shows:`, ...hiddenLines(hidden)].join('\n'));
    }
    const written = packed.parts && !refusal ? await write(out, packed.parts) : null;
    const { contents, parts: _, ...result } = packed;
    say(
      values.json
        ? json({
            ...result,
            ok: written !== null,
            file: written === null ? null : out,
            size: written,
            title: contents?.title,
            version: contents?.version,
            ...(refusal && { refusal }),
          })
        : lines(path, out, packed, written, refusal)
    );
    return written === null ? 1 : 0;
  } finally {
    await from.close();
  }
}

const NOTHING = '     Nothing was written.';

interface From extends Folder {
  isFolder: boolean;
  close(): Promise<void>;
}

async function filesOf(path: string): Promise<From> {
  const found = await stat(path).catch(() => null);
  if (!found) throw new Error(`${path} isn't there.`);
  if (found.isDirectory())
    return { isFolder: true, ...(await filesIn(path)), close: async () => {} };
  const file = await fileAt(path);
  try {
    const work = await open(file, { limits: LARGE });
    return {
      isFolder: false,
      files: [...work.entries.keys()].map((name) => ({ name, read: () => work.read(name) })),
      leftOut: [],
      renamed: [],
      close: () => file.close(),
    };
  } catch (error) {
    await file.close();
    throw error;
  }
}

/** Why the file that is there already shouldn't be written over, or `null` (ID-4). */
async function isInTheWay(out: string, { contents, fingerprint }: Packed): Promise<string | null> {
  if (!(await stat(out).catch(() => null))) return null;
  const file = await fileAt(out);
  try {
    const old = await open(file, { limits: LARGE }).catch(() => null);
    if (!old) return `${out} is there already, and isn't an .ayr file that is right.`;
    if (old.contents.id !== contents?.id)
      return `${out} is there already, and is another work: "${old.contents.title}".`;
    if (compareVersions(old.contents.version, contents.version!) > 0)
      return `${out} is there already, and is the newer version ${old.contents.version}. Use --replace to go back to ${contents.version}.`;
    if (old.contents.version === contents.version && old.fingerprint !== fingerprint)
      return `${out} is there already with the same version ${old.contents.version}, and something is different now. When somebody has that file, raise "version" in ayr.json. When nobody has, use --replace.`;
    return null;
  } finally {
    await file.close();
  }
}

/** Writes the file beside its place first, so that there is never half a file. Gives its size. */
async function write(out: string, parts: readonly Uint8Array[]): Promise<number> {
  const draft = join(dirname(out), `.${basename(out)}.${randomBytes(4).toString('hex')}`);
  const file = await openFile(draft, 'wx');
  try {
    try {
      for (const part of parts) await file.writeFile(part);
    } finally {
      await file.close();
    }
    // What this program can't open itself never gets the name of a finished file.
    const made = await fileAt(draft);
    try {
      await open(made, { limits: LARGE });
    } finally {
      await made.close();
    }
    await rename(draft, out);
    return made.size;
  } catch (error) {
    await rm(draft, { force: true });
    throw error;
  }
}

const nameOf = (path: string, { contents }: Pick<Packed, 'contents'>) =>
  titleOf(contents) || line(basename(resolve(path)));

function lines(
  path: string,
  out: string,
  { contents, problems, leftOut, cleaned, sourceFiles, fingerprint }: Packed,
  size: number | null,
  refusal: string | null
): string {
  const title = nameOf(path, { contents });
  return [
    size === null ? `FAIL ${title}` : `ok   ${title}: ${line(out)}, ${sizeOf(size)}`,
    ...problemLines(problems.filter((problem) => !problem.hidden)),
    ...hiddenLines(problems.filter((problem) => problem.hidden)),
    ...(leftOut.length ? [`     left out: ${some(leftOut, 6)}`] : []),
    ...(cleaned.length ? [`     without what was hidden in: ${some(cleaned, 6)}`] : []),
    ...(size !== null && sourceFiles
      ? [
          `     source: source/ is in it too (${sourceFiles} ${sourceFiles === 1 ? 'file' : 'files'}). Everybody who gets the file can read that. --without-source leaves it out.`,
        ]
      : []),
    ...(size !== null ? [`     fingerprint: ${fingerprint}`] : []),
    ...(refusal ? [`     ${line(refusal)}`] : []),
    ...(size === null ? [NOTHING] : []),
    ...(problems.some(({ level, allow }) => level === 'error' && allow)
      ? ['     What is meant to be in the file goes in with the --allow that stands behind it.']
      : []),
    ...(problems.length ? [RULES] : []),
  ].join('\n');
}
