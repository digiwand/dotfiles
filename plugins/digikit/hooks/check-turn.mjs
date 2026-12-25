#!/usr/bin/env node
// Runs the repo's check after a turn that changed code.
//
//   UserPromptSubmit  remembers what the code looked like when the turn started
//   Stop              checks only if code changed during this turn, so a question about half-finished work never
//                     turns into an unasked-for fix
//   SubagentStop      (implementer agents) checks until their code passes
//
// Passing trees are cached by a fingerprint of HEAD plus the uncommitted files, so none is checked twice.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { commonDir, git, mainTop, repoTop } from '../lib/git-query.mjs';
import { readHookInput } from '../lib/hook-input.mjs';
import { tail } from '../lib/output-tail.mjs';
import { readRepoConfig } from '../lib/repo-config.mjs';

// Every changed file counts as code except prose, whatever the language.
const PROSE = /\.(?:md|mdx|txt|rst|adoc)$/i;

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

const head = git(['rev-parse', 'HEAD'], top);

/** Every changed or untracked code file, sorted. */
function changedCode() {
  const status = git(['status', '--porcelain=v1', '-z', '--untracked-files=all'], top);
  if (status === null) throw new Error('git status failed');
  const entries = status.split('\0').filter(Boolean);
  const files = [];
  for (let i = 0; i < entries.length; i++) {
    const code = entries[i].slice(0, 2);
    const path = entries[i].slice(3);
    if (/[RC]/.test(code)) i++; // a rename's original path follows as its own entry
    if (!PROSE.test(path)) files.push(path);
  }
  return files.sort();
}

/** HEAD, the check command and the content of each changed file. */
function fingerprint() {
  const hash = createHash('sha256').update(`${head ?? 'no-head'}\0${config.check}`);
  for (const path of changedCode()) {
    const full = join(top, path);
    hash.update(`\0${path}\0`);
    // A nested repo or submodule shows up as a folder, which has no content of its own to hash.
    if (!existsSync(full)) hash.update('deleted');
    else if (statSync(full).isFile()) hash.update(readFileSync(full));
  }
  return hash.digest('hex');
}

const stateDir = join(commonDir(top), 'digikit', 'turns');
mkdirSync(stateDir, { recursive: true });
const stateFile = join(stateDir, `${createHash('sha256').update(top).digest('hex').slice(0, 16)}.json`);
let state = {};
try {
  state = JSON.parse(readFileSync(stateFile, 'utf8'));
} catch (error) {
  // A cache: a missing or half-written file only costs one extra check.
  if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
}
state.passed ??= [];
state.turns ??= {};
const save = () => writeFileSync(stateFile, JSON.stringify(state));
const session = input.session_id ?? '-';
const now = fingerprint();

if (event === 'UserPromptSubmit') {
  delete state.turns[session];
  state.turns[session] = now;
  for (const old of Object.keys(state.turns).slice(0, -20)) delete state.turns[old];
  save();
  process.exit(0); // print nothing: UserPromptSubmit output would land in Claude's context
}

if (state.passed.includes(now)) process.exit(0);
if (event === 'Stop' && (state.turns[session] === undefined || state.turns[session] === now)) process.exit(0);

// Claude already went back after a failed check and changed nothing since. Let it stop, and tell the person.
if (input.stop_hook_active && state.failed === now) tell(`The check still fails. Run \`${config.check}\` to see why.`);

const result = spawnSync(config.check, {
  cwd: top,
  shell: true,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, FORCE_COLOR: '0' },
});

if (result.status === 0) {
  state.passed = [...state.passed, now].slice(-20);
  state.failed = null;
  save();
  process.exit(0);
}
state.failed = now;
save();
block(
  `Code changed and \`${config.check}\` fails. Fix the cause before you finish; don't silence or weaken the check.\n${tail(`${result.stdout}${result.stderr}${result.error?.message ?? ''}`)}`,
);
