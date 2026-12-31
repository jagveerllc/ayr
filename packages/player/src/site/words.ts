// What a contents list says, in words for a person.
import type { Board, Contents, ListedFile, Preview } from '@jagveerllc/ayrport-file';
import { desktop } from './desktop.js';

const ACTION: Record<string, string> = {
  play: 'Play',
  read: 'Read',
  watch: 'Watch',
  listen: 'Listen',
  view: 'View',
  explore: 'Explore',
};
export const actionOf = ({ action }: Contents): string => ACTION[action ?? ''] ?? 'Start';
/** The same for the whole of a work, after a preview. */
export const wholeOf = (contents: Contents): string =>
  `${actionOf(contents)}${contents.action === 'listen' ? ' to' : ''} the whole work`;

/** `fullKeyboardControl` as “full keyboard control”. A word that a later version adds reads well in this way too. */
const plain = (word: string) =>
  WORDS[word] ??
  (/^[a-z]+([A-Z][a-z]+)*$/.test(word)
    ? word.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
    : word);

const WORDS: Record<string, string> = {
  fullKeyboardControl: 'all of it with the keyboard',
  fullMouseControl: 'all of it with the mouse',
  fullTouchControl: 'all of it by touch',
  fullSwitchControl: 'all of it with switches',
  fullVideoControl: 'all of it by camera',
  fullVoiceControl: 'all of it by voice',
  noFlashingHazard: 'nothing flashes',
  noMotionSimulationHazard: 'no motion that can make you dizzy',
  noSoundHazard: 'no sound that can be a danger',
  flashing: 'it flashes',
  motionSimulation: 'motion that can make you dizzy',
  sound: 'sound that can be a danger',
  unknownFlashingHazard: 'flashing: not stated',
  unknownMotionSimulationHazard: 'motion: not stated',
  unknownSoundHazard: 'sound: not stated',
  reducedMotion: 'less motion when you ask for it',
  transcript: 'what is said, as text',
  alternativeText: 'text for pictures',
  gamepad: 'gamepad',
  wasm: 'WebAssembly',
  webgl2: '3D graphics (WebGL 2)',
  webgpu: '3D graphics (WebGPU)',
  threads: 'shared memory (threads)',
  'pointer-lock': 'catching the mouse pointer',
  fullscreen: 'the full screen',
  'background-sound': 'sound that goes on when the screen is locked',
  saves: 'keeping your progress',
  settings: 'keeping settings',
  scores: 'keeping scores',
  achievements: 'achievements',
  person: 'a name for you',
};

export const NOT_STATED = 'Not stated';

/** Words of a list as one text. `unknown` in it is a statement: the maker says nothing. */
export const wordsOf = (words: readonly string[], none = 'none'): string => {
  const said = words.filter((word) => word !== 'unknown');
  if (!said.length && words.length) return NOT_STATED;
  const text = said.map((word) => (word === 'none' ? none : plain(word))).join(', ') || none;
  return text[0]!.toUpperCase() + text.slice(1);
};
export const nameOf = plain;

export const audienceOf = ({ content }: Contents): string =>
  ({ everyone: 'Everyone', mature: 'Adults (mature)' })[content.audience as string] ?? NOT_STATED;

const SOUND: Record<string, string> = {
  none: 'It has none',
  optional: 'It works without',
  needed: 'It needs sound',
};
export const soundOf = ({ display }: Contents): string => SOUND[display?.sound ?? ''] ?? NOT_STATED;

const KINDS: [RegExp, one: string, more: string][] = [
  [/^image\//, 'picture', 'pictures'],
  [/^audio\//, 'sound', 'sounds'],
  [/^video\//, 'film', 'films'],
  // Godot packs a whole game into one file.
  [/^pack$/, 'the game itself', 'the game itself'],
  [/^text\/html$/, 'page', 'pages'],
  // JSON often has the words of a work, such as a story’s.
  [/^text\/(?!javascript|css)|^application\/json$/, 'text', 'texts'],
  // Nobody counts how many files a program has.
  [/^text\/|^application\/wasm$/, 'the code', 'the code'],
  [/^font\//, 'typeface', 'typefaces'],
  [/^/, 'other file', 'other files'],
];

/** What these files are, such as “5 pictures, 1 sound, the code”. */
export const kindsOf = (files: ListedFile[]): string => {
  const counts = KINDS.map(() => 0);
  for (const { path, type } of files) {
    const kind = path.endsWith('.pck') ? 'pack' : type;
    counts[KINDS.findIndex(([form]) => form.test(kind))]!++;
  }
  const text = KINDS.flatMap(([, one, more], n) => {
    const count = counts[n]!;
    return count ? [one === more ? one : `${count} ${count === 1 ? one : more}`] : [];
  }).join(', ');
  return text[0]!.toUpperCase() + text.slice(1);
};

export const sizeOf = (bytes: number): string =>
  bytes < 2 ** 20
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 2 ** 20).toFixed(1)} MB`;

const DAY = { day: 'numeric', month: 'long', year: 'numeric' } as const;

/** The day of a time where the person is. A day without a time is the same everywhere. */
export const dayOf = (time: string): string =>
  new Date(time).toLocaleDateString('en', {
    ...DAY,
    ...(/^\d{4}-\d\d-\d\d$/.test(time) && { timeZone: 'UTC' }),
  });

export const momentOf = (time: string): string =>
  new Date(time).toLocaleString('en', { ...DAY, hour: 'numeric', minute: '2-digit' });

/** The app's key for the way back, which no work can keep. */
export const BACK = desktop && (desktop.isMac ? '⌘[' : 'Alt+←');

/** Said before a start and in a pause, because a work can keep keys for itself (ACC-7). */
export const WAY_OUT = `With the keyboard, Shift+Tab leads from the work back to the player. If the work keeps that key for itself, ${
  BACK
    ? `press ${BACK}: then the work waits. Press it again to close the work.`
    : 'minimize this window and open it again, or go to another tab and come back: then the work waits, and you can close it.'
}`;

export const lengthOf = ({ seconds }: Preview): string =>
  seconds < 90 ? `${Math.round(seconds)} seconds` : `${Math.round(seconds / 60)} minutes`;

/** A score as the board wants it shown. */
export function scoreOf({ format, decimals = 0 }: Board, score: number): string {
  if (format !== 'time')
    return (score / 10 ** decimals).toLocaleString('en', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  const all = Math.max(0, Math.round(score / 10));
  const [minutes, seconds] = [Math.floor(all / 6000), (all % 6000) / 100];
  return `${minutes}:${seconds.toFixed(2).padStart(5, '0')}`;
}

/** The title and the description in the person's language, when the file has them, and otherwise as they are. */
export function titleIn(
  contents: Contents,
  languages: readonly string[]
): { title: string; description: string; language: string } {
  const base = (language: string) => language.toLowerCase().split('-')[0];
  const all = Object.entries(contents.translations ?? {});
  for (const wanted of languages) {
    if (base(wanted) === base(contents.language)) break;
    const found =
      all.find(([language]) => language.toLowerCase() === wanted.toLowerCase()) ??
      all.find(([language]) => base(language) === base(wanted));
    if (found) return { ...found[1], language: found[0] };
  }
  return contents;
}
