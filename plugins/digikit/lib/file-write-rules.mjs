// Refuses unsafe file writes by an implementer.

import { lstatSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { gitCommand } from './git-command-rules.mjs';
import { wordTexts } from './parse-command.mjs';
import { writeProblem } from './path-rules.mjs';

/**
 * The commands that write, move or remove the paths they're given, each with the only options it may take; any other
 * is refused. Refusing known-bad options kept missing ones that take the next word (-S, --suffix), are abbreviated
 * (--targ) or run a program (--compress-program), so this lists the good ones instead. `short` are flags, `valued`
 * short options that take a value (the rest of the cluster or the next word), `long` flags and `longValued` long
 * options that must be written --name=value. cp and mv list no long flags because copyProblem refuses any long option
 * without =. rm gets no -r: a folder can hold protected files (widgets/package.json), as cp -R and mv of a folder can.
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
function gitPathProblem(paths, at) {
  for (const w of paths) {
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

/** The value in --name=value, or null. */
const optionValue = (word) => (word.includes('=') ? word.slice(word.indexOf('=') + 1) : null);

/**
 * Why the paths a writer is given may not be written, or null. For rm, touch, mkdir, mv and uniq every path argument
 * counts (mv removes its sources); cp and sort only read their inputs, so only cp's destination and sort -o count.
 */
function writtenPathProblem(seg, cmd, ctx) {
  const all = cmd !== 'cp' && cmd !== 'sort';
  for (let i = 1; i < seg.words.length; i += 1) {
    const w = seg.words[i];
    let target = null;
    if (all) target = w.word.startsWith('-') ? optionValue(w.word) : w.word;
    else if (cmd === 'sort' && /^--o[^=]*=/.test(w.word)) target = optionValue(w.word);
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
  return null;
}

/** Why a command in WRITER_OPTIONS may not run, or null. Other commands pass. */
export function writerProblem(seg, ctx) {
  const args = wordTexts(seg);
  const cmd = args[0];
  if (!Object.hasOwn(WRITER_OPTIONS, cmd)) return null;
  const option = writerOptionProblem(cmd, args);
  if (option) return option;
  // An attached value (sort -opackage.json, cp -tscripts) is a path the path loop would read as a flag.
  const valued = { sort: /^-[^-]*o./, cp: /^-[^-]*t./, mv: /^-[^-]*t./ }[cmd];
  const bundled = valued && args.find((a) => valued.test(a));
  if (bundled) return `the option ${bundled} (give its value as a separate word)`;
  const written = writtenPathProblem(seg, cmd, ctx);
  if (written) return written;
  if (cmd === 'cp' || cmd === 'mv') return copyProblem(seg.words.slice(1), ctx);
  // sort takes any unambiguous prefix of --compress-program; --co is the shortest.
  if (cmd === 'sort' && args.some((a) => a.startsWith('--co'))) return 'sort --compress-program, which runs a program';
  return null;
}

/** Why a git subcommand may not write the paths it's given, or null. */
export function gitWriteProblem(seg, ctx) {
  const args = wordTexts(seg);
  const { dirs = [], sub, rest = [] } = gitCommand(args);
  if (!GIT_PATH_WRITERS.has(sub)) return null;
  const at = { ...ctx, cur: resolve(ctx.cur, ...dirs) }; // each git -C is relative to the one before
  const paths = seg.words.slice(args.length - rest.length);
  const problem = gitPathProblem(paths, at);
  if (problem) return problem;
  return sub === 'mv' ? copyProblem(paths, at) : null;
}
