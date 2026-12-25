// Refuses git commands an agent may not run.

/** git global options that are safe; any other (-c, --exec-path, --git-dir, …) is refused. */
const GIT_GLOBALS = new Set(['--no-pager', '-P', '--no-optional-locks', '--literal-pathspecs']);
/**
 * The only git subcommands an agent runs: reading history and committing in its own worktree. An allowlist, because
 * git has many ways to push or move a ref (send-pack, remote helpers, fetch refspecs, update-ref) that a denylist
 * misses.
 */
const GIT_ALLOWED = new Set([
  'status',
  'diff',
  'log',
  'show',
  'add',
  'commit',
  'switch',
  'restore',
  'branch',
  'rev-parse',
  'ls-files',
  'grep',
  'blame',
  'rm',
  'mv',
  'reset',
  'merge-base',
  'describe',
  'shortlog',
]);

/**
 * git options that write files, run programs, open a pager or editor, or skip the commit hook. git accepts any
 * unambiguous prefix of a long option, so most match by prefix. Each also refuses a few harmless options that share
 * it (--exclude, --text, --recurse-submodules); that's the price of matching what git will read.
 */
const GIT_OPTION_NEVER = [
  /^--ou/, // --output, --output-directory: write any file
  /^--ex/, // --ext-diff, --exec: run a program
  /^--te/, // --textconv, --template: run a filter, read a template
  /^--op/, // --open-files-in-pager (grep): run a program
  /^-[^-]*O/, // -O<pager> (grep), alone or bundled as in -lOsh or -5Osh: run a program
  /^--up/, // --upload-pack (fetch): run a program
  /^--rec/, // --receive-pack: run a program
  /^--ed/, // --edit, --edit-description: open an editor
  /^--no-v/, // --no-verify: skip the commit-msg hook
  /^--conf/, // --config-env: set config from the environment
  /^-[^-]*x/, // -x <cmd>, alone or bundled as in -1x: run a program
  /^--git-dir/, // read another repository and its config
  /^--work-tree/, // write into another directory
  /^--no-i/, // --no-index: compare files outside the repository
];

/** A ref that names the local main branch: main, main~1, main^, heads/main, refs/heads/main. */
// Case-insensitive: on macOS's filesystem a loose ref MAIN resolves to main.
const MAIN_REF = /^(?:(?:refs\/)?heads\/)?main(?:[~^@].*)?$/i;
/** git subcommands that can land on or move main when given it as an argument. */
const MAIN_MOVERS = new Set(['switch', 'branch', 'reset']);
/**
 * Name matching can't follow every way git resolves a ref (--track origin/main, --guess), so switch and branch are
 * held to forms that can't reach main: switch only creates a new branch, and branch only lists.
 */
const SWITCH_CREATES = /^(?:-[^-]*c|--cr)/;
/**
 * -C and --force-create reset a branch that already exists, and --ignore-other-worktrees lets them reset one checked
 * out elsewhere, such as the lead's integration branch. --force is a prefix of --force-create.
 */
const SWITCH_NEVER = /^(?:-[^-]*C|--fo|--ig)/;
const BRANCH_READ = new Set([
  '--show-current',
  '--list',
  '-l',
  '-a',
  '--all',
  '-r',
  '--remotes',
  '-v',
  '-vv',
  '--verbose',
]);

/**
 * Whether an argument may name main, including as an option's attached value: `--create=main`, or `-Bmain`, where
 * any suffix of a short-option cluster may be the value.
 */
function namesMain(arg) {
  // `-` and @{-1} name the previous branch, which may be main; git resolves them, the guard can't.
  if (arg === '-' || arg.includes('@{')) return true;
  if (!arg.startsWith('-')) return MAIN_REF.test(arg);
  const long = /^--[^=]+=(.*)$/.exec(arg);
  if (long) return MAIN_REF.test(long[1]);
  if (arg.startsWith('--')) return false;
  for (let i = 2; i < arg.length; i += 1) if (MAIN_REF.test(arg.slice(i))) return true;
  return false;
}

/** The git subcommand and its arguments, after the global options. Refuses globals other than -C and GIT_GLOBALS. */
export function gitCommand(args) {
  let i = 1;
  const dirs = [];
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-C') {
      dirs.push(args[i + 1] ?? '');
      i += 2;
    } else if (GIT_GLOBALS.has(args[i])) i += 1;
    else return { error: `the git option ${args[i]}` };
  }
  return { sub: args[i], rest: args.slice(i + 1), dirs };
}

/**
 * The long `git commit` options that may be written without `=value`. Any other is refused: it might take the next word
 * as its value, even one spelled -m, and the guard would then skip a real option as message text.
 */
const COMMIT_LONG_FLAGS = new Set([
  '--all',
  '--allow-empty',
  '--allow-empty-message',
  '--amend',
  '--include',
  '--no-edit',
  '--only',
  '--quiet',
  '--signoff',
  '--verbose',
  '--dry-run',
  '--message',
  '--no-status',
  '--short',
  '--status',
]);

/**
 * `git commit` words without their message text. A word that another option takes as its value is kept and never read
 * as -m: in `-F -m -n` the -m is a file name and -n is a real option. Only flags that take no value may be bundled
 * before the m, since in `-Cm` the m is -C's value.
 */
export function withoutMessages(words) {
  const out = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (word === '--') return [...out, ...words.slice(i)];
    const message = /^(-[aeqsv]*m|--message=)/.exec(word)?.[1];
    if (/^(-[aeqsv]*m|--message)$/.test(word)) {
      out.push(word);
      i += 1;
    } else if (message) out.push(message);
    else if (/^-[aeqsv]*[FCct]$/.test(word)) {
      out.push(...words.slice(i, i + 2));
      i += 1;
    } else out.push(word);
  }
  return out;
}

/** Why `git commit` options (messages removed) may not run, or null. */
function commitOptionProblem(options) {
  const end = options.indexOf('--');
  const long = options
    .slice(0, end === -1 ? options.length : end)
    .find((a) => /^--[^=]+$/.test(a) && !COMMIT_LONG_FLAGS.has(a));
  if (long) return `the git commit option ${long} (write its value as ${long}=value)`;
  // Same for short ones: in `-tt` or `-pF` the guard can't tell whether the next word is a value.
  const short = options.find((a) => /^-[^-]/.test(a) && !/^-[aeqsv]*[mFCct]?$/.test(a));
  return short ? `the git commit option ${short}` : null;
}

/** Why a git command may not run for any agent, or null. */
export function gitProblem(args) {
  const git = gitCommand(args);
  if (git.error) return git.error;
  if (!git.sub) return null;
  if (!GIT_ALLOWED.has(git.sub)) return `git ${git.sub}`;
  // A commit message is prose: "- keep names" is not the option -n.
  const options = git.sub === 'commit' ? withoutMessages(git.rest) : git.rest;
  const bad = options.find((a) => GIT_OPTION_NEVER.some((p) => p.test(a)));
  if (bad) return `the git option ${bad}`;
  if (git.sub === 'commit') {
    const problem = commitOptionProblem(options);
    if (problem) return problem;
  }
  if (MAIN_MOVERS.has(git.sub) && git.rest.some(namesMain)) return 'switching to or moving main';
  if (
    git.sub === 'switch' &&
    (!git.rest.some((a) => SWITCH_CREATES.test(a)) || git.rest.some((a) => SWITCH_NEVER.test(a)))
  )
    return 'git switch other than -c <new branch>';
  if (git.sub === 'branch' && !git.rest.every((a) => BRANCH_READ.has(a))) return 'git branch other than listing';
  // -n is commit's short --no-verify, alone or bundled (-an); it would skip the commit-msg hook.
  if (git.sub === 'commit' && options.some((a) => /^-[^-]*n/.test(a))) return 'git commit -n (--no-verify)';
  return null;
}
