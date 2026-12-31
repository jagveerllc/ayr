// The kinds of pictures, sound, films, fonts and captions that every player shows.
import { check, end, is, that } from './check.js';

const picture = (path) => async () => {
  const image = Object.assign(new Image(), { src: path, alt: path });
  await image.decode();
  that(image.naturalWidth > 0, 'it has no size');
  document.body.append(image);
};
const plays = (tag, path) => async () => {
  const element = Object.assign(document.createElement(tag), {
    src: path,
    muted: true,
    preload: 'auto',
  });
  document.body.append(element);
  await new Promise((done, fail) => {
    element.oncanplaythrough = done;
    element.onerror = () => fail(new Error(element.error?.message || 'it doesn’t play'));
    element.load();
  });
  // WebKit sometimes says that it can play before it knows how long.
  for (let times = 0; !(element.duration > 0) && times < 50; times++)
    await new Promise((done) => setTimeout(done, 100));
  that(element.duration > 0.5, `it is ${element.duration} seconds long`);
  if (tag === 'video') that(element.videoWidth > 0, 'it has no picture');
  // Jumping needs ranges in a large file, and works in a small one anyway.
  await new Promise((done) => {
    element.onseeked = done;
    element.currentTime = 0.4;
  });
  element.remove();
};
const sounds = (path) => async () => {
  const context = new OfflineAudioContext(1, 48000, 48000);
  const sound = await context.decodeAudioData(await (await fetch(path)).arrayBuffer());
  const data = sound.getChannelData(0);
  that(
    data.some((value) => Math.abs(value) > 0.1),
    'nothing sounds'
  );
};

for (const path of ['picture.png', 'picture.jpg', 'picture.gif', 'picture.webp', 'picture.svg'])
  await check('RUN-16', path, picture(path));
for (const path of ['sound.mp3', 'sound.wav', 'sound.webm']) {
  await check('RUN-16', `${path} plays`, plays('audio', path));
  await check('RUN-16', `${path} for Web Audio`, sounds(path));
}
for (const path of ['film-vp8.webm', 'film-vp9.webm'])
  await check('RUN-16', `${path} plays`, plays('video', path));
await check('RUN-16', 'font.woff2 has a wide A', async () => {
  const font = await new FontFace('Test', 'url(font.woff2)').load();
  document.fonts.add(font);
  const text = document.createElement('canvas').getContext('2d');
  text.font = '100px Test, monospace';
  is(Math.round(text.measureText('A').width), 200, 'the width');
});
await check('RUN-16', 'captions.vtt has two captions', async () => {
  const film = document.createElement('video');
  const track = Object.assign(document.createElement('track'), {
    src: 'captions.vtt',
    kind: 'captions',
    srclang: 'en',
    default: true,
  });
  film.append(track);
  document.body.append(film);
  await new Promise((done, fail) => {
    track.onload = done;
    track.onerror = () => fail(new Error('they don’t load'));
    track.track.mode = 'showing';
  });
  is(track.track.cues.length, 2, 'the number');
  is(track.track.cues[1].text, 'And this is the second.', 'the second');
  film.remove();
});

const advice = { advice: true };
await check('RUN-17', 'picture.avif', picture('picture.avif'), advice);
await check('RUN-17', 'sound.ogg plays', plays('audio', 'sound.ogg'), advice);
await check('RUN-17', 'film.mp4 plays', plays('video', 'film.mp4'), advice);
await end();
