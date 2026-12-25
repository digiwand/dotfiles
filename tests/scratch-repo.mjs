// Builds throwaway git repositories for tests.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const gitEnv = {
  ...process.env,
  GIT_AUTHOR_EMAIL: 't@example.com',
  GIT_AUTHOR_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com',
  GIT_COMMITTER_NAME: 't',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

export const git = (cwd, ...args) => spawnSync('git', args, { cwd, env: gitEnv, encoding: 'utf8' });

export function write(repo, path, text) {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
}

/** A repo on `main` with one commit, plus a `remove` that deletes it and its worktree. */
export function scratchRepo(config) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'digikit-')));
  const repo = join(dir, 'main');
  execFileSync('git', ['init', '-q', '-b', 'main', repo], { env: gitEnv });
  if (config !== undefined)
    write(repo, '.claude/digikit.json', typeof config === 'string' ? config : JSON.stringify(config));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'chore: init');
  return { repo, dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}
