// Tests scripts/ai-kit-adopt and the template it copies.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { git, gitEnv, scratchRepo, write } from './scratch-repo.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const { repo, dir, remove } = scratchRepo();
after(remove);
write(repo, '.claude/ai-kit.json', '{"check":"mine"}');
const adopt = () => spawnSync(join(root, 'scripts/ai-kit-adopt'), [repo], { encoding: 'utf8', env: gitEnv });
const first = adopt();

test('copies the template, keeps existing files and lists them', () => {
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /SKIPPED \.claude\/ai-kit\.json/);
  assert.equal(readFileSync(join(repo, '.claude/ai-kit.json'), 'utf8'), '{"check":"mine"}');
  assert.equal(readFileSync(join(repo, '.claude/settings.json'), 'utf8'), read('template/.claude/settings.json'));
  assert.equal(git(repo, 'config', 'core.hooksPath').stdout.trim(), join(repo, '.githooks'));
});

test('can run again', () => {
  assert.equal(adopt().status, 0);
});

test('turns on hooks that refuse a bad subject and a push to main', () => {
  assert.notEqual(git(repo, 'commit', '--allow-empty', '-m', 'did stuff').status, 0);
  assert.equal(git(repo, 'commit', '--allow-empty', '-m', 'chore: fine').status, 0);
  git(dir, 'init', '-q', '--bare', 'remote.git');
  const push = git(repo, 'push', '-q', join(dir, 'remote.git'), 'main');
  assert.notEqual(push.status, 0);
  assert.match(push.stdout + push.stderr, /Direct push to main is blocked/);
});

test('refuses a folder that is not a checkout root', () => {
  assert.notEqual(spawnSync(join(root, 'scripts/ai-kit-adopt'), [join(repo, '.claude')], { env: gitEnv }).status, 0);
});

test('keeps the template in step with the global rules and this repo', () => {
  const base = JSON.parse(read('claude/settings.base.json')).permissions;
  const template = JSON.parse(read('template/.claude/settings.json')).permissions;
  for (const list of ['ask', 'deny'])
    assert.deepEqual(
      base[list].filter((rule) => !template[list].includes(rule)),
      [],
    );
  for (const path of ['.githooks/pre-push', '.github/workflows/protect-main.yml'])
    assert.equal(read(`template/${path}`), read(path), path);
});
