# Templates

Each template is a whole small work. `ayrport new` makes a folder from it, which you can pack at once, and you put your own content
into it. Text, pictures and sound are apart from the code, so a poem or a track changes without a line of code.

```sh
ayrport new poem moon --title "Moon" --by "Mara Example"
ayrport dev moon
ayrport pack moon
```

| Template | What it makes | Where its content is |
| --- | --- | --- |
| [`poem`](#poem) | A poem, with its line breaks | `index.html` |
| [`gallery`](#gallery) | One or more pictures, which can move | `index.html`, `pictures/` |
| [`track`](#track) | A piece of music or speech, with its words | `index.html`, the sound file |
| [`story`](#story) | A story in scenes, with pictures, sound and choices | `story.json`, `art/`, `audio/` |
| [`web-game`](#web-game) | A game on a canvas | `nights.json`, `words.js` |
| [`web-app`](#web-app) | An app that keeps what people enter | `start.json`, `words.js` |
| [`godot-2d`](#godot-2d) | A 2D game made with Godot | `levels/`, `parts/` |
| [`godot-3d`](#godot-3d) | A 3D game made with Godot | `levels/`, `parts/` |

What you make is yours. The templates have the [Apache License 2.0](../LICENSE), which asks you to leave its text in the file: in
`licenses/`, or in `addons/ayrport/` of a Godot project.

## What every work needs

**`ayr.json`** says what the work is. Change `description`, `tags`, `color` and the `cover` with its `alt`. `ayrport new` gave the work an
`id` of its own: keep it for every version, and raise `version` for each one that others get. [Contents
list](../../../spec/contents.md) explains the rest, such as a license and more makers.

**`files`, `previews`, `chapters` and `achievements`** in `ayr.json` describe what is in the work, so they change with it. `files` has the
pictures, sounds and fonts of the template: write your own in their place, or `ayrport pack` stops at a name that isn't there any more. The
other three lead to a place in the work or name something that can be reached. Take out what your work doesn't have.

**The cover** is a PNG, JPEG or WebP picture, best with 1,200 pixels or more on its longer side.

**The audience and accessibility** say `unknown`, because only you know your work. `ayrport check` reminds you of the second. When you have
tried it, write what is true. These words fit the templates as they are, so look which still fit yours:

| Template | `features` | `controls` |
| --- | --- | --- |
| poem | `displayTransformability` | `fullKeyboardControl`, `fullTouchControl`, `fullMouseControl` |
| gallery | `alternativeText`, `reducedMotion` | the same |
| track | `transcript`, when all its words are there | the same |
| story | `alternativeText`, `displayTransformability`, `reducedMotion`, and `captions` when each recording has them | the same |
| web game | `reducedMotion` | the same |
| web app | `displayTransformability` | the same |
| Godot | `reducedMotion` | `fullKeyboardControl`, `fullTouchControl` |

For `hazards`, `noFlashingHazard` and `noMotionSimulationHazard` are promises. Make them when you have looked.

`summary` says in a sentence or two what a person has to know before the start, and what is missing. The Godot templates have one already: a
screen reader can't read such a game in a browser. The same goes for what you draw on a canvas yourself, as the web game does.

**A preview** is a short part for a list of works or a post. Each template has one in `previews`.
`ayrport dev` and `ayrport test --previews` play it. A preview never sees what a person saved.

**What a player does for you.** It has the pause, the sound and the frame, and the person's wish for less motion. Each template follows them
through [the SDK](../../sdk/README.md), `ayrport.js`, and also runs without a player. A work can't load anything from the internet, or send
anything there. Use a `<form>` for its `submit` event, and call `preventDefault()` in it, as the web app does.

**Another language.** Change `lang` in `index.html` and `language` in `ayr.json`. The words on buttons are in `index.html`, in `words.js`, or
in `WORDS` of the story's `reader/page.js`. The fonts of the poem and the story have the letters of Western Europe. For others, such as those of
Polish, Turkish or Ukrainian, put a file of the font that has them in place of the one in `fonts/`. Otherwise single letters look different.

## Poem

The poem is in `<pre class="poem">` in `index.html`, with its line breaks, empty lines and spaces as you write them. Title and maker
are above it, and what you want to say about it is in the `<footer>`. Write `&lt;` for `<` and `&amp;` for `&`. Close an `<em>`
at the end of its line and open it again on the next, because each line stands alone.

A line that is too long for a small screen goes on below, further in, so nobody takes it for a new line. "Keep original lines" lets it
run on instead. `--color` at the top of `index.html` gives the page its colors, on a light and on a dark screen. The font is in `fonts/`, with its license.

A preview shows some of the lines: `index.html?preview=excerpt&lines=4-7`. Empty lines count too.

## Gallery

Each picture is a `<figure>` in `index.html`:

```html
<figure>
  <img src="pictures/ferry.svg" width="1600" height="1200" alt="A paper ferry on a green sea" />
  <figcaption>The ferry</figcaption>
</figure>
```

`width` and `height` are the picture's own, so that it has its place before it is there. `alt` is what a person hears who doesn't see
it. The caption can be left out, and so can all but one of the figures. Scans and photographs are best as WebP or JPEG.

An SVG picture can move, with `<animate>` or with CSS. It holds still while the player has paused and for a person who wants less motion.
Scripts in a picture don't run. A GIF or WebP that moves can't hold still.

A preview shows one of the pictures: `index.html?preview=night&picture=3`. Without `preview`, that address starts with the third picture, for a chapter.

## Track

Put your MP3 file beside `index.html`, and name it in `<audio src="…">`. The words of a song, or what is spoken, are in `<pre>`. A
track without words needs no `<details>`. The cover on the page is the same file as in `ayr.json`.

Every browser plays MP3. Say in `files` of `ayr.json` who made the recording, when it wasn't you, and its `transcript` when somebody speaks:
[Contents list](../../../spec/contents.md).

A preview is a part of the track, in seconds: `index.html?preview=chorus&from=36&to=54`.

The track goes on while the phone is locked, because `ayr.json` has `background-sound` in `uses`. The lock screen shows the title, the name
and the cover of the page.

## Story

`story.json` has the story. In an editor such as Visual Studio Code, `$schema` explains each member while you write. A scene is its text
and what belongs to it:

```json
{
  "id": "door",
  "title": "The blue door",
  "text": ["Nobody has painted this door for years.", "Somebody lives here, or wants to."],
  "description": "A blue door with a brass bell. Red boots stand in a puddle.",
  "image": "art/door.svg",
  "audio": "audio/door.mp3",
  "captions": ["[2–5 s] A bell rings."],
  "durationSeconds": 9,
  "choices": [
    { "id": "ring", "label": "Ring the bell", "next": "bell" },
    { "id": "look", "label": "Look through the window", "next": "table" }
  ]
}
```

- `next` names the scene after it. `choices` lets the person decide instead. The last scene has neither.
- `variants` is another text for a person who made a choice before.
- `hotspots` are things in the picture to look at, and `interaction` is one to uncover.
- `paragraphCueSeconds` says when the recording comes to each paragraph, which is then marked.
- `durationSeconds` is how long the scene stays when the story plays by itself.

The reader keeps the person's place, their choices and how they like to read. It names a scene by its `id`, so don't change that in a
new version. When a place is gone, it begins at the closest one and says so.

**Previews and chapters.** `index.html?scene=door` begins at a scene, for a chapter. A preview is a few scenes that follow each other:
`index.html?preview=light&from=window&to=door`. It plays by itself.

**A story that is heard at once.** With `"entry": "index.html?listen"` the voice starts by itself, where the person stopped last
time. That fits a story whose `action` is `listen` or `watch`.

**Art and sound of your own.** To draw a scene with a script, or to mix its sound, write a script and name it in `index.html` before the
reader's:

```html
<script src="art/art.js"></script>
<script type="module" src="reader/reader.js"></script>
```

`globalThis.StoryArt = { mount(element, scene, options) { … } }` draws a scene into the element, and gives back `setPaused(paused)`,
`setReducedMotion(reduced)`, `reveal()` and `destroy()`. `options` has `paused`, `reducedMotion`, `revealed`, and
`onReveal()` and `onInspect(id)` to call. `globalThis.StoryAudio = { mount({ onEnded, onError }) { … } }` takes the place of
[`reader/narration.js`](story/reader/narration.js), which shows what it has to give back.

A script can follow the reader in the page. `#reader` has the scene's ID in `data-scene`, and `data-paused` says whether the story stands still.
`#next` has in `data-label` what it does now, such as "Choose" while a decision is open and "Replay" after the last scene. These are the
words of `reader/page.js`.

The reader's two fonts have the SIL Open Font License, which is beside them. Leave their entries in `files`.

## Web game

You steer a boat and bring in every lantern before the night is over. It has levels, saves, a board, achievements, sound and a pause, and
takes keys, touch and a gamepad.

| File | What it has |
| --- | --- |
| `nights.json` | The levels: seconds, lanterns, rocks and wind |
| `words.js` | Everything the game says |
| `game.js` | The rules, without a page or a picture, so a test can play it |
| `draw.js`, `sound.js`, `steer.js` | What one sees, hears and does |
| `main.js` | Menu, pause, saves, points, and what the player is told |

For another game, begin with `game.js` and `draw.js`. The rest can stay. Boards and achievements have their names in `ayr.json`, and
`main.js` uses the same IDs.

The preview is one night of the game with its own aim: `index.html?preview=windy&night=3`.

## Web app

A packing list. `start.json` has the list that everybody starts with, `words.js` the texts, and `style.css` the look.

`list.js` is about what is kept. When the app is open twice, both windows save, and `merge` puts the two lists together item by item, with the
newer change of each. That is worth keeping for any app where people write something. `readList` checks what comes back from a save, because an
older version may have written it.

A preview shows one group of the list: `index.html?preview=papers&group=papers`.

## Godot 2D

A lamplighter runs and jumps over roofs. `ayrport new godot-2d my-game` makes a project for Godot 4.7 with [the add-on](#export) in it.

| Folder | What it has |
| --- | --- |
| `levels/` | `level_1.tscn`, `level_2.tscn` and so on. Add one more, and it is played |
| `parts/` | What a level is made of. Drag them into a level |
| `previews/` | A scene for each preview, with its ID as the name |
| `game/` | The menu, the pause, the time, touch, and what is kept. `look.tres` has the font sizes and colors |
| `sounds/`, `about/` | The sounds, and the cover. Godot leaves `about/` out of the game |

A level is done when everything in the group `goals` has given its signal `reached`. A level with `seconds` is lost when they are over. `how`
is what the start page says.

Godot reads `res://ayr.json` for the export. It has no `entry` and no `files`, because the add-on adds them.

### Export

Open `project.godot` in Godot, then use Project, Export, "Ayrport". Or without a window:

```sh
godot --headless --path my-game --export-release "Ayrport" my-game.ayr
```

The file is then in `my-game/`. Godot needs its [export templates](https://docs.godotengine.org/en/stable/tutorials/export/exporting_projects.html#export-templates) for the
web once. The commands `dev`, `pack` and `check` can't do this from the project's folder. `check` and `test` take the finished `.ayr` file.

[The add-on's guide](../../godot/README.md) has its options, what stops an export, and what a game can ask of its player.

## Godot 3D

A marble rolls through three islands and touches every flower. Folders, levels, previews and the export are the same as in [Godot
2D](#godot-2d). `parts/daylight.tscn` has the light and the sky of every level.

It uses the Compatibility renderer, the only one that runs in a browser. Try it on a phone early: `ayrport test` has no graphics card, so it can't
say how fast a game is.
