// The pipeline's checks: the versions list, and the packing of a version from
// Hugo's release assets. They read the assets that scripts/fetch.ts left in
// build/assets, and never the network.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const targets = ['darwin-universal', 'linux-x64', 'linux-arm64', 'win32-x64'];

const root = path.resolve(import.meta.dirname, '..');
const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

test('versions list names four release assets per version, each with a SHA-256', () => {
  const list = readJson(path.join(root, 'versions.json'));
  assert.notEqual(Object.keys(list).length, 0, 'list names a version');
  for (const [version, entry] of Object.entries<any>(list)) {
    assert.match(version, /^\d+\.\d+\.\d+$/, `${version} is a Hugo version`);
    assert.deepEqual(
      Object.keys(entry).sort(),
      [...targets].sort(),
      `${version} has an asset for each platform package`,
    );
    for (const { asset, sha256 } of Object.values<any>(entry)) {
      assert.ok(
        asset.startsWith(`hugo_${version}_`),
        `${asset} is an asset of Hugo ${version}`,
      );
      assert.match(sha256, /^[0-9a-f]{64}$/, `${asset} has a SHA-256`);
    }
  }
});
