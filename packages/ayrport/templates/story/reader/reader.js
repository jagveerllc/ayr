// Shows the story of story.json: its scenes with their pictures and recordings, its choices, and the place where the person
// stopped. Another story needs no change here. All of its words are shown as text, never as HTML.
import { connect } from '../ayrport.js';
import * as narration from './narration.js';
import { PAGE, WORDS, icon } from './page.js';
import { faultOf, placeIn, scenesBetween } from './story.js';

const root = document.getElementById('reader');
const address = new URLSearchParams(location.search);
const preview = address.get('preview');
const [player, text] = await Promise.all([
  connect({ preview }),
  fetch('story.json').then((answer) => answer.text()),
]);

// A preview is a few scenes, such as ?preview=light&from=window&to=door.
const [from, to] = [address.get('from'), address.get('to')];
let story;
let scenes;
let fault;
try {
  story = JSON.parse(text);
  fault = faultOf(story);
  if (!fault) scenes = preview ? scenesBetween(story, from, to) : story.scenes;
  if (scenes?.length === 0) fault = `The preview finds no way from "${from}" to "${to}".`;
} catch (error) {
  fault = error.message;
}
if (fault) {
  root.role = 'alert';
  root.textContent = WORDS.cantOpen;
  throw new Error(`story.json: ${fault}`);
}

// Scripts for the art and the sound of a story can read it here too.
const data = document.createElement('script');
data.type = 'application/json';
data.id = 'story-data';
data.textContent = text;
document.body.append(data);

root.innerHTML = PAGE;
root.dir = story.direction ?? (/^(ar|fa|he|ur)(-|$)/.test(story.language) ? 'rtl' : 'ltr');

const get = (id) => root.querySelector(`#${id}`);
/** Writes into a button what isn't there yet. A press on what is replaced meanwhile wouldn't count. */
const fill = (button, html) => {
  if (button.dataset.filled !== html) button.innerHTML = button.dataset.filled = html;
};
const page = root.querySelector('article');
const allScenes = new Map(story.scenes.map((scene) => [scene.id, scene]));
const first = preview ? scenes[0].id : story.start;
const branching = !preview && scenes.some((scene) => scene.choices);
const hasVoice = scenes.some((scene) => scene.audio);
const audio = hasVoice && (globalThis.StoryAudio ?? narration).mount({ onEnded, onError });

root.dataset.branching = branching;
root.dataset.mode = preview ? 'excerpt' : 'full';
get('caption-row').hidden = !scenes.some((scene) => scene.captions);
get('pace').hidden = !hasVoice;

let art, current, index, revealed;
/** Whether the story goes on now: nothing is in front of it, and nobody paused it. */
let active = false;
let paused = false;
let dialog = null;
/** The last scene is there, and for how many seconds. */
let complete = false;
let shown = 0;
let history = [];
let choiceIds = [];
let inspected = new Set();

// --- The place where the person stopped ---

/** Whether the place is saved. Not while a person only looks at a chapter and has another place already. */
let keeps = !preview;
let conflict = false;
let lastSave = 0;

function snapshot() {
  const { top } = page.getBoundingClientRect();
  const paragraphs = [...get('passage').children];
  const visible = paragraphs.find((one) => one.getBoundingClientRect().bottom > top);
  return {
    sceneId: current.id,
    chapterId: current.chapterId ?? current.id,
    paragraphId: (visible ?? paragraphs.at(-1))?.dataset.anchor ?? null,
    history,
    choiceIds,
    inspected: [...inspected],
    revealed,
    offsetSeconds: voiceTime(),
  };
}

async function save() {
  if (!current || !keeps || conflict) return;
  lastSave = performance.now();
  say('saving');
  try {
    await player.saves.save('place', snapshot());
    say('saved');
  } catch ({ code }) {
    if (code === 'conflict') await choosePlace();
    else say(code === 'unavailable' ? 'unavailable' : 'failed');
  }
}

/** The saved place, or `null`. */
async function load() {
  const saved = await player.saves.load('place').catch(() => null);
  const place = placeIn(story, saved?.data);
  return place && { ...place, savedAt: saved.savedAt };
}

function say(state) {
  const region = get('save');
  region.dataset.state = state;
  region.innerHTML = (state === 'saved' ? icon('bookmark') : '') + (WORDS[state] ?? '');
  get('adopt').hidden = keeps || Boolean(preview);
  get('retry').hidden = state !== 'failed';
}

/** Another window saved a place in the meantime. */
async function choosePlace() {
  if (conflict) return;
  conflict = true;
  const other = await load();
  const choose = (place) => {
    conflict = false;
    get('conflict').close();
    if (place) restore(place);
    else save();
  };
  if (!other) return choose(null);
  const time = new Date(other.savedAt).toLocaleString();
  get('remote').textContent = `${WORDS.keepOther}${allScenes.get(other.sceneId).title}, ${time}`;
  get('local').textContent = WORDS.keepThis + current.title;
  get('remote').onclick = () => choose(other);
  get('local').onclick = () => choose(null);
  show(get('conflict'));
}

function restore(place) {
  if (place?.moved) message(WORDS.changed);
  history = place?.history ?? [];
  choiceIds = place?.choiceIds ?? [];
  visit(place?.sceneId ?? first, place, true);
}

function message(words) {
  const region = get('notice');
  region.textContent = words;
  region.hidden = false;
  clearTimeout(message.timer);
  message.timer = setTimeout(() => (region.hidden = true), 5000);
}

// --- The settings ---

const look = { size: 100, motion: false, contrast: false, captions: true, speed: 1 };

async function loadLook() {
  const saved = await player.settings.load().catch(() => ({}));
  for (const [name, value] of Object.entries(look))
    if (typeof saved[name] === typeof value) look[name] = saved[name];
  apply();
}

function change(changes) {
  Object.assign(look, changes);
  apply();
  player.settings.update(look).catch(() => {});
}

const isStill = () => look.motion || player.reducedMotion;

function apply() {
  look.size = Math.min(200, Math.max(85, look.size));
  root.style.setProperty('--scale', look.size / 100);
  get('size').textContent = `${look.size}%`;
  get('smaller').disabled = look.size <= 85;
  get('larger').disabled = look.size >= 200;
  get('motion').checked = isStill();
  get('motion').disabled = player.reducedMotion;
  root.dataset.reducedMotion = isStill();
  art?.setReducedMotion(isStill());
  get('contrast').checked = look.contrast;
  root.dataset.contrast = look.contrast;
  get('caption-switch').checked = look.captions;
  get('speed').value = look.speed;
  if (!get('speed').value) get('speed').value = look.speed = 1;
  setSpeed(preview ? 1 : look.speed);
  if (current) renderCaptions();
}

// --- A scene ---

function visit(id, place = null, restoring = false) {
  stopVoice();
  index = scenes.findIndex((scene) => scene.id === id);
  current = scenes[index];
  voiceEnded = blocked = false;
  voiceOffset = elapsed = place?.offsetSeconds ?? 0;
  lastTick = performance.now();
  complete = !preview && !current.next && !current.choices;
  shown = 0;
  inspected = new Set(place?.inspected);
  revealed =
    Boolean(current.interaction) &&
    (place?.revealed === true || voiceOffset >= current.interaction.atSeconds);
  renderPassage();
  art?.destroy();
  const canvas = get('art');
  canvas.replaceChildren();
  canvas.ariaLabel = current.description;
  renderPicture();
  art = globalThis.StoryArt?.mount(canvas, current, {
    onReveal: reveal,
    onInspect: inspect,
    reducedMotion: isStill(),
    revealed,
    paused: !active,
  });
  const anchor =
    place?.paragraphId &&
    get('passage').querySelector(`[data-anchor="${CSS.escape(place.paragraphId)}"]`);
  if (anchor && anchor !== get('passage').firstChild)
    page.scrollTop = anchor.getBoundingClientRect().top - page.getBoundingClientRect().top;
  if (!restoring) save();
  playVoice();
}

function renderPassage() {
  const opening = !preview && current.id === story.start;
  root.dataset.scene = current.id;
  root.dataset.image = Boolean(current.image);
  root.dataset.revealed = revealed;
  root.dataset.opening = opening;
  get('label').textContent = opening ? current.title : story.title;
  get('heading').textContent = opening ? story.title : current.title;
  get('by').textContent = story.by ?? '';
  get('by').hidden = !opening || !story.by;
  const words = story.title.trim().split(/\s+/);
  if (opening && words.length >= 4 && words.length <= 7) {
    // A last line in italics, as on a printed title page.
    const ending = document.createElement('em');
    ending.textContent = words.slice(-2).join(' ');
    get('heading').replaceChildren(`${words.slice(0, -2).join(' ')} `, ending);
  }
  const variant = current.variants?.find((one) => choiceIds.includes(one.whenChoiceId));
  const passage = variant?.text ?? current.text;
  get('passage').replaceChildren(
    ...passage.map((words, i) => {
      const paragraph = document.createElement('p');
      paragraph.textContent = words;
      paragraph.dataset.anchor = current.paragraphIds?.[i] ?? `${current.id}-${i + 1}`;
      return paragraph;
    })
  );
  renderCaptions();
  renderChoices();
  get('reveal').hidden = !current.interaction || revealed;
  get('reveal').querySelector('span').textContent = current.interaction?.label ?? '';
  get('discovery').textContent = revealed ? current.interaction.reveal : '';
  const counter = branching ? WORDS.path : `${index + 1} / ${scenes.length}`;
  get('counter').textContent = counter;
  get('contents').ariaLabel = branching
    ? `${WORDS.path} · ${current.title}`
    : `${WORDS.contents} ${counter}`;
  get('previous').hidden = Boolean(preview) || !(branching ? history.length : index > 0);
  get('next').hidden = false;
  root.style.setProperty('--progress', `${((index + 1) / scenes.length) * 100}%`);
  page.scrollTop = 0;
  updateNext();
  // In a story with choices, only the way that the person took is in the list.
  const path = new Set([...history, current.id, first]);
  get('chapters')
    .querySelectorAll('li')
    .forEach((item, i) => {
      item.hidden = branching && !path.has(scenes[i].id);
      item.firstChild.ariaCurrent = i === index ? 'step' : 'false';
    });
  get('announcement').textContent = [
    current.title,
    ...passage,
    ...((look.captions && current.captions) || []),
    ...((!preview && current.choices?.map(({ label }) => label)) || []),
  ].join(' ');
  if (!isStill())
    page.animate(
      [
        { opacity: 0.25, transform: 'translateY(5px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 320 }
    );
}

function renderCaptions() {
  const region = get('captions');
  region.hidden = !current.captions || !look.captions;
  region.replaceChildren();
  for (const words of current.captions ?? []) {
    if (region.childNodes.length) region.append(' · ');
    const caption = document.createElement('span');
    caption.textContent = words;
    // "[2–5 s] A door opens." is marked at that time.
    const [, from, until] = /^\[(\d+(?:\.\d+)?)–(\d+(?:\.\d+)?) s\] /.exec(words) ?? [];
    if (from) Object.assign(caption.dataset, { from, until });
    region.append(caption);
  }
}

function renderChoices() {
  const region = get('choices');
  region.hidden =
    Boolean(preview) || !current.choices || (Boolean(current.interaction) && !revealed);
  root.dataset.decision = !region.hidden;
  region.replaceChildren();
  if (region.hidden) return;
  for (const { id, label, next } of current.choices) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => {
      if (!active || dialog || !button.isConnected) return;
      history = [...history, current.id];
      choiceIds = [...choiceIds, id];
      visit(next);
      page.focus({ preventScroll: true });
    };
    region.append(button);
  }
}

let sizes;

/** The picture of a scene as a whole, with a mark for each object in it. */
function renderPicture() {
  const [box, figure, objects] = ['visual', 'figure', 'objects'].map(get);
  sizes?.disconnect();
  figure.replaceChildren();
  objects.replaceChildren();
  figure.removeAttribute('style');
  figure.dataset.motion = current.motion ?? 'none';
  get('inspect').hidden = !current.hotspots;
  box.hidden = !current.image && !current.hotspots;
  if (box.hidden) return;
  if (current.image) {
    const image = new Image();
    image.alt = '';
    image.decoding = 'async';
    const fit = () => {
      const { naturalWidth: width, naturalHeight: height } = image;
      if (!width || !height || !image.isConnected) return;
      const scale = Math.min(box.clientWidth / width, box.clientHeight / height);
      figure.style.width = `${width * scale}px`;
      figure.style.height = `${height * scale}px`;
    };
    image.onload = fit;
    image.onerror = () => image.isConnected && message(current.description);
    sizes = new ResizeObserver(fit);
    sizes.observe(box);
    figure.append(image);
    image.src = current.image;
  }
  get('inventory-title').textContent = `${current.title} · ${WORDS.objects}`;
  for (const [i, { id, label, x, y }] of (current.hotspots ?? []).entries()) {
    const button = document.createElement('button');
    button.textContent = label;
    button.dataset.object = id;
    button.onclick = () => inspect(id);
    objects.append(button);
    if (x === undefined) continue;
    const mark = document.createElement('button');
    mark.textContent = i + 1;
    mark.dataset.object = id;
    mark.title = label;
    mark.ariaLabel = `${i + 1} · ${label}`;
    mark.setAttribute('aria-haspopup', 'dialog');
    mark.style.left = `clamp(0px, ${x}% - 22px, 100% - 44px)`;
    mark.style.top = `clamp(0px, ${y}% - 22px, 100% - 44px)`;
    mark.onclick = () => inspect(id);
    figure.append(mark);
  }
  markObjects();
}

function markObjects() {
  if (!current.hotspots) return;
  for (const button of root.querySelectorAll('[data-object]')) {
    const seen = inspected.has(button.dataset.object);
    button.dataset.seen = seen;
    button.ariaDescription = seen ? WORDS.inspected : '';
  }
  get('inspect').textContent = `${WORDS.objects} · ${inspected.size} / ${current.hotspots.length}`;
}

function inspect(id) {
  if (!current.hotspots || (dialog && dialog !== get('inventory'))) return;
  const object = current.hotspots.find((one) => one.id === id);
  if (id && !object) return;
  get('object-text').textContent = object?.text ?? '';
  if (object) inspected.add(object.id);
  for (const button of get('objects').children) button.ariaPressed = button.dataset.object === id;
  markObjects();
  show(get('inventory'));
  if (!object) return;
  save();
  get('object-text').scrollIntoView({ block: 'nearest' });
}

function reveal() {
  if (revealed || !current.interaction || !active) return;
  revealed = true;
  root.dataset.revealed = true;
  if (document.activeElement === get('reveal')) get('next').focus({ preventScroll: true });
  get('reveal').hidden = true;
  get('discovery').textContent = current.interaction.reveal;
  renderChoices();
  page.scrollTop = page.scrollHeight;
  art?.reveal();
  updateClock();
  save();
}

// --- The way through the story ---

/** Whether there is more of the scene below. */
function hasMore() {
  if (!current || preview || get('autoplay').checked || voicePlaying) return false;
  const last = get('captions').hidden ? get('passage') : get('captions');
  return last.getBoundingClientRect().bottom > page.getBoundingClientRect().bottom + 4;
}

function updateNext() {
  const more = hasMore();
  let words = WORDS.next;
  if (more) words = WORDS.more;
  else if (complete) words = WORDS.replay;
  else if (preview && index === scenes.length - 1) words = WORDS.finish;
  else if (!preview && current?.choices) words = WORDS.choose;
  page.dataset.more = more;
  const button = get('next');
  // A script of the story can read here what the button is for, as the guide says.
  if (button.dataset.label === words) return;
  button.dataset.label = words;
  button.innerHTML = `${words} ${icon(words === WORDS.replay ? 'replay' : 'right')}`;
}

/** Goes on: `manual` when the person did it, and not the clock. */
function advance(manual) {
  if (!active || (preview && complete)) return;
  if (manual && hasMore()) {
    const line = parseFloat(getComputedStyle(page).lineHeight);
    const space = Math.max(1, page.clientHeight - 12);
    const shift = line > space ? space : Math.max(1, Math.floor(space / line) - 1) * line;
    page.scrollBy({ top: shift, behavior: 'instant' });
    updateNext();
    return;
  }
  if (current.interaction && !revealed) return reveal();
  if (!preview && current.choices) {
    if (!manual) return;
    page.scrollTop = get('choices').offsetTop - page.offsetTop;
    get('choices').firstChild?.focus({ preventScroll: true });
    return;
  }
  const next = preview ? scenes[index + 1]?.id : current.next;
  if (next) {
    if (branching) history = [...history, current.id];
    visit(next);
  } else if (preview) {
    complete = true;
    get('next').hidden = true;
    update();
    player.finished('completed');
  } else if (manual) {
    if (shown < 3) player.finished('completed');
    rewind(first);
  } else {
    get('autoplay').checked = false;
    updateClock();
  }
}

/** Goes back, and forgets what was decided after that. */
function rewind(id) {
  history = history.slice(0, Math.max(0, history.indexOf(id)));
  choiceIds = choiceIds.slice(0, history.filter((step) => allScenes.get(step).choices).length);
  visit(id);
}

function navigate(step) {
  if (paused && !preview) {
    paused = false;
    update();
  }
  if (!active) return;
  if (step > 0) advance(true);
  else if (branching && history.length) rewind(history.at(-1));
  else if (!branching && index > 0) visit(scenes[index - 1].id);
}

// --- The voice and the clock ---

/** Whether the person wants the voice. */
let narrates = Boolean(preview) || address.has('listen');
let voicePlaying = false;
let voiceEnded = false;
let voiceOffset = 0;
/** The browser didn't let this scene sound. */
let blocked = false;
let turn = 0;
let rate = 1;
let elapsed = 0;
let lastTick = 0;
let timer = null;

function voiceTime() {
  return voicePlaying ? audio.getTime() : voiceOffset;
}

const isVoiceOn = () => narrates && player.sound && !voiceEnded && !blocked;

function renderVoice() {
  const button = get('listen');
  const on = isVoiceOn();
  let words = WORDS.listen;
  if (on) words = WORDS.voiceOn;
  else if (blocked) words = WORDS.playVoice;
  else if (voiceEnded) words = WORDS.listenAgain;
  button.hidden = !audio || !current.audio || (Boolean(preview) && !blocked);
  button.ariaPressed = on;
  button.ariaLabel = button.title = words;
  fill(button, `${icon(on ? 'wave' : 'listen')} ${words}`);
}

function playVoice() {
  renderVoice();
  if (active && isVoiceOn() && audio && current.audio && !voicePlaying) {
    const mine = ++turn;
    voicePlaying = true;
    Promise.resolve(audio.play(current, voiceOffset, rate)).catch(() => {
      if (turn === mine && voicePlaying) onError();
    });
  }
  updateClock();
}

function pauseVoice() {
  if (!voicePlaying) return;
  voiceOffset = voiceTime();
  voicePlaying = false;
  turn++;
  audio.pause();
  updateClock();
}

function stopVoice() {
  turn++;
  voicePlaying = false;
  if (audio) audio.stop();
}

function onEnded() {
  if (!voicePlaying || !active) return;
  voicePlaying = false;
  voiceEnded = true;
  voiceOffset = 0;
  renderVoice();
  updateClock();
  if (!preview && get('autoplay').checked) advance(false);
  else save();
}

function onError() {
  voicePlaying = false;
  blocked = true;
  updateClock();
  renderVoice();
  message(WORDS.noVoice);
}

function setSpeed(next) {
  if (next === rate) return;
  // A story's own sound can have another clock at normal speed, so it starts again from the same place.
  const again = voicePlaying && (rate === 1 || next === 1);
  if (timer) updateElapsed();
  if (again) pauseVoice();
  rate = next;
  if (again) playVoice();
  else if (audio) audio.setRate(rate);
}

/** Runs the clock only while something needs it. */
function updateClock() {
  updateNext();
  const decides = !preview && current?.choices && (!current.interaction || revealed);
  const needed = active && (voicePlaying || (get('autoplay').checked && !decides));
  if (needed && !timer) {
    lastTick = performance.now();
    timer = setInterval(tick, 100);
  } else if (!needed && timer) {
    clearInterval(timer);
    timer = null;
  }
}

function updateElapsed() {
  const now = performance.now();
  if (voicePlaying && !preview) elapsed = voiceTime();
  else elapsed += ((now - lastTick) * rate) / 1000;
  lastTick = now;
}

function tick() {
  updateElapsed();
  const timed = get('autoplay').checked;
  const at = preview && voicePlaying ? voiceTime() : elapsed;
  followParagraph(at);
  for (const caption of get('captions').children) {
    const { from, until } = caption.dataset;
    if (at >= Number(from) && at < Number(until)) caption.ariaCurrent = 'time';
    else caption.removeAttribute('aria-current');
  }
  if (current.interaction && !revealed && at >= current.interaction.atSeconds) reveal();
  if (voicePlaying && performance.now() - lastSave >= 5000) save();
  if (timed && (preview || !voicePlaying) && elapsed >= current.durationSeconds) advance(false);
}

/** Marks the paragraph that is read aloud, and brings it into view. */
function followParagraph(seconds) {
  const cues = current.paragraphCueSeconds;
  if (!cues) return;
  const at = Math.max(
    0,
    cues.findLastIndex((cue) => seconds >= cue)
  );
  const paragraphs = [...get('passage').children];
  const spoken = paragraphs[at];
  if (!spoken || spoken.ariaCurrent) return;
  for (const paragraph of paragraphs) paragraph.removeAttribute('aria-current');
  spoken.ariaCurrent = 'true';
  const [rect, bounds] = [spoken, page].map((one) => one.getBoundingClientRect());
  if (rect.top < bounds.top || rect.bottom > bounds.bottom)
    page.scrollBy({ top: rect.top - bounds.top - 10, behavior: isStill() ? 'instant' : 'smooth' });
}

// --- Pause, windows and buttons ---

function update() {
  const running = !paused && !player.paused && !dialog && !(preview && complete);
  root.dataset.paused = !running;
  const button = get('pause');
  fill(button, paused ? `${icon('play')} <span>${WORDS.resume}</span>` : icon('pause'));
  button.ariaLabel = button.title = paused ? WORDS.resume : WORDS.pause;
  if (active !== running) {
    active = running;
    art?.setPaused(!running);
    if (!running) {
      pauseVoice();
      save();
    }
  }
  if (!player.sound) pauseVoice();
  if (current) playVoice();
}

function show(target) {
  if (dialog === target) return;
  dialog?.close();
  dialog = target;
  update();
  dialog.showModal();
}

for (const one of root.querySelectorAll('dialog')) {
  one.addEventListener('close', () => {
    if (dialog !== one) return;
    dialog = null;
    update();
  });
  const close = one.querySelector('.close');
  if (close) close.addEventListener('click', () => one.close());
  // This one needs an answer.
  else one.addEventListener('cancel', (event) => event.preventDefault());
}

get('chapters')
  .querySelector('ol')
  .append(
    ...scenes.map((scene, i) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.textContent = (branching ? '' : `${i + 1}. `) + scene.title;
      button.onclick = () => {
        get('chapters').close();
        if (scene.id !== current.id) rewind(scene.id);
      };
      item.append(button);
      return item;
    })
  );

const press = (id, act) => get(id).addEventListener('click', act);
press('settings', () => show(get('options')));
press('contents', () => show(get('chapters')));
press('inspect', () => inspect());
press('reveal', () => (paused && !preview ? navigate(1) : reveal()));
press('next', () => navigate(1));
press('previous', () => navigate(-1));
press('pause', () => {
  paused = !paused;
  update();
});
press('retry', save);
press('adopt', () => {
  keeps = true;
  save();
});
press('listen', () => {
  if (isVoiceOn()) {
    narrates = false;
    pauseVoice();
    save();
    renderVoice();
    return;
  }
  if (!player.sound) message(WORDS.soundOff);
  narrates = true;
  blocked = voiceEnded = paused = false;
  update();
});
press('smaller', () => change({ size: look.size - 15 }));
press('larger', () => change({ size: look.size + 15 }));
for (const [id, name] of Object.entries({
  motion: 'motion',
  contrast: 'contrast',
  'caption-switch': 'captions',
}))
  get(id).addEventListener('change', ({ target }) => change({ [name]: target.checked }));
get('speed').addEventListener('change', ({ target }) => change({ speed: Number(target.value) }));
get('autoplay').addEventListener('change', () => {
  elapsed = voiceOffset;
  updateClock();
});

const pageSize = new ResizeObserver(updateNext);
pageSize.observe(page);
pageSize.observe(get('passage'));
let scrolling;
page.addEventListener('scroll', () => {
  updateNext();
  clearTimeout(scrolling);
  scrolling = setTimeout(() => active && save(), 600);
});
document.addEventListener('keydown', (event) => {
  if (dialog || preview || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    navigate((event.key === 'ArrowRight') === (root.dir === 'ltr') ? 1 : -1);
  } else if (event.code === 'Space' && !event.target.closest('button')) {
    event.preventDefault();
    if (!event.repeat) get('pause').click();
  }
});

// --- The start ---

get('autoplay').checked = Boolean(preview);
await loadLook();
const chapter = allScenes.has(address.get('scene')) ? address.get('scene') : null;

async function begin() {
  const place = preview ? null : await load();
  // A chapter that somebody only looks at doesn't take the place of the one that is saved.
  keeps = !preview && !(chapter && place && place.sceneId !== chapter);
  if (chapter) restore({ sceneId: chapter });
  else restore(place);
  say(keeps ? (place ? 'saved' : 'new') : 'elsewhere');
}
await begin();
player.ready();
player.follow(update);
// The first press can be on the player's own buttons. All browsers but Safari count it for the voice too.
for (const event of ['sound', 'resume'])
  player.on(event, () => {
    if (!blocked) return;
    blocked = false;
    update();
  });
player.on('closing', save);
// A player that answers late has a place of its own.
player.on('welcome', async () => {
  await loadLook();
  if (!history.length && current.id === (chapter ?? first)) await begin();
});

// The story is read when its last scene was there for three seconds.
player.animate((seconds) => {
  if (preview || !complete || !active || shown >= 3) return;
  shown += seconds;
  if (shown >= 3) player.finished('completed');
});
