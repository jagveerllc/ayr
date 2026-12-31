// The rules of one night, without pictures, sound or buttons. Places are in units, and the bay always has the same area.
const AREA = 170;
const PUSH = 24;
const DRAG = 2.4;
const AT_ONCE = 3;
export const BUMP = 2;
export const SIZE = { boat: 0.55, lantern: 0.45 };

/** Numbers that look random and are the same every time, so that everyone gets the same night. */
function numbers(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), seed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const apart = (one, other) => Math.hypot(one.x - other.x, one.y - other.y);

/** A new night. `plan` is one of nights.json, and `shape` the width of the screen for its height. */
export function begin(plan, number, shape) {
  const random = numbers(number * 7919);
  const width = Math.sqrt(AREA * Math.min(2.2, Math.max(0.5, shape)));
  const height = AREA / width;
  const boat = { x: width / 2, y: height / 2, vx: 0, vy: 0, angle: 0 };
  const rocks = [];
  const lanterns = [];
  const place = (edge, fits) => {
    let spot;
    for (let tries = 0; tries < 500; tries++) {
      spot = {
        x: edge + random() * (width - 2 * edge),
        y: edge + random() * (height - 2 * edge),
      };
      if (fits(spot)) return spot;
    }
    return null;
  };
  for (let i = 0; i < plan.rocks; i++) {
    const size = 0.6 + random() * 0.6;
    const spot = place(
      size,
      (at) =>
        apart(at, boat) > size + 2 &&
        rocks.every((rock) => apart(at, rock) > size + rock.size + 1.6)
    );
    if (spot) rocks.push({ ...spot, size, turn: random() * 6 });
  }
  for (let i = 0; i < plan.lanterns; i++) {
    const last = lanterns.at(-1) ?? boat;
    const spot = place(
      1,
      (at) => apart(at, last) > 2.5 && rocks.every((rock) => apart(at, rock) > rock.size + 1)
    );
    if (spot) lanterns.push(spot);
  }
  return {
    ...{ number, width, height, boat, rocks },
    wind: plan.wind,
    lanterns: lanterns.slice(0, AT_ONCE),
    later: lanterns.slice(AT_ONCE),
    seconds: plan.seconds,
    whole: plan.seconds,
    bumps: 0,
  };
}

export const left = (night) => night.lanterns.length + night.later.length;

/** Goes on by some seconds. `steer` has x and y from -1 to 1. Gives back what happened: lantern, bump, won, lost. */
export function step(night, seconds, steer) {
  const { boat, rocks, wind, width, height } = night;
  const happened = [];
  boat.vx += (steer.x * PUSH + wind[0] - boat.vx * DRAG) * seconds;
  boat.vy += (steer.y * PUSH + wind[1] - boat.vy * DRAG) * seconds;
  boat.x = Math.min(width - SIZE.boat, Math.max(SIZE.boat, boat.x + boat.vx * seconds));
  boat.y = Math.min(height - SIZE.boat, Math.max(SIZE.boat, boat.y + boat.vy * seconds));
  if (Math.hypot(steer.x, steer.y) > 0.1) boat.angle = Math.atan2(steer.y, steer.x);

  for (const rock of rocks) {
    const distance = apart(boat, rock);
    const reach = rock.size + SIZE.boat;
    if (distance >= reach) continue;
    // Back to where they only touch, and away from the rock.
    const [x, y] = [(boat.x - rock.x) / (distance || 1), (boat.y - rock.y) / (distance || 1)];
    boat.x = rock.x + x * reach;
    boat.y = rock.y + y * reach;
    const speed = -(boat.vx * x + boat.vy * y);
    if (speed <= 0) continue;
    boat.vx += x * speed * 1.7;
    boat.vy += y * speed * 1.7;
    if (speed < 2.5) continue;
    night.seconds -= BUMP;
    night.bumps++;
    happened.push('bump');
  }

  const found = night.lanterns.findIndex((one) => apart(boat, one) < SIZE.boat + SIZE.lantern);
  if (found >= 0) {
    night.lanterns.splice(found, 1, ...night.later.splice(0, 1));
    happened.push('lantern');
  }
  night.seconds = Math.max(0, night.seconds - seconds);
  if (!left(night)) happened.push('won');
  else if (!night.seconds) happened.push('lost');
  return happened;
}

/** Ten points for each lantern, and one for each second that is left. */
export const pointsOf = (plan, night) => plan.lanterns * 10 + Math.ceil(night.seconds);
