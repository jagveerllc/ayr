// What a test found. A program, a person and an AI model read it, so it is short, and each problem is one sentence.
import type { Survey } from './survey.js';

/**
 * - `script`: the work's code failed, or wrote an error to the console
 * - `file`: a file isn't there or is damaged
 * - `blocked`: the work tried something that no work can do
 * - `message`: a message to the player, or what the work uses, isn't what the format says
 * - `start`: the work didn't start
 * - `step`: a step of the route couldn't be done
 * - `end`: the work didn't come to its end
 * - `layout`: something can't be read, seen or pressed on this screen
 * - `picture`: the screen is empty, or no picture of it could be made
 */
export type Kind =
  'script' | 'file' | 'blocked' | 'message' | 'start' | 'step' | 'end' | 'layout' | 'picture';

export interface Problem {
  kind: Kind;
  /** A `warning` is worth a look and doesn't fail the test. */
  severity: 'error' | 'warning';
  text: string;
  /** The rule of the specification that the work breaks. */
  rule?: string;
  file?: string;
  line?: number;
  /** The first picture that shows it. */
  picture?: string;
  /** Milliseconds after the start, and how often it happened. */
  at: number;
  times: number;
}

export interface Picture {
  name: string;
  /** The name of the file, when the pictures are kept. */
  file: string;
  at: number;
  page: string;
  text: string;
  controls: Survey['controls'];
}

export interface Finished {
  result: string;
  details?: unknown;
  at: number;
  /** How many taps, keys and drags came before. */
  actions: number;
}

export interface Run {
  screen: string;
  width: number;
  height: number;
  /** The preview that was played, or `null` for the whole work. */
  preview: string | null;
  /** `route`: the given steps. `alone`: the script pressed what it found. `again`: only opened, with what was saved. */
  played: 'route' | 'alone' | 'again';
  ok: boolean;
  started: boolean;
  /** Milliseconds until the work said `ready` or its page had loaded. */
  startedAfter: number | null;
  finished: Finished | null;
  /** The steps of the route that were done, or everything that the script did alone. */
  did: string[];
  problems: Problem[];
  pictures: Picture[];
  /** Controls that were on the screen and never pressed. */
  untried: string[];
  /** How often the work used each request of the player. */
  requests: Record<string, number>;
  /** Whether a sound or film played, or the work's own sound output ran. */
  sound: boolean;
  seconds: number;
}

export interface Report {
  work: { name: string; title: string; version: string | null; fingerprint: string | null };
  tested: { by: string; browser: string; on: string };
  ok: boolean;
  runs: Run[];
}

const mark = (ok: boolean) => (ok ? 'ok  ' : 'FAIL');

/** The report for a person at a terminal. */
export function summary(report: Report): string {
  const lines = [`${mark(report.ok)} ${report.work.title} ${report.work.version ?? ''}`.trimEnd()];
  for (const run of report.runs) {
    const what = run.preview
      ? `, preview ${run.preview}`
      : run.played === 'again'
        ? ', opened again'
        : '';
    const end = run.finished
      ? `${run.finished.result} after ${(run.finished.at / 1000).toFixed(1)} s`
      : run.played === 'again'
        ? ''
        : 'no end';
    const start = run.started
      ? `started in ${((run.startedAfter ?? 0) / 1000).toFixed(1)} s`
      : 'did not start';
    lines.push(
      `  ${mark(run.ok)} ${run.screen}${what}: ${[start, end].filter(Boolean).join(', ')}, ${run.pictures.length} pictures`
    );
    for (const problem of run.problems) {
      const where = problem.file
        ? ` (${problem.file}${problem.line ? `:${problem.line}` : ''})`
        : '';
      const often = problem.times > 1 ? ` (${problem.times} times)` : '';
      const rule = problem.rule ? ` [${problem.rule}]` : '';
      lines.push(`       ${problem.severity}: ${problem.text}${where}${often}${rule}`);
    }
  }
  return lines.join('\n');
}
