#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { line, say } from './print.js';

const HELP = `ayrport <command>

For .ayr files of the Ayrport format: a game, a story, a picture or a piece of music as one file.

  new <template> <folder>     start a poem, a gallery, a track, a story, a game or an app
  dev <folder>                play a work while you make it
  check <file or folder>...   say what is wrong with a work, and what could be better
  pack <folder>               make an .ayr file from a folder
  test <file or folder>...    play a work, and say what goes wrong
  play [file]                 open an .ayr file in the player, in your browser
  publish <file>...           send .ayr files to an Ayrport, and make them the versions that people get

ayrport <command> --help tells more about each, and ayrport --version which one this is. They end with 0 when all is well, with 1 when
a work has a problem, and with 2 when they can't run.`;

const COMMANDS: Record<string, () => Promise<{ run(args: string[]): Promise<number> }>> = {
  new: () => import('./commands/new.js'),
  dev: () => import('./commands/dev.js'),
  check: () => import('./commands/check.js'),
  pack: () => import('./commands/pack.js'),
  test: () => import('./commands/testing.js'),
  play: () => import('./commands/play.js'),
  publish: () => import('./commands/publish.js'),
};

async function main([name, ...args]: string[]): Promise<number> {
  const command = Object.hasOwn(COMMANDS, name ?? '') && COMMANDS[name!];
  if (command) return (await command()).run(args);
  if (/^(-v|--version|version)$/.test(name ?? '')) {
    const about = await readFile(new URL('../package.json', import.meta.url), 'utf8');
    say(JSON.parse(about).version);
    return 0;
  }
  if (name && !/^(-h|--help|help)$/.test(name)) say(`There is no command "${line(name)}".\n`);
  say(HELP);
  return name && /^(-h|--help|help)$/.test(name) ? 0 : 2;
}

main(process.argv.slice(2)).then(
  // Not before everything is written: a pipe can still be busy with it.
  (code) => process.stdout.write('', () => process.exit(code)),
  (error) => {
    console.error(line((error as Error).message));
    process.exit(2);
  }
);
