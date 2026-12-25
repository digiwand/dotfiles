// Decides whether an agent's command may run.
//
// Rules never look at raw shell text. The shell rewrites text before anything runs: `"--output=x"`, `\--output`,
// a backslash-newline, `&>file` and `1<>file` all reach git or the filesystem in forms a regex over the text
// misses. So the command is parsed into segments of words and redirects the way the shell would, and the rules
// check those. Anything the parser can't settle fails closed: expansions (`$`, backticks), subshells and groups,
// heredocs, comments, and redirect operators it doesn't know are refused, not guessed at.
//
//   check(command, { root })          implementers, whose worktree is `root`: only the commands in AGENT_COMMANDS
//                                     or the repo's `agentCommands` (exact word prefixes), and the git subcommands in GIT_ALLOWED; no GitHub CLI; no switch to or move
//                                     of main; no git option that writes files or runs programs; and every path
//                                     (git -C, redirects, absolute or `..` arguments) inside `root` or a temp
//                                     folder. Without `root`, any such path is refused. No shell writes to the files
//                                     the harness runs or trusts (PROTECTED_DIRS, PROTECTED_FILE, .git).
// Shell aliases from the user's profile are outside what any parser can see.

import { tmpdir } from 'node:os';
import { lstatSync, realpathSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

const WORD_END = new Set([' ', '\t', '\n', ';', '|', '&', '<', '>']);
const NEVER = {
  $: 'shell expansion ($)',
  '`': 'command substitution (`)',
  '(': 'a subshell',
  ')': 'a subshell',
  '{': 'braces',
  '}': 'braces',
};
// Every output operator zsh reads, longest first: a shorter match would leave a `!` or `|` to be read as the target.
const REDIRECT = /^(?:&>>[|!]?|&>[|!]?|>>&[|!]?|>&[|!]?|>>[|!]?|>[|!]?|<<<|<<|<>|<&|<)/;

/** Reads one word from `i`: quotes and backslashes resolved as the shell would. */
function readWord(cmd, i) {
  let word = '';
  let quoted = false;
  let glob = false;
  const start = i;
  while (i < cmd.length && !WORD_END.has(cmd[i])) {
    const c = cmd[i];
    if (c === '\\') {
      if (i + 1 >= cmd.length) return { error: 'a trailing backslash' };
      if (cmd[i + 1] !== '\n') word += cmd[i + 1]; // backslash-newline joins the lines
      quoted = true;
      i += 2;
    } else if (c === "'") {
      const end = cmd.indexOf("'", i + 1);
      if (end === -1) return { error: 'an unclosed quote' };
      word += cmd.slice(i + 1, end);
      quoted = true;
      i = end + 1;
    } else if (c === '"') {
      i += 1;
      while (i < cmd.length && cmd[i] !== '"') {
        if (cmd[i] === '$' || cmd[i] === '`') return { error: NEVER[cmd[i]] };
        if (cmd[i] === '\\' && '$`"\\\n'.includes(cmd[i + 1] ?? '')) {
          if (cmd[i + 1] !== '\n') word += cmd[i + 1];
          i += 2;
        } else word += cmd[i++];
      }
      if (i >= cmd.length) return { error: 'an unclosed quote' };
      quoted = true;
      i += 1;
    } else {
      if (NEVER[c]) return { error: NEVER[c] };
      if (c === '#' && i === start) return { error: 'a comment' };
      if (c === '=' && i === start) return { error: 'a word starting with =' }; // zsh expands =cmd to a path
      if ('*?['.includes(c)) glob = true;
      word += c;
      i += 1;
    }
  }
  return { word, quoted, glob, end: i };
}

/**
 * Splits a command into segments, one per simple command (split at `;`, `&&`, `||`, `|`, `&` and newlines), each
 * with its words and redirects. Returns { error } when the command uses anything the rules can't see through.
 */
export function parse(cmd) {
  if (typeof cmd !== 'string') return { error: 'no command' };
  const segments = [];
  let seg = { words: [], redirects: [], piped: false };
  const close = (piped = false) => {
    if (seg.words.length || seg.redirects.length) segments.push(seg);
    seg = { words: [], redirects: [], piped };
  };
  let i = 0;
  while (i < cmd.length) {
    const c = cmd[i];
    if (c === ' ' || c === '\t') i += 1;
    else if (c === '\\' && cmd[i + 1] === '\n') i += 2;
    else if (c === '\n' || c === ';') {
      close();
      i += 1;
    } else if (c === '|') {
      const or = cmd[i + 1] === '|';
      close(!or);
      i += or || cmd[i + 1] === '&' ? 2 : 1;
    } else if (c === '&' && cmd[i + 1] !== '>') {
      close();
      i += cmd[i + 1] === '&' ? 2 : 1;
    } else {
      let fd = null;
      let at = i;
      if (c !== '<' && c !== '>' && c !== '&') {
        const w = readWord(cmd, i);
        if (w.error) return w;
        if (!w.quoted && /^\d+$/.test(w.word) && (cmd[w.end] === '<' || cmd[w.end] === '>')) {
          fd = w.word;
          at = w.end;
        } else {
          seg.words.push(w);
          i = w.end;
          continue;
        }
      }
      const op = REDIRECT.exec(cmd.slice(at))?.[0];
      if (!op) return { error: 'a redirect it can’t read' };
      if (op === '<<' || op === '<<<') return { error: 'a heredoc' };
      i = at + op.length;
      while (cmd[i] === ' ' || cmd[i] === '\t') i += 1;
      if ('!|&'.includes(cmd[i] ?? ' ')) return { error: 'a redirect it can’t read' };
      const target = readWord(cmd, i);
      if (target.error) return target;
      if (!target.word) return { error: 'a redirect without a target' };
      seg.redirects.push({ fd, op, target: target.word, ...(target.glob && { glob: true }) });
      i = target.end;
    }
  }
  close();
  return { segments };
}

/** Whether a redirect only copies a descriptor (2>&1). After any other operator a digit is a file name. */
const copiesDescriptor = ({ op, target }) => (op === '>&' || op === '<&') && /^\d$/.test(target);

const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
/**
 * The only first words an implementer runs. An allowlist, because any command runner the guard doesn't know
 * (`caffeinate`, `make`, `npx`, an interpreter given inline code) would run git or gh out of its sight. Commands
 * that can write files elsewhere (`sed w`, `tee`) are left out; the Edit tool covers edits. So are the builtins
 * `printf` and `test`: zsh runs code held in their arguments (`test -v 'a[$(cmd)]'`, `printf %d`), and `printf -v`
 * sets PATH or HOME for the commands after it. So is `cd`: every later path is checked from one folder, and a cd that
 * is skipped, fails or runs in a subshell would leave the shell somewhere else.
 */
const AGENT_COMMANDS = new Set([
  'git',
  'npm',
  'node',
  'pwd',
  'ls',
  'cat',
  'head',
  'tail',
  'wc',
  'sort',
  'uniq',
  'cut',
  'tr',
  'diff',
  'cmp',
  'grep',
  'find',
  'jq',
  'echo',
  'mkdir',
  'cp',
  'mv',
  'rm',
  'touch',
  'basename',
  'dirname',
  'realpath',
  'stat',
  'file',
  'date',
  'which',
  'true',
  'false',
]);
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
/** Commands that run another command from their arguments. The rules can't follow them, so they're refused. */
const WRAPPERS = new Set([
  'sh',
  'bash',
  'zsh',
  'dash',
  'ksh',
  'fish',
  'eval',
  'exec',
  'source',
  '.',
  'env',
  'xargs',
  'command',
  'builtin',
  'sudo',
  'doas',
  'nice',
  'nohup',
  'time',
  'timeout',
  'watch',
  'parallel',
  'script',
  'osascript',
  'open',
]);
/**
 * First words that aren't a plain command: shell keywords and zsh precommand modifiers, which put the real command
 * after them (`if git push`, `! gh pr list`, `noglob git push`), and builtins that change how later words run
 * (`alias`, `set`, `trap`, `export`). Rules on the first word would miss what follows, so a segment that starts with
 * one is refused; write the command on its own.
 */
const NOT_A_COMMAND = new Set([
  '!',
  'if',
  'then',
  'else',
  'elif',
  'fi',
  'while',
  'until',
  'do',
  'done',
  'for',
  'foreach',
  'select',
  'case',
  'esac',
  'in',
  'function',
  'coproc',
  'repeat',
  'end',
  'noglob',
  'nocorrect',
  '-',
  '[[',
  ']]',
  'declare',
  'typeset',
  'local',
  'export',
  'readonly',
  'alias',
  'unalias',
  'trap',
  'set',
  'unset',
  'setopt',
  'unsetopt',
  'enable',
  'disable',
  'autoload',
  'zmodload',
  'fc',
  'hash',
  'rehash',
]);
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
  /^-[^-]*x/, // rebase -x <cmd>, alone or bundled as in -1x: run a program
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

const base = (word) => word.slice(word.lastIndexOf('/') + 1);
const words = (seg) => seg.words.map((w) => w.word);

/** The git subcommand and its arguments, after the global options. Refuses globals other than -C and GIT_GLOBALS. */
function gitCommand(args) {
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

/** Why a segment may not run: the shell and git rules, before agentProblem's paths and commands. */
function commonProblem(seg) {
  const args = words(seg);
  // The shell expands a glob after these rules read the word, so `?exec` becomes a file named -exec, which the agent
  // can create. Only a glob that begins with another literal character can't turn into an option.
  if (seg.words.some((w) => w.glob && /^[-*?[]/.test(w.word)))
    return 'a glob that can expand into an option (start it with a folder, such as ./*.ts)';
  if (args.length && ASSIGNMENT.test(args[0])) return 'environment assignments before a command';
  if (!args.length) return null;
  if (NOT_A_COMMAND.has(args[0]) || seg.words[0].word.startsWith('-'))
    return `the shell word ${args[0]} before a command`;
  const cmd = base(args[0]);
  if (WRAPPERS.has(cmd)) return `${cmd}, which runs another command`;
  if (cmd === 'find' && args.some((a) => /^-(exec|execdir|ok|okdir|delete|fprint|fls)/.test(a)))
    return 'find with -exec, -delete or a file write';
  if (cmd === 'gh') return 'the GitHub CLI';
  if (cmd === 'git') {
    const git = gitCommand(args);
    if (git.error) return git.error;
    if (!git.sub) return null;
    if (!GIT_ALLOWED.has(git.sub)) return `git ${git.sub}`;
    // A commit message is prose: "- keep names" is not the option -n.
    const options = git.sub === 'commit' ? withoutMessages(git.rest) : git.rest;
    const bad = options.find((a) => GIT_OPTION_NEVER.some((p) => p.test(a)));
    if (bad) return `the git option ${bad}`;
    if (git.sub === 'commit') {
      const end = options.indexOf('--');
      const long = options
        .slice(0, end === -1 ? options.length : end)
        .find((a) => /^--[^=]+$/.test(a) && !COMMIT_LONG_FLAGS.has(a));
      if (long) return `the git commit option ${long} (write its value as ${long}=value)`;
      // Same for short ones: in `-tt` or `-pF` the guard can't tell whether the next word is a value.
      const short = options.find((a) => /^-[^-]/.test(a) && !/^-[aeqsv]*[mFCct]?$/.test(a));
      if (short) return `the git commit option ${short}`;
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
    if (git.sub === 'rebase' && git.rest.some((a) => /^-[a-z]*x/.test(a) || a.startsWith('--exec')))
      return 'git rebase --exec';
  }
  return null;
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
function withoutMessages(words) {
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

const TEMP_ROOTS = ['/tmp', '/private/tmp', '/dev/null', tmpdir()];
const inside = (path, dir) => path === dir || path.startsWith(dir.endsWith('/') ? dir : `${dir}/`);

/**
 * Why a path an implementer names leaves its worktree, or null. `..` is refused outright: a lexical check can't
 * follow it through a symlink (node_modules links into workspaces), so paths may only go down from the worktree.
 */
function pathProblem(word, { root, cur }) {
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
/**
 * Commands that write, move or remove the paths they're given. For rm, touch, mkdir, mv and uniq every path argument
 * counts (mv removes its sources); cp and sort only read their inputs, so only cp's destination and sort -o count.
 */
const WRITERS = new Set(['cp', 'mv', 'rm', 'touch', 'mkdir', 'uniq', 'sort']);

/**
 * The options each writer may take; any other is refused. Refusing known-bad options kept missing ones that take the
 * next word (-S, --suffix), are abbreviated (--targ) or run a program (--compress-program), so this lists the good
 * ones instead. `short` are flags, `valued` short options that take a value (the rest of the cluster or the next
 * word), `long` flags and `longValued` long options that must be written --name=value. cp and mv list no long flags
 * because copyProblem refuses any long option without =. rm gets no -r: a folder can hold protected files
 * (widgets/package.json), as cp -R and mv of a folder can.
 */
const WRITER_OPTIONS = {
  cp: { short: 'pfnv', valued: 't', long: [], longValued: ['--target-directory'] },
  mv: { short: 'fnv', valued: 't', long: [], longValued: ['--target-directory'] },
  rm: { short: 'fv', valued: '', long: ['--force', '--verbose'], longValued: [] },
  mkdir: { short: 'pv', valued: '', long: ['--parents', '--verbose'], longValued: [] },
  touch: { short: 'c', valued: '', long: ['--no-create'], longValued: [] },
  uniq: {
    short: 'cdiu',
    valued: 'fsw',
    long: ['--count', '--repeated', '--ignore-case', '--unique'],
    longValued: ['--skip-fields', '--skip-chars', '--check-chars'],
  },
  sort: {
    short: 'bdfghinMrRsuVcCz',
    valued: 'kto',
    long: [
      '--ignore-leading-blanks',
      '--dictionary-order',
      '--ignore-case',
      '--general-numeric-sort',
      '--human-numeric-sort',
      '--ignore-nonprinting',
      '--numeric-sort',
      '--month-sort',
      '--reverse',
      '--random-sort',
      '--stable',
      '--unique',
      '--version-sort',
      '--check',
      '--zero-terminated',
    ],
    longValued: ['--key', '--field-separator', '--output'],
  },
};

/** Why a writer's options may not run, or null. Long options match as GNU reads them: by a unique prefix. */
function writerOptionProblem(cmd, args) {
  const spec = WRITER_OPTIONS[cmd];
  for (let i = 1; i < args.length; i += 1) {
    const a = args[i];
    if (!a.startsWith('-') || a === '-') continue;
    if (a === '--') return `${cmd} --; name files that start with - as ./-name`;
    if (a.startsWith('--')) {
      const name = a.split('=')[0];
      const names = [...spec.long, ...spec.longValued];
      const matches = names.includes(name) ? [name] : names.filter((n) => name.length >= 3 && n.startsWith(name));
      if (matches.length !== 1) return `the ${cmd} option ${a}`;
      if (spec.longValued.includes(matches[0]) !== a.includes('='))
        return `the ${cmd} option ${a} (write it as ${matches[0]}${spec.longValued.includes(matches[0]) ? '=value' : ''})`;
      continue;
    }
    for (let j = 1; j < a.length; j += 1) {
      if (spec.valued.includes(a[j])) {
        if (j === a.length - 1) i += 1; // the value is the next word
        break;
      }
      if (!spec.short.includes(a[j])) return `the ${cmd} option -${a[j]} in ${a}`;
    }
  }
  return null;
}

/** Why a write to `word` is refused (a protected path, or a glob the check can't see through), or null. */
function writeProblem({ word, glob }, ctx) {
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

const isFile = (path) => {
  try {
    return lstatSync(path).isFile();
  } catch {
    return false;
  }
};

/**
 * Why a copy or move may not run. Where it lands depends on whether the destination is a directory, so each source
 * is also checked as `dest/<its name>`. A source must already be a regular file: a directory (cp -R, mv) or a symlink
 * could carry protected paths in below the destination, and one created earlier in the same command can't be seen.
 */
function copyProblem(words, ctx) {
  const plain = [];
  let dest = null;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    // The shell expands a glob after this check, so the operands it sees aren't the ones that run.
    if (w.glob) return `the glob ${w.word} in a copy or move; name files one by one`;
    // GNU cp and mv take any prefix of --target-directory (--target=x), and -t ends a cluster such as -rt.
    const name = w.word.split('=')[0];
    const target =
      /^-[^-]*t$/.test(w.word) || (name.length >= 3 && name.startsWith('--') && '--target-directory'.startsWith(name));
    // -S, --suffix, --no-preserve and --sparse take the next word, which would shift the destination out of view.
    if (!target && (/^-[^-]*S/.test(w.word) || (w.word.startsWith('--') && !w.word.includes('='))))
      return `the option ${w.word} (write long options as --name=value)`;
    if (target && w.word.includes('=')) dest = { word: w.word.slice(w.word.indexOf('=') + 1), glob: w.glob };
    else if (target) dest = words[(i += 1)] ?? { word: '' };
    else if (!w.word.startsWith('-')) plain.push(w.word);
  }
  dest ??= plain.length ? { word: plain.pop() } : null;
  if (dest === null || !plain.length) return 'a copy or move without a source and a destination';
  const destProblem = writeProblem({ word: dest.word, glob: Boolean(dest.glob) }, ctx);
  if (destProblem) return destProblem;
  for (const source of plain) {
    if (!isFile(resolve(ctx.cur, source)))
      return `the source ${source}, which isn't an existing file (copy or move files one at a time)`;
    const problem = writeProblem({ word: join(dest.word, basename(source)), glob: false }, ctx);
    if (problem) return problem;
  }
  return null;
}

/**
 * git subcommands that write the worktree from the paths they're given, and the forms of path they refuse. A whole-tree
 * `reset --hard <rev>` or `switch -c x <rev>` also rewrites protected files, but only from history: an agent can't
 * commit content to a protected path, since the shell can't write one and the Edit tool asks first.
 */
const GIT_PATH_WRITERS = new Set(['mv', 'rm', 'restore', 'reset']);
/**
 * git matches pathspecs itself, so a quoted `scr*`, a `:(glob)` or `:/` magic, or a folder such as `.` reaches
 * protected files that a path check can't see, and --pathspec-from-file hides them in a file.
 */
function gitPathProblem(seg, args, rest, dirs, ctx) {
  const at = { ...ctx, cur: resolve(ctx.cur, ...dirs) }; // each git -C is relative to the one before
  for (const w of seg.words.slice(args.length - rest.length)) {
    if (/^--pathspec-fr/.test(w.word)) return `the git option ${w.word}`;
    if (w.word.startsWith('-')) continue;
    // A backslash is a wildcard escape in a pathspec: 'scr\ipts/x' matches scripts/x.
    if (w.word.startsWith(':') || /[*?[\\]/.test(w.word)) return `the pathspec ${w.word}; name files one by one`;
    const full = resolve(at.cur, w.word);
    try {
      if (lstatSync(full).isDirectory()) return `the folder ${w.word}; name files one by one`;
    } catch {
      // not there: a rev such as HEAD~1, or a deleted file
    }
    const problem = writeProblem(w, at);
    if (problem) return problem;
  }
  return null;
}

/** An app route or a comma list of them, as screens.mjs takes after --routes. */
const ROUTES = /^\/[\w-]*(?:\/[\w-]+)*(?:,\/[\w-]*(?:\/[\w-]+)*)*$/;

/** `args` without screens.mjs's --routes value: a URL path, which the path rules would read as outside the worktree. */
function withoutRoutes(args) {
  const runsScreens =
    (args[0] === 'node' && args[1] === 'scripts/screens.mjs') ||
    (args[0] === 'npm' && args[1] === 'run' && args[2] === 'screens');
  if (!runsScreens) return args;
  return args.filter((a, i) => !(args[i - 1] === '--routes' && ROUTES.test(a)));
}

/** Words that may hold a path: every argument, and the value of an --option=value. Commit messages are prose. */
function pathWords(args) {
  const out = [];
  const commits = args[0] === 'git' && gitCommand(args).sub === 'commit';
  for (const word of (commits ? withoutMessages(args) : args).slice(1))
    out.push(word.startsWith('-') && word.includes('=') ? word.slice(word.indexOf('=') + 1) : word);
  return out;
}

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

/**
 * Why a command that runs code (git, npm, node) may not run in `dir`, or null.
 * Temp folders hold files only: a package.json, test file or .git/config written there would run as code.
 */
function runProblem(dir, { root }) {
  if (root && inside(dir, root)) return null;
  return `running commands in ${dir}, outside the worktree (temp folders hold files, not code to run)`;
}

const isLink = (path) => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

const realPath = (path) => {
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

/** The repo's `agentCommands` as word lists. Throws on an entry that isn't one plain command. */
function commandPrefixes(agentCommands) {
  return agentCommands.map((entry) => {
    const { segments, error } = parse(entry);
    const [seg] = segments ?? [];
    if (error || segments.length !== 1 || seg.redirects.length || seg.words.some((w) => w.glob))
      throw new Error(`agentCommands entry ${JSON.stringify(entry)} isn't one plain command`);
    return words(seg);
  });
}

/**
 * Why one of the repo's own commands may not run, or null. It runs code, so like npm and node it starts in the
 * worktree and is given nothing outside it.
 */
function repoCommandProblem(seg, args, ctx) {
  const glob = seg.words.find((w) => w.glob);
  if (glob) return `the glob ${glob.word}; name files one by one`;
  const named = pathWords(args)
    .filter((a) => !a.startsWith('-'))
    .map((a) => realPath(resolve(ctx.cur, a)));
  const outside = [ctx.cur, ...named].find((dir) => runProblem(dir, ctx));
  return outside ? runProblem(outside, ctx) : null;
}

/** Why a segment may not run for an implementer, or null. `ctx.cur` is where the command starts. */
function agentProblem(seg, ctx) {
  const args = words(seg);
  for (const redirect of seg.redirects) {
    if (copiesDescriptor(redirect)) continue;
    const { op, target, glob } = redirect;
    // The target as written first: resolving it would turn `~/.zshrc` into a path under the worktree, but the shell
    // expands `~` to $HOME. Then resolved, so a relative target is refused when there's no worktree to hold it.
    const problem =
      pathProblem(target, ctx) ??
      pathProblem(resolve(ctx.cur, target), ctx) ??
      (op.includes('>') ? writeProblem({ word: target, glob }, ctx) : null);
    if (problem) return problem;
  }
  if (!args.length) return null;
  const cmd = args[0];
  // git, npm and node keep their own rules below, whatever agentCommands says.
  const fromRepo = !AGENT_COMMANDS.has(cmd);
  if (fromRepo && !ctx.prefixes.some((prefix) => prefix.every((word, i) => args[i] === word)))
    return `${cmd}, which isn't on the implementer's command list`;
  // These pick where code runs, and the check resolves paths as written, not as the shell would expand a glob.
  const glob =
    ['git', 'npm', 'node'].includes(cmd) &&
    seg.words.find((w, i) => w.glob && (cmd !== 'git' || seg.words[i - 1]?.word === '-C'));
  if (glob) return `the glob ${glob.word} in a path that picks where code runs`;
  // A short option's attached value (-o/path, -t../x) can be a path the checks below wouldn't see as one.
  const attached = args.slice(1).find((a) => /^-[^-]/.test(a) && /\/|\.\.|~/.test(a));
  if (attached) return `the option ${attached} (give its value as a separate word)`;
  for (const word of pathWords(withoutRoutes(args))) {
    const problem = pathProblem(word, ctx);
    if (problem) return problem;
  }
  if (fromRepo) return repoCommandProblem(seg, args, ctx);
  if (WRITERS.has(cmd)) {
    const option = writerOptionProblem(cmd, args);
    if (option) return option;
    // An attached value (sort -opackage.json, cp -tscripts) is a path the loop below would read as a flag.
    const valued = { sort: /^-[^-]*o./, cp: /^-[^-]*t./, mv: /^-[^-]*t./ }[cmd];
    const bundled = valued && args.find((a) => valued.test(a));
    if (bundled) return `the option ${bundled} (give its value as a separate word)`;
    const all = cmd !== 'cp' && cmd !== 'sort';
    for (let i = 1; i < seg.words.length; i += 1) {
      const w = seg.words[i];
      let target = null;
      if (all)
        target = w.word.startsWith('-')
          ? w.word.includes('=')
            ? w.word.slice(w.word.indexOf('=') + 1)
            : null
          : w.word;
      else if (cmd === 'sort' && /^--o[^=]*=/.test(w.word)) target = w.word.slice(w.word.indexOf('=') + 1);
      // -o, a cluster ending in it (-uo), or --output and its prefixes take the next word as the output file.
      else if (cmd === 'sort' && (/^-[^-]*o$/.test(w.word) || /^--o[^=]*$/.test(w.word))) {
        const next = seg.words[(i += 1)];
        if (!next) return `sort ${w.word} without a file`;
        const problem = writeProblem(next, ctx);
        if (problem) return problem;
      }
      const problem = target === null ? null : writeProblem({ word: target, glob: w.glob }, ctx);
      if (problem) return problem;
    }
    if (cmd === 'cp' || cmd === 'mv') {
      const problem = copyProblem(seg.words.slice(1), ctx);
      if (problem) return problem;
    }
  }
  if (cmd === 'git') {
    const { dirs = [], sub, rest = [] } = gitCommand(args);
    // Each -C is relative to the one before, as git reads them.
    const at = dirs.reduce((list, d) => [...list, resolve(list.at(-1), d)], [ctx.cur]);
    for (const dir of at) {
      const problem = pathProblem(dir, ctx) ?? runProblem(realPath(dir), ctx);
      if (problem) return problem;
    }
    if (GIT_PATH_WRITERS.has(sub)) {
      const problem = gitPathProblem(seg, args, rest, dirs, ctx);
      if (problem) return problem;
    }
    if (sub === 'mv') {
      const problem = copyProblem(seg.words.slice(args.length - rest.length), {
        ...ctx,
        cur: resolve(ctx.cur, ...dirs),
      });
      if (problem) return problem;
    }
  }
  if (cmd === 'npm' || cmd === 'node') {
    // A file or folder either one is given (a test path, also after npm's --) runs as code, so it stays in the worktree.
    // node --test expands a glob itself (*, braces, extglobs), quoted or not, so the check would see the pattern
    // instead of what runs. Plain names only: script names (test:scripts), paths and comma lists (--scenarios a,b).
    // A repo script's own arguments (check.mjs --status HEAD~1) aren't expanded by node, so they're left to it.
    const own = cmd === 'node' && NODE_SCRIPT.test(args[1] ?? '');
    const pattern = !own && args.slice(1).find((a) => !a.startsWith('-') && !/^[\w./,:-]+$/.test(a));
    if (pattern) return `${pattern}, which isn't a plain name (letters, digits and ./,:- only)`;
    const named = withoutRoutes(args)
      .slice(1)
      .filter((a) => !a.startsWith('-'))
      .map((a) => realPath(resolve(ctx.cur, a)));
    const outside = [ctx.cur, ...named].find((dir) => runProblem(dir, ctx));
    if (outside) return runProblem(outside, ctx);
  }
  if (cmd === 'npm') return npmProblem(args);
  if (cmd === 'node') {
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
  // sort takes any unambiguous prefix of --compress-program; --co is the shortest.
  if (cmd === 'sort' && args.some((a) => a.startsWith('--co'))) return 'sort --compress-program, which runs a program';
  return null;
}

/**
 * Whether an agent may run `command`: { ok: true } or { ok: false, reason }. `root` is the agent's worktree and
 * `cwd` where the command starts (default `root`). Throws when `agentCommands` can't be read.
 */
export function check(command, { root = null, cwd = root, agentCommands = [] } = {}) {
  const parsed = parse(command);
  if (parsed.error) return { ok: false, reason: `it uses ${parsed.error}` };
  const ctx = {
    root: root && realPath(resolve(root)),
    cur: realPath(resolve(cwd ?? root ?? '/')),
    prefixes: commandPrefixes(agentCommands),
  };
  for (const seg of parsed.segments) {
    const problem = commonProblem(seg) ?? agentProblem(seg, ctx);
    if (problem) return { ok: false, reason: `it uses ${problem}` };
  }
  return { ok: true };
}

/** The git subcommands a reviewer runs. */
const REVIEW_GIT = new Set([
  'blame',
  'branch',
  'describe',
  'diff',
  'grep',
  'log',
  'ls-files',
  'merge-base',
  'rev-parse',
  'shortlog',
  'show',
  'status',
]);
/**
 * The only first words a reviewer runs, matched exactly: a path, another case or a glob is a different word. An
 * allowlist, because commands that write files and zsh builtins that run code from their arguments (`printf`, `test`,
 * `print`, `let`) are too many to name. `file` is left out: `file -C` writes one.
 */
const REVIEW_COMMANDS = new Set([
  'basename',
  'cat',
  'cd',
  'cmp',
  'cut',
  'date',
  'diff',
  'dirname',
  'echo',
  'false',
  'find',
  'git',
  'grep',
  'head',
  'jq',
  'ls',
  'pwd',
  'realpath',
  'sort',
  'stat',
  'tail',
  'tr',
  'true',
  'uniq',
  'wc',
  'which',
]);

/** Why a segment does more than read, or null. */
function reviewerProblem(seg) {
  const write = seg.redirects.find((r) => r.op.includes('>') && r.target !== '/dev/null' && !copiesDescriptor(r));
  if (write) return `a write to ${write.target}`;
  const args = words(seg);
  if (!args.length) return null;
  const [cmd] = args;
  if (!REVIEW_COMMANDS.has(cmd)) return `${cmd}, which isn't on the reviewer's command list`;
  // sort writes with -o and runs a program with --compress-program; uniq writes its second file.
  if (cmd === 'sort' && args.some((a) => /^(?:-[^-]*o|--o|--co)/.test(a))) return 'sort writing a file or running a program';
  if (cmd === 'uniq' && args.slice(1).some((a) => !a.startsWith('-'))) return 'uniq with a file; pipe into it';
  if (cmd !== 'git') return null;
  const { sub } = gitCommand(args);
  return sub && !REVIEW_GIT.has(sub) ? `git ${sub}` : null;
}

/**
 * Whether a reviewer may run `command`: { ok: true } or { ok: false, reason }.
 */
export function checkReadOnly(command) {
  const parsed = parse(command);
  if (parsed.error) return { ok: false, reason: `it uses ${parsed.error}` };
  for (const seg of parsed.segments) {
    const problem = commonProblem(seg) ?? reviewerProblem(seg);
    if (problem) return { ok: false, reason: `it uses ${problem}` };
  }
  return { ok: true };
}
