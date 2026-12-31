// Shows what the player says while the work runs, and what the browser says about the person's wishes.
import { end, look } from './check.js';
import { greet, player, welcome } from './player.js';

await greet();
const media = (query) => matchMedia(query).matches;
look(
  'ACC-8',
  `Sound is ${welcome?.sound ? 'on' : 'off'}, and less motion is ${welcome?.reducedMotion ? 'wanted' : 'not wanted'}. Both are what you chose`
);
look(
  'ACC-8',
  `The browser says: less motion ${media('(prefers-reduced-motion: reduce)')}, more contrast ${media('(prefers-contrast: more)')}, dark ${media('(prefers-color-scheme: dark)')}, forced colours ${media('(forced-colors: active)')}. All of it is what the system says`
);
look('ACC-8', 'Turn the sound off and on in the player. The work hears of both');
player?.listen((event, about) =>
  look('ACC-8', `The player said ${event} ${JSON.stringify(about)}`)
);
await end({
  sound: welcome?.sound,
  reducedMotion: welcome?.reducedMotion,
  language: welcome?.language,
});
