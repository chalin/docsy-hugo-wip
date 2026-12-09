// The set's checks: install the five tarballs in a scratch consumer, with
// scripts ignored, and run Hugo through the launcher.
//
// The set is HUGO_SET, a folder of tarballs, when that is given: as on the
// platforms that cannot pack. Otherwise it is packed here, from the assets in
// build/assets. Nothing is published, and nothing is read from the network.

import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { before, test } from 'node:test';

import {
  assets,
  build,
  hugo,
  readJson,
  root,
  targets,
  version,
} from './env.ts';

const windows = process.platform === 'win32';
// As the launcher names it.
const host =
  process.platform === 'darwin'
    ? 'darwin-universal'
    : `${process.platform}-${process.arch}`;
const binary = windows ? 'hugo.exe' : 'hugo';

const dist = process.env.HUGO_SET
  ? path.resolve(process.env.HUGO_SET)
  : path.join(build, 'dist');
const consumer = path.join(build, 'consumer');
const consumerNoOptional = path.join(build, 'consumer-no-optional');
const standIns = path.join(build, 'stand-ins');
/** Hugo itself, as npm installed it: what the launcher runs. */
const installedHugo = path.join(
  consumer,
  `node_modules/@docsy/hugo-${host}/bin`,
  binary,
);

const tarball = (name: string) =>
  path.join(dist, `docsy-${name}-${version}.tgz`);
const lockPath = (dir: string) => path.join(dir, 'package-lock.json');
// On Windows, npm's link to a bin is a .cmd file, which runs through a shell.
const hugoBin = (dir: string) =>
  path.join(dir, 'node_modules/.bin', windows ? 'hugo.cmd' : 'hugo');
const run = (file: string, args: string[], env = process.env) =>
  spawnSync(file, args, {
    encoding: 'utf8',
    env,
    shell: file.endsWith('.cmd'),
  });
/** Runs a launcher that no npm install linked. */
const launch = (launcher: string, ...args: string[]) =>
  run(process.execPath, [launcher, ...args]);

// Every call names --ignore-scripts, as a consumer under Docsy's settings would.
const npm = (cwd: string, ...args: string[]) =>
  execFileSync(
    'npm',
    [...args, '--ignore-scripts', '--no-audit', '--no-fund'],
    {
      cwd,
      stdio: ['ignore', 'ignore', 'inherit'],
      shell: windows,
    },
  );

// On Windows, the system's own tar: one earlier on PATH (Git's) reads a drive
// letter as a host.
const tar = windows
  ? path.join(process.env.SystemRoot!, 'System32/tar.exe')
  : 'tar';
const packedManifest = (name: string) =>
  JSON.parse(
    execFileSync(tar, ['-xzOf', tarball(name), 'package/package.json'], {
      encoding: 'utf8',
    }),
  );

function writeConsumer(dir: string) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const manifest = {
    private: true,
    dependencies: { '@docsy/hugo': `file:${tarball('hugo')}` },
    // The registry has none of the set, so each platform package is pointed at
    // its tarball. A consumer of the published set has no such block.
    overrides: Object.fromEntries(
      targets.map((target) => [
        `@docsy/hugo-${target}`,
        `file:${tarball(`hugo-${target}`)}`,
      ]),
    ),
  };
  writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify(manifest, null, 2) + '\n',
  );
}

// A tree as npm lays one out: the installed launcher beside a platform package
// at platformVersion, with a shell script in place of Hugo. With listed false,
// the launcher's manifest does not list this platform.
function writeStandIn(
  name: string,
  platformVersion: string,
  script: string,
  listed = true,
) {
  const modules = path.join(standIns, name, 'node_modules');
  const platform = path.join(modules, `@docsy/hugo-${host}`);
  rmSync(path.join(standIns, name), { recursive: true, force: true });
  cpSync(
    path.join(consumer, 'node_modules/@docsy/hugo'),
    path.join(modules, '@docsy/hugo'),
    { recursive: true },
  );
  mkdirSync(path.join(platform, 'bin'), { recursive: true });
  writeFileSync(
    path.join(platform, 'package.json'),
    JSON.stringify({ name: `@docsy/hugo-${host}`, version: platformVersion }),
  );
  writeFileSync(path.join(platform, 'bin', binary), script, { mode: 0o755 });
  if (!listed) {
    const file = path.join(modules, '@docsy/hugo/package.json');
    const manifest = readJson(file);
    delete manifest.optionalDependencies[`@docsy/hugo-${host}`];
    writeFileSync(file, JSON.stringify(manifest));
  }
  return {
    modules,
    platform,
    launcher: path.join(modules, '@docsy/hugo/bin/hugo.mjs'),
  };
}

before(() => {
  assert.ok(targets.includes(host), `${host} is a platform of the set`);

  if (!process.env.HUGO_SET) {
    rmSync(dist, { recursive: true, force: true });
    execFileSync(process.execPath, ['scripts/pack.ts', version, assets, dist], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  }

  writeConsumer(consumer);
  npm(consumer, 'install', '--package-lock-only');
  npm(consumer, 'ci');

  writeConsumer(consumerNoOptional);
  copyFileSync(lockPath(consumer), lockPath(consumerNoOptional));
  npm(consumerNoOptional, 'ci', '--omit=optional');
});

test('set holds one tarball per package', () => {
  assert.deepEqual(
    readdirSync(dist).sort(),
    ['hugo', ...targets.map((target) => `hugo-${target}`)]
      .map((name) => path.basename(tarball(name)))
      .sort(),
    'set folder holds the five tarballs',
  );
});

test('no package declares a script or a dependency outside the set', () => {
  for (const target of targets) {
    const manifest = packedManifest(`hugo-${target}`);
    assert.equal(
      manifest.version,
      version,
      `${manifest.name} is at ${version}`,
    );
    assert.equal(
      manifest.scripts,
      undefined,
      `${manifest.name} has no scripts`,
    );
    for (const kind of [
      'dependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      assert.equal(
        manifest[kind],
        undefined,
        `${manifest.name} has no ${kind}`,
      );
    }
    assert.equal(manifest.bin, undefined, `${manifest.name} has no bin`);
  }

  const main = packedManifest('hugo');
  assert.equal(main.version, version, `@docsy/hugo is at ${version}`);
  assert.equal(main.scripts, undefined, '@docsy/hugo has no scripts');
  assert.equal(main.dependencies, undefined, '@docsy/hugo has no dependencies');
  assert.deepEqual(
    main.optionalDependencies,
    Object.fromEntries(targets.map((t) => [`@docsy/hugo-${t}`, version])),
    '@docsy/hugo pins each platform package to its own version',
  );
  assert.deepEqual(Object.keys(main.bin), ['hugo'], 'bin is named hugo');
});

test('lock holds an integrity hash for every package of the set', () => {
  const { packages } = readJson(lockPath(consumer));
  for (const name of ['hugo', ...targets.map((target) => `hugo-${target}`)]) {
    const entry = packages[`node_modules/@docsy/${name}`];
    assert.ok(entry, `@docsy/${name} is in the lock`);
    assert.match(entry.integrity, /^sha512-/, `@docsy/${name} has a hash`);
    assert.equal(entry.version, version, `@docsy/${name} is at ${version}`);
  }
});

test('npm ci installs the host platform package and no other', () => {
  for (const target of targets) {
    assert.equal(
      existsSync(path.join(consumer, `node_modules/@docsy/hugo-${target}`)),
      target === host,
      target === host ? `${target} is installed` : `${target} is left out`,
    );
  }
});

test('hugo bin prints the packaged Hugo version', () => {
  const launched = run(hugoBin(consumer), ['version']);
  assert.equal(launched.status, 0, 'hugo version exits with 0');
  assert.match(
    launched.stdout,
    new RegExp(`^hugo v${hugo.replaceAll('.', '\\.')}-`),
    `output names v${hugo}`,
  );
});

test('hugo bin passes on the status and the message of a failing Hugo', () => {
  const args = ['no-such-command'];
  const direct = run(installedHugo, args);
  const launched = run(hugoBin(consumer), args);
  assert.ok(direct.status, 'Hugo rejects an unknown command');
  assert.equal(launched.status, direct.status, "status is Hugo's");
  // The status alone would not tell Hugo's failure from the launcher's own.
  assert.equal(launched.stderr, direct.stderr, "message is Hugo's");
});

test('hugo bin names the missing package when optional ones are omitted', () => {
  const launched = run(hugoBin(consumerNoOptional), ['version']);
  assert.equal(launched.status, 1, 'hugo exits with 1');
  assert.ok(
    launched.stderr.includes(`@docsy/hugo-${host} `),
    'package is named',
  );
  assert.match(launched.stderr, /--omit=optional/, 'likely cause is named');
});

// Node looks further than the install: beside an alias whose own platform
// package is missing, in the folders above, and in NODE_PATH.
test('hugo bin refuses a platform package at another version', () => {
  const other = '0.0.1';
  const { modules, launcher } = writeStandIn(
    'other-version',
    other,
    '#!/bin/sh\necho A stand-in ran.\n',
  );
  const runs = {
    'beside the launcher': launch(launcher, 'version'),
    'through NODE_PATH': run(hugoBin(consumerNoOptional), ['version'], {
      ...process.env,
      NODE_PATH: modules,
    }),
  };
  for (const [where, launched] of Object.entries(runs)) {
    assert.equal(launched.stdout, '', `stand-in found ${where} does not run`);
    assert.equal(
      launched.status,
      1,
      `hugo exits with 1, package found ${where}`,
    );
    assert.ok(
      launched.stderr.includes(other) && launched.stderr.includes(version),
      `both versions are named, package found ${where}`,
    );
  }
});

// Resolved apart, the nearer package's manifest would vouch for the farther
// package's binary.
test('hugo bin takes the binary from the folder of the manifest it checked', () => {
  const { launcher } = writeStandIn(
    'incomplete',
    '0.0.1',
    '#!/bin/sh\necho A stand-in ran.\n',
  );
  const nearer = path.join(
    launcher,
    `../../node_modules/@docsy/hugo-${host}/package.json`,
  );
  mkdirSync(path.dirname(nearer), { recursive: true });
  writeFileSync(
    nearer,
    JSON.stringify({ name: `@docsy/hugo-${host}`, version }),
  );

  const launched = launch(launcher, 'version');
  assert.equal(launched.stdout, '', "farther package's stand-in does not run");
  assert.equal(launched.status, 1, 'hugo exits with 1');
  assert.match(
    launched.stderr,
    /without its binary/,
    'nearer package is named',
  );
});

test('hugo bin refuses a platform that it does not list', () => {
  const { launcher } = writeStandIn(
    'unlisted',
    version,
    '#!/bin/sh\necho A stand-in ran.\n',
    false,
  );
  const launched = launch(launcher, 'version');
  assert.equal(
    launched.stdout,
    '',
    'stand-in beside the launcher does not run',
  );
  assert.equal(launched.status, 1, 'hugo exits with 1');
  assert.match(
    launched.stderr,
    /lists no package/,
    'platform is named unlisted',
  );
});

test(
  'hugo bin passes a termination signal on to Hugo',
  // Windows has no signals for the launcher to pass on.
  { timeout: 20_000, skip: windows },
  async (t) => {
    const { launcher } = writeStandIn(
      'serving',
      version,
      '#!/bin/sh\necho $$\nexec sleep 15\n',
    );
    const launched = spawn(process.execPath, [launcher, 'server'], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let standIn = 0;
    const running = () => {
      try {
        return standIn > 0 && process.kill(standIn, 0);
      } catch {
        return false;
      }
    };
    t.after(() => {
      launched.kill('SIGKILL');
      if (running()) process.kill(standIn);
    });
    const exited = once(launched, 'exit');

    // The stand-in's first output is its process ID.
    const [started] = await Promise.race([
      once(launched.stdout, 'data', { signal: t.signal }),
      exited.then(() => {
        throw new Error('launcher ended before its stand-in started');
      }),
    ]);
    standIn = Number(String(started));
    assert.ok(running(), 'stand-in is running before the signal');

    // As a supervisor holding one process ID would: the launcher alone.
    launched.kill('SIGTERM');
    const [, signal] = await exited;
    assert.equal(running(), false, 'stand-in ends with the launcher');
    assert.equal(signal, 'SIGTERM', 'launcher ends by the signal');
  },
);

// npm/cli#4828: a lock made anew beside an installed node_modules has lost the
// other platforms' entries.
test('lock made anew beside node_modules keeps every platform package', () => {
  const first = readJson(lockPath(consumer));
  rmSync(lockPath(consumer));
  npm(consumer, 'install', '--package-lock-only');

  const { packages } = readJson(lockPath(consumer));
  for (const target of targets) {
    const key = `node_modules/@docsy/hugo-${target}`;
    assert.ok(packages[key], `@docsy/hugo-${target} is in the new lock`);
    assert.equal(
      packages[key].integrity,
      first.packages[key].integrity,
      `@docsy/hugo-${target} keeps its hash`,
    );
  }
});
