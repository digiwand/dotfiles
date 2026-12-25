// Splits a command into words the way the shell reads it.
//
// Anything the parser can't settle fails closed: expansions (`$`, backticks), subshells and groups, heredocs,
// comments, and redirect operators it doesn't know are refused, not guessed at.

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
export const copiesDescriptor = ({ op, target }) => (op === '>&' || op === '<&') && /^\d$/.test(target);

/** A segment's words as plain strings. */
export const wordTexts = (seg) => seg.words.map((w) => w.word);
