#!/usr/bin/env node
// Holds reviewer agents to commands that only read.
//
// PreToolUse (Bash). A plugin agent's own `hooks` are ignored, so this runs for every command and lets all but a
// reviewer's through. A reviewer works in the real checkout, where a commit, push or stray file does real damage.
// Fails closed: a hook that throws exits 1, which Claude Code treats as "go ahead", so any error blocks instead.
const fail = (error) => {
  process.stderr.write(`Blocked: the reviewer guard failed (${error?.message ?? error}).\n`);
  process.exit(2);
};
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
// Imported after the handlers, so a module that fails to load blocks too.
const { readHookInput } = await import('../lib/hook-input.mjs');
const { checkReadOnly } = await import('../lib/shell-guard.mjs');

const input = await readHookInput();
if (input.agent_type !== 'digikit:reviewer') process.exit(0);
const verdict = checkReadOnly(input.tool_input?.command);
if (!verdict.ok) {
  process.stderr.write(
    `Blocked: ${verdict.reason}. A reviewer only reads; write plain commands without $, backticks or heredocs.\n`,
  );
  process.exit(2);
}
