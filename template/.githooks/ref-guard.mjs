#!/usr/bin/env node
// Refuses any update to the local main branch from a linked worktree, where agents work.
//
// Run by .githooks/reference-transaction while git prepares a ref update:
//
//   node ref-guard.mjs <state>     (stdin: one "<old> <new> <ref>" line per ref)
//
// Git resolves refs in ways command text can't follow (--track origin/main, @{-1}, MAIN on a case-insensitive
// filesystem). This sees the ref git is about to write, so a commit, reset, branch -f or update-ref that would move
// main fails in any worktree. The main checkout is untouched. Fails closed: an error exits 1, which aborts the update.
//
// A tripwire, not a boundary: an agent that runs git from the main checkout or writes the ref file directly isn't
// seen here.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Case-insensitive: on macOS's filesystem refs/heads/MAIN is the same file as refs/heads/main.
const MAIN = /^refs\/heads\/main$/i;
/** The states in which the hook can still abort the transaction. */
export const DECIDING = new Set(['preparing', 'prepared']);

/** The refs in a transaction's input that name main. */
export function mainRefs(input) {
  return input
    .split('\n')
    .map((line) => line.trim().split(/\s+/)[2])
    .filter((ref) => ref !== undefined && MAIN.test(ref));
}

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trimEnd();

/** Whether `cwd` is in a linked worktree: its git dir differs from the shared one. */
export function inLinkedWorktree(cwd) {
  const dir = git(['rev-parse', '--git-dir'], cwd);
  const common = git(['rev-parse', '--git-common-dir'], cwd);
  return resolve(cwd, dir) !== resolve(cwd, common);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    if (DECIDING.has(process.argv[2]) && inLinkedWorktree(process.cwd())) {
      let input = '';
      for await (const chunk of process.stdin) input += chunk;
      const refs = mainRefs(input);
      if (refs.length) {
        console.error(
          `Refused: a worktree may not update ${refs[0]}. Commit on your own branch; main is updated from the main checkout.`,
        );
        process.exit(1);
      }
    }
  } catch (error) {
    console.error(`ref-guard failed, so the ref update is refused: ${error.message}`);
    process.exit(1);
  }
}
