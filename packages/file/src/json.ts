// JSON with one reading (LIST-1). `JSON.parse` has the grammar, and what follows finds what it lets pass.

export const MOST_JSON = 2 ** 20;
const DEEPEST = 32;

/** The value in the bytes of a JSON file, or a sentence about what is wrong with it. */
export function readJson(bytes: Uint8Array): { value: unknown } | { wrong: string } {
  if (bytes.length > MOST_JSON) return { wrong: 'It is larger than 1 MiB.' };
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return { wrong: "It isn't in UTF-8." };
  }
  if (text.startsWith('\ufeff'))
    return { wrong: 'It begins with a byte order mark. Save it as UTF-8 without one.' };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    return { wrong: `It isn't JSON: ${(cause as Error).message}.` };
  }
  const wrong = lookThrough(text);
  if (wrong) return { wrong };
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return { wrong: 'It has to be one object, in { and }.' };
  return { value };
}

/** Members that are there twice, halves of characters, and what is nested too deep, in a text that is JSON. */
function lookThrough(text: string): string | null {
  // The names so far of each object that is open, and null for a list.
  const open: (Set<string> | null)[] = [];
  let name = false;
  const where = (at: number) => `line ${text.slice(0, at).split('\n').length}`;
  for (let at = 0; at < text.length; at++)
    switch (text.charCodeAt(at)) {
      case 0x7b: // {
      case 0x5b: // [
        name = text[at] === '{';
        open.push(name ? new Set() : null);
        if (open.length > DEEPEST)
          return `Objects and lists are nested more than ${DEEPEST} deep (${where(at)}).`;
        break;
      case 0x7d: // }
      case 0x5d: // ]
        open.pop();
        break;
      case 0x2c: // ,
        name = Boolean(open.at(-1));
        break;
      case 0x22: {
        // "
        const from = at++;
        let escaped = false;
        for (; text.charCodeAt(at) !== 0x22; at++)
          if (text.charCodeAt(at) === 0x5c) {
            escaped = true;
            at++;
          }
        if (!name && !escaped) break;
        const word: string = JSON.parse(text.slice(from, at + 1));
        if (!word.isWellFormed()) return `A text has half of a character (${where(from)}).`;
        if (name) {
          const names = open.at(-1)!;
          if (names.has(word))
            return `"${word.slice(0, 60)}" is there twice in one object (${where(from)}).`;
          names.add(word);
          name = false;
        }
      }
    }
  return null;
}
