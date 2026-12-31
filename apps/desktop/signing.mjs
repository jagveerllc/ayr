// Signs the programs for Windows with Azure Artifact Signing, for packaging.mjs. electron-builder can do that too, but with the newest
// version of a module that it gets each time, and that would run where everything can be signed. Here is one version, with its hash.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { env } from 'node:process';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** What Microsoft's `signtool` needs to sign with a key that never leaves Azure. */
const PACKAGE = 'microsoft.artifactsigning.client';
const VERSION = '1.0.151';
const SHA256 = '35375a4bc4e1102da729fc3d8d9925f774c3baae6b8b7ff6398d948ca9ab0d8a';
/** It says when it was signed, because each certificate is only for three days. */
const CLOCK = 'http://timestamp.acs.microsoft.com';

/** Gets what is needed, once for all files, and gives the words for `signtool`. */
async function prepare() {
  const folder = await mkdtemp(join(tmpdir(), 'signing-'));
  const file = `${PACKAGE}/${VERSION}/${PACKAGE}.${VERSION}.nupkg`;
  const answer = await fetch(`https://api.nuget.org/v3-flatcontainer/${file}`);
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
  const bytes = Buffer.from(await answer.arrayBuffer());
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== SHA256) throw new Error(`${file} is another file: ${hash}`);
  await writeFile(join(folder, 'client.zip'), bytes);
  await run(join(env.SystemRoot, 'System32/tar.exe'), ['-xf', 'client.zip'], { cwd: folder });

  const about = join(folder, 'about.json');
  const others = ['Environment', 'WorkloadIdentity', 'ManagedIdentity', 'SharedTokenCache'];
  others.push('VisualStudio', 'VisualStudioCode', 'AzurePowerShell', 'AzureDeveloperCli');
  await writeFile(
    about,
    JSON.stringify({
      Endpoint: env.SIGNING_ENDPOINT,
      CodeSigningAccountName: env.SIGNING_ACCOUNT,
      CertificateProfileName: env.SIGNING_PROFILE,
      // Only `az login` counts, which the workflow has done.
      ExcludeCredentials: [...others, 'InteractiveBrowser'].map((name) => `${name}Credential`),
    })
  );

  const kits = join(env['ProgramFiles(x86)'], 'Windows Kits/10/bin');
  const versions = (await readdir(kits)).filter((name) => name.startsWith('10.'));
  const [newest] = versions.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  return {
    tool: join(kits, newest, 'x64/signtool.exe'),
    words: ['sign', '/v', '/fd', 'SHA256', '/tr', CLOCK, '/td', 'SHA256'].concat([
      '/dlib',
      join(folder, 'bin/x64/Azure.CodeSigning.Dlib.dll'),
      '/dmdf',
      about,
    ]),
  };
}

/** What Windows says about the signature of a program, and the name in it. */
export async function signatureOf(path) {
  const ask =
    '$one = Get-AuthenticodeSignature -LiteralPath $env:PROGRAM; "$($one.Status)|$($one.SignerCertificate.Subject)"';
  const words = ['-NoProfile', '-NonInteractive', '-Command', ask];
  const { stdout } = await run('powershell.exe', words, { env: { ...env, PROGRAM: path } });
  const [status, ...name] = stdout.trim().split('|');
  return { status, name: name.join('|') };
}

let prepared;

/** For `signtoolOptions.sign` of electron-builder. */
export async function sign({ path }) {
  prepared ??= prepare();
  const { tool, words } = await prepared;
  for (let left = 3; ; left--)
    try {
      await run(tool, [...words, path], { maxBuffer: 2 ** 24 });
      break;
    } catch (error) {
      if (left === 1) throw new Error(`${path}\n${error.stdout}\n${error.stderr}`);
      await setTimeout(15_000);
    }
  // The app takes a newer version only with this name. With another one, nobody would get any.
  const { status, name } = await signatureOf(path);
  if (status !== 'Valid' || name !== env.SIGNER)
    throw new Error(`${path}: the signature is ${status}, by ${name} and not by ${env.SIGNER}`);
}
