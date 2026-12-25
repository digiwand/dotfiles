// Tests scripts/dotfiles-doctor.mjs on a scratch copy of the repo with its own history and HOME.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { git, gitEnv, scratchRepo, write } from './scratch-repo.mjs';

const source = fileURLToPath(new URL('..', import.meta.url));
const { repo, dir, remove } = scratchRepo();
after(remove);
for (const path of [
  'scripts/dotfiles-doctor.mjs',
  'scripts/find-stale-installs.mjs',
  'template/.githooks',
])
  cpSync(join(source, path), join(repo, path), { recursive: true });
write(repo, 'home-links', '# comment\nzsh/zshrc .zshrc\n');

const commit = (message) => {
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', message);
  return git(repo, 'rev-parse', '--short=12', 'HEAD').stdout.trim();
};
const old = commit('chore: copy the doctor');
write(repo, 'plugins/digikit/changed', 'x');
const latest = commit('feat: change the plugin');
git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD');

const home = join(dir, 'home');
const hooks = join(home, '.local/share/digikit/githooks');
// A stand-in for the claude CLI, which prints whatever the test installed.
write(dir, 'bin/claude', '#!/bin/sh\ncat "$HOME/plugins.json"\n');
chmodSync(join(dir, 'bin/claude'), 0o755);

const install = (version) =>
  write(home, 'plugins.json', JSON.stringify([{ id: 'digikit@digiwand-dotfiles', projectPath: "/p/it's", version }]));
const doctor = () => {
  const env = { ...gitEnv, HOME: home, PATH: `${join(dir, 'bin')}:${process.env.PATH}` };
  return spawnSync(process.execPath, [join(repo, 'scripts/dotfiles-doctor.mjs')], { encoding: 'utf8', env });
};

// Every test starts from a machine with nothing stale.
beforeEach(() => {
  rmSync(home, { recursive: true, force: true });
  mkdirSync(home);
  symlinkSync(join(repo, 'zsh/zshrc'), join(home, '.zshrc'));
  cpSync(join(repo, 'template/.githooks'), hooks, { recursive: true });
  install(latest);
});

test('passes when everything is current', () => {
  const result = doctor();
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /^OK /);
});

test('says the plugin comparison is as of the last fetch, whatever it finds', () => {
  for (const version of [latest, old]) {
    install(version);
    assert.match(doctor().stdout, /as of your last fetch/);
  }
});

test('reports a hook the template dropped, with the file to delete', () => {
  write(hooks, 'post-checkout', 'old');
  assert.match(doctor().stdout, /post-checkout hook is no longer in.*\n {6}fix: rm '.*\/githooks\/post-checkout'/);
});

test('ignores Finder files beside the hooks', () => {
  write(repo, 'template/.githooks/.DS_Store', 'x');
  assert.equal(doctor().status, 0);
  rmSync(join(repo, 'template/.githooks/.DS_Store'));
});

test('reads home-links as the shell scripts do, and refuses a bad line', () => {
  write(repo, 'home-links', '  # indented comment\n  zsh/zshrc .zshrc\n');
  assert.equal(doctor().status, 0);
  write(repo, 'home-links', 'zsh/zshrc\n');
  assert.match(doctor().stdout, /ERROR couldn't check the links: home-links: expected two paths/);
  write(repo, 'home-links', '# comment\nzsh/zshrc .zshrc\n');
});

test('reports a file where a link belongs', () => {
  rmSync(join(home, '.zshrc'));
  write(home, '.zshrc', 'mine');
  const result = doctor();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /STALE ~\/\.zshrc is not a link.*\n.*install\.sh' --force/);
});

test('reports a changed hook, to be fixed from an adopted repo', () => {
  write(hooks, 'pre-push', 'old');
  assert.match(doctor().stdout, /STALE the installed pre-push hook.*\n.*digikit-adopt' '\/p\/it'\\''s'/);
});

test('skips the hooks when no repo was ever adopted', () => {
  rmSync(hooks, { recursive: true });
  assert.equal(doctor().status, 0);
});

test('reports an old plugin with a command the shell can read', () => {
  install(old);
  const result = doctor();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /1 commit\(s\) behind\n {6}fix: cd '\/p\/it'\\''s' && claude plugin update/);
});

test('never calls an unknown version up to date', () => {
  install('0123456789ab');
  const result = doctor();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /this clone doesn't know/);
});

test('reports plugin output it cannot read, and still checks the rest', () => {
  write(home, 'plugins.json', 'nope');
  rmSync(join(home, '.zshrc'));
  const result = doctor();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /ERROR couldn't check the plugin/);
  assert.match(result.stdout, /STALE ~\/\.zshrc is missing/);
});
