// What the reader's page is made of, with all of its words. For a story in another language, translate them here.

export const WORDS = {
  next: 'Next',
  more: 'More',
  choose: 'Choose',
  finish: 'Finish',
  replay: 'Replay',
  previous: 'Previous scene',
  contents: 'Contents',
  path: 'Path',
  objects: 'Objects',
  inspected: 'inspected',
  pause: 'Pause',
  resume: 'Resume',
  listen: 'Listen',
  listenAgain: 'Listen again',
  playVoice: 'Play voice',
  voiceOn: 'Voice on',
  settings: 'Reading settings',
  close: 'Close',
  textSize: 'Text size',
  smaller: 'smaller text',
  larger: 'larger text',
  autoplay: 'Auto-advance',
  motion: 'Reduce motion',
  contrast: 'Solid text panel',
  captions: 'Sound captions',
  speed: 'Playback speed',
  keys: 'Use the left and right arrow keys to turn pages. Press Space to pause.',
  decision: 'Your decision',
  reading: 'Reading',
  // What the reader says about the place where the person stopped.
  saving: 'Saving…',
  saved: 'Saved',
  failed: 'Not saved',
  unavailable: 'Not kept',
  elsewhere: 'Another place is saved',
  retry: 'Try again',
  keep: 'Keep this place',
  changed: 'This story has changed since you read it. This is close to where you were.',
  twoPlaces: 'Two reading positions',
  whichPlace: 'You also read this in another window. Which place do you want to keep?',
  keepOther: 'Go on there: ',
  keepThis: 'Stay here: ',
  soundOff: 'The sound is turned off in the player.',
  noVoice: 'Press Play voice to hear it. You can also go on reading.',
  cantOpen: 'This story can’t be opened.',
};

const SHAPES = {
  book: '<path d="M12 6c-2.8-2-6.4-2-10-1v14c3.6-1 7.2-1 10 1 2.8-2 6.4-2 10-1V5c-3.6-1-7.2-1-10 1v14"/>',
  pause: '<path stroke-width="2.8" d="M8 5v14m8-14v14"/>',
  play: '<path d="m7 4 12 8-12 8z" fill="currentColor"/>',
  right: '<path d="M3 12h18m-8-8 8 8-8 8"/>',
  left: '<path d="M21 12H3m8-8-8 8 8 8"/>',
  bookmark: '<path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z"/><path d="m9 9 2 2 4-4"/>',
  listen:
    '<path d="M3 16v-5a9 9 0 0 1 18 0v5M3 15q0-3 3-3h2v9H6q-3 0-3-3zm18 0q0-3-3-3h-2v9h2q3 0 3-3z"/>',
  wave: '<path d="M3 10v4m4-8v12m5-15v18m5-13v8m4-6v4"/>',
  replay: '<path d="M3 4v6h6M3 10a9 9 0 1 1 1 7"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  reveal:
    '<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  star: '<path d="M12 0l1.8 9 5.7-4.5-4.5 5.7 9 1.8-9 1.8 4.5 5.7-5.7-4.5L12 24l-1.8-9-5.7 4.5L9 13.8 0 12l9-1.8-4.5-5.7L10.2 9Z" fill="currentColor" stroke="none"/>',
};

export const icon = (name) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${SHAPES[name]}</svg>`;

const closing = `<button class="close round" aria-label="${WORDS.close}">${icon('close')}</button>`;

export const PAGE = `
  <div id="art" role="img"></div>
  <div class="shade"></div>
  <div id="visual" hidden><div id="figure"></div></div>
  <header>
    <button id="contents" aria-haspopup="dialog">${icon('book')} <span id="counter"></span></button>
    <span id="save" role="status"></span>
    <button id="adopt" hidden>${WORDS.keep}</button>
    <button id="retry" hidden>${WORDS.retry}</button>
    <button id="settings" class="round" aria-label="${WORDS.settings}" aria-haspopup="dialog" title="${WORDS.settings}">Aa</button>
    <button id="pause" class="round"></button>
  </header>
  <div class="reading">
    <article tabindex="0" aria-labelledby="heading">
      <div class="eyebrow">${icon('star')}<span id="label"></span></div>
      <h1 id="heading"></h1>
      <p id="by" hidden></p>
      <div id="passage"></div>
      <div id="captions" hidden></div>
      <button id="inspect" aria-haspopup="dialog" hidden></button>
      <button id="reveal" hidden>${icon('reveal')} <span></span></button>
      <div id="discovery" aria-live="polite"></div>
      <div id="choices" role="group" aria-label="${WORDS.decision}" hidden></div>
    </article>
  </div>
  <footer>
    <div class="progress" aria-hidden="true"></div>
    <nav aria-label="${WORDS.reading}">
      <button id="previous" class="round" aria-label="${WORDS.previous}" title="${WORDS.previous}">${icon('left')}</button>
      <button id="listen"></button>
      <button id="next" class="primary"></button>
    </nav>
  </footer>
  <span id="announcement" class="visually-hidden" aria-live="polite"></span>
  <span id="notice" role="status" hidden></span>
  <dialog id="options" aria-labelledby="options-title">
    <h2 id="options-title">${WORDS.settings}</h2>
    ${closing}
    <div class="line"><span>${WORDS.textSize}</span>
      <button id="smaller" aria-label="A−, ${WORDS.smaller}">A−</button>
      <output id="size"></output>
      <button id="larger" aria-label="A+, ${WORDS.larger}">A+</button>
    </div>
    <label class="line">${WORDS.autoplay}<input id="autoplay" type="checkbox" role="switch"></label>
    <label class="line">${WORDS.motion}<input id="motion" type="checkbox" role="switch"></label>
    <label class="line">${WORDS.contrast}<input id="contrast" type="checkbox" role="switch"></label>
    <label class="line" id="caption-row">${WORDS.captions}<input id="caption-switch" type="checkbox" role="switch"></label>
    <label class="line" id="pace">${WORDS.speed}
      <select id="speed">
        ${[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((rate) => `<option value="${rate}">${rate}×</option>`).join('')}
      </select>
    </label>
    <p id="shortcuts">${WORDS.keys}</p>
  </dialog>
  <dialog id="chapters" aria-labelledby="chapter-title">
    <h2 id="chapter-title">${WORDS.contents}</h2>
    ${closing}
    <ol></ol>
  </dialog>
  <dialog id="inventory" aria-labelledby="inventory-title">
    <h2 id="inventory-title"></h2>
    ${closing}
    <div id="objects"></div>
    <p id="object-text" aria-live="polite"></p>
  </dialog>
  <dialog id="conflict" aria-labelledby="conflict-title">
    <h2 id="conflict-title">${WORDS.twoPlaces}</h2>
    <p>${WORDS.whichPlace}</p>
    <button id="remote"></button><button id="local"></button>
  </dialog>`;
