#!/usr/bin/env node
// @ts-check

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { platform, arch } = process;

// macOS is the one exception to PLATFORM-ARCH: its package holds Hugo's
// universal binary.
const target =
  platform === 'darwin' ? 'darwin-universal' : `${platform}-${arch}`;
const packageName = `@docsy/hugo-${target}`;
const binary = platform === 'win32' ? 'hugo.exe' : 'hugo';

/**
 * @param {string[]} lines
 * @returns {never}
 */
function fail(...lines) {
  console.error(`@docsy/hugo: ${lines.join('\n')}`);
  process.exit(1);
}

/** @type {string | undefined} */
const pin = require('../package.json').optionalDependencies[packageName];
if (!pin) {
  fail(
    `this version lists no package for ${platform} on ${arch}.`,
    'Install Hugo another way: https://gohugo.io/installation/',
  );
}

let manifestPath;
try {
  manifestPath = require.resolve(`${packageName}/package.json`);
} catch (error) {
  if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'MODULE_NOT_FOUND')
    throw error;
  fail(
    `${packageName} is not installed.`,
    `It holds Hugo for ${platform} on ${arch}. npm installs it as an optional dependency, and leaves it out without an error when:`,
    '- The install omits optional dependencies (--omit=optional).',
    '- The lockfile has no entry for it, as one made on another platform can.',
    '- Its download fails.',
    'Check that the lockfile lists the package, then install again.',
  );
}

// The binary is taken from the manifest's folder: resolved apart, a package
// without its binary would vouch for another package's.
const found = require(manifestPath).version;
const hugo = path.join(path.dirname(manifestPath), 'bin', binary);

// Node also looks beside an alias, in the folders above the project, and in
// NODE_PATH: what it finds there can be another version of Hugo.
if (found !== pin) {
  fail(
    `${packageName} is at ${found}, and this launcher runs ${pin}.`,
    `Found: ${hugo}`,
    "The package at the launcher's version is missing. Install again.",
  );
}
if (!existsSync(hugo)) {
  fail(
    `${packageName} is installed without its binary.`,
    `Missing: ${hugo}`,
    'Install again.',
  );
}

const child = spawn(hugo, process.argv.slice(2), { stdio: 'inherit' });

// A supervisor may signal this process alone, and Hugo would outlive it.
// Windows has no signals to relay: a console event reaches Hugo by itself.
//
// Once Node's process.execve() is stable (experimental as of Node 26), consider
// it here: Hugo would replace this process, with nothing left to relay.
/** @type {NodeJS.Signals[]} */
const relayed = platform === 'win32' ? [] : ['SIGINT', 'SIGTERM', 'SIGHUP'];
for (const signal of relayed) process.on(signal, () => child.kill(signal));

child.on('error', (error) => {
  throw error;
});
child.on('exit', (status, signal) => {
  if (signal) {
    // End as Hugo did, which the relay's own listener would prevent.
    process.removeAllListeners(signal);
    process.kill(process.pid, signal);
  }
  process.exit(status ?? 1);
});
