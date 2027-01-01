# Releases

The npm packages in `packages/` and the specification share one version. A published version never changes.

1. On `main`: set the new version in `package.json`, in each `packages/*/package.json`, in `apps/desktop/package.json` and in the add-on for
   Godot (`packages/godot/addons/ayrport/plugin.cfg`), and give it a section at the top of [CHANGELOG.md](../CHANGELOG.md). Wait for the
   green build.
2. Create the tag `vX.Y.Z` on that commit, once the version may go out: nobody is asked after that. Tags can't be moved or deleted.
3. The workflow [release](../.github/workflows/release.yml) runs every check again, packs the packages and writes
   `artifacts/manifest.json` with their hashes.
4. When every check has passed, its second job publishes exactly those files, with npm's provenance. No key is stored anywhere: npm
   accepts the workflow itself, with the environment `release`. That environment can have a required reviewer, who then approves each
   release, and a rule that only tags `v*` use it. The workflow asks for neither. The job can be run again: a package that is already
   there with the same content is left alone, and different content stops it.
5. The next job makes the page of the release on GitHub, with the add-on for Godot, `ayrport-godot-X.Y.Z.zip`, because it isn't on npm.
6. Beside that, macOS, Windows and Linux each build [the app for the desktop](../apps/desktop/README.md). For macOS and Windows, a job of its
   own packs it, and [signs it](#signatures-of-the-app) after an approval in the environment `signing`. Then each system installs what came out and
   opens a file with it. The last job puts the installers and their hashes on the page and makes it the latest one. Until then, websites and the app itself go on with the
   version before. Nothing of this holds up npm, and each job can be run again.

A version like `1.0.0-rc.1` is published under npm's tag `next`, so nobody gets it without asking. Only a package's first version
becomes `latest` too.

The first version of a new package is published by hand once, because npm can only trust a workflow for a package that exists. The second
job stops at such a package. Take the archives that the workflow made (`packages` in the run's artifacts), wait until npm shows that
version of each, and run the job again: it finds the same content. Then let npm trust the workflow. Without `--allow-publish` it may only
stage a version:

```sh
for name in ayrport @jagveerllc/ayrport-file @jagveerllc/ayrport-player @jagveerllc/ayrport-sdk; do
  npx npm@12 trust github "$name" --repo jagveerllc/ayr --file release.yml --env release --allow-publish --yes
  sleep 2
done
```

npm forgets this again when the workflow hasn't published the package within two days, so do it shortly before the tag of the
next version.

## Signatures of the app

macOS refuses an app without one at first, and Windows warns about it. The app has none yet: `signed` in
[`apps/desktop/package.json`](../apps/desktop/package.json) is `false`, so nothing is signed, nobody has to approve it, and the player's page tells people how to
open it. To sign it from a version on:

1. Make the environment `signing` with a required reviewer. It takes only tags `v*`, and holds what is in the table below.
2. Set `signed` to `true`. From then on the workflow stops when something of this is missing, also for a version to try, and the note on the
   player's page is gone.
3. Take the section "Not signed yet" out of the app's README, and say under "Newer versions" that it gets them by itself on macOS and Windows.
4. Try an update from one signed version to the next on both systems. Whoever has an app without a signature gets the first signed one by hand.

| | Name | What it is |
| --- | --- | --- |
| Secret | `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD` | A certificate of the kind "Developer ID Application" with its key, as a `.p12` file in Base64, and its password |
| Secret | `APPLE_API_KEY` | The text of the `.p8` file of a key for the App Store Connect API, with which Apple checks each version |
| Variable | `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` | The two numbers beside that key |
| Variable | `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` | A registered app in Microsoft Entra that trusts the environment `signing` of this repository, and may sign with the profile below. It has no key |
| Variable | `SIGNING_ACCOUNT`, `SIGNING_ENDPOINT`, `SIGNING_PROFILE` | The account for Azure Artifact Signing, the address of its region and the name of its certificate profile |
| Variable | `SIGNER` | The whole subject of that certificate as Windows shows it: `CN=…, O=…, L=…, S=…, C=…`. The app takes a newer version only from the same one, so the workflow compares it with each signature |

The jobs that sign build nothing and install only what packs the app. For Windows there is no key: all that runs in its job could sign, so
[`signing.mjs`](../apps/desktop/signing.mjs) names one version of Microsoft's library with its hash. Move both together.

A signed app looks at the signature of a newer version before it takes it. On a Windows without PowerShell it can't, and has only the hash in the
list of the release. So whoever can write to the releases on GitHub can reach those computers.

The app shows links to a Privacy Policy and to terms when the repository has the variables `PRIVACY_POLICY` and `TERMS_OF_SERVICE` with their
addresses. They belong to the repository and not to an environment, because the job that builds the app has none.

[Versions](../spec/versions.md) says what a new version of the format may change.
