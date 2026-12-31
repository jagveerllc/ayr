import { stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { type Problem, check, checkDraft } from '@jagveerllc/ayrport-file';
import { addFolder, fileAt, filesIn } from '../disk.js';
import { RULES, hiddenLines, json, line, problemLines, say, some, titleOf } from '../print.js';

export const HELP = `ayrport check <file or folder>...

Says whether an .ayr file follows every rule that a program can check, and what could be better. Reads every file in it.
A folder is checked as if it were packed. Nothing is written, and nothing is sent anywhere. Exits with 1 when something is wrong.

  --allow <finding>   as in ayrport pack, for a folder
  --json              print one line of JSON for each work`;

/** What `--json` prints. */
interface Said {
  file: string;
  ok: boolean;
  /** `open`, `refuse`, `damaged`, `version` or `size`, as a reader answers. A folder has none. */
  answer?: string;
  format?: string | null;
  title?: unknown;
  version?: unknown;
  fingerprint: string | null;
  problems: Problem[];
  leftOut?: string[];
}

export async function run(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      allow: { type: 'string', multiple: true },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || !positionals.length) {
    say(HELP);
    return values.help ? 0 : 2;
  }
  let [failed, explained] = [false, false];
  for (const path of positionals) {
    const said = await look(path, values.allow ?? []);
    failed ||= !said.ok;
    explained ||= said.problems.length > 0;
    say(values.json ? json(said) : lines(said));
  }
  if (explained && !values.json) say(RULES);
  return failed ? 1 : 0;
}

async function look(path: string, allow: string[]): Promise<Said> {
  const found = await stat(path).catch(() => null);
  if (!found) throw new Error(`${path} isn't there.`);
  if (found.isDirectory()) {
    const folder = await filesIn(path);
    const draft = await checkDraft(folder.files, { allow });
    addFolder(draft, folder);
    const { ok, contents, fingerprint, problems, leftOut } = draft;
    return {
      file: path,
      ok,
      title: contents?.title,
      version: contents?.version,
      fingerprint,
      problems,
      leftOut,
    };
  }
  const file = await fileAt(path);
  try {
    const { contents, ...checked } = await check(file);
    return { file: path, ...checked, title: contents?.title, version: contents?.version };
  } finally {
    await file.close();
  }
}

function lines({ file, ok, problems, leftOut, ...work }: Said): string {
  const title = titleOf(work);
  return [
    `${ok ? 'ok  ' : 'FAIL'} ${title ? `${title} (${line(file)})` : line(file)}`,
    ...problemLines(problems.filter((problem) => !problem.hidden)),
    ...hiddenLines(problems.filter((problem) => problem.hidden)),
    ...(leftOut?.length ? [`     not for the file: ${some(leftOut, 6)}`] : []),
  ].join('\n');
}
