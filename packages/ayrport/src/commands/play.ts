import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { type PlayerServer, servePlayer } from '@jagveerllc/ayrport-player/serve';
import { line, say } from '../print.js';

/** Always the same, because a browser keeps the progress for this address and no other. */
const PORT = 4297;

export const HELP = `ayrport play [file]

Opens an .ayr file in the player, in your browser. The player runs on this computer, and needs no network. It ends with Ctrl+C.

  --port <number>   the port of the player's address (${PORT}). Your progress belongs to it
  --no-open         only print the address`;

const OPENERS: Partial<Record<NodeJS.Platform, [string, ...string[]]>> = {
  darwin: ['open'],
  win32: ['rundll32', 'url.dll,FileProtocolHandler'],
};

function openBrowser(address: string) {
  const [command, ...args] = OPENERS[process.platform] ?? ['xdg-open'];
  // Without one, the person has the address.
  spawn(command, [...args, address], { stdio: 'ignore', detached: true })
    .on('error', () => {})
    .unref();
}

async function serve(port: number, chosen: boolean): Promise<PlayerServer> {
  try {
    return await servePlayer({ port });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    if (chosen) throw new Error(`Another program has the port ${port}.`);
    say(
      `Another program has the port ${port}, so the player has a new address, without your progress from before.`
    );
    return servePlayer();
  }
}

export async function run(args: string[]): Promise<number> {
  const {
    values,
    positionals: [file, ...more],
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      port: { type: 'string' },
      'no-open': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || more.length) {
    say(HELP);
    return values.help ? 0 : 2;
  }
  const port = Number(values.port ?? PORT);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error('--port needs a number up to 65535.');
  if (file) {
    const found = await stat(file).catch(() => null);
    if (!found) throw new Error(`${line(file)} isn't there.`);
    if (!found.isFile())
      throw new Error(`${line(file)} is a folder. \`ayrport pack\` makes an .ayr file of it.`);
  }

  const server = await serve(port, values.port !== undefined);
  const address = file ? server.give(resolve(file)) : server.address;
  say(`The player is at ${address}\nIt ends with Ctrl+C.`);
  if (!values['no-open']) openBrowser(address);
  await new Promise((end) => process.once('SIGINT', end).once('SIGTERM', end));
  await server.close();
  return 0;
}
