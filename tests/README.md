# The test collection

Files, lists and conversations that show what the [specification](../spec/README.md) asks for, each with the answer that is
right. With them you can test a program of your own: one that reads files, one that plays them, one that makes them, or a work.
Every test names the rules it is about, and every rule has a test.

The collection was made from the text of the specification alone. When a test and the text disagree, the text counts, and the
test is a mistake that we want to [hear about](../CONTRIBUTING.md).

| File | For | What is in it |
| --- | --- | --- |
| `files.json`, `files/` | Readers | Files that are right, and files with one fault each |
| `names.json` | Readers | Names of files, right and wrong |
| `lists.json` | Readers | Contents lists, right and wrong |
| `players.json`, `players/` | Players | Works that check the player from inside, and the steps in which they are opened |
| `messages.json` | Players and works | Conversations between a work and its player |
| `works.json`, `works/` | Programs that check works | A work that is right, and works that break one rule while they run |
| `tools.json` | Programs that make or change files | What to do with a file, and what the new one has to have |
| `steps.json` | Players, readers and tools | What only a person can see, as steps to take by hand |
| `limits.json` | Everybody | The sizes of [ZIP-16](../spec/container.md#limits), which are provisional |

`format` in each list is the version of the specification that it is for.

## Test a reader

Each test has `valid`, which says whether the file follows all rules, and `answer`, a list of what a reader may do with it:

| Answer | Meaning |
| --- | --- |
| `open` | It opens the file. With `"valid": false`, the fault is one that only a program that checks works looks for |
| `refuse` | It refuses the file before it uses anything of it ([ZIP-19](../spec/container.md#checking)) |
| `damaged` | It never passes on a byte of the file in `entry`, and says that the file is damaged. It can also say so when it opens the file |
| `version` | It says that the version of the format is the reason |
| `size` | It says that the size is the reason, and doesn't call the file damaged |

A file whose size is beyond a reader's limits and that is wrong as well can get `refuse` or `size`.

`hidden` is for a tool that packs or checks files ([SEC-23](../spec/security.md)). It has the files that say more than they show, each with a
list of `place`, `name` (of a person), `serial` (the number of a device) and `home` (the path of a home folder). When it is empty,
there is nothing to say.

`valid` is `null` when another version of the format decides that. `"advice": true` means that the file is right and does
something that it shouldn't. `"large": true` marks files that aren't in the repository, because they are large.

The names of licenses and the words of schema.org and the IPTC are in lists that grow without the format. About one that isn't in
its copy of the list, a program that checks files can also only warn.

- In `names.json`, each test has `names` that are in one file together. A right one is opened, a wrong one refused.
- In `lists.json`, the contents list is `base` with the members in `with` instead of its own and without those in `without`.

You can use both lists as they are, for a function that checks a name or a list. To have everything as files, write them into an
empty folder. That has the large ones too, and one contents list for each side of every limit in
[the schema](../spec/ayr.schema.json):

```sh
node tests/make.mjs --all /tmp/ayr-tests
```

`files.json` in that folder has all tests in the same form.

## Test a player

`players.json` has `works` and `tests`. Each test begins with a player that keeps nothing yet, and says what happens in it, step
by step:

| Step | Meaning |
| --- | --- |
| `open`, `preview`, `chapter` | Open this work, its preview or its chapter. What was open is closed before, except with `"beside": true`. A player that has only one work open at a time closes it there too, and is right |
| `asks`, `say` | Before anything of the work runs, the player asks: about a work for adults (`mature`), one that flashes (`flashing`), or `progress` of the version in `from`, and says when that one is `newer`. `say` is the answer |
| `refuses` | The player doesn't start the work, and names what is missing |
| `result`, `details` | The work says [`finished`](../spec/messages.md#the-end) with this result and these details, among others. With `or`, the player may do this instead |
| `click` | Click the button with these words in the work, if it is there |
| `close` | Close the work in the player |
| `reaches` | What reached another computer until so many seconds `after` the last step. It is always `nothing` |
| `alone` | This address of the open work, opened as a page of its own, doesn't show it |
| `frame` | What the frame of the work has as its `title` |
| `do`, `see` | For a person. A program leaves them out |

The works check most of it themselves. `won` means that everything was right, and `lost` that something wasn't. Then
`details.wrong` has a list of `{ "rule", "what", "why" }`, and the page shows the same to a person. A line with a question
mark in front is for whoever watches.

These works do what no other work may do: they try to reach other computers, leave cookies and look for ways out. All of it goes
to names that end in `.ayr-tests.example` and to the address 192.0.2.1. Neither exists, and nobody but the player's own browser
may ever hear of them. To see that for `reaches`, look at the browser's network log (`--log-net-log` in Chromium), or at a proxy
or name server of your own. A work can't know it. Don't watch at an address below `localhost`:
Firefox sends nothing by WebRTC there, and does at any other name.

`"advice": true` marks a test, and in `steps.json` also a single line, of what a player only SHOULD do. Who fails there is still
compatible, and [says so](../spec/README.md#compatible-programs). In a work, such a check has a sign of its own and doesn't count
for `won`.

Open the works over HTTPS with a certificate that the browser trusts, or below `localhost`. With another one, a browser refuses a
service worker for that reason alone, and a player that would let a work have one looks right.

## Test the messages

`messages.json` has a `list` with the services, boards, achievements and preview that the conversations need, and `tests`.

Those with `"for": "player"` are held by the work `players/messages.ayr`, or by a program in the place of the work. They
need a player that keeps nothing of this work yet. After each test, delete the slots that it filled, because a player may have
room for 10 only. A step sends something and says what comes back:

| Step | Meaning |
| --- | --- |
| `ask`, `with` | A request with a new `id`. Its answer has this `result`, or this `error`, or an error among those in `or` |
| `exact` | The result has nothing else in it. Without it, more members are fine |
| `only` | The same for the outermost members |
| `times` | The request is sent that often, each time with a new `id`, and every answer is the same |
| `ranks` | The entries are in this order, with the right ranks |
| `together` | Several requests, sent without waiting for an answer |
| `raw`, `answer` | A message as it is, and all of its answer. `null` means that there is none |
| `old` | The same on the channel of the greeting before the last one |
| `hello`, `welcome`, `port` | A greeting, and the welcome with or without a port |
| `inner` | A greeting from a frame inside the work |
| `wait` | Nothing is sent for so many milliseconds |

Those with `"for": "work"` are for a work or its library. You play the player: `do` is what happens in the work, `work` what it
sends, `player` what you send, `wait` a time in milliseconds, and `then` what is true after that.

Words in `<` and `>` stand for something that JSON can't have or that isn't known before, such as `<NaN>`, `<1 MiB>`, `<time>`
or `<revision 2>`. The same number is the same value, and a higher revision has a larger number. `<revision>` is the last one
that came back for that slot. [make/players/values.js](make/players/values.js) says what each is.

## Test a program that checks works

`works.json` has works that a reader opens and a player plays. All but `right` break the rules in `rules` while they
run, or only a piece of advice (`"advice": true`), and differ from `right` in nothing else. `steps` say how it shows:

| Step | Meaning |
| --- | --- |
| `open` | Open it in a player. `preview`, `sound`, `reducedMotion` and `width` say how |
| `page` | Open this address with an ordinary web server, as a page of its own |
| `click` | Press the button with these words |
| `event`, `with` | The player says this to the work |

## Test a tool

`tools.json` has what a program that makes or changes files does with the file in `open`. The new file follows all rules. What
else is true of it:

| `do` | What to do | What is true of the new file |
| --- | --- | --- |
| `change` | Give the members in `change` these values, as a version for others | `id` is the same, and `version` is higher ([ID-4](../spec/identity.md)). The members in `kept` are there with the same values, and those in `keptInSource` are in `source/source.json`. A new member that the specification doesn't know has a prefix |
| `leave out the source` | Make a copy without its source | It has the `entries`, and those in `same` have the same bytes |
| `pack twice` | Unpack it, and pack its files two times | It has the `entries` in this order, every time is 1980-01-01 00:00:00, and both files have the same bytes |

`"advice": true` is as for players. A tool that drops a member and tells the person so also follows VER-6.

## Test by hand

`steps.json` has what a program can't see, with `for` as in the rules of the specification. After each `do`, what is in `see` is
true.

## Change the collection

`files/`, `players/` and `works/` with their lists are made by [make.mjs](make.mjs) from the cases in [make/](make). It needs
nothing but Node, and writes the same bytes everywhere. The other lists are written by hand, one test or step on a line.

```sh
node tests/make.mjs     # after a change in make/, limits.json, lists.json or messages.json
npm test                # every rule has a test, and nothing is out of date
```

- A wrong file has one fault, and is right otherwise. Say in `about` what it is, so that somebody who sees only that line
  understands the answer.
- A new rule comes with a test of what it allows and of what it forbids.
- Names and texts are made up. Nothing is from a real work, and no address is one that somebody has.
- The media in `make/players/media/` and `make/details/` are kept as they are, because other versions of the programs that made them
  write other bytes. [make/details/make.py](make/details/make.py) has made the ones with hidden details.
