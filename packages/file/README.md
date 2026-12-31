# ayrport-file

Reads, checks and packs `.ayr` files of [the Ayrport format](../../README.md), with the same code in a browser and in Node. It is
what the command [`ayrport`](../ayrport/README.md) works with. For a person who makes a work, that command is all it takes.

It sends nothing anywhere and makes no code from text, so it runs on a page with a strict policy. In a browser the page has to come
from `https:` or `localhost`, because only there SHA-256 is offered.

## Read a file

```js
import { Refused, open } from '@jagveerllc/ayrport-file';

try {
  const work = await open(file); // a File, a Blob or a Uint8Array
  work.contents.title; // from ayr.json
  work.fingerprint; // the SHA-256 that identifies this version of the work
  work.entries.keys(); // the names of everything in it
  const bytes = await work.read('index.html');
} catch (error) {
  if (!(error instanceof Refused)) throw error;
  error.answer; // 'refuse', 'damaged', 'version' or 'size'
  error.problems;
  error.format; // the version of the format that the file follows, or null
}
```

`open` does what the specification asks of every reader ([ZIP-19](../../spec/container.md)): it reads the lists of the file and
compares them, whatever the size of what is in it. `read` compares the size, the CRC-32 and the SHA-256 of an entry before it gives
a byte of it, and fails with `damaged` when one is wrong. Without other `limits`, a file that is larger than [every reader has to
open](../../spec/container.md) gets `size`, and `LARGE` has the most that this package can do.

Something else to read from, such as a file on a disk, is an object with `size` and `read(from, to)`.

**A large film** doesn't have to be in memory as a whole. `await work.part('film.webm', from, to)` gives some of its bytes, for a
player that answers a request for a range. The first call compares all of the film, piece by piece, which takes about a second for
100 MiB on a computer. The next ones only read what they give, so nobody else may be able to change the file in the meantime. What
isn't `stored` (`work.entries.get(name).stored`) is unpacked as a whole each time: use `read` for that, and keep what it gives.
Sounds and films are always stored. A phone takes several times as long for the first call. So begin with it before the person presses
play, or show that something is loading.

**A picture outside of the work**, such as its cover in a list: `pictureOf(bytes)` gives the `type` that its first bytes say, its
`width` and `height` in pixels, and whether it `moves`. It gives `null` for everything but a PNG, JPEG or WebP. Look at the size
before you show the picture ([SEC-15](../../spec/security.md)).

`compareVersions(a, b)` says which of two versions of a work is newer, for a sort or with `> 0`.

What is in a file was written by a stranger. Show names and texts as text, never as HTML.

## Check a file

```js
import { check } from '@jagveerllc/ayrport-file';

const { ok, answer, problems, contents } = await check(file, {
  onProgress: (done, all) => {},
});
```

`check` reads everything, and it never fails because of what is in a file. `ok` says whether the file follows every rule that a
program can check. Each problem has:

| Member | What it is |
| --- | --- |
| `level` | `error`: a rule is broken. `warning`: worth a look, such as a picture without a description or something that looks like a key |
| `rule` | The number of the rule in the specification, such as `ZIP-3` |
| `message` | A sentence for a person |
| `entry` | The file inside it that this is about, if it is about one |
| `allow` | Only for something that looks like a password, a key or a source map: what [`pack`](#pack-a-work) takes to let it in |

`answer` is what a reader makes of the file: `open`, `refuse`, `damaged`, `version` or `size`. `contents` is there as far as it
could be read. When the answer isn't `open`, any member of it can be missing or something else than it should be.

The names of licenses and the words about access come from lists that grow without the format. A name that isn't on the list as this
package has it is a warning, because it can also be a new one.

## Pack a work

```js
import { pack } from '@jagveerllc/ayrport-file';

const { ok, parts, problems, leftOut } = await pack([
  { name: 'ayr.json', read: () => bytes },
  { name: 'index.html', read: async () => otherBytes },
]);
if (ok) save(new Blob(parts, { type: 'application/vnd.ayrport.ayr+zip' }));
```

It fills in what [the command](../ayrport/README.md#pack) fills in, and gives `parts` only when nothing is wrong. The same files
give the same bytes in every browser and in Node, in whatever order they come. `checkDraft` says the same without packing.

- `withoutSource` leaves out `source/`. The contents list stays as it was, so it is the same version of the work.
- `allow` lets in what looks like a password, a key or a source map. It takes the `allow` of each such problem, after a person has
  looked at it: `['google-key:1a2b3c4d']`. That is its kind and a short hash of the key itself, so another key in the same file
  stops the work again.
- Tell the person `leftOut`, the files that didn't go in, and that everybody who gets the file can read its source when
  `sourceFiles` isn't 0.
