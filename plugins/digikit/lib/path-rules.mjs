// Judges the paths an implementer's command names.

import { lstatSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { gitCommand, withoutMessages } from './git-command-rules.mjs';

const TEMP_ROOTS = ['/tmp', '/private/tmp', '/dev/null', tmpdir()];
export const inside = (path, dir) => path === dir || path.startsWith(dir.endsWith('/') ? dir : `${dir}/`);

/**
 * Why a path an implementer names leaves its worktree, or null. `..` is refused outright: a lexical check can't
 * follow it through a symlink (node_modules links into workspaces), so paths may only go down from the worktree.
 */
export function pathProblem(word, { root, cur }) {
  if (word.startsWith('~')) return `the home path ${word}`;
  if (word.split('/').includes('..')) return `the path ${word} (no ..)`;
  if (!word.startsWith('/')) return null;
  const full = resolve(cur, word);
  if (TEMP_ROOTS.some((dir) => inside(full, dir))) return null;
  if (!root) return `the path ${word} with no known worktree`;
  return inside(full, root) ? null : `the path ${word} outside the worktree`;
}

/**
 * Paths inside the worktree an implementer may not write from the shell. Code the guard lets it run (repo scripts,
 * npm scripts, test and build configs, hooks, installed packages) would run whatever it wrote there, and a `.git`
 * file can point the worktree's git at the main repository. The Edit tool asks before writing most of these.
 */
const PROTECTED_DIRS = new Set(['.git', '.githooks', '.github', '.claude', 'scripts', 'node_modules']);
const PROTECTED_FILE =
  /^(?:package(?:-lock)?\.json|\.npmrc|tsconfig.*\.json|(?:app|babel|eslint|jest|metro|prettier|vite|vitest)\.config\.[cm]?[jt]sx?|jest\.setup\.[cm]?[jt]sx?|(?:app|vercel)\.json|workbox-config\.js|\.prettier(?:rc(?:\.\w+)?|ignore)|\.editorconfig)$/;

/** Why a write to `word` is refused (a protected path, or a glob the check can't see through), or null. */
export function writeProblem({ word, glob }, ctx) {
  if (glob) return `the glob ${word} in a path that's written`;
  // macOS folds case with full Unicode rules (ſcripts is scripts), which toLowerCase doesn't follow, so a written path
  // must be printable ASCII.
  if (/[^ -~]/.test(word)) return `the non-ASCII path ${word} in a path that's written`;
  const written = resolve(ctx.cur, word);
  // Both as written and where it lands: a symlink in the worktree can lead to a protected path or out of it.
  const real = realPath(written);
  if (ctx.root && !inside(real, ctx.root) && !TEMP_ROOTS.some((dir) => inside(real, realPath(dir))))
    return `a write to ${word}, which lands outside the worktree`;
  return protectedProblem(word, written, ctx) ?? protectedProblem(word, real, ctx);
}

/** Why writing `full` (spelled `word` in the command) would change something the harness runs or trusts, or null. */
function protectedProblem(word, full, ctx) {
  // A worktree can itself sit under a temp folder (Linux's tmpdir() is /tmp), and its protected paths still count.
  if (!(ctx.root && inside(full, ctx.root)) && TEMP_ROOTS.some((dir) => inside(full, realPath(dir)) || inside(full, dir)))
    return null;
  // Relative to the worktree, which itself sits under .claude/worktrees. Lowercase, because macOS's filesystem
  // treats Scripts/ and scripts/ as one folder.
  const parts = (ctx.root ? relative(ctx.root, full) : full).toLowerCase().split('/');
  if (parts.some((p) => PROTECTED_DIRS.has(p)) || PROTECTED_FILE.test(parts.at(-1)))
    return `a write to ${word}, which the harness runs or trusts`;
  return null;
}

const isLink = (path) => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

export const realPath = (path) => {
  try {
    return realpathSync(path);
  } catch {
    // A link that leads nowhere yet could lead anywhere once its target is written: treat it as outside.
    if (isLink(path)) return '/(dangling link)';
    // Not there yet: follow the part that is, so a symlinked folder can't hide where a new path lands.
    const parent = dirname(path);
    return parent === path ? path : join(realPath(parent), basename(path));
  }
};

/** An app route or a comma list of them, as screens.mjs takes after --routes. */
const ROUTES = /^\/[\w-]*(?:\/[\w-]+)*(?:,\/[\w-]*(?:\/[\w-]+)*)*$/;

/** `args` without screens.mjs's --routes value: a URL path, which the path rules would read as outside the worktree. */
export function withoutRoutes(args) {
  const runsScreens =
    (args[0] === 'node' && args[1] === 'scripts/screens.mjs') ||
    (args[0] === 'npm' && args[1] === 'run' && args[2] === 'screens');
  if (!runsScreens) return args;
  return args.filter((a, i) => !(args[i - 1] === '--routes' && ROUTES.test(a)));
}

/** Words that may hold a path: every argument, and the value of an --option=value. Commit messages are prose. */
export function pathWords(args) {
  const out = [];
  const commits = args[0] === 'git' && gitCommand(args).sub === 'commit';
  for (const word of (commits ? withoutMessages(args) : args).slice(1))
    out.push(word.startsWith('-') && word.includes('=') ? word.slice(word.indexOf('=') + 1) : word);
  return out;
}
