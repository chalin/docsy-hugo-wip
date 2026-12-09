// The versions list, versions.json, as the fetching and the packing read it.

import { readFileSync } from 'node:fs';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');

/** A release asset of Hugo, and the SHA-256 that its bytes must have. */
export interface Asset {
  asset: string;
  sha256: string;
}

/**
 * The version of the set, and of the Hugo inside. They differ for a rehearsal
 * only: X.Y.Z-rehearsal.N holds Hugo X.Y.Z, and is staged without ever being
 * approved.
 */
export function parseVersion(version: string | undefined) {
  const hugo = /^(\d+\.\d+\.\d+)(-rehearsal\.\d+)?$/.exec(version ?? '')?.[1];
  return hugo ? { version: version as string, hugo } : undefined;
}

/**
 * The release assets of a Hugo version, by platform: the NAME of
 * `@docsy/hugo-NAME`. Throws for a version that the list does not name.
 */
export function listed(hugo: string): Record<string, Asset> {
  const list = JSON.parse(
    readFileSync(path.join(root, 'versions.json'), 'utf8'),
  );
  if (!Object.hasOwn(list, hugo)) {
    throw new Error(`versions.json has no entry for Hugo ${hugo}`);
  }
  return list[hugo];
}
