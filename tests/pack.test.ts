// The pipeline's checks: the versions list, and the packing of a version from
// Hugo's release assets. They read the assets that scripts/fetch.ts left in
// build/assets, and never the network.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { before, test } from 'node:test';

import { assets, build, hugo, list, root, targets, version } from './env.ts';

const entry: Record<string, { asset: string; sha256: string }> = list[hugo];

const pack = (from: string, to: string) =>
  spawnSync(process.execPath, ['scripts/pack.ts', version, from, to], {
    cwd: root,
    encoding: 'utf8',
  });

/** The SHA-256 of each file of a folder, by name. */
const hashes = (dir: string) =>
  Object.fromEntries(
    readdirSync(dir)
      .sort()
      .map((name) => [
        name,
        createHash('sha256')
          .update(readFileSync(path.join(dir, name)))
          .digest('hex'),
      ]),
  );

before(() => {
  assert.ok(entry, `versions list names Hugo ${hugo}`);
  for (const { asset } of Object.values(entry)) {
    assert.ok(
      existsSync(path.join(assets, asset)),
      `${asset} is fetched: node scripts/fetch.ts ${version} build/assets`,
    );
  }
});

test('versions list names four release assets per version, each with a SHA-256', () => {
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

test('versions list has its newest version first', () => {
  const versions = Object.keys(list);
  // By number: as text, 0.99.0 would come before 0.166.0.
  const newestFirst = versions.toSorted((a, b) =>
    b.localeCompare(a, 'en', { numeric: true }),
  );
  assert.deepEqual(versions, newestFirst, 'versions are listed newest first');
});

test('pack refuses an asset with one byte changed, and packs nothing', () => {
  const changed = path.join(build, 'assets-changed');
  const output = path.join(build, 'dist-changed');
  rmSync(changed, { recursive: true, force: true });
  rmSync(output, { recursive: true, force: true });
  mkdirSync(changed, { recursive: true });
  for (const { asset } of Object.values(entry)) {
    copyFileSync(
      path.join(assets, asset),
      path.join(changed, asset),
      constants.COPYFILE_FICLONE,
    );
  }
  const { asset } = entry['linux-arm64'];
  const bytes = readFileSync(path.join(changed, asset));
  bytes[bytes.length >> 1] ^= 1;
  writeFileSync(path.join(changed, asset), bytes);

  const run = pack(changed, output);
  assert.equal(run.status, 1, 'pack exits with 1');
  assert.ok(run.stderr.includes(`${asset} has the SHA-256`), 'asset is named');
  assert.equal(existsSync(output), false, 'output folder is not made');
});

test('two packs of one version give the same five tarballs', () => {
  const outputs = [1, 2].map((n) => path.join(build, `dist-${n}`));
  for (const output of outputs) {
    rmSync(output, { recursive: true, force: true });
    const run = pack(assets, output);
    if (run.status !== 0) console.error(run.stderr);
    assert.equal(run.status, 0, 'pack exits with 0');
  }
  const [first, second] = outputs.map(hashes);
  assert.equal(Object.keys(first).length, 5, 'pack writes five tarballs');
  assert.deepEqual(second, first, 'second pack has the hashes of the first');
});
