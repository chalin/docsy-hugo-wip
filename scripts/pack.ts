// Packs the @docsy/hugo set for one version: a tarball per package, from
// Hugo's release assets and from nothing else.
//
// Usage: node scripts/pack.ts VERSION ASSETS_DIR OUTPUT_DIR
//
// VERSION is the version of every package of the set: Hugo's, or Hugo's
// followed by -rehearsal.N. ASSETS_DIR holds the release assets of that Hugo
// version, as scripts/fetch.ts leaves them. Each is checked against its
// SHA-256 in versions.json before any is unpacked. OUTPUT_DIR receives the
// tarballs.
//
// For macOS only: Hugo's macOS asset is a .pkg, which pkgutil unpacks.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

import { listed, parseVersion, root } from './versions.ts';

interface Target {
  /** The package is `@docsy/hugo-NAME`; the launcher derives the same name. */
  name: string;
  label: string;
  os: string;
  cpu: string[];
  binary: string;
}

const targets: Target[] = [
  {
    name: 'darwin-universal',
    label: 'macOS',
    os: 'darwin',
    cpu: ['arm64', 'x64'],
    binary: 'hugo',
  },
  {
    name: 'linux-x64',
    label: 'Linux on x64',
    os: 'linux',
    cpu: ['x64'],
    binary: 'hugo',
  },
  {
    name: 'linux-arm64',
    label: 'Linux on arm64',
    os: 'linux',
    cpu: ['arm64'],
    binary: 'hugo',
  },
  {
    name: 'win32-x64',
    label: 'Windows on x64',
    os: 'win32',
    cpu: ['x64'],
    binary: 'hugo.exe',
  },
];

function fail(...lines: string[]): never {
  console.error(lines.join('\n'));
  process.exit(1);
}

const [versionArg, assetsArg, outputArg] = process.argv.slice(2);
const parsed = parseVersion(versionArg);
if (!parsed || !assetsArg || !outputArg) {
  console.error('Usage: node scripts/pack.ts VERSION ASSETS_DIR OUTPUT_DIR');
  process.exit(2);
}
if (process.platform !== 'darwin') fail('The packing runs on macOS only.');
const { version, hugo } = parsed;
const assets = path.resolve(assetsArg);
const output = path.resolve(outputArg);

const entry = listed(hugo);
const refused = targets.flatMap(({ name }) => {
  const { asset, sha256 } = entry[name];
  const file = path.join(assets, asset);
  if (!existsSync(file)) return [`${asset} is missing.`];
  const found = createHash('sha256').update(readFileSync(file)).digest('hex');
  return found === sha256
    ? []
    : [`${asset} has the SHA-256 ${found}, and versions.json has ${sha256}.`];
});
if (refused.length) fail(...refused, 'Nothing is packed.');

const common = {
  version,
  license: 'Apache-2.0',
  repository: { type: 'git', url: 'git+https://github.com/docsy/hugo.git' },
};

function writePackage(dir: string, manifest: object, readme?: string) {
  writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify(manifest, null, 2) + '\n',
  );
  if (readme) writeFileSync(path.join(dir, 'README.md'), readme);
  execFileSync(
    'npm',
    ['pack', '--ignore-scripts', '--pack-destination', output],
    { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] },
  );
}

/** Takes `members` out of an asset, into `dir`. */
function unpack(asset: string, dir: string, ...members: string[]) {
  const file = path.join(assets, asset);
  if (asset.endsWith('.pkg')) {
    // A .pkg holds its files under Payload.
    const pkg = path.join(dir, 'pkg');
    execFileSync('/usr/sbin/pkgutil', ['--expand-full', file, pkg]);
    for (const member of members) {
      renameSync(path.join(pkg, 'Payload', member), path.join(dir, member));
    }
    rmSync(pkg, { recursive: true });
  } else {
    // The system's tar reads zip as well; one earlier on PATH may not.
    execFileSync('/usr/bin/tar', ['-xf', file, '-C', dir, ...members]);
  }
}

// A folder of its own for each run: nothing left by another run is packed, and
// two runs at once do not meet.
mkdirSync(path.join(root, 'build'), { recursive: true });
const work = mkdtempSync(path.join(root, 'build/work-'));
try {
  mkdirSync(output, { recursive: true });

  // Hugo's license file: the one of the Linux archive, for every platform.
  unpack(entry['linux-x64'].asset, work, 'LICENSE');

  for (const { name, label, os, cpu, binary } of targets) {
    const dir = path.join(work, `hugo-${name}`);
    mkdirSync(path.join(dir, 'bin'), { recursive: true });
    unpack(entry[name].asset, path.join(dir, 'bin'), binary);
    // npm packs the mode it finds, and the launcher runs this file.
    chmodSync(path.join(dir, 'bin', binary), 0o755);
    copyFileSync(path.join(work, 'LICENSE'), path.join(dir, 'LICENSE'));
    writePackage(
      dir,
      {
        name: `@docsy/hugo-${name}`,
        description: `Hugo ${hugo} for ${label}, installed through @docsy/hugo`,
        ...common,
        os: [os],
        cpu,
      },
      [
        `# @docsy/hugo-${name}`,
        '',
        `The Hugo ${hugo} binary for ${label}, as the Hugo project released it.`,
        '',
        'Install [`@docsy/hugo`](https://www.npmjs.com/package/@docsy/hugo) instead of this package: it brings the binary for your platform.',
        '',
      ].join('\n'),
    );
  }

  const main = path.join(work, 'hugo');
  mkdirSync(path.join(main, 'bin'), { recursive: true });
  for (const file of ['bin/hugo.mjs', 'LICENSE', 'README.md']) {
    copyFileSync(path.join(root, file), path.join(main, file));
  }
  writePackage(main, {
    name: '@docsy/hugo',
    description:
      "Experimental: Hugo for the Docsy project's own use. Not a general-purpose Hugo distribution.",
    ...common,
    bin: { hugo: 'bin/hugo.mjs' },
    // Exact versions: the launcher and the binary it runs are released as one.
    optionalDependencies: Object.fromEntries(
      targets.map(({ name }) => [`@docsy/hugo-${name}`, version]),
    ),
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}
