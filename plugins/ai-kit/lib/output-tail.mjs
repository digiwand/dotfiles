// Trims command output to the lines worth reading.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, 'g');

/** The first few lines (where a crash names its error) and the end (where tools sum up), without color codes. */
export function tail(text, lines = 40) {
  const all = String(text).replace(ANSI, '').trimEnd().split('\n');
  if (all.length <= lines) return all.join('\n');
  const head = Math.min(8, Math.floor(lines / 4));
  const end = lines - head - 1;
  return [...all.slice(0, head), `… ${all.length - head - end} lines …`, ...all.slice(-end)].join('\n');
}
