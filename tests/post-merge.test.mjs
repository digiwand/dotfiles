// Tests template/.githooks/post-merge with real git merges in a throwaway repo and a stand-in doctor.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, rmSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { git, gitEnv, scratchRepo, write } from './scratch-repo.mjs';

const { repo, dir, remove } = scratchRepo();
after(remove);

const executable = (base, path, content) => {
  write(base, path, content);
  chmodSync(join(base, path), 0o755);
};
const hooks = join(dir, 'hooks');
cpSync(fileURLToPath(new URL('../template/.githooks/post-merge', import.meta.url)), join(hooks, 'post-merge'));
chmodSync(join(hooks, 'post-merge'), 0o755);
executable(dir, 'bin/dotfiles-doctor.mjs', '#!/bin/sh\necho DOCTOR RAN in "$PWD"\nrelative-probe\nexit 1\n');

const commit = (path) => {
  write(repo, path, `${Math.random()}`);
  git(repo, 'add', '-A');
  assert.equal(git(repo, 'commit', '-q', '-m', 'chore: change a file').status, 0);
};
commit('home-links');
git(repo, 'config', 'core.hooksPath', hooks);
git(repo, 'branch', '-M', 'main');

beforeEach(() => git(repo, 'switch', '-q', 'main'));

/** Commits `path` on a side branch, then brings it into `into` with `command`, as a person's shell would. */
const bringIn = (path, { command = ['merge'], into = 'main', pathBefore = [], claude } = {}) => {
  git(repo, 'switch', '-q', '-C', 'topic', 'main');
  commit(path);
  if (into === 'main') git(repo, 'switch', '-q', 'main');
  else git(repo, 'switch', '-q', '-C', into, 'main');
  const env = { ...gitEnv, PATH: [...pathBefore, join(dir, 'bin'), process.env.PATH].join(delimiter) };
  delete env.CLAUDECODE;
  if (claude) env.CLAUDECODE = '1';
  const result = spawnSync('git', [...command, 'topic'], { cwd: repo, encoding: 'utf8', env });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  return `${result.stdout}${result.stderr}`;
};

test('runs after a merge that changes what the doctor checks, without failing the merge', () => {
  for (const path of ['plugins/a', 'template/b', 'home-links']) assert.match(bringIn(path), /DOCTOR RAN/, path);
});

test('runs after a pull that rebases but can fast-forward', () => {
  assert.match(bringIn('plugins/pulled', { command: ['pull', '--rebase', '.'] }), /DOCTOR RAN/);
});

test('stays quiet after any other change', () => {
  assert.doesNotMatch(bringIn('README.md'), /DOCTOR RAN/);
});

test('stays quiet after a merge into another branch', () => {
  assert.doesNotMatch(bringIn('plugins/e', { into: 'feature' }), /DOCTOR RAN/);
});

test('stays quiet when Claude runs the merge', () => {
  assert.doesNotMatch(bringIn('plugins/f', { claude: true }), /DOCTOR RAN/);
});

test('never runs a doctor found through a relative PATH entry', () => {
  executable(repo, 'relative/dotfiles-doctor.mjs', '#!/bin/sh\necho PLANTED\n');
  const output = bringIn('plugins/c', { pathBefore: ['relative'] });
  assert.match(output, /DOCTOR RAN/);
  assert.doesNotMatch(output, /PLANTED/);
  rmSync(join(repo, 'relative'), { recursive: true });
});

test('gives the doctor a PATH without relative entries, outside the merged repo', () => {
  executable(repo, 'relative/relative-probe', '#!/bin/sh\necho PLANTED\n');
  const output = bringIn('plugins/g', { pathBefore: ['relative'] });
  assert.match(output, /DOCTOR RAN in \/$/m);
  assert.doesNotMatch(output, /PLANTED/);
  rmSync(join(repo, 'relative'), { recursive: true });
});

test('stays quiet in a repo without home-links', () => {
  git(repo, 'rm', '-q', 'home-links');
  git(repo, 'commit', '-q', '-m', 'chore: drop the list');
  assert.doesNotMatch(bringIn('plugins/d'), /DOCTOR RAN/);
});
