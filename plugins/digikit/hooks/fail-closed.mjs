// Makes a guard hook block when it fails.
//
// Claude Code treats a hook that exits 1 as "go ahead", so a guard turns every error into exit 2. An error in loading
// this file is covered by the `|| exit 2` in hooks.json.

export function block(message) {
  process.stderr.write(`Blocked: ${message}\n`);
  process.exit(2);
}

/** Call before the guard loads anything from lib/ with a dynamic import, so a module that fails to load blocks too. */
export function failClosed(guard) {
  const fail = (error) => block(`${guard} failed (${error?.message ?? error}).`);
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
}
