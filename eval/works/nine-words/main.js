import { say, welcome } from './player.js';

const WORDS = [
  ['mist', 'Mist', 'It doesn’t fall. It stands beside you.'],
  ['drizzle', 'Drizzle', 'The sky is thinking of something else.'],
  ['spatter', 'Spatter', 'Eleven drops, and each one means you.'],
  ['shower', 'Shower', 'A short letter in large handwriting.'],
  ['hail', 'Hail', 'The rain has bones today.'],
  ['downpour', 'Downpour', 'Every roof is a drum, and nobody is asked.'],
  ['drip', 'Drip', 'The gutter tells it all again, slowly.'],
  ['puddle', 'Puddle', 'Rain that has decided to stay.'],
  ['petrichor', 'Petrichor', 'What the ground says when it is over.'],
];

const poem = document.querySelector('main');
for (const [picture, word, line] of WORDS) {
  const section = document.createElement('section');
  section.innerHTML = `<img src="pictures/${picture}.svg"><h2></h2><p></p>`;
  section.querySelector('h2').textContent = word;
  section.querySelector('p').textContent = line;
  poem.append(section);
}

await welcome;
say('ready');

let done = false;
new IntersectionObserver(([{ isIntersecting }]) => {
  if (!isIntersecting || done) return;
  done = true;
  say('finished', { result: 'completed' });
}).observe(document.querySelector('#end'));
