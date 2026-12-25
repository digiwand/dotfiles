#!/usr/bin/env node
// Applies the command guard to implementer agents.
//
// PreToolUse (Bash). A plugin agent's own `hooks` are ignored, so this runs for every command and lets all but an
// implementer's through. Implementers commit in their own worktree; the lead merges and ships.
// Fails closed: a hook that throws exits 1, which Claude Code treats as "go ahead", so any error blocks instead.
const fail = (error) => {
  process.stderr.write(`Blocked: the Bash guard failed (${error?.message ?? error}).\n`);
  process.exit(2);
};
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
// Imported after the handlers, so a module that fails to load blocks too.
const { inLinkedWorktree, repoTop } = await import('../lib/git-query.mjs');
const { readHookInput } = await import('../lib/hook-input.mjs');
const { readRepoConfig } = await import('../lib/repo-config.mjs');
const { check } = await import('../lib/shell-guard.mjs');

const block = (message) => {
  process.stderr.write(`Blocked: ${message}\n`);
  process.exit(2);
};

const input = await readHookInput();
if (input.agent_type !== 'digikit:implementer') process.exit(0);
// The agent's worktree bounds every path its commands name, so with no cwd, or one outside any repo, nothing runs.
const cwd = typeof input.cwd === 'string' ? input.cwd : null;
const root = cwd && repoTop(cwd);
// In the main checkout the "worktree" would be the whole repo. This also catches a worktree whose .git was pointed
// at the main repository.
if (!root || !inLinkedWorktree(cwd))
  block(`${cwd ?? 'the command'} isn't in a linked worktree. Implementers run commands only in their own worktree.`);
const verdict = check(input.tool_input?.command, { root, cwd, agentCommands: readRepoConfig(cwd)?.agentCommands });
if (!verdict.ok)
  block(
    `${verdict.reason}. Agents don't push, use the GitHub CLI, switch to main or run commands the guard can't read; write it as plain words without $, backticks or heredocs (git commit -m "subject" -m "body").`,
  );
