# Changelog

The specification, the tools, the SDK, the player and the Godot add-on have one version number. Each version says what
changes for people who have files, and for people who have programs.

## 1.0.0-rc.1

A release candidate of version 1.0 of the format. Nothing is planned to change before 1.0.0.

- **Change `"format": "0.9"` in your `ayr.json` to `"1.0"`**, or take the line out, and pack the work again. Files of the draft don't open any
  more. Their fingerprint changes with that, so a player asks once whether to go on with what somebody had saved.
- Everything that reads files opens every version 1.x. About a file of a later one, `ayrport check` says that it knows only what 1.0 has,
  and takes what it doesn't know for something new rather than for a mistake.

## 0.9.0-rc.3

There is no 0.9.0-rc.2 to get: its release stopped before anything was published.

- `ayrport publish` sends files to an Ayrport and makes each the version that people get. It takes an API key, checks a file before anything is sent, sends large
  files in parts, and doesn't go back to an older version unasked.
- A Godot game that quits before its sound is loaded says that it ended. Its page stood still.
- A Godot game is ready when its first scene is really there to see. In 3D games people saw a gray page for some seconds before. Export a game
  again to have it.
- The export of the Godot add-on warns when a cover or a sound says more than it shows or plays, such as the place of a photo, a name or
  a folder on somebody's computer. It takes nothing out.
- While a Godot game loads, its progress bar never goes back.
- A Godot game asks for its three scripts at once and not one after another. On a phone's network it starts about half a second sooner when
  the browser still has the large files.
- The templates `track` and `story` sound also when the first press is on the player's sound or pause button and not in the work. Safari
  still waits for a press in the work.
- `ayrport test` goes on from the pause menu of a game as often as it comes. By chance, it could stay there until its time was over.
- A player may refuse that a work puts its own pages into frames, so a work can't count on it.
- A player may pack a file for the way (`Content-Encoding`). `Content-Length` is then the length of what is sent.
- With a slow server, a work waits until the player has taken away what the last one left. That could come late and take what the new
  work had just kept, or leave its page empty.
- "Remove from this device" also takes away what the work has kept by itself in the browser, and so does deleting its progress. One button
  removes everything that the player keeps.
- The player says exactly what it asks its server for. Whoever hosts it can name a Privacy Policy and terms, and the licenses of what is in it
  have a link.
- The page of a work leads to the text of its license, and says license and address of what the work is based on. A work that is saved as
  a web page says all of this too.
- A tool that packs files also looks for what pictures, sounds, films and drawings say without showing it: a place, a person's name, the
  serial number of a device, the path of a home folder. It tells, and takes out nothing unasked. 17 test files are for that.
- `ayrport check` and `ayrport pack` do so, and `ayrport pack --without-details` takes it out. The pictures and sounds stay the same, and so
  do your own files. In the library it is `withoutDetails`, which also works in a browser.
- A work gets the name of others in a list of scores only when each of them agreed to it for this work.
- After a player has said that progress is deleted, the same file finds nothing again that it left in the browser.
- `flashing` is for flashes above the thresholds of WCAG 2.2, so a cursor that blinks isn't one. A film in which somebody may speak needs more than
  a description, and `ayrport check` says so. A work that keeps the Tab key lets a person out with Shift+Tab.
- The guides and the Godot templates say that a screen reader can't read a Godot game in a browser, which belongs in `summary`.
- In the templates, the buttons for the size of the text can be called by what is seen on them, and Safari's keyboard reaches the pictures of the
  gallery. Words and buttons of the two Godot games stay large enough to read on a phone and in a small frame.
- The specification has a page about privacy that gathers these rules, and says how a Godot game tells that a model made parts of it.
- A screen reader reads all texts that a file gives about a work in the work's language, and not only the title and the description.
- A paused work that takes the keyboard again and again doesn't keep it from the player's buttons. When it does so without end, the player says how to
  close it without a mouse.
- In Chrome, a work that draws while it loads starts sooner, and one that still draws while it is closed saves in time. Chrome gave it one picture in a
  second below what the player laid over it.
- The page of a work says which of its files an AI model made, wholly or in part, and names the makers and licenses of single files. It says
  only what the file says, and calls typefaces, the words in a JSON file and the pack of a Godot game by what they are.
- The Ayrport Player as an app for macOS, Windows and Linux. It opens `.ayr` files with a double click, and no work can reach the internet
  in it. The player in a browser offers it to people on a computer. Apple and Microsoft haven't signed it yet, so macOS and Windows warn about it: the
  page says how to open it, and how to check the file.

## 0.9.0-rc.1

- The repository, with its license and rules.
- Draft 0.9 of the specification, with the schema of the contents list.
- The test collection: files, names, contents lists, messages, works and changes by tools, with a test for every rule.
- `ayrport test` plays a work on a wide screen and on a phone, and reports errors, pictures and whether it came to its end. It only plays
  files that follow every rule for readers. A folder can still be a draft.
- `ayrport check` says which rules a file breaks and what could be better, and `ayrport pack` makes a file from a folder. The same files
  always give the same `.ayr` file. It stops at what looks like a password or a key, and `--allow` lets in one such thing, not a file.
  It doesn't write over a newer version. Both warn when a page needs something from the internet, such as a module, or a file that isn't
  there, and when a name has another form in the file than on the disk.
- `ayrport-file`, the library behind them, reads, checks and packs files in a browser and in Node. It gives parts of a large film without
  having all of it in memory. For a file that it refuses, it says which version of the format the file follows.
- `ayrport new` starts a work from one of eight templates: a poem, a gallery, a track, a story, a game and an app for the web, and a 2D and a 3D
  game in Godot. Each is a whole work, with its text, pictures and sound apart from the code.
- `ayrport dev` plays a folder in your browser while you change it, and says what is wrong.
- `ayrport-sdk`, the file that a work calls to save, keep scores, follow the player and say that it is finished. A work with it also
  runs without a player.
- `ayrport-player` answers what works ask, for every player: the checks, the saves on the device, pauses and the last moment
  before the end.
- The Ayrport Player, a page that opens `.ayr` files in a browser. It checks a file and shows what it says about itself before anything
  runs, keeps files and progress on the device, works without a network, moves progress from one device to another, and saves a work as
  one HTML page. Each work runs at an address of its own, away from the player and from other works, and finds nothing there that another one
  left. Whoever has only a keyboard gets out of every work: another tab, or the end of the full screen, pauses it. On a phone, the player can
  go on the home screen. A challenge that was lost in a preview can be tried again at once.
- `ayrport play` opens a file in that player, on your own computer.
- `ayrport-player/hosting` has the headers for everybody who puts the player on a server.
- The add-on for Godot exports a game as an `.ayr` file, in the export window or with one command. The game keeps what it writes to
  `user://`, stands still in a pause, and can ask for scores, achievements and previews. The export stops at broken scripts, passwords and
  mistakes in the contents list.
- `eval/` measures how usable the works of an AI model are, with 20 ideas and 20 changes.
