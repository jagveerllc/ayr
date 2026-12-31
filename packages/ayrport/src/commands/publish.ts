import { stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { type Problem, check, compareVersions } from '@jagveerllc/ayrport-file';
import { fileAt } from '../disk.js';
import { RULES, json, line, problemLines, say, sizeOf, titleOf } from '../print.js';
import { NotTaken, Server, type Title } from '../server.js';

export const HELP = `ayrport publish <file>... --url <address>

Sends .ayr files to an Ayrport, and makes each the version that people get. It checks a file first and sends nothing when something is
wrong. The id in the file says which title it belongs to. A title that people can open already changes at once. A new one stays private
until you say who may open it, here or there.

It needs an API key of your workspace there, in the environment variable AYRPORT_API_KEY. A key that may read and write is enough to
send a file. To make it the version that people get, the key also has to be allowed to publish.

  --url <address>     where the app is. The variable AYRPORT_URL can say it too
  --to <who>          publish it for them: public, unlisted (everybody who has the link) or team
  --draft             only send it. People go on getting the version that they have
  --replace           go back to an older version than the one that people have
  --timeout <time>    how many seconds a file may take, 900 without it
  --json              print one line of JSON for each file`;

const AUDIENCES: Record<string, Title['audience']> = {
  public: 'Public',
  unlisted: 'Unlisted',
  team: 'Team',
};
/** Where a key may go without TLS: nowhere but this computer. */
const HERE = /^(localhost|127(\.\d+){3}|\[::1\]|.+\.localhost)$/;

/** What `--json` prints. */
interface Said {
  file: string;
  ok: boolean;
  title?: unknown;
  version?: unknown;
  /** The title there, and the version. */
  work?: string;
  release?: string;
  /** Whether people get this version now, and where. */
  live?: boolean;
  address?: string;
  problems?: Problem[];
  /** Why the server didn't take it, and its word for it. */
  refused?: string;
  code?: string;
}

interface Wishes {
  to?: Title['audience'];
  draft?: boolean;
  replace?: boolean;
  seconds: number;
}

export async function run(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      url: { type: 'string' },
      to: { type: 'string' },
      draft: { type: 'boolean' },
      replace: { type: 'boolean' },
      timeout: { type: 'string' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || !positionals.length) {
    say(HELP);
    return values.help ? 0 : 2;
  }
  const { to, draft, replace } = values;
  if (to !== undefined && !Object.hasOwn(AUDIENCES, to))
    throw new Error(`--to is ${Object.keys(AUDIENCES).join(', ')}, and not ${to}.`);
  if (to && draft) throw new Error('--draft publishes nothing, so --to has no meaning beside it.');
  const seconds = Number(values.timeout ?? 900);
  if (!(seconds >= 1 && seconds <= 86_400)) throw new Error('--timeout needs a number of seconds.');
  const address = addressOf(values.url ?? process.env.AYRPORT_URL);
  const key = process.env.AYRPORT_API_KEY;
  if (!key) throw new Error('The variable AYRPORT_API_KEY has to have an API key.');
  if (!/^[\w.~+/=-]+$/.test(key)) throw new Error("What is in AYRPORT_API_KEY isn't an API key.");

  // On the other channel, so that a program can read what comes out.
  const server = new Server(address, key, (text) => console.error(line(text)));
  const wishes = { to: to ? AUDIENCES[to] : undefined, draft, replace, seconds };
  let [failed, greeted, explained] = [false, false, false];
  for (const path of positionals) {
    const said = await publish(path, wishes, server, async () => {
      if (!greeted) await server.greet(seconds);
      greeted = true;
    });
    failed ||= !said.ok;
    explained ||= !!said.problems;
    say(values.json ? json(said) : lines(said, wishes));
  }
  if (explained && !values.json) say(RULES);
  return failed ? 1 : 0;
}

function addressOf(text: string | undefined): string {
  if (!text) throw new Error('--url has to say where the Ayrport is.');
  const address = URL.canParse(text) ? new URL(text) : null;
  if (!address || !/^https?:$/.test(address.protocol)) throw new Error(`${text} isn't an address.`);
  if (address.username || address.password)
    throw new Error('The address has a name or a password in it. The key says who you are.');
  if (address.protocol === 'http:' && !HERE.test(address.hostname))
    throw new Error(
      'The address has to begin with https://, or everybody on the way can read your key.'
    );
  return address.origin;
}

async function publish(
  path: string,
  { to, draft, replace, seconds }: Wishes,
  server: Server,
  greet: () => Promise<void>
): Promise<Said> {
  const found = await stat(path).catch(() => null);
  if (!found) throw new Error(`${path} isn't there.`);
  if (!found.isFile())
    throw new Error(`${path} is a folder. \`ayrport pack\` makes an .ayr file of it.`);
  const file = await fileAt(path);
  const said: Said = { file: path, ok: false };
  try {
    const { ok, contents, problems } = await check(file);
    Object.assign(said, { title: contents?.title, version: contents?.version });
    if (!ok) return { ...said, problems };
    await greet();
    console.error(`Sending ${line(path)}, ${sizeOf(file.size)}`);
    const { title: work, version: release } = await server.send(file, seconds);
    Object.assign(said, { work, release, address: `${server.address}/artifacts/${work}` });
    if (!draft) {
      const { activeReleaseId: before } = await server.title(work);
      const number = before && before !== release && (await server.numberOf(work, before));
      if (number && !replace && compareVersions(number, contents!.version!) > 0)
        throw new NotTaken(
          `People have ${number}, which is newer. Go back to this one with --replace.`
        );
      await server.change(work, '/active-release', ({ activeReleaseId }) =>
        activeReleaseId === release ? null : { releaseId: release }
      );
      if (to) {
        await server.change(work, '', ({ audience }) =>
          audience === to ? null : { audience: to }
        );
        await server.change(work, '/publication', ({ isPublished }) =>
          isPublished ? null : { published: true }
        );
      }
    }
    const { isPublished, activeReleaseId } = await server.title(work);
    return { ...said, ok: true, live: isPublished && activeReleaseId === release };
  } catch (error) {
    if (!(error instanceof NotTaken)) throw error;
    return { ...said, refused: error.message, code: error.code };
  } finally {
    await file.close();
  }
}

function lines(
  { file, ok, work, live, address, problems, refused, code, ...about }: Said,
  { draft }: Wishes
) {
  const title = titleOf(about);
  const named = title ? `${title} (${line(file)})` : line(file);
  if (problems)
    return [`FAIL ${named}`, ...problemLines(problems), '     Nothing was sent.'].join('\n');
  if (!ok)
    return [
      `FAIL ${named}`,
      `     error: ${line(refused!)}${code ? ` [${line(code)}]` : ''}`,
      ...(work ? ['     The file is there. Studio shows which version people get.'] : []),
    ].join('\n');
  if (live) return `ok   ${named}: ${line(address!)}`;
  return `ok   ${named} is there, and ${
    draft
      ? "people don't get it yet"
      : 'only its editors can open it. Say who else may with --to, or in Studio'
  }.`;
}
