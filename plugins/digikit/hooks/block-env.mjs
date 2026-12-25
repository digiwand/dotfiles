#!/usr/bin/env node
// Refuses a command that names a secrets file.
//
// PreToolUse (Bash), in repos with .claude/digikit.json. A deny rule on the Read tool doesn't stop `cat .env` or
// `git show :.env`, and permission patterns can't list every program that reads a file. .env.example stays readable.
// A backstop, not a sandbox: a glob like `.en?` or a script can still reach the file.
const fail = (error) => {
  process.stderr.write(`Blocked: the .env guard failed (${error?.message ?? error}).\n`);
  process.exit(2);
};
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
// Imported after the handlers, so a module that fails to load blocks too.
const { readHookInput } = await import('../lib/hook-input.mjs');
const { repoConfigPath } = await import('../lib/repo-config.mjs');

// `.env` or `.env.<anything>` as a whole path segment, a glob such as `.env.*` included, but not `.envrc`, `foo.env`
// or `.env.example`. Case-insensitive: macOS opens .ENV as .env.
const ENV_FILE = /(?:^|[^\w.-])\.env(?![\w-]|\.example(?![\w.-]))/i;

const input = await readHookInput();
const command = input.tool_input?.command;
// The project counts as well as the current folder, so a `cd` elsewhere doesn't switch the guard off.
const folders = [input.cwd ?? process.cwd(), process.env.CLAUDE_PROJECT_DIR].filter(Boolean);
// Also read without quotes, backslashes and line continuations, which the shell removes: `.e''nv` opens .env.
const asShellReads = (text) => text.replace(/\\\n/g, '').replace(/['"\\]/g, '');
const namesEnvFile = (text) => [text, asShellReads(text)].some((form) => ENV_FILE.test(form));
if (folders.some(repoConfigPath) && typeof command === 'string' && namesEnvFile(command)) {
  process.stderr.write(
    "Blocked: this command names a .env file, and secrets stay out of Claude's context. If it is needed, ask the user to run it with `! <command>`.\n",
  );
  process.exit(2);
}
