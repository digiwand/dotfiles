#!/usr/bin/env node
// Holds reviewer agents to commands that only read.
//
// PreToolUse (Bash). A plugin agent's own `hooks` are ignored, so this runs for every command and lets all but a
// reviewer's through. A reviewer works in the real checkout, where a commit, push or stray file does real damage.
import { block, failClosed } from './fail-closed.mjs';

failClosed('the reviewer guard');
// Imported after failClosed, so a module that fails to load blocks too.
const { readHookInput } = await import('../lib/hook-input.mjs');
const { checkReadOnly } = await import('../lib/shell-guard.mjs');

const input = await readHookInput();
if (input.agent_type !== 'digikit:reviewer') process.exit(0);
const verdict = checkReadOnly(input.tool_input?.command);
if (!verdict.ok) block(`${verdict.reason}. A reviewer only reads; write plain commands without $, backticks or heredocs.`);
