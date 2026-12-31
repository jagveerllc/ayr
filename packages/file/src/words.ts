// The words that the specification and the vocabularies it points to have for the lists of the contents list. A reader ignores
// others (VER-4), and a program that checks files warns about them, because most are typing mistakes (VER-10).

/** contents.md, "What the work is". */
export const ACTIONS = ['play', 'read', 'watch', 'listen', 'view', 'explore'];
export const CATEGORIES = [
  'game',
  'story',
  'poem',
  'comic',
  'picture',
  'animation',
  'music',
  'audio',
  'film',
  'lesson',
  'tool',
];
/** contents.md, "Before it starts". */
export const INPUTS = ['keyboard', 'mouse', 'touch', 'gamepad'];
/** playing.md, "Features". */
export const FEATURES = [
  'wasm',
  'webgl2',
  'webgpu',
  'gamepad',
  'pointer-lock',
  'fullscreen',
  'background-sound',
  'threads',
];
/** messages.md, "Services". */
export const SERVICES = ['saves', 'settings', 'scores', 'achievements', 'person'];

/** The Schema.org Accessibility Properties Vocabulary of 9 December 2024. */
export const ACCESS = {
  features: [
    'none',
    'unknown',
    'annotations',
    'ARIA',
    'bookmarks',
    'index',
    'pageBreakMarkers',
    'pageNavigation',
    'printPageNumbers',
    'readingOrder',
    'structuralNavigation',
    'tableOfContents',
    'taggedPDF',
    'alternativeText',
    'audioDescription',
    'captions',
    'closedCaptions',
    'describedMath',
    'longDescription',
    'openCaptions',
    'signLanguage',
    'transcript',
    'displayTransformability',
    'synchronizedAudioText',
    'timingControl',
    'unlocked',
    'ChemML',
    'latex',
    'latex-chemistry',
    'MathML',
    'MathML-chemistry',
    'ttsMarkup',
    'highContrastAudio',
    'highContrastDisplay',
    'largePrint',
    'braille',
    'tactileGraphic',
    'tactileObject',
    'fullRubyAnnotations',
    'horizontalWriting',
    'rubyAnnotations',
    'verticalWriting',
    'withAdditionalWordSegmentation',
    'withoutAdditionalWordSegmentation',
    // From accessibility.md. The vocabulary has no word for it.
    'reducedMotion',
  ],
  hazards: [
    'none',
    'unknown',
    'flashing',
    'motionSimulation',
    'sound',
    'noFlashingHazard',
    'noMotionSimulationHazard',
    'noSoundHazard',
    'unknownFlashingHazard',
    'unknownMotionSimulationHazard',
    'unknownSoundHazard',
  ],
  controls: [
    'none',
    'unknown',
    'fullKeyboardControl',
    'fullMouseControl',
    'fullSwitchControl',
    'fullTouchControl',
    'fullVideoControl',
    'fullVoiceControl',
  ],
};

/** The IPTC's list of digital source types. */
export const SOURCE_TYPES = [
  'algorithmicMedia',
  'algorithmicallyEnhanced',
  'composite',
  'compositeCapture',
  'compositeSynthetic',
  'compositeWithTrainedAlgorithmicMedia',
  'computationalCapture',
  'dataDrivenMedia',
  'digitalArt',
  'digitalCapture',
  'digitalCreation',
  'humanEdits',
  'minorHumanEdits',
  'negativeFilm',
  'positiveFilm',
  'print',
  'screenCapture',
  'softwareImage',
  'trainedAlgorithmicMedia',
  'virtualRecording',
];

/** The word that somebody probably meant: the nearest, when it differs in one or two letters. */
export function meant(word: string, known: readonly string[]): string | null {
  const most = word.length < 5 ? 1 : 2;
  let best: string | null = null;
  let least = most + 1;
  for (const other of known) {
    const away = distance(word.toLowerCase(), other.toLowerCase());
    if (away < least) [best, least] = [other, away];
  }
  return best;
}

/** How many letters have to be added, taken away or changed to get from one word to the other. */
function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return Infinity;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(
        Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
      );
    row = next;
  }
  return row[b.length]!;
}
