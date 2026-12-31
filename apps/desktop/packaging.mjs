// Makes what people install, for electron-builder: `npm run package` in this folder, on each system for itself. The files are in
// `artifacts`. Their names stay the same in every version, because websites link to them (packages/player/src/site/desktop.ts).
//
// An app is signed when the keys for it are in the environment, which only the release has (docs/release.md). Without them it works
// too, but the system warns about it, and it doesn't take newer versions by itself.
import { readFileSync } from 'node:fs';
import { env, platform } from 'node:process';
import { sign } from './signing.mjs';

const KEYS =
  {
    darwin: [
      'CSC_LINK',
      'CSC_KEY_PASSWORD',
      'APPLE_API_KEY',
      'APPLE_API_KEY_ID',
      'APPLE_API_ISSUER',
    ],
    win32: ['SIGNER', 'SIGNING_ACCOUNT', 'SIGNING_ENDPOINT', 'SIGNING_PROFILE'],
  }[platform] ?? [];
const missing = KEYS.filter((name) => !env[name]);
const isSigned = Boolean(KEYS.length) && !missing.length;
// The player's page tells people whether the app is signed, from `signed` in package.json. A release has to be what it says.
const { signed } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8'));
if (missing.length && (missing.length < KEYS.length || (signed && env.TAG_NAME)))
  throw new Error(`To sign this version, these are missing: ${missing.join(', ')}`);
if (isSigned && !signed)
  throw new Error('This would be signed, and package.json tells people that it isn’t: `signed`');
if (!isSigned) {
  // GitHub gives an empty text for what isn't there, and electron-builder would take that for a key.
  for (const name of KEYS) delete env[name];
  // In a pull request, it leaves out even the signature without a name, which needs no key.
  env.CSC_FOR_PULL_REQUEST = 'true';
}

const TYPE = 'application/vnd.ayrport.ayr+zip';
const ICON = '../../packages/player/src/site/icon-512.png';
const NAME = 'Ayrport file';
const association = { ext: 'ayr', name: NAME, description: NAME, mimeType: TYPE };

export default {
  // Both stay for good: with another one, it would be another app, without what people keep in it.
  appId: 'org.ayrport.player',
  productName: 'Ayrport Player',
  copyright: 'Copyright Jagveer Technologies LLC',
  directories: { output: 'artifacts', buildResources: 'icons' },
  files: ['dist/**', '!dist/licenses.html', 'package.json'],
  extraResources: [{ from: 'dist/licenses.html', to: 'licenses.html' }],
  // `installs`: only a signed app can take a newer version by itself (src/updates.ts).
  extraMetadata: {
    name: 'ayrport-player',
    desktopName: 'ayrport-player.desktop',
    installs: isSigned,
  },
  npmRebuild: false,
  forceCodeSigning: isSigned,
  // The page has its own words. The person's languages come from the system (src/session.ts).
  electronLanguages: ['en', 'en-US'],
  // What Electron could do for others with this program
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    grantFileProtocolExtraPrivileges: false,
  },
  publish: { provider: 'github', owner: 'jagveerllc', repo: 'ayr' },
  // The list of a version to try has the same name as any other.
  detectUpdateChannel: false,

  mac: {
    target: ['dmg', 'zip'].map((target) => ({ target, arch: ['arm64', 'x64'] })),
    artifactName: 'Ayrport-Player-mac-${arch}.${ext}',
    icon: 'icons/mac.png',
    category: 'public.app-category.entertainment',
    // A Mac with an Apple chip starts nothing without a signature. "-" is one without a name.
    ...(isSigned ? {} : { identity: '-' }),
    hardenedRuntime: isSigned,
    notarize: isSigned,
    entitlements: 'entitlements.plist',
    entitlementsInherit: 'entitlements.plist',
    extendInfo: {
      CFBundleDocumentTypes: [
        {
          CFBundleTypeName: NAME,
          CFBundleTypeRole: 'Viewer',
          LSHandlerRank: 'Owner',
          LSItemContentTypes: ['org.ayrport.ayr'],
        },
      ],
      UTExportedTypeDeclarations: [
        {
          UTTypeIdentifier: 'org.ayrport.ayr',
          UTTypeDescription: NAME,
          UTTypeConformsTo: ['public.data', 'public.content'],
          UTTypeTagSpecification: {
            'public.filename-extension': ['ayr'],
            'public.mime-type': [TYPE],
          },
        },
      ],
    },
  },

  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    artifactName: 'Ayrport-Player-windows-${arch}.${ext}',
    icon: ICON,
    fileAssociations: [association],
    ...(isSigned && {
      signtoolOptions: { sign, publisherName: env.SIGNER, signingHashAlgorithms: ['sha256'] },
    }),
  },
  // For this person only, so that nobody needs the password of an administrator.
  nsis: { oneClick: true, perMachine: false, include: 'installer.nsh' },

  linux: {
    // No AppImage: it would run without the sandbox of Chromium.
    target: ['deb', 'rpm'].map((target) => ({ target, arch: ['x64'] })),
    artifactName: 'Ayrport-Player-linux-x64.${ext}',
    icon: ICON,
    executableName: 'ayrport-player',
    syncDesktopName: true,
    category: 'Game',
    fileAssociations: [association],
  },
};
