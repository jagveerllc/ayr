// Checks the specification and every link in the repository's guides.
//
//   node tools/spec.mjs          what is wrong
//   node tools/spec.mjs --list   the rules as JSON: number, who follows it, strength, page and text
//
// A rule is a paragraph or list item in spec/ that begins with its number and who has to follow it:
//
//   **ZIP-3** (file) An entry MUST be stored or deflated.
//
// The words of RFC 2119 in capitals are only for rules, so nothing that somebody has to do is without a number.
import Ajv from 'ajv/dist/2020.js';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WHO = ['file', 'work', 'reader', 'player', 'tool'];
const WORDS = /\b(MUST NOT|MUST|SHOULD NOT|SHOULD|MAY)\b/g;
const START = /^(?:[-*] )?\*\*([A-Z]+)-(\d+)\*\* \(([a-z, ]+)\) /;

/** The text of a page without its front matter, and what the front matter says. */
export function frontMatter(text) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match) return { fields: {}, body: text };
  const fields = Object.fromEntries(
    match[1]
      .split('\n')
      .map((line) => [line.split(':')[0], line.slice(line.indexOf(':') + 1).trim()])
  );
  return { fields, body: text.slice(match[0].length) };
}

/** The page in blocks: paragraphs, list items, table rows, headings and code. */
export function blocks(body) {
  const found = [];
  let code = null;
  let open = false;
  for (const line of body.split('\n')) {
    const fence = /^\s*```(.*)$/.exec(line);
    if (fence) {
      if (code) found.push(code);
      code = code ? null : { kind: 'code', info: fence[1].trim(), text: '' };
      open = false;
    } else if (code) code.text += line + '\n';
    else if (!line.trim()) open = false;
    else if (/^#+ /.test(line) || /^\s*\|/.test(line)) {
      found.push({ kind: line.startsWith('#') ? 'heading' : 'row', text: line.trim() });
      open = false;
    } else if (open && !/^\s*(?:[-*]|\d+\.) /.test(line)) found.at(-1).text += ' ' + line.trim();
    else {
      found.push({ kind: 'text', text: line.trim() });
      open = true;
    }
  }
  return found;
}

/** The rules of a page. */
export function rules(page, body) {
  return blocks(body).flatMap(({ kind, text }) => {
    const start = kind === 'text' && START.exec(text);
    if (!start) return [];
    const rule = text.slice(start[0].length);
    return {
      id: `${start[1]}-${start[2]}`,
      who: start[3].split(', '),
      strength: [...new Set(rule.match(WORDS))],
      page,
      text: rule,
    };
  });
}

/** GitHub's anchor of a heading. */
export function anchor(heading) {
  const words = heading.replace(/^#+ /, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  return words
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replaceAll(' ', '-');
}

/** What is wrong with the pages of the specification: a Map of name to text. */
export function specProblems(pages, schema) {
  const problems = [];
  const all = [...pages].flatMap(([page, text]) => rules(page, frontMatter(text).body));
  const known = new Set(all.map((rule) => rule.id));
  const validate = schema && new Ajv({ allErrors: true, strictTypes: false }).compile(schema);
  for (const [page, text] of pages) {
    const say = (problem) => problems.push(`${page}: ${problem}`);
    const { fields, body } = frontMatter(text);
    if (!fields.title) say('no title in the front matter');
    if (!/^".+"$/.test(fields.description ?? '')) say('no quoted description in the front matter');
    let last = null;
    for (const rule of all.filter((entry) => entry.page === page)) {
      const [prefix, number] = rule.id.split('-');
      if (last && (last.prefix !== prefix || last.number >= Number(number)))
        say(`${rule.id} comes after ${last.prefix}-${last.number}`);
      last = { prefix, number: Number(number) };
      if (!rule.strength.length) say(`${rule.id} doesn't say MUST, SHOULD or MAY`);
      for (const who of rule.who) if (!WHO.includes(who)) say(`${rule.id} is for "${who}"`);
    }
    for (const { kind, text: block, info } of blocks(body)) {
      if (kind === 'heading' && block.startsWith('# ')) say('a page has no first-level heading');
      if (kind === 'code') {
        if (!info.startsWith('json')) continue;
        try {
          const example = JSON.parse(block);
          if (info === 'json ayr.json' && validate && !validate(example))
            say(`an example of ayr.json isn't valid: ${JSON.stringify(validate.errors)}`);
        } catch (error) {
          say(`an example isn't JSON: ${error.message}`);
        }
        continue;
      }
      const plain = block.replace(/`[^`]*`/g, '');
      if (/<[a-z/!]/i.test(plain)) say(`HTML in "${block.slice(0, 60)}"`);
      const words = plain.match(WORDS);
      if (words && !START.test(block)) say(`${words[0]} outside a rule: "${block.slice(0, 60)}"`);
      for (const [id] of plain.matchAll(/\b[A-Z]{2,}-\d+\b/g))
        if (!known.has(id) && !/^(BCP|CRC|IEC|ISO|RFC|SHA|UTF)-/.test(id))
          say(`there is no rule ${id}`);
    }
  }
  const seen = new Set();
  for (const { id, page } of all) {
    if (seen.has(id)) problems.push(`${page}: ${id} is there twice`);
    seen.add(id);
  }
  return problems;
}

/** Links of a Markdown file to files and headings that aren't there. */
export function linkProblems(file, root) {
  const problems = [];
  const text = readFileSync(file, 'utf8');
  const links = blocks(frontMatter(text).body)
    .filter(({ kind }) => kind !== 'code')
    .flatMap(({ text: block }) => [...block.replace(/`[^`]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)]);
  for (const [, link] of links) {
    if (/^[a-z]+:/.test(link)) continue;
    const [path, fragment] = link.split('#');
    const target = path ? resolve(dirname(file), path) : file;
    const where = `${relative(root, file)}: ${link}`;
    if (!existsSync(target)) problems.push(`${where} isn't there`);
    else if (fragment && statSync(target).isFile()) {
      const headings = blocks(frontMatter(readFileSync(target, 'utf8')).body);
      if (
        !headings.some(({ kind, text: block }) => kind === 'heading' && anchor(block) === fragment)
      )
        problems.push(`${where} has no such heading`);
    }
  }
  return problems;
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const names = readdirSync(join(root, 'spec')).filter((name) => name.endsWith('.md'));
  const pages = new Map(
    names.map((name) => [name, readFileSync(join(root, 'spec', name), 'utf8')])
  );
  if (process.argv.includes('--list')) {
    const all = [...pages].flatMap(([page, text]) => rules(page, frontMatter(text).body));
    console.log(JSON.stringify(all, null, 2));
    return;
  }
  const schemaFile = join(root, 'spec/ayr.schema.json');
  const schema = existsSync(schemaFile) && JSON.parse(readFileSync(schemaFile, 'utf8'));
  const guides = readdirSync(root, { recursive: true })
    .filter((name) => name.endsWith('.md') && !/(^|\/)(node_modules|artifacts|\.cb)\//.test(name))
    .map((name) => join(root, name));
  const problems = [
    ...specProblems(pages, schema),
    ...guides.flatMap((guide) => linkProblems(guide, root)),
  ];
  problems.forEach((problem) => console.error(problem));
  if (problems.length) process.exit(1);
  console.log(
    `${pages.size} pages of the specification and the links of ${guides.length} guides are right`
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
