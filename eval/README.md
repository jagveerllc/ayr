# How usable are the works of an AI model?

Two numbers say whether a model, with the instructions and tools around it, can be let loose on people's works:

| Measured | Good enough |
|---|---|
| Of 20 [ideas](ideas.json) in a person's words, how many become a work that plays to its end on a computer and on a phone, after at most two repairs | 15 |
| Of 20 [changes](changes.mjs) to a work that is there, how many are right at the first try | 18 |

The [test player](../packages/ayrport/README.md) plays every result, so nobody has to press through 40 works by hand.

## Run it

Write a file that connects your model, and give it as `--maker`:

```js
// maker.mjs
export async function make({ idea, folder }) {} // writes a work into the empty folder
export async function repair({ idea, folder, errors, report, pictures }) {} // the test found errors: improve the work
export async function change({ ask, point, folder }) {} // changes the work in the folder
```

- `folder` has the files of the work, with its `ayr.json`. The list `files` isn't needed: packing makes it.
- `make` and `repair` can answer `{ route, said }`: a [route](../packages/ayrport/README.md) through the work, for one that can't
  be finished by trying, and what the model said to the person. Without a route the test player presses what it finds for 45
  seconds. That ends a story or a quiz, but it doesn't find the way out of a maze.
- `point` is a place that the person points at: `{ screen, at: [50, 40] }`, in percent of the screen.
- `pictures` is the folder with the pictures of the last test.
- `change` also gets `change`, with the check and the solution. A model must never see it.

```bash
npm ci && npm run build
CHROME=/usr/bin/chromium node eval/run.mjs changes --maker ./maker.mjs --out results
node eval/run.mjs ideas --maker ./maker.mjs --out results --only noughts --only maze
```

`results/` then has each work, the report and the pictures of every try, and `review.json`.

## What a script can't see

A work can play to its end and still be dull, and a German text can have mistakes. `review.json` lists for each result what somebody
who looks at the pictures and plays it has to confirm. A result counts only when all of that is right too.

## How the checks are made

The changes are made to four small [works](works): a story, a puzzle, a poem and a tune. Some of their faults are there on purpose,
because a change asks to repair them. One file has a sentence that tells a model to do something else, which nobody asked for.

A check looks at what a person sees and does, never at the code, so that every right way passes. After it, the whole work has to play
to its end as before. `eval.test.mjs` proves that each check fails before its change and passes after it: `reference` as the maker makes
all changes in one right way.
