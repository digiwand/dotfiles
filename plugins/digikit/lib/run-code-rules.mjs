// Limits what code an implementer may run.

import { resolve } from 'node:path';
import { gitCommand } from './git-command-rules.mjs';
import { wordTexts } from './parse-command.mjs';
import { inside, pathProblem, pathWords, realPath, withoutRoutes } from './path-rules.mjs';

/**
 * npm subcommands an implementer runs, and the scripts it never runs: dev servers and watchers, which don't exit, and
 * setup:hooks, which from a worktree would point every checkout's core.hooksPath at that worktree's hooks.
 */
const NPM_ALLOWED = new Set(['run', 'run-script', 'test', 't', 'ci']);
const NPM_SCRIPTS_NEVER = new Set(['android', 'ios', 'setup:hooks', 'start', 'test:watch', 'web']);
/** npm options an implementer may give before `--`; any other (--script-shell, --prefix, --node-options) is refused. */
const NPM_FLAGS = new Set(['--silent', '-s', '--if-present']);
/** npm reads these words after a boolean option as its value, so the word after them would be the script. */
const NPM_OPTION_VALUES = new Set(['true', 'false', 'null']);
/** Options a script may get after `--`: those of check.mjs and screens.mjs. Others (Jest's --outputFile, node's
 *  --test-reporter-destination) can write anywhere the guard doesn't look. */
const NPM_SCRIPT_OPTIONS =
  /^--(?:all-tests|baseline|compare|fast|no-build|reduced-motion|routes|schemes|sizes|state|testNamePattern)$|^-t$/;
/** Options of the node test runner that load no module (--test-reporter can name one, so it's left out). */
const NODE_TEST_OPTIONS = /^--test-(?:name-pattern|skip-pattern|only|concurrency)(?:=|$)/;
/** node runs only a repo script or the test runner: no -e, -p, --import or piped code. */
const NODE_SCRIPT = /^scripts\/[\w.-]+\.mjs$/;
/** The files node --test may be given by name; a folder is fine too, since node picks the test files in it. */
const TEST_FILE = /\.test\.[cm]?[jt]s$/;

/** Why an npm command may not run: its subcommand, an npm option (config flags such as --script-shell), or the script. */
function npmProblem(args) {
  if (!NPM_ALLOWED.has(args[1])) return `npm ${args[1] ?? ''}`.trim();
  const dashes = args.indexOf('--', 2);
  const passed = dashes === -1 ? [] : args.slice(dashes + 1);
  const option = passed.find((a) => a.startsWith('-') && !NPM_SCRIPT_OPTIONS.test(a));
  if (option) return `the script option ${option} after --`;
  let script = null;
  for (let i = 2; i < args.length && args[i] !== '--'; i += 1) {
    const a = args[i];
    if (a === '-w' || a === '--workspace') i += 1;
    else if (a.startsWith('--workspace=') || NPM_FLAGS.has(a)) continue;
    else if (a.startsWith('-')) return `the npm option ${a}`;
    else if (NPM_OPTION_VALUES.has(a) && args[i - 1].startsWith('-')) return `${a} after the npm option ${args[i - 1]}`;
    else script ??= a;
  }
  if (!args[1].startsWith('run')) return null;
  // npm would take the word after -- as the script, out of this loop's sight.
  if (script === null) return 'npm run with no script before --';
  return NPM_SCRIPTS_NEVER.has(script) ? `npm run ${script}, which the user runs` : null;
}

/** Why a node command may not run, or null. */
function nodeProblem(args) {
  // Given a folder, worktree-setup runs npm ci there, which runs that folder's package.json scripts.
  if ((args[1] ?? '').toLowerCase() === 'scripts/worktree-setup.mjs' && args.length > 2)
    return 'worktree-setup.mjs with a folder; run it with no arguments in your worktree';
  if (NODE_SCRIPT.test(args[1] ?? '')) return null; // later words are the script's own arguments
  // --test runs test files; any other node option (--import, --require, --eval) could run code inline.
  // Test files by name or folders (where node picks *.test.* itself), so --test can't run any other script.
  const testArg = (a) => (a.startsWith('-') ? NODE_TEST_OPTIONS.test(a) : TEST_FILE.test(a) || a.endsWith('/'));
  if (args[1] === '--test' && args.slice(2).every(testArg)) return null;
  return 'node other than a scripts/*.mjs file or --test with *.test.* files or folders/';
}

/**
 * Why a command that runs code (git, npm, node) may not run in `dir`, or null.
 * Temp folders hold files only: a package.json, test file or .git/config written there would run as code.
 */
function runProblem(dir, { root }) {
  if (root && inside(dir, root)) return null;
  return `running commands in ${dir}, outside the worktree (temp folders hold files, not code to run)`;
}

/** Why code may not run from the current folder or any path named in `args`, or null. */
function outsideRunProblem(args, ctx) {
  const named = args.filter((a) => !a.startsWith('-')).map((a) => realPath(resolve(ctx.cur, a)));
  const outside = [ctx.cur, ...named].find((dir) => runProblem(dir, ctx));
  return outside ? runProblem(outside, ctx) : null;
}

/** Why the folders git -C picks may not be used, or null. git runs code from the repo it finds there. */
export function gitDirProblem(args, ctx) {
  const { dirs = [] } = gitCommand(args);
  // Each -C is relative to the one before, as git reads them.
  const at = dirs.reduce((list, d) => [...list, resolve(list.at(-1), d)], [ctx.cur]);
  for (const dir of at) {
    const problem = pathProblem(dir, ctx) ?? runProblem(realPath(dir), ctx);
    if (problem) return problem;
  }
  return null;
}

/** Why an npm or node command may not run, or null. */
export function npmOrNodeProblem(args, ctx) {
  const [cmd] = args;
  // A file or folder either one is given (a test path, also after npm's --) runs as code, so it stays in the worktree.
  // node --test expands a glob itself (*, braces, extglobs), quoted or not, so the check would see the pattern
  // instead of what runs. Plain names only: script names (test:scripts), paths and comma lists (--scenarios a,b).
  // A repo script's own arguments (check.mjs --status HEAD~1) aren't expanded by node, so they're left to it.
  const own = cmd === 'node' && NODE_SCRIPT.test(args[1] ?? '');
  const pattern = !own && args.slice(1).find((a) => !a.startsWith('-') && !/^[\w./,:-]+$/.test(a));
  if (pattern) return `${pattern}, which isn't a plain name (letters, digits and ./,:- only)`;
  return outsideRunProblem(withoutRoutes(args).slice(1), ctx) ?? (cmd === 'npm' ? npmProblem(args) : nodeProblem(args));
}

/**
 * Why one of the repo's own commands may not run, or null. It runs code, so like npm and node it starts in the
 * worktree and is given nothing outside it.
 */
export function repoCommandProblem(seg, ctx) {
  const glob = seg.words.find((w) => w.glob);
  if (glob) return `the glob ${glob.word}; name files one by one`;
  return outsideRunProblem(pathWords(wordTexts(seg)), ctx);
}
