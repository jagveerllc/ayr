import { watch } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { checkDraft, isLeftOver } from '@jagveerllc/ayrport-file';
import { filesIn } from '../disk.js';
import type { Draft, Way } from '../play/dev.js';
import { type Added, type Site, sentence, serve } from '../play/server.js';
import { line, problemLines, say } from '../print.js';
import { type Work, WorkError, openWork } from '../work.js';

export const HELP = `ayrport dev <folder>

Plays a work in your browser while you make it, and starts it again with every change. The page around it has what a player has: pause,
sound, less motion, the previews and chapters, and other sizes of the screen. It also says what is wrong with the work.

  --port <number>    the port on this computer (4400)`;

export async function run(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { port: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  const [folder, ...others] = positionals;
  if (values.help || !folder || others.length) {
    say(HELP);
    return values.help ? 0 : 2;
  }
  const { page, close } = await develop(folder, Number(values.port ?? 4400));
  say(`${page}\n\nOpen this address in Chrome, Edge or Firefox on this computer. Ctrl+C ends it.`);
  await new Promise((done) => process.once('SIGINT', done));
  await close();
  return 0;
}

/** Serves the work and the page around it, and follows the changes in the folder. */
export async function develop(folder: string, port: number) {
  let work = await openWork(folder);
  if (work.fingerprint !== null)
    throw new Error(`${folder} is a file. This command plays a folder.`);
  const server = await serve({ page: { html: PAGE, script: 'dev.js' }, port }).catch((error) => {
    throw error.code === 'EADDRINUSE'
      ? new Error(`Something else uses the port ${port}. --port names another one.`)
      : error;
  });
  const draft: Draft = { key: '', contents: work.contents, ways: [], problems: [] };
  let previews: Added[] = [];
  const site: Site = { work, start: draft, notice: (noticed) => tell(main, noticed) };
  const main = server.add(site, 'work');
  const tell = (at: Added, noticed: Parameters<Site['notice']>[0]) => {
    const { text, file, line: number } = sentence(noticed, at.origin);
    main.tell({ says: `${text}${file ? ` (${file}${number ? `:${number}` : ''})` : ''}` });
  };

  function lay({ contents }: Work) {
    for (const old of previews) old.remove();
    // A preview never finds what the whole work keeps in the browser, so each has an address of its own (PRE-5).
    previews = (contents.previews ?? []).map((preview, i) => {
      const at: Added = server.add(
        {
          work,
          start: {},
          ...(preview.files && { only: new Set(preview.files) }),
          notice: (noticed) => tell(at, noticed),
        },
        `preview-${i + 1}`
      );
      return at;
    });
    const whole: Way = {
      name: 'The whole work',
      origin: main.origin,
      entry: contents.entry,
      preview: null,
      chapter: null,
    };
    draft.key = `folder ${resolve(folder)}`;
    draft.contents = contents;
    draft.ways = [
      whole,
      ...(contents.chapters ?? []).map(({ id, title, entry }) => ({
        ...whole,
        name: `Chapter: ${title}`,
        entry,
        chapter: id,
      })),
      ...(contents.previews ?? []).map(({ id, title, entry }, i) => ({
        ...whole,
        name: `Preview: ${title}`,
        origin: previews[i]!.origin,
        entry,
        preview: id,
      })),
    ];
  }

  async function check() {
    const { problems } = await checkDraft((await filesIn(folder)).files);
    draft.problems = problemLines(problems).map((text) => text.trim());
  }

  async function change() {
    try {
      work = site.work = await openWork(folder);
    } catch (error) {
      if (!(error instanceof WorkError)) throw error;
      // In the middle of a change, or a mistake in ayr.json. The page keeps what it has.
      return main.tell({ says: error.message });
    }
    lay(work);
    await check();
    main.tell({ changed: true });
  }

  lay(work);
  await check();
  let waiting: NodeJS.Timeout | undefined;
  let changing = Promise.resolve();
  const watcher = watch(folder, { recursive: true }, (_, name) => {
    if (name && isLeftOver(name.replaceAll('\\', '/'))) return;
    clearTimeout(waiting);
    // An editor writes a file in several steps, and a tool writes several files.
    waiting = setTimeout(() => {
      changing = changing.then(change).catch((error) => say(line((error as Error).message)));
    }, 100);
  });
  return {
    page: main.page,
    close: async () => {
      watcher.close();
      clearTimeout(waiting);
      await server.close();
    },
  };
}

const PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>ayrport dev</title>
<style>
  :root { color-scheme: light dark; font: 15px/1.5 system-ui, sans-serif; }
  * { box-sizing: border-box; }
  body { display: grid; grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr); height: 100vh; margin: 0; }
  header { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px; border-bottom: 1px solid GrayText; }
  h1 { margin: 0 12px 0 4px; font-size: inherit; line-height: 32px; }
  button, select { min-height: 32px; max-width: 100%; padding: 0 12px; font: inherit; }
  button[aria-pressed='true'] { background: CanvasText; color: Canvas; }
  main { display: grid; overflow: auto; background: color-mix(in srgb, CanvasText 12%, Canvas); }
  iframe { display: block; width: var(--width, 100%); height: var(--height, 100%); margin: auto; border: 0; background: Canvas; }
  aside { max-height: 30vh; overflow: auto; padding: 8px 12px; border-top: 1px solid GrayText; }
  h2 { margin: 0; font-size: inherit; }
  ul { margin: 0; padding-left: 20px; overflow-wrap: anywhere; }
</style>
<header>
  <h1></h1>
  <select id="way" aria-label="What to play"></select>
  <select id="screen" aria-label="Size of the screen"></select>
  <button id="again">Start again</button>
  <button id="pause" aria-pressed="false">Pause</button>
  <button id="silent" aria-pressed="false">No sound</button>
  <button id="still" aria-pressed="false">Less motion</button>
  <button id="forget">Forget progress</button>
</header>
<main></main>
<aside>
  <h2>What is wrong with the work</h2><ul id="problems"></ul>
  <h2>What happened</h2><ul id="log" role="log"></ul>
</aside>
<script type="module" src="/dev.js"></script>
</html>
`;
