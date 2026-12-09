// Packs the @docsy/hugo set for one version: a tarball per package.
//
// Usage: node scripts/pack.ts VERSION INPUT_DIR OUTPUT_DIR
//
// VERSION is the version of Hugo, and of every package of the set. INPUT_DIR
// holds what was unpacked from that version's release assets:
//
//   LICENSE
//   darwin-universal/hugo
//   linux-x64/hugo
//   linux-arm64/hugo
//   win32-x64/hugo.exe
//
// OUTPUT_DIR receives the tarballs. The caller names it, so that the checks,
// which pack stand-ins, never write where a release is packed.

import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  constants,
  copyFileSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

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

const root = path.resolve(import.meta.dirname, '..');
const packages = path.join(root, 'build/packages');

const [version, inputArg, outputArg] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version) || !inputArg || !outputArg) {
  console.error('Usage: node scripts/pack.ts VERSION INPUT_DIR OUTPUT_DIR');
  process.exit(2);
}
const inputs = path.resolve(inputArg);
const output = path.resolve(outputArg);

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

rmSync(packages, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

for (const { name, label, os, cpu, binary } of targets) {
  const dir = path.join(packages, `hugo-${name}`);
  mkdirSync(path.join(dir, 'bin'), { recursive: true });
  copyFileSync(
    path.join(inputs, name, binary),
    path.join(dir, 'bin', binary),
    constants.COPYFILE_FICLONE,
  );
  // npm packs the mode it finds, and the launcher runs this file.
  chmodSync(path.join(dir, 'bin', binary), 0o755);
  copyFileSync(path.join(inputs, 'LICENSE'), path.join(dir, 'LICENSE'));
  writePackage(
    dir,
    {
      name: `@docsy/hugo-${name}`,
      description: `Hugo ${version} for ${label}, installed through @docsy/hugo`,
      ...common,
      os: [os],
      cpu,
    },
    [
      `# @docsy/hugo-${name}`,
      '',
      `The Hugo ${version} binary for ${label}, as the Hugo project released it.`,
      '',
      'Install [`@docsy/hugo`](https://www.npmjs.com/package/@docsy/hugo) instead of this package: it brings the binary for your platform.',
      '',
    ].join('\n'),
  );
}

const main = path.join(packages, 'hugo');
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
