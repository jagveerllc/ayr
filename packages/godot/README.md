# Ayrport for Godot

An add-on for Godot 4.7 that exports a game as one [`.ayr` file](../../README.md): the game, Godot's engine for browsers, the licenses of
both, a cover and a list that says what the game is. The file plays in every player of the format, also offline.

Most games need no change. What a game writes to `user://` is kept, it stands still while the player pauses it, and it is silent when
the person turns the sound off.

- [Add it to a game](#add-it-to-a-game)
- [Export](#export)
- [Say what the game is](#say-what-the-game-is)
- [Talk to the player](#talk-to-the-player): saves, pauses, previews, scores
- [What isn't possible](#what-isnt-possible)

## Add it to a game

1. Unpack `ayrport-godot-X.Y.Z.zip` from the [page of the release](https://github.com/jagveerllc/ayr/releases) in the folder of the project, so
   that there is a folder `addons/ayrport`.
2. Turn on **Ayrport** in Project > Project Settings > Plugins.
3. Install Godot's export templates with Editor > Manage Export Templates, if they aren't there yet. The add-on uses those for Web.

Without the editor, one command does the second step and adds the export preset `Ayrport`:

```sh
godot --headless --path my-game --script res://addons/ayrport/setup.gd
```

## Export

In the editor, choose Project > Export > Add > **Ayrport (.ayr)**, and then Export Project. Turn off **Export With Debug** for a file that
you give to others.

On the command line, name the preset. It is `Ayrport (.ayr)` when you added it in the editor, unless you gave it another name:

```sh
godot --headless --path my-game --export-release "Ayrport" my-game.ayr
```

The command ends with 1 when there is no file. A path that isn't absolute begins in the folder of the project.

A small game has about 10 MB, nearly all of it Godot. The same project always gives the same file, also on another computer. For that,
keep the `.import` and `.uid` files that Godot writes with the project. The folder `.godot` isn't needed.

Export one game after the other. All exports of Godot on a computer write the settings of their project into the same file for a moment,
so two at once can disturb each other. This add-on notices that, packs the game again and in the end refuses. Other exports don't.

Then look at it as others will, with [`ayrport`](../ayrport/README.md): `ayrport check my-game.ayr` says what could be better, and
`ayrport test my-game.ayr` plays it on a wide screen and on a phone's.

### Options

| Option | What it does |
| --- | --- |
| Keyboard on Phones | Opens the phone's keyboard for text fields of the game |
| Full Sharpness on Phones | Draws every pixel of a phone's screen. Without it, there are at most two for each unit of the page, which is faster and hard to tell apart |
| Passwords and Keys: Allow | What the export found and you looked at, such as `google-key:1a2b3c4d` |

### What stops the export

- **No scene to begin with.** Choose one in Project Settings > Application > Run > Main Scene.
- **A script with a mistake**, also one inside of a scene. Godot packs it without a word, and the game then does nothing.
- **A scene that needs a file that is gone.** The editor shows the rest of it, and the game can't load it at all.
- **What looks like a password or a key**, also in a table of texts. Everybody who has the file can read all of it, also the scripts. The
  message says where it is, and what to add to the option when it may be there.
- **A contents list that breaks a rule** of the format.

Leave out scripts and files that the game doesn't need, such as its tests, in the tab Resources of the preset.

### What is hidden in pictures and sounds

Programs and phones write more into a file than it shows or plays: the place of a photo, who made it, the serial number of a camera, a
folder on somebody's computer. The export warns when it finds something like that, and takes nothing out:

```text
res://about/cover.png: Hidden in it: a place and a name ("Jane Example"). Everybody who gets the file can read that.
```

It looks into the cover and the other files that `ayr.json` names, into files that Godot packs without an import, and into all sounds,
because Godot keeps what is written in them. The pictures of a game are safe: Godot makes them anew at the import. The add-on reads PNG,
JPEG, WebP, SVG, MP3, WAV and Ogg, and says nothing about other formats.

To take it out, save the file again without metadata. Most programs for pictures and sounds have a setting for that. A name that may be
known belongs into `creators` in `ayr.json`, and then the export doesn't warn about it.

## Say what the game is

The first export writes `ayr.json` into the project, with an ID, and a cover with the icon of the project. Keep both with the project: the ID stays the
same in all versions, because players find the progress of a person by it. Then add what only you know:

```json
{
  "id": "5b0f4a53-9a0c-4b0e-8f0c-2f5a0f6b6d11",
  "creators": [{ "name": "Mara Example" }],
  "cover": { "file": "about/cover.png", "alt": "A golden square on dark blue" },
  "action": "play",
  "categories": ["game"],
  "content": { "audience": "everyone", "notes": [] },
  "accessibility": {
    "features": ["none"],
    "hazards": ["none"],
    "controls": ["fullKeyboardControl"],
    "summary": "The game is drawn as a picture, so a screen reader can't read it. It needs no sound."
  },
  "display": { "layout": "any", "inputs": ["keyboard", "touch"] }
}
```

All members are in [the specification](../../spec/contents.md). The export takes the title, the description, the version and the language
from the Project Settings when the list doesn't have them, and adds the files, the entry page and what the engine needs.

In a browser, a screen reader finds nothing in a Godot game but its name. Nobody can change that in the game, so say it in `summary`, where
a person reads it before the start. Say there too what else a person needs, such as quick reactions or good hearing.

Files that the list names, such as the cover, are in the project under the same name. The empty file `.gdignore` in the folder `about`
tells Godot that nothing there is a part of the game. A cover has 1,200 pixels or more on its longer side.

To say more about a file, add it to `files` with its `path`. The export adds the rest. What an AI model made says so there:

```json
{
  "files": [
    { "path": "about/cover.png", "digitalSourceType": "trainedAlgorithmicMedia" }
  ]
}
```

The pictures and sounds of the game itself are together in one file, `index.pck`. When a model made some of them, say it for that file:

```json
{
  "files": [
    { "path": "index.pck", "digitalSourceType": "compositeSynthetic" }
  ]
}
```

Name everybody who made a part of the game in `creators`, with a `role` such as `Music`. What others published for everybody, such as a font
or a model, belongs into `basedOn`, with its license. The text of a license can be a file of the project:

```json
{
  "creators": [{ "name": "Mara Example" }, { "name": "Ilo Example", "role": "Music" }],
  "basedOn": [
    {
      "title": "Example Sans, a font",
      "creators": [{ "name": "The Example Sans authors" }],
      "license": { "spdx": "OFL-1.1", "file": "about/example-sans.txt" }
    }
  ]
}
```

A font or a piece of music that is in `files` is packed a second time, beside the game. `ayr.json` itself isn't in the game, so a script
can't read it there.

## Talk to the player

The add-on adds an autoload, `Ayrport`. All of it also works in the editor and in other exports, where no player answers.

### Saves

Write to `user://` as in every other game. The add-on sees new and changed files within a second and gives them to the player. They are there
again before the first script runs. Save when something happened, and not only at the end: a tab that is closed says nothing.

All files together can have 1 MiB, and what isn't text counts a third more than its size. With more than that, none of them is saved.

```gdscript
func _on_level_won(level: int) -> void:
	var file := FileAccess.open("user://progress.json", FileAccess.WRITE)
	file.store_string(JSON.stringify({ "level": level }))
```

`Ayrport.saved` comes each time that they were kept, and `Ayrport.not_saved` when they couldn't be, with `too-large` or the answer of the
player.

When the game was also played in another window or on another device, the person is asked which progress goes on. A game can do
better and put both together. It gets the files of the other save, writes its own and returns `true`. Before that it can wait, for example
for an answer to a question in the look of the game. Nothing is saved in the meantime:

```gdscript
func _ready() -> void:
	Ayrport.merge = func(files: Dictionary) -> bool:
		var other: Dictionary = JSON.parse_string(files["progress.json"].get_string_from_utf8())
		level = maxi(level, other.level)
		save_progress()
		return true
```

### Pauses

While the player pauses the game, no time passes: no frame, no timer, no sound. The game has to do nothing for that. `Ayrport.paused`
and `Ayrport.resumed` tell it, for example to show its own menu afterwards. `Ayrport.closing` is the last moment before it ends.

### The keyboard

The game gets every key but the ones that lead out of it: Shift+Tab goes to the buttons of the player, and Ctrl+L (⌘L on a Mac) and F6 go
to the browser. Without them, somebody who can't use a mouse would be stuck in the game. Don't give them a meaning of your own.

### Previews and chapters

A preview is a small part of the game that somebody plays before all of it, and a chapter is a place to begin. Name them in `ayr.json`,
without an `entry`:

```json
{
  "chapters": [{ "id": "two", "title": "The second garden" }],
  "previews": [
    {
      "id": "first-light",
      "mode": "challenge",
      "title": "First light",
      "objective": "Bring the light to the gate",
      "seconds": 20,
      "continueAt": "two"
    }
  ]
}
```

The first scene asks which one it is. A preview begins with its task, without a menu, keeps nothing, and says when it is over:

```gdscript
func _ready() -> void:
	if Ayrport.preview:
		start_task(Ayrport.preview)
	elif Ayrport.chapter:
		start_chapter(Ayrport.chapter)

func _on_task_done(is_won: bool) -> void:
	Ayrport.finish("won" if is_won else "lost")
```

To try one in the editor or on the command line, give the game the arguments `-- --preview=first-light`.

### Everything it has

| Name | What it is |
| --- | --- |
| `has_player` | Whether a player answers |
| `preview`, `chapter` | The ID of what to begin with, or an empty text |
| `reduced_motion` | Whether the person wants less motion |
| `paused`, `resumed`, `closing`, `saved`, `not_saved(code)` | Signals, as above |
| `merge` | What to do with another save, as above |
| `loading(part)` | For a game that goes on loading after its first scene: from 0 to 1. The player shows the game with 1. Call it first in `_ready` |
| `finish(result, details)` | A round, the game or a preview is over: `won`, `lost` or `completed`. The details are only for tests |
| `await submit_score(board, score)` | Sends a score to one of the `boards` of `ayr.json` |
| `await my_score(board)`, `await top_scores(board)` | The best score and the rank of the person, and the list of the best |
| `await unlock(id)`, `await achievements()` | Unlocks one of the `achievements` of `ayr.json`, and lists those that the person has |
| `await person_name()` | The name that the person shows to this game, or null |

What is asked with `await` gives an answer with `ok`, `value`, `code` and `message`. Without a player, `ok` is false:

```gdscript
var answer := await Ayrport.submit_score("points", 120)
if answer.ok and answer.value.improved:
	show_new_best(answer.value.best)
```

The language of the person is that of Godot: `OS.get_locale()` and translations work as always.

## What isn't possible

- **The internet.** No work in an `.ayr` file has it, so `HTTPRequest` and multiplayer through a server fail.
- **C# and GDExtensions.** Godot can't export the first to browsers. The second would need another engine.
- **Threads.** The add-on takes the export templates without them, because a file can't count on them.
- **The renderers Forward+ and Mobile.** In a browser Godot draws with Compatibility, so look at the game with it before you export.

Phones can't show pictures that are compressed for the graphics cards of computers. The export says so when there are some: turn on
Import ETC2 ASTC in the Project Settings.

## Working here

```sh
npm ci && npm run build                     # in the root. Then copy packages/godot/addons/ayrport into a project
GODOT=$(node tools/godot.mjs) CHROME=/path/to/chrome node --test packages/godot/tests/*.test.mjs
```

`tools/godot.mjs` fetches Godot for Linux. Elsewhere, name your own Godot 4.7 with its export templates in `GODOT`.

| Folder in `addons/ayrport` | What is in it |
| --- | --- |
| `ayrport.gd` | The autoload. The only part that goes into every export of a game |
| `export/` | The entry in the export window, and what it checks. `format.json` comes from the specification and from `ayrport-file` |
| `page/` | The page that starts the game in a browser. `ayrport.js` is [the SDK](../sdk/README.md) |

The checks of a contents list and of passwords are here a second time, in GDScript. `tests/checks.test.mjs` compares them with those of
`ayrport check`.

## License

[Apache License 2.0](addons/ayrport/LICENSE), see [NOTICE](addons/ayrport/NOTICE). Godot has the MIT license, and its text goes into every file.
