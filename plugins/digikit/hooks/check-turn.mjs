#!/usr/bin/env node
// Runs the repo's check after a turn that changed code.
//
//   UserPromptSubmit  remembers what the code looked like when the turn started
//   Stop              checks only if code changed during this turn, so a question about half-finished work never
//                     turns into an unasked-for fix
//   SubagentStop      (implementer agents) checks until their code passes
//
// Passing trees are cached by their fingerprint, so none is checked twice.
import { spawnSync } from 'node:child_process';
import { fingerprintCode } from '../lib/code-fingerprint.mjs';
import { commonDir, mainTop, repoTop } from '../lib/git-query.mjs';
import { readHookInput } from '../lib/hook-input.mjs';
import { tail } from '../lib/output-tail.mjs';
import { readRepoConfig } from '../lib/repo-config.mjs';
import { openTurnState } from '../lib/turn-state.mjs';

const input = await readHookInput();
const event = input.hook_event_name;
// Only the project's own repo or its worktrees: a repo Claude merely `cd`ed into must not get its command run.
const project = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const here = repoTop(input.cwd ?? project);
const top = here && commonDir(here) === commonDir(project) ? here : repoTop(project);
if (!top) process.exit(0);

const tell = (systemMessage) => {
  console.log(JSON.stringify({ systemMessage }));
  process.exit(0);
};
const block = (message) => {
  process.stderr.write(`${message}\n`);
  process.exit(2);
};

let config;
try {
  config = readRepoConfig(top);
} catch (error) {
  if (event === 'UserPromptSubmit') process.exit(0); // Stop reports it
  const message = `digikit can't run the check: ${error.message}`;
  if (input.stop_hook_active) tell(message);
  block(message);
}
if (!config?.check) process.exit(0);

if (event === 'SubagentStop' && top === mainTop(top))
  tell(`digikit: an implementer's hook ran in ${top}, not its worktree, so its code wasn't checked. Run the check there.`);

const state = openTurnState(top);
const session = input.session_id ?? '-';
const now = fingerprintCode(top, config.check);

if (event === 'UserPromptSubmit') {
  state.recordTurnStart(session, now);
  process.exit(0); // print nothing: UserPromptSubmit output would land in Claude's context
}

if (state.hasPassed(now)) process.exit(0);
const start = state.turnStart(session);
if (event === 'Stop' && (start === undefined || start === now)) process.exit(0);

// Claude already went back after a failed check and changed nothing since. Let it stop, and tell the person.
if (input.stop_hook_active && state.hasFailed(now)) tell(`The check still fails. Run \`${config.check}\` to see why.`);

const result = spawnSync(config.check, {
  cwd: top,
  shell: true,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, FORCE_COLOR: '0' },
});

if (result.status === 0) {
  state.recordPass(now);
  process.exit(0);
}
state.recordFailure(now);
block(
  `Code changed and \`${config.check}\` fails. Fix the cause before you finish; don't silence or weaken the check.\n${tail(`${result.stdout}${result.stderr}${result.error?.message ?? ''}`)}`,
);
