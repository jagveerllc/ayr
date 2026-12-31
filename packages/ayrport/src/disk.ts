// Works on a disk: the files of a folder, and an .ayr file that is read piece by piece.
import { open, readFile, readdir, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { type Draft, type DraftFile, type Source } from '@jagveerllc/ayrport-file';

/** Folders that no work needs and that can have very many files. */
const NEVER = ['.git', 'node_modules'];

export interface Folder {
  files: DraftFile[];
  /** What isn't read at all: links, which can lead out of the folder, and those folders. */
  leftOut: string[];
  /** The files that have another name in a work than on the disk. */
  renamed: string[];
}

/** The command that makes the file of a Godot project. Godot takes the name of the file from inside the project. */
export const godotExport = (folder: string) =>
  `godot --headless --path ${quoted(folder)} --export-release "Ayrport" ${quoted(`${basename(resolve(folder))}.ayr`)}`;

/** A path as one types it in a terminal. */
export function quoted(path: string): string {
  if (/^[\w./~:\\-]+$/.test(path)) return path;
  return /["$`!]/.test(path) ? `'${path.replaceAll("'", "'\\''")}'` : `"${path}"`;
}

/** All files of a folder, with the names that they have in a work. */
export async function filesIn(folder: string): Promise<Folder> {
  if (await stat(join(folder, 'project.godot')).catch(() => null))
    throw new Error(
      `${folder} is a Godot project, and Godot makes the .ayr file of it: ${godotExport(folder)}`
    );
  return filesBelow(folder);
}

export async function filesBelow(folder: string): Promise<Folder> {
  const found: Folder = { files: [], leftOut: [], renamed: [] };
  const look = async (inside: string) => {
    for (const entry of await readdir(join(folder, inside), { withFileTypes: true })) {
      const path = inside ? `${inside}/${entry.name}` : entry.name;
      // A Mac can write "é" as two characters. In a work it is one (ZIP-12).
      const name = path.normalize('NFC');
      if (entry.isDirectory()) {
        if (NEVER.includes(entry.name)) found.leftOut.push(`${name}/`);
        else await look(path);
      } else if (entry.isFile()) {
        found.files.push({ name, read: () => readFile(join(folder, path)) });
        if (name !== path) found.renamed.push(name);
      } else found.leftOut.push(`${name} (${entry.isSymbolicLink() ? 'a link' : 'not a file'})`);
    }
  };
  await look('');
  return found;
}

/** Adds to what the library says about the files of a folder what only the one who read the folder knows. */
export function addFolder(draft: Draft, { leftOut, renamed }: Omit<Folder, 'files'>): void {
  for (const entry of renamed.filter((name) => !draft.leftOut.includes(name)))
    draft.problems.push({
      level: 'warning',
      rule: 'ZIP-12',
      message:
        "In the file this name is in Unicode's form C, where a letter and its accent are one character. A page or a script that asks for it in another form doesn't find it.",
      entry,
    });
  draft.leftOut.unshift(...leftOut);
}

export interface OpenedFile extends Source {
  close(): Promise<void>;
}

/** A file whose bytes are read when somebody asks for them. */
export async function fileAt(path: string): Promise<OpenedFile> {
  const file = await open(path);
  const { size } = await file.stat();
  return {
    size,
    async read(from, to) {
      const bytes = new Uint8Array(to - from);
      for (let at = 0; at < bytes.length;) {
        const { bytesRead } = await file.read(bytes, at, bytes.length - at, from + at);
        if (!bytesRead) throw new Error(`${path} became shorter while it was read.`);
        at += bytesRead;
      }
      return bytes;
    },
    close: () => file.close(),
  };
}
