// Packs every package in packages/ into artifacts/, with a manifest of their hashes. Publishes nothing: tools/publish.py does.
//
//   node tools/release.mjs --revision <commit> --build <id> [--tag vX.Y.Z]
//
// With a tag, the version, the newest section of CHANGELOG.md and the tag have to agree.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const KINDS = ['dependencies', 'peerDependencies', 'optionalDependencies'];

/** The packages, each after those of them that it needs. */
export function inOrder(packages) {
  const ours = new Map(packages.map((entry) => [entry.name, entry]));
  const sorted = new Set();
  const add = (entry, path = []) => {
    if (path.includes(entry.name)) throw new Error(`${entry.name} needs itself`);
    for (const kind of KINDS)
      for (const name of Object.keys(entry[kind] ?? {}))
        if (ours.has(name)) add(ours.get(name), [...path, entry.name]);
    sorted.add(entry);
  };
  packages.forEach((entry) => add(entry));
  return [...sorted];
}

/** What is wrong with the versions of a release. */
export function versionProblems(version, packages, changelog, tag) {
  const problems = [];
  if (!/^\d+\.\d+\.\d+(-rc\.[1-9]\d*)?$/.test(version))
    problems.push(`${version} is no version of ours`);
  const names = new Set(packages.map((entry) => entry.name));
  for (const entry of packages) {
    if (entry.version !== version)
      problems.push(`${entry.name} is ${entry.version}, not ${version}`);
    for (const kind of KINDS)
      for (const [name, wanted] of Object.entries(entry[kind] ?? {}))
        if (names.has(name) && wanted !== version)
          problems.push(`${entry.name} needs ${name} ${wanted}, not ${version}`);
  }
  if (tag !== undefined) {
    if (tag !== `v${version}`) problems.push(`the tag is ${tag}, not v${version}`);
    if (!packages.length) problems.push('there is no package to release yet');
    const newest = /^## (\d\S*)/m.exec(changelog)?.[1];
    if (newest !== version)
      problems.push(`CHANGELOG.md begins with ${newest ?? 'no version'}, not ${version}`);
  }
  return problems;
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const { values } = parseArgs({
    options: { revision: { type: 'string' }, build: { type: 'string' }, tag: { type: 'string' } },
  });
  if (!/^[0-9a-f]{40}$/.test(values.revision ?? '') || !values.build)
    throw new Error('name the full --revision and the --build');
  const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
  const { version } = json('package.json');
  const folders = existsSync(join(root, 'packages')) ? readdirSync(join(root, 'packages')) : [];
  const packages = inOrder(folders.map((folder) => json(`packages/${folder}/package.json`)));
  const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  const problems = versionProblems(version, packages, changelog, values.tag);
  if (problems.length) throw new Error(problems.join('\n'));

  const artifacts = join(root, 'artifacts');
  rmSync(artifacts, { recursive: true, force: true });
  mkdirSync(artifacts);
  const packed = packages.map(({ name }) => {
    const pack = [
      'pack',
      '--json',
      '--ignore-scripts',
      '-w',
      name,
      '--pack-destination',
      artifacts,
    ];
    const [{ filename }] = JSON.parse(execFileSync('npm', pack, { cwd: root, encoding: 'utf8' }));
    const bytes = readFileSync(join(artifacts, filename));
    return { name, file: filename, sha256: createHash('sha256').update(bytes).digest('hex') };
  });
  const manifest = { version, revision: values.revision, build: values.build, packages: packed };
  writeFileSync(join(artifacts, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`${version}: ${packed.map(({ file }) => file).join(', ') || 'no packages yet'}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
