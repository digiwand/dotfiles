// Answers questions about a git checkout.
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

/** Runs git and returns its trimmed stdout, or null when git fails (not a repo, unknown ref…). */
export function git(args, cwd) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    }).trimEnd();
  } catch {
    return null;
  }
}

/** The checkout's root: the worktree root when `cwd` is inside a worktree. */
export const repoTop = (cwd) => git(['rev-parse', '--show-toplevel'], cwd);

/** The shared .git directory, which every worktree of the repo sees. */
export function commonDir(cwd) {
  const dir = git(['rev-parse', '--git-common-dir'], cwd);
  return dir === null ? null : resolve(cwd, dir);
}

/** The main checkout's root, whichever worktree `cwd` is in. */
export function mainTop(cwd) {
  const common = commonDir(cwd);
  return common === null ? null : dirname(common);
}

/** Whether `cwd` is in a linked worktree: its git dir differs from the shared one. */
export function inLinkedWorktree(cwd) {
  const dir = git(['rev-parse', '--git-dir'], cwd);
  const common = commonDir(cwd);
  if (dir === null || common === null) throw new Error('git rev-parse failed');
  return resolve(cwd, dir) !== common;
}
