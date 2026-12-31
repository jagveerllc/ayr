import { say, welcome } from './player.js';
import { pages, start } from './story.js';

const picture = document.querySelector('#picture');
const words = document.querySelector('#words');
const choices = document.querySelector('#choices');

function paragraph(text, name) {
  const element = document.createElement('p');
  element.textContent = text;
  if (name) element.className = name;
  return element;
}

function button(text, act) {
  const element = document.createElement('button');
  element.textContent = text;
  element.addEventListener('click', act);
  return element;
}

function show(name) {
  const page = pages[name];
  picture.src = page.picture;
  picture.alt = page.alt;
  words.replaceChildren(...page.words.map((text) => paragraph(text)));
  if (page.ending) {
    words.append(paragraph(page.ending, 'ending'));
    choices.replaceChildren(button('Read it again', () => show(start)));
    say('finished', { result: 'completed', details: { ending: name } });
  } else {
    choices.replaceChildren(...page.choices.map(({ text, to }) => button(text, () => show(to))));
  }
  scrollTo(0, 0);
}

await welcome;
show(start);
say('ready');
