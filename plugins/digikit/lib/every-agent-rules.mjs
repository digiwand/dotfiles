// Refuses what no agent may run.

import { gitProblem } from './git-command-rules.mjs';
import { wordTexts } from './parse-command.mjs';

const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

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

const base = (word) => word.slice(word.lastIndexOf('/') + 1);

/** Why no agent may run a segment, or null. Each role's own rules come after. */
export function everyAgentProblem(seg) {
  const args = wordTexts(seg);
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
  return cmd === 'git' ? gitProblem(args) : null;
}
