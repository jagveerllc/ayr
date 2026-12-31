import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inOrder, versionProblems } from './release.mjs';

const sdk = {
  name: '@x/sdk',
  version: '1.2.0',
  dependencies: { '@x/format': '1.2.0', ajv: '8.0.0' },
};
const format = { name: '@x/format', version: '1.2.0' };
const log = '# Changelog\n\n## Unreleased\n\n## 1.2.0\n\nNew.\n\n## 1.1.0\n';

test('a package comes after what it needs', () => {
  assert.deepEqual(inOrder([sdk, format]), [format, sdk]);
  const circle = { name: '@x/format', version: '1.2.0', dependencies: { '@x/sdk': '1.2.0' } };
  assert.throws(() => inOrder([sdk, circle]), /needs itself/);
});

test('one version everywhere', () => {
  assert.deepEqual(versionProblems('1.2.0', [sdk, format], log, 'v1.2.0'), []);
  const old = { ...sdk, version: '1.1.0', dependencies: { '@x/format': '1.1.0' } };
  assert.equal(versionProblems('1.2.0', [old, format], log).length, 2);
});

test('a tag needs its version, its section and something to release', () => {
  assert.equal(versionProblems('1.2.0', [format], log, 'v1.3.0').length, 1);
  assert.equal(
    versionProblems('1.3.0', [{ ...format, version: '1.3.0' }], log, 'v1.3.0').length,
    1
  );
  assert.equal(versionProblems('1.2.0', [], log, 'v1.2.0').length, 1);
  assert.equal(versionProblems('1.2', [], log).length, 1);
});
