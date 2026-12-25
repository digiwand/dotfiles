// Hashes the uncommitted code of a checkout.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './git-query.mjs';

// Every changed file counts as code except prose, whatever the language.
const PROSE = /\.(?:md|mdx|txt|rst|adoc)$/i;

/** Every changed or untracked code file, sorted. */
function changedCode(top) {
  const status = git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], top);
  if (status === null) throw new Error('git status failed');
  const entries = status.split('\0').filter(Boolean);
  const files = [];
  for (let i = 0; i < entries.length; i++) {
    const code = entries[i].slice(0, 2);
    const path = entries[i].slice(3);
    if (/[RC]/.test(code)) i++; // a rename's original path follows as its own entry
    if (!PROSE.test(path)) files.push(path);
  }
  return files.sort();
}

/** A hash of HEAD, the check command and the content of each changed code file. */
export function fingerprintCode(top, checkCommand) {
  const head = git(['rev-parse', 'HEAD'], top);
  const hash = createHash('sha256').update(`${head ?? 'no-head'}\0${checkCommand}`);
  for (const path of changedCode(top)) {
    const full = join(top, path);
    hash.update(`\0${path}\0`);
    // A nested repo or submodule shows up as a folder, which has no content of its own to hash.
    if (!existsSync(full)) hash.update('deleted');
    else if (statSync(full).isFile()) hash.update(readFileSync(full));
  }
  return hash.digest('hex');
}
