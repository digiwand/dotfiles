// Tests scripts/digikit-adopt and the template it copies.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { git, gitEnv, scratchRepo, write } from './scratch-repo.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const { repo, dir, remove } = scratchRepo();
after(remove);
write(repo, '.claude/digikit.json', '{"check":"mine"}');
// A scratch HOME, so adopting never writes to the real one.
const home = join(dir, 'home');
const hooksDir = join(home, '.local/share/digikit/githooks');
// A stand-in for the claude CLI, so tests never install anything.
write(dir, 'bin/claude', '#!/bin/sh\necho "$*" >>"$HOME.claude-calls"\n');
chmodSync(join(dir, 'bin/claude'), 0o755);
const adoptEnv = { ...gitEnv, HOME: home, PATH: `${join(dir, 'bin')}:${process.env.PATH}` };
const adopt = (target = repo) =>
  spawnSync(join(root, 'scripts/digikit-adopt'), [target], { encoding: 'utf8', env: adoptEnv });
const first = adopt();

test('copies the template, keeps existing files and lists them', () => {
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /SKIPPED \.claude\/digikit\.json/);
  assert.equal(readFileSync(join(repo, '.claude/digikit.json'), 'utf8'), '{"check":"mine"}');
  assert.equal(readFileSync(join(repo, '.claude/settings.json'), 'utf8'), read('template/.claude/settings.json'));
  assert.equal(git(repo, 'config', 'core.hooksPath').stdout.trim(), hooksDir);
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

test('never runs hooks it did not write', () => {
  const other = scratchRepo();
  after(other.remove);
  write(other.repo, '.githooks/post-checkout', '#!/bin/sh\n');
  const result = adopt(other.repo);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /so they don't run:\n {2}\.githooks\/post-checkout/);
  assert.equal(existsSync(join(hooksDir, 'post-checkout')), false);
});

test('does not run a hook that a checked out branch brings', () => {
  const other = scratchRepo();
  after(other.remove);
  assert.equal(adopt(other.repo).status, 0);
  git(other.repo, 'switch', '-q', '-c', 'theirs');
  write(other.repo, '.githooks/post-checkout', '#!/bin/sh\ntouch ran\n');
  chmodSync(join(other.repo, '.githooks/post-checkout'), 0o755);
  assert.equal(git(other.repo, 'add', '.githooks').status, 0);
  assert.equal(git(other.repo, 'commit', '-q', '-m', 'chore: add hook').status, 0);
  assert.equal(git(other.repo, 'switch', '-q', 'main').status, 0);
  assert.equal(git(other.repo, 'switch', '-q', 'theirs').status, 0);
  assert.equal(existsSync(join(other.repo, 'ran')), false);
});

test('moves a repo off the tracked hooks folder', () => {
  git(repo, 'config', 'core.hooksPath', join(repo, '.githooks'));
  assert.equal(adopt().status, 0);
  assert.equal(git(repo, 'config', 'core.hooksPath').stdout.trim(), hooksDir);
});

test("keeps agent worktrees out of the repo's status", () => {
  write(repo, '.claude/worktrees/unit/file', 'x');
  assert.doesNotMatch(git(repo, 'status', '--porcelain', '--untracked-files=all').stdout, /worktrees/);
});

test('installs the plugin for the project', () => {
  assert.match(readFileSync(`${home}.claude-calls`, 'utf8'), /^plugin install digikit@digiwand-dotfiles --scope project$/m);
});

test('merges into existing settings and keeps the backup out of the tree', () => {
  const other = scratchRepo();
  after(other.remove);
  write(other.repo, '.claude/settings.json', '{"permissions":{"allow":["Bash(ls)"]}}');
  assert.equal(adopt(other.repo).status, 0);
  const settings = JSON.parse(readFileSync(join(other.repo, '.claude/settings.json'), 'utf8'));
  assert.deepEqual(settings.permissions.allow, ['Bash(ls)']);
  assert.equal(settings.sandbox.enabled, true);
  assert.deepEqual(
    readdirSync(join(other.repo, '.claude')).filter((name) => name.includes('.bak.')),
    [],
  );
  assert.ok(readdirSync(join(other.repo, '.git')).some((name) => name.startsWith('settings.json.bak.')));
});

test('leaves a linked settings file to its owner', () => {
  const other = scratchRepo();
  after(other.remove);
  write(other.dir, 'outside.json', '{}');
  mkdirSync(join(other.repo, '.claude'));
  symlinkSync(join(other.dir, 'outside.json'), join(other.repo, '.claude/settings.json'));
  rmSync(`${home}.claude-calls`, { force: true });
  assert.equal(adopt(other.repo).status, 0);
  assert.equal(readFileSync(join(other.dir, 'outside.json'), 'utf8'), '{}');
  assert.equal(existsSync(`${home}.claude-calls`), false);
});

test('does not write through a link planted beside the settings file', () => {
  const other = scratchRepo();
  after(other.remove);
  write(other.dir, 'outside.txt', 'mine');
  write(other.repo, '.claude/settings.json', '{}');
  symlinkSync(join(other.dir, 'outside.txt'), join(other.repo, '.claude/settings.json.tmp'));
  assert.equal(adopt(other.repo).status, 0);
  assert.equal(readFileSync(join(other.dir, 'outside.txt'), 'utf8'), 'mine');
});

test('creates nothing through a linked folder', () => {
  const other = scratchRepo();
  after(other.remove);
  for (const [folder, link] of [['outside-claude', '.claude'], ['outside-github', '.github']]) {
    mkdirSync(join(other.dir, folder));
    symlinkSync(join(other.dir, folder), join(other.repo, link));
  }
  const result = adopt(other.repo);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(join(other.dir, 'outside-claude')), []);
  assert.deepEqual(readdirSync(join(other.dir, 'outside-github')), []);
  assert.match(result.stdout, /WARNING: \.github\/workflows\/protect-main\.yml has a symlinked folder/);
});

test('fills the check for an npm repo', () => {
  const other = scratchRepo();
  after(other.remove);
  write(other.repo, 'package.json', '{"scripts":{"lint":"eslint ."},"devDependencies":{"typescript":"6"}}');
  write(other.repo, 'package-lock.json', '{}');
  write(other.repo, 'tsconfig.json', '{}');
  assert.equal(adopt(other.repo).status, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(other.repo, '.claude/digikit.json'), 'utf8')), {
    agentCommands: [],
    check: 'npm run lint && npm run typecheck',
    setup: 'npm ci',
  });
  assert.deepEqual(JSON.parse(readFileSync(join(other.repo, 'package.json'), 'utf8')).scripts, {
    lint: 'eslint .',
    typecheck: 'tsc --noEmit',
  });
});

test('does not write through a linked package.json', () => {
  const other = scratchRepo();
  after(other.remove);
  const linked = '{"devDependencies":{"typescript":"6"}}';
  write(other.dir, 'outside.json', linked);
  symlinkSync(join(other.dir, 'outside.json'), join(other.repo, 'package.json'));
  write(other.repo, 'package-lock.json', '{}');
  write(other.repo, 'tsconfig.json', '{}');
  assert.equal(adopt(other.repo).status, 0);
  assert.equal(readFileSync(join(other.dir, 'outside.json'), 'utf8'), linked);
});

test('says when ESLint would lint the agent worktrees', () => {
  const other = scratchRepo();
  after(other.remove);
  write(other.repo, 'eslint.config.mjs', 'export default [];');
  const warning = /add "\.claude\/worktrees\/\*\*" to the ignores in eslint\.config\.mjs/;
  assert.match(adopt(other.repo).stdout, warning);
  write(other.repo, 'eslint.config.mjs', "export default [{ ignores: ['.claude/worktrees/**'] }];");
  assert.doesNotMatch(adopt(other.repo).stdout, warning);
});

test('copies the identity into the repo and never lets git make one up', () => {
  const other = scratchRepo();
  after(other.remove);
  write(other.dir, 'gitconfig', '[user]\n\tname = Sam\n\temail = sam@example.com\n');
  const env = { ...adoptEnv, GIT_CONFIG_GLOBAL: join(other.dir, 'gitconfig') };
  assert.equal(spawnSync(join(root, 'scripts/digikit-adopt'), [other.repo], { env }).status, 0);
  const local = (key) => git(other.repo, 'config', '--local', '--get', key).stdout.trim();
  assert.equal(local('user.name'), 'Sam');
  assert.equal(local('user.email'), 'sam@example.com');
  assert.equal(local('user.useConfigOnly'), 'true');
});

test('warns when there is no identity to copy', () => {
  assert.match(first.stdout, /WARNING: no user\.email found/);
});

test('moves a repo adopted before the rename over, keeping its commands', () => {
  const other = scratchRepo();
  after(other.remove);
  write(other.repo, '.claude/ai-kit.json', '{"check":"mine"}');
  write(other.repo, '.claude/settings.json', '{"sandbox":{"filesystem":{"denyWrite":["./.githooks"]}}}');
  git(other.repo, 'config', 'core.hooksPath', join(home, '.local/share/ai-kit/githooks'));
  const result = adopt(other.repo);
  assert.equal(result.status, 0);
  assert.equal(existsSync(join(other.repo, '.claude/ai-kit.json')), false);
  assert.equal(readFileSync(join(other.repo, '.claude/digikit.json'), 'utf8'), '{"check":"mine"}');
  assert.equal(git(other.repo, 'config', '--get', 'core.hooksPath').stdout.trim(), hooksDir);
  const { denyWrite } = JSON.parse(readFileSync(join(other.repo, '.claude/settings.json'), 'utf8')).sandbox.filesystem;
  assert.ok(denyWrite.includes('./.claude/digikit.json'));
  assert.ok(denyWrite.includes('./.github'));
});

test('leaves two configs for the person to sort out', () => {
  const other = scratchRepo();
  after(other.remove);
  write(other.repo, '.claude/ai-kit.json', '{"check":"mine"}');
  write(other.repo, '.claude/digikit.json', '{"check":"other"}');
  const result = adopt(other.repo);
  assert.equal(result.status, 0);
  assert.equal(readFileSync(join(other.repo, '.claude/ai-kit.json'), 'utf8'), '{"check":"mine"}');
  assert.match(result.stdout, /WARNING: \.claude\/ai-kit\.json is still there/);
});

test('refuses a folder that is not a checkout root', () => {
  assert.notEqual(adopt(join(repo, '.claude')).status, 0);
});

test('points sandboxed git away from the global config it cannot read', () => {
  assert.equal(JSON.parse(read('template/.claude/settings.json')).env.GIT_CONFIG_GLOBAL, '/dev/null');
});

test('blocks sandboxed writes to the hooks git runs', () => {
  const { denyWrite } = JSON.parse(read('template/.claude/settings.json')).sandbox.filesystem;
  assert.ok(denyWrite.some((path) => hooksDir.startsWith(join(path.replace(/^~/, home), '/'))));
});

test('blocks sandboxed writes to the workflows GitHub runs', () => {
  const { denyWrite } = JSON.parse(read('template/.claude/settings.json')).sandbox.filesystem;
  assert.ok(denyWrite.includes('./.github'));
});

test('runs only pull request commands of the GitHub CLI outside the sandbox', () => {
  const { excludedCommands } = JSON.parse(read('template/.claude/settings.json')).sandbox;
  assert.deepEqual(
    excludedCommands.filter((command) => command.startsWith('gh ')),
    ['gh pr *'],
  );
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
