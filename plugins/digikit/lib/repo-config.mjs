// Reads a repo's .claude/digikit.json.
//
// Always read from the main checkout: an agent working in a worktree can edit that worktree's copy, and must not be
// able to change what runs or what it may run.
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { mainTop } from './git-query.mjs';

// The file's name before the plugin was renamed. It wins over the new name: a repo that hasn't migrated doesn't
// protect the new one, so a sandboxed command could write it and have its check run outside the sandbox.
const OLD_NAME = 'ai-kit.json';
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const FIELDS = {
  agentCommands: (value) => Array.isArray(value) && value.every(isText),
  check: isText,
  setup: isText,
};

/** The config file's path, or null when the repo has none. */
export function repoConfigPath(cwd) {
  const top = mainTop(cwd);
  const paths = top ? [OLD_NAME, 'digikit.json'].map((name) => join(top, '.claude', name)) : [];
  return paths.find((path) => existsSync(path)) ?? null;
}

/** The parsed config, or null when the repo has none. Throws on a file it can't trust. */
export function readRepoConfig(cwd) {
  const path = repoConfigPath(cwd);
  if (!path) return null;
  if (basename(path) === OLD_NAME) throw new Error(`${path} is from before the rename; run digikit-adopt on this repo`);
  const config = JSON.parse(readFileSync(path, 'utf8'));
  if (config === null || typeof config !== 'object' || Array.isArray(config))
    throw new Error(`${path} is not a JSON object`);
  for (const [key, value] of Object.entries(config)) {
    if (!Object.hasOwn(FIELDS, key)) throw new Error(`${path} has an unknown key: ${key}`);
    if (!FIELDS[key](value)) throw new Error(`${path} has an invalid ${key}`);
  }
  return { agentCommands: [], check: null, setup: null, ...config };
}
