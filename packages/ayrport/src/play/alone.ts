// Plays a work without being told how: presses what it finds, what it hasn't pressed yet first, and scrolls to the end of
// a page. That reaches the end of a story, a poem or a gallery. A game that needs skill needs a route.
import type { Session } from './session.js';
import type { Survey } from './survey.js';

/** Controls beside the way through a work, in some languages. They come last. */
const ASIDE =
  /sound|mute|music|volume|setting|option|full ?screen|credit|about|help|language|share|close|quit|exit|menu|back|restart|start over|again|ton|einstellung|vollbild|zurück|neu|son|paramètre|retour|sonido|ajustes|volver/i;

/** Controls on the way through a work. They come first. */
const ONWARD = /next|continue|start|begin|play|go on|weiter|suivant|continuer|siguiente|seguir/i;

const KEYS = ['Enter', 'Space', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'];

/** The same numbers each time, so that a test can be repeated. */
function numbers(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export interface AloneOptions {
  /** How long it plays, in milliseconds. */
  most: number;
  /** Goes on after the end until everything was pressed once. */
  everything?: boolean;
  /** Has an end that comes in any case, as every preview (PRE-6): it waits for that when there is nothing left to press. */
  ends?: boolean;
}

export async function playAlone(
  session: Session,
  { most, everything = false, ends = false }: AloneOptions
): Promise<void> {
  const until = session.at + most;
  const pressed = new Map<string, number>();
  const random = numbers(1);
  let quiet = 0;
  let turn = 0;

  while (session.at < until && !session.stuck) {
    if (session.finished && !everything) break;
    const screen = await session.visit();
    const times = (name: string) => pressed.get(`${screen.signature} ${name}`) ?? 0;
    const everywhere = (name: string) => pressed.get(name) ?? 0;
    const choices = screen.controls
      .map((control, index) => ({ ...control, index }))
      .filter(({ blocked, behind }) => !blocked && !behind)
      .sort(
        (one, other) =>
          times(one.name) - times(other.name) ||
          Number(ASIDE.test(one.name)) - Number(ASIDE.test(other.name)) ||
          Number(ONWARD.test(other.name)) - Number(ONWARD.test(one.name)) ||
          everywhere(one.name) - everywhere(other.name)
      );
    // A menu over a game, such as its pause, can come any number of times, and what is drawn behind it hears nothing.
    const onward =
      screen.drawing && turn % 10 > 0 && screen.controls.some(({ behind }) => behind)
        ? choices.find(({ name }) => !ASIDE.test(name))
        : undefined;
    const choice = onward ?? choices[0];

    const isNew = choice && times(choice.name) === 0;
    const isAside = choice && ASIDE.test(choice.name);

    if (screen.below > 8 && (!isNew || isAside)) {
      // Reads on before it presses something a second time.
      await session.do({ scroll: 0.8 });
      quiet = 0;
    } else if (screen.drawing && !onward && (!isNew || (isAside && turn % 10))) {
      // Nothing has a name in a picture that a script draws, so all that is left is to try.
      const place: [number, number] = [
        Math.round(10 + random() * 80),
        Math.round(10 + random() * 80),
      ];
      if (session.touch || turn % 3 === 0)
        await session.do({ tap: { at: turn < 3 ? [50, 50] : place } });
      else await session.do({ press: KEYS[Math.floor(random() * KEYS.length)]!, hold: 80 });
      if (turn % 10 === 9) await session.picture(`after ${turn + 1} tries`);
    } else if (choice && (onward || times(choice.name) < 3)) {
      for (const key of [choice.name, `${screen.signature} ${choice.name}`])
        pressed.set(key, (pressed.get(key) ?? 0) + 1);
      quiet = (await press(session, choice, screen)) || onward ? 0 : quiet + 1;
    } else {
      if (everything && session.finished) break;
      quiet++;
      await wait(500);
    }
    if (!session.finished && !session.stuck && screen.media.length && (await waitForMedia(session)))
      quiet = 0;
    turn++;
    // Something can still happen on its own, but not for long.
    if (quiet > 8 && !ends) break;
  }
}

/** Presses a control. Says whether something changed. */
async function press(
  session: Session,
  { index, ...control }: Survey['controls'][number] & { index: number },
  before: Survey
): Promise<boolean> {
  if (!(await session.pressControl(index, control))) return false;
  if (session.finished || session.stuck) return true;
  const { signature } = await session.look();
  if (signature !== before.signature || !(await session.looksTheSame())) return true;
  if ((control.role === 'button' || control.role === 'link') && !control.chosen)
    session.problem('layout', `Pressing "${control.name}" changes nothing on the screen.`, {
      severity: 'warning',
    });
  return false;
}

/** Lets a sound or film run for a moment, goes near its end, as a person can with its bar, and hears that. */
async function waitForMedia(session: Session): Promise<boolean> {
  const { media } = await session.look();
  const playing = media.filter((one) => one.playing && one.seconds > 0);
  if (!playing.length) return false;
  if (playing.some(({ seconds, at }) => seconds - at > 3)) {
    await wait(1000);
    await session.skipMedia();
  }
  await wait(2000);
  return true;
}
