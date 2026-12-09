// What the checks share: the version under test, and where things are.

import { readFileSync } from 'node:fs';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
export const build = path.join(root, 'build');
/** Where `node scripts/fetch.ts VERSION build/assets` leaves the assets. */
export const assets = path.join(build, 'assets');

export const readJson = (file: string) =>
  JSON.parse(readFileSync(file, 'utf8'));
export const list = readJson(path.join(root, 'versions.json'));

export const targets = [
  'darwin-universal',
  'linux-x64',
  'linux-arm64',
  'win32-x64',
];

/** The version of the set under test: the list's last one, unless named. */
export const version: string =
  process.env.HUGO_VERSION || Object.keys(list).at(-1)!;
/** The Hugo inside: a rehearsal's version carries a suffix. */
export const hugo = version.replace(/-rehearsal\.\d+$/, '');
