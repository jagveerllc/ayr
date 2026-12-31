// Plays the track of index.html. Another track needs no change here.
import { connect } from './ayrport.js';

const address = new URLSearchParams(location.search);
const preview = address.get('preview');
const find = (selector) => document.querySelector(selector);
const track = find('audio');
const place = find('#place');
const button = find('#play');

// The browser's own controls are for a page without scripts.
track.controls = false;
find('.player').hidden = false;

// It goes on while the phone is locked, as `uses` in ayr.json says to players.
const player = await connect({ preview, backgroundSound: true });

// A preview is a part of the track, in seconds, such as ?preview=sample&from=36&to=54.
let from = 0;
let to = Infinity;
if (preview) {
  from = Number(address.get('from') ?? 0);
  to = Number(address.get('to') ?? from + 30);
  find('footer').hidden = true;
}

const clock = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const end = () => Math.min(to, track.duration || 0);

function show() {
  const now = Math.max(0, track.currentTime - from);
  const length = Math.max(0, end() - from);
  place.max = length;
  place.value = now;
  place.ariaValueText = `${clock(now)} of ${clock(length)}`;
  find('#now').textContent = clock(now);
  find('#length').textContent = clock(length);
}

// What the person wants, which isn't what the track does while the player has paused it.
let wanted = false;
// The browser didn't let it sound, because nobody had clicked, tapped or pressed a key yet.
let refused = false;

async function follow() {
  button.classList.toggle('playing', wanted);
  button.ariaLabel = wanted ? 'Pause' : 'Play';
  track.muted = !player.sound;
  if (!wanted || player.paused) return track.pause();
  try {
    await track.play();
    find('#problem').textContent = '';
  } catch (error) {
    // Paused again before it began.
    if (error.name === 'AbortError') return;
    refused = error.name === 'NotAllowedError';
    if (!refused) find('#problem').textContent = 'This track can’t be played here.';
    wanted = false;
    follow();
  }
}

function stop() {
  wanted = false;
  follow();
  track.currentTime = from;
  player.finished('completed');
}

function want(now) {
  wanted = now;
  refused = false;
  follow();
}

button.addEventListener('click', () => want(!wanted));
// The lock screen, and the keys of a keyboard or of headphones.
if (navigator.mediaSession) {
  navigator.mediaSession.metadata = new MediaMetadata({
    title: find('h1').textContent,
    artist: find('.by')?.textContent,
    artwork: Array.from(document.querySelectorAll('.cover'), ({ src }) => ({ src })),
  });
  navigator.mediaSession.setActionHandler('play', () => want(true));
  navigator.mediaSession.setActionHandler('pause', () => want(false));
}
place.addEventListener('input', () => {
  track.currentTime = from + Number(place.value);
  show();
});
track.addEventListener('timeupdate', () => {
  show();
  if (wanted && track.currentTime >= to) stop();
});
track.addEventListener('ended', stop);

if (track.readyState < 1)
  await new Promise((done) => {
    for (const event of ['loadedmetadata', 'error'])
      track.addEventListener(event, done, { once: true });
  });
track.currentTime = from;
show();
player.ready();

// The click that opened the work in a player starts the track too, where the browser lets it.
wanted = player.welcome !== null;
player.follow(follow);
// Where it didn't, the first press can be on the player's own buttons. All browsers but Safari count it for the track too.
for (const event of ['sound', 'resume']) player.on(event, () => refused && want(true));
