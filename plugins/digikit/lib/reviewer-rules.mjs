// Decides whether a reviewer's command only reads.

import { everyAgentProblem } from './every-agent-rules.mjs';
import { gitCommand } from './git-command-rules.mjs';
import { copiesDescriptor, parse, wordTexts } from './parse-command.mjs';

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
  const args = wordTexts(seg);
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
    const problem = everyAgentProblem(seg) ?? reviewerProblem(seg);
    if (problem) return { ok: false, reason: `it uses ${problem}` };
  }
  return { ok: true };
}
