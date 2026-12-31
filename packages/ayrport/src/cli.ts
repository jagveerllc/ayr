#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { Tester, readRoute, summary } from './play/index.js';

const HELP = `ayrport test <file or folder>...

Plays works on a computer's screen and on a phone's, and says what goes wrong. Exits with 1 when something did.

  --out <folder>       keep the report (report.json) and the pictures, in a folder for each work
  --route <file>       the steps to take, as JSON. Without it, the script presses what it finds
  --to-the-end         fail when the work never says that it is finished
  --everything         press everything once, also after the end
  --only-start         only open the work and look at it
  --previews           play all previews too
  --preview <id>       play only this preview, may be repeated
  --screen <name>      wide, phone, sideways, or a size such as 320x640, may be repeated
  --seconds <number>   how long the script plays alone on each screen (60)
  --start <seconds>    how long a work may take to start (30)
  --at-once <number>   how many works to play at the same time (1)
  --browser <path>     the Chromium, Chrome or Edge to use (or the variable CHROME)
  --no-sandbox         for a container: run the browser without its own sandbox
  --show               show the browser
  --json               print the reports as JSON`;

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      route: { type: 'string' },
      'to-the-end': { type: 'boolean' },
      everything: { type: 'boolean' },
      'only-start': { type: 'boolean' },
      previews: { type: 'boolean' },
      preview: { type: 'string', multiple: true },
      screen: { type: 'string', multiple: true },
      seconds: { type: 'string' },
      start: { type: 'string' },
      'at-once': { type: 'string' },
      browser: { type: 'string' },
      'no-sandbox': { type: 'boolean' },
      show: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, ...works] = positionals;
  if (values.help || command !== 'test' || !works.length) {
    console.log(HELP);
    return values.help ? 0 : 2;
  }
  const number = (name: 'seconds' | 'start' | 'at-once') => {
    const value = values[name];
    if (value === undefined) return undefined;
    if (!(Number(value) > 0)) throw new Error(`--${name} needs a number.`);
    return Number(value);
  };
  const route = values.route && readRoute(JSON.parse(await readFile(values.route, 'utf8')));
  const seconds = number('seconds');
  const startWithin = number('start');
  const tester = await Tester.open({
    ...((values.browser ?? process.env['CHROME']) && {
      browser: (values.browser ?? process.env['CHROME'])!,
    }),
    show: values.show ?? false,
    noSandbox: values['no-sandbox'] ?? false,
  });
  let failed = false;
  try {
    const next = works.values();
    const worker = async () => {
      for (const path of next) {
        try {
          const report = await tester.test(path, {
            ...(route && { route }),
            ...(values.screen && { screens: values.screen }),
            ...(values.preview
              ? { previews: values.preview, onlyPreviews: true }
              : { previews: values.previews ?? false }),
            ...(seconds && { seconds }),
            ...(startWithin && { startWithin }),
            ...(values.out && {
              out:
                works.length > 1
                  ? join(values.out, basename(path).replace(/\.ayr$/i, ''))
                  : values.out,
            }),
            toTheEnd: values['to-the-end'] ?? false,
            everything: values.everything ?? false,
            onlyStart: values['only-start'] ?? false,
          });
          failed ||= !report.ok;
          console.log(values.json ? JSON.stringify(report) : summary(report));
        } catch (error) {
          failed = true;
          console.error(`FAIL ${path}: ${(error as Error).message}`);
        }
      }
    };
    await Promise.all(Array.from({ length: number('at-once') ?? 1 }, worker));
  } finally {
    await tester.close();
  }
  return failed ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error((error as Error).message);
    process.exit(2);
  }
);
