// What a person does with a work, written down: the route that a test takes. It is data and never code, because it can come
// from an AI model or from a stranger.

/** What to press: its name or words on the screen, a CSS selector, or a place in percent of the screen from the top left. */
export type Target = string | { css: string } | { at: [number, number] };

export type Condition =
  | { text: string }
  | { gone: string }
  /** `true` for any end. */
  | { finished: true | 'won' | 'lost' | 'completed' }
  /** The number that an element shows or holds. */
  | { value: Target; atLeast?: number; atMost?: number };

export type Step = {
  /** Only on this screen, such as `phone`. Without it, on all of them. */
  on?: string;
} & (
  | { tap: Target }
  /** A key by its name in the browser, such as `ArrowRight`. `hold` is in milliseconds. */
  | { press: string; times?: number; hold?: number }
  | { type: string; into?: Target }
  /** From one thing to another, or by a part of the screen in percent. */
  | { drag: Target; to?: Target; by?: [number, number] }
  /** Down by so many screens, or up when it is negative. */
  | { scroll: number }
  /** Milliseconds, or until something is so. */
  | { wait: number | Condition }
  | { repeat: Step[]; until: Condition; atMost?: number }
  | { expect: Condition }
  | { picture: string }
  /** What the player tells the work. */
  | { player: 'pause' | 'resume' | 'sound on' | 'sound off' | 'closing' }
);

const ACTIONS = [
  'tap',
  'press',
  'type',
  'drag',
  'scroll',
  'wait',
  'repeat',
  'expect',
  'picture',
  'player',
];
const EVENTS = ['pause', 'resume', 'sound on', 'sound off', 'closing'];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown, from: number, to: number): value is number =>
  typeof value === 'number' && value >= from && value <= to;
const isPair = (value: unknown, from: number, to: number) =>
  Array.isArray(value) && value.length === 2 && value.every((part) => isNumber(part, from, to));
const isText = (value: unknown) =>
  typeof value === 'string' && value !== '' && value.length <= 1000;

function isTarget(value: unknown): value is Target {
  return (
    isText(value) || (isObject(value) && (isText(value['css']) || isPair(value['at'], 0, 100)))
  );
}

function isCondition(value: unknown): value is Condition {
  if (!isObject(value)) return false;
  if ('value' in value)
    return (
      isTarget(value['value']) &&
      ['atLeast', 'atMost'].some((name) => typeof value[name] === 'number')
    );
  if ('finished' in value)
    return [true, 'won', 'lost', 'completed'].includes(value['finished'] as string);
  return isText(value['text']) || isText(value['gone']);
}

/** The route in a file, or an error that says which step is wrong. */
export function readRoute(value: unknown): Step[] {
  let count = 0;
  const check = (steps: unknown, where: string) => {
    if (!Array.isArray(steps) || !steps.length) throw new Error(`${where} isn't a list of steps.`);
    steps.forEach((step: unknown, index) => {
      const name = `${where} ${index + 1}`;
      if (++count > 1000) throw new Error('A route has at most 1,000 steps.');
      if (!isObject(step)) throw new Error(`${name} isn't an object.`);
      const [action, ...more] = ACTIONS.filter((known) => known in step);
      if (!action || more.length) throw new Error(`${name} needs one of ${ACTIONS.join(', ')}.`);
      const given = step[action];
      const right: Record<string, () => boolean> = {
        tap: () => isTarget(given),
        press: () =>
          isText(given) &&
          isNumber(step['times'] ?? 1, 1, 1000) &&
          isNumber(step['hold'] ?? 0, 0, 10_000),
        type: () =>
          typeof given === 'string' && given.length <= 1000 && isTarget(step['into'] ?? '?'),
        drag: () => isTarget(given) && (isTarget(step['to']) || isPair(step['by'], -100, 100)),
        scroll: () => isNumber(given, -100, 100),
        wait: () => isNumber(given, 0, 60_000) || isCondition(given),
        repeat: () => isCondition(step['until']) && isNumber(step['atMost'] ?? 1, 1, 1000),
        expect: () => isCondition(given),
        picture: () => typeof given === 'string' && /^[\w -]{1,60}$/.test(given),
        player: () => EVENTS.includes(given as string),
      };
      if (!right[action]!())
        throw new Error(`${name} has a wrong ${action}: ${JSON.stringify(step).slice(0, 200)}`);
      if (action === 'repeat') check(given, `${name}, repeated step`);
    });
  };
  check(value, 'step');
  return value as Step[];
}

/** A step or a condition in a few words, for a report. */
export function say(step: Step | Condition | Target): string {
  if (typeof step === 'string') return `"${step}"`;
  return JSON.stringify(step).slice(0, 160);
}
