#!/usr/bin/env node
// Checks a commit subject against the repo's convention.
//
// Run by .githooks/commit-msg:
//
//   node commit-msg.mjs <path to the commit message file>
//
// The subject is `<type>(<scope>): <summary>` or `<type>: <summary>`, with an optional `!` before the colon for a
// breaking change, at most 72 characters and no trailing period. Merges, reverts and fixup!/squash!/amend! commits
// that git writes are let through.
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const TYPES = ['feat', 'fix', 'docs', 'refactor', 'perf', 'test', 'style', 'chore', 'security'];
export const MAX_SUBJECT = 72;
const SUBJECT = new RegExp(`^(${TYPES.join('|')})(\\([a-z0-9][a-z0-9-]*\\))?!?: \\S`);
const GENERATED = /^(Merge |Revert "|(fixup|squash|amend)! )/;

/** The problems with a commit message's subject: an empty list when it's fine. */
export function subjectProblems(message) {
  // The subject is the first line that isn't a comment; git strips # lines when it uses the default cleanup.
  // Split on CRLF too, so a Windows-style message's \r doesn't hide a trailing period or count toward the length.
  const subject = message.split(/\r?\n/).find((line) => line.trim() !== '' && !line.startsWith('#')) ?? '';
  if (!subject) return ['The commit message is empty.'];
  if (GENERATED.test(subject)) return [];
  const problems = [];
  if (!SUBJECT.test(subject))
    problems.push(
      `Start the subject with \`<type>(<scope>): \` or \`<type>: \`, where type is one of ${TYPES.join(', ')}.`,
    );
  if (subject.length > MAX_SUBJECT)
    problems.push(`Shorten the subject to ${MAX_SUBJECT} characters or fewer (it has ${subject.length}).`);
  if (subject.endsWith('.')) problems.push('Drop the trailing period.');
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const file = process.argv[2];
  let message;
  try {
    message = readFileSync(file, 'utf8');
  } catch {
    console.error('commit-msg: could not read the commit message file.');
    process.exit(1); // fail closed
  }
  const problems = subjectProblems(message);
  if (problems.length) {
    console.error(`Commit blocked:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exit(1);
  }
}
