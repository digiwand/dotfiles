// Decides whether an implementer's command may run.

import { resolve } from 'node:path';
import { everyAgentProblem } from './every-agent-rules.mjs';
import { gitWriteProblem, writerProblem } from './file-write-rules.mjs';
import { copiesDescriptor, parse, wordTexts } from './parse-command.mjs';
import { pathProblem, pathWords, realPath, withoutRoutes, writeProblem } from './path-rules.mjs';
import { gitDirProblem, npmOrNodeProblem, repoCommandProblem } from './run-code-rules.mjs';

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

/** The repo's `agentCommands` as word lists. Throws on an entry that isn't one plain command. */
function commandPrefixes(agentCommands) {
  return agentCommands.map((entry) => {
    const { segments, error } = parse(entry);
    const [seg] = segments ?? [];
    if (error || segments.length !== 1 || seg.redirects.length || seg.words.some((w) => w.glob))
      throw new Error(`agentCommands entry ${JSON.stringify(entry)} isn't one plain command`);
    return wordTexts(seg);
  });
}

/** Why a segment's redirects may not run, or null. */
function redirectProblem(seg, ctx) {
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
  return null;
}

/** Why a segment may not run for an implementer, or null. `ctx.cur` is where the command starts. */
function implementerProblem(seg, ctx) {
  const redirected = redirectProblem(seg, ctx);
  if (redirected) return redirected;
  const args = wordTexts(seg);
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
  if (fromRepo) return repoCommandProblem(seg, ctx);
  if (cmd === 'git') return gitDirProblem(args, ctx) ?? gitWriteProblem(seg, ctx);
  if (cmd === 'npm' || cmd === 'node') return npmOrNodeProblem(args, ctx);
  return writerProblem(seg, ctx);
}

/**
 * Whether an implementer may run `command`: { ok: true } or { ok: false, reason }. `root` is its worktree and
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
    const problem = everyAgentProblem(seg) ?? implementerProblem(seg, ctx);
    if (problem) return { ok: false, reason: `it uses ${problem}` };
  }
  return { ok: true };
}
