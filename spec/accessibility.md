---
title: Accessibility
description: "What an .ayr file says about access and risks, what a player offers every person, and what a work should do."
---

Whether a person can use a work depends on the work and on the player. The file says what to expect, so that nobody has
to find out by failing.

## What a file says

`accessibility` in the [contents list](contents.md) uses the words of schema.org, whose meanings are in the [Schema.org
Accessibility Properties
Vocabulary](https://www.w3.org/community/reports/a11y-discov-vocab/CG-FINAL-vocabulary-20241209/).

| Member | Says | Examples |
| --- | --- | --- |
| `features` | What the work offers (`accessibilityFeature`) | `captions`, `transcript`, `alternativeText`, `reducedMotion`, `displayTransformability` |
| `hazards` | What can harm (`accessibilityHazard`) | `flashing`, `noFlashingHazard`, `motionSimulation`, `sound` |
| `controls` | What is enough to use all of it (`accessibilityControl`) | `fullKeyboardControl`, `fullTouchControl`, `fullMouseControl`, `fullSwitchControl` |
| `summary` | The same in plain words, and what is missing | "All dialogue has captions. The last level needs quick reactions." |

One word of `features` isn't in that vocabulary and is defined here: `reducedMotion` says that the work holds still, or
offers to, for a person who wants less motion.

**ACC-1** (file) Each of the three lists MUST say what is known. `none` means that there is nothing, `unknown` that
nobody has looked. Each of these two words MUST be alone in its list.

**ACC-2** (file) A work that flashes more than three times in a second MUST have `flashing` in `hazards`.

**ACC-3** (tool) A tool MUST NOT fill in `noFlashingHazard`, `none` or any other word that the maker didn't choose. It
fills in `unknown`.

**ACC-4** (tool) A program that checks files SHOULD name pictures without a `description` and speech without a
`transcript` or captions.

## What a player offers

**ACC-5** (player) When `hazards` has `flashing`, the player MUST say so before the work starts and wait until the
person agrees.

**ACC-6** (player) The player's own pages and controls MUST meet [WCAG 2.2](https://www.w3.org/TR/WCAG22/) at level AA.

**ACC-7** (player) A person MUST be able to get from the player into the work and back with the keyboard alone.

**ACC-8** (player) The player MUST pass on whether the person wants less motion and no sound
([greeting](messages.md#the-greeting)), and the settings of the browser and the system for motion, contrast and colours.

**ACC-9** (player) The player MUST give the work's frame the title of the work as its name, and the language of the
title where it shows it.

## What a work should do

**ACC-10** (work) A work SHOULD meet WCAG 2.2 at level AA where that makes sense for what it is, and SHOULD do these in
any case:

- have words for pictures that matter, and captions or a transcript for speech
- work with each of its `inputs` alone, and never catch the keyboard for good
- hold still, or offer to, when `reducedMotion` is on
- let a person pause what moves, sounds or runs against the clock
- stay usable in a frame that is 320 pixels wide
- use text that can be made larger
- say nothing with colour alone or with sound alone, because many phones are silent
