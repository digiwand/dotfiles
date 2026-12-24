// Reads the JSON a Claude Code hook receives on stdin.

/** Throws on anything but a JSON object, so a hook can't mistake unreadable input for harmless input. */
export async function readHookInput() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  const input = JSON.parse(raw);
  if (input === null || typeof input !== 'object') throw new Error('hook input is not a JSON object');
  return input;
}
