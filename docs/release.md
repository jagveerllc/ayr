# Releases

The npm packages in `packages/` and the specification share one version. A published version never changes.

1. On `main`: set the new version in `package.json`, in each `packages/*/package.json` and in the add-on for Godot
   (`packages/godot/addons/ayrport/plugin.cfg`), and give it a section at the top of [CHANGELOG.md](../CHANGELOG.md). Wait for the
   green build.
2. Create the tag `vX.Y.Z` on that commit. Tags can't be moved or deleted.
3. The workflow [release](../.github/workflows/release.yml) runs every check again, packs the packages and writes
   `artifacts/manifest.json` with their hashes. Its second job waits for the approval of a maintainer in the environment `release`.
4. After the approval it publishes exactly those files, with npm's provenance. No key is stored anywhere: npm accepts the workflow
   itself. The job can be run again: a package that is already there with the same content is left alone, and different content stops it.
5. A last job puts the add-on for Godot, `ayrport-godot-X.Y.Z.zip`, on the page of the release on GitHub, because it isn't on npm.

A version like `1.0.0-rc.1` is published under npm's tag `next`, so nobody gets it without asking.

The first version of a new package is published by hand once, because npm can only trust a workflow for a package that exists. For that,
take the archives that the workflow made (`packages` in the run's artifacts), so that its last job finds the same content. Then let npm
trust the workflow. Without `--allow-publish` it may only stage a version:

```sh
npm trust github <package> --repo jagveerllc/ayr --file release.yml --env release --allow-publish
```

npm forgets this again when the workflow hasn't published the package within two days, so do it shortly before the next version.

[Versions](../spec/versions.md) says what a new version of the format may change.
