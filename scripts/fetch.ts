// Fetches the release assets of a Hugo version, and keeps those that match
// their SHA-256 in versions.json.
//
// Usage: node scripts/fetch.ts VERSION ASSETS_DIR
//
// VERSION is as for scripts/pack.ts. ASSETS_DIR receives the assets, under the
// names that Hugo gave them. An asset is data until it matches: it is written
// only then, and scripts/pack.ts checks it again before unpacking it.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { listed, parseVersion } from './versions.ts';

const [versionArg, dirArg] = process.argv.slice(2);
const parsed = parseVersion(versionArg);
if (!parsed || !dirArg) {
  console.error('Usage: node scripts/fetch.ts VERSION ASSETS_DIR');
  process.exit(2);
}
const { hugo } = parsed;
const dir = path.resolve(dirArg);

mkdirSync(dir, { recursive: true });
let refused = 0;
for (const { asset, sha256 } of Object.values(listed(hugo))) {
  const response = await fetch(
    `https://github.com/gohugoio/hugo/releases/download/v${hugo}/${asset}`,
  );
  if (!response.ok) throw new Error(`${asset}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const found = createHash('sha256').update(bytes).digest('hex');
  if (found !== sha256) {
    console.error(
      `${asset} is refused: its SHA-256 is ${found}, and versions.json has ${sha256}.`,
    );
    refused++;
    continue;
  }
  writeFileSync(path.join(dir, asset), bytes);
  console.log(`${asset} matches its SHA-256.`);
}
if (refused) process.exit(1);
