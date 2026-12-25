// Tests install.sh and uninstall.sh against a scratch HOME.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, lstatSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gitEnv, write } from './scratch-repo.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const LINKS = [
  ['claude/CLAUDE.md', '.claude/CLAUDE.md'],
  ['zsh/zshrc', '.zshrc'],
];

const homes = [];
after(() => homes.forEach((home) => rmSync(home, { recursive: true, force: true })));
const makeHome = () => {
  homes.push(realpathSync(mkdtempSync(join(tmpdir(), 'install-'))));
  return homes.at(-1);
};
/** Runs a script with `home` as HOME, so `git config --global` writes there too. */
const spawn = (script, home, args) => {
  const env = { ...gitEnv, HOME: home };
  delete env.GIT_CONFIG_GLOBAL;
  delete env.XDG_CONFIG_HOME;
  return spawnSync(script, args, { encoding: 'utf8', env });
};
const run = (script, home, ...args) => {
  const result = spawn(join(root, script), home, args);
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  return result.stdout;
};
const isLink = (path) => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;

test('links the files and merges the settings, then changes nothing', () => {
  const home = makeHome();
  run('install.sh', home);
  for (const [source, dest] of LINKS) assert.equal(readlinkSync(join(home, dest)), join(root, source), dest);
  const settings = readFileSync(join(home, '.claude/settings.json'), 'utf8');
  assert.ok(JSON.parse(settings).permissions.deny.length > 0);

  const again = run('install.sh', home);
  assert.doesNotMatch(again, /^(LINK|BACKED UP|MERGED)/m);
  assert.equal(readFileSync(join(home, '.claude/settings.json'), 'utf8'), settings);
});

test('leaves an existing file alone without --force', () => {
  const home = makeHome();
  write(home, '.zshrc', 'mine');
  assert.match(run('install.sh', home), /^SKIP .*\.zshrc \(exists\)/m);
  assert.equal(readFileSync(join(home, '.zshrc'), 'utf8'), 'mine');
});

test('backs up an existing file with --force', () => {
  const home = makeHome();
  write(home, '.zshrc', 'mine');
  run('install.sh', home, '--force');
  assert.equal(readlinkSync(join(home, '.zshrc')), join(root, 'zsh/zshrc'));
  const [backup] = readdirSync(home).filter((name) => name.startsWith('.zshrc.bak.'));
  assert.equal(readFileSync(join(home, backup), 'utf8'), 'mine');
});

test('refuses a home-links line without a home path, before --force can move HOME', () => {
  const copy = makeHome();
  for (const path of ['install.sh', 'uninstall.sh', 'scripts/each-home-link.sh'])
    cpSync(join(root, path), join(copy, path), { recursive: true });
  write(copy, 'home-links', 'zsh/zshrc\n');
  for (const script of ['install.sh', 'uninstall.sh']) {
    const home = makeHome();
    write(home, 'kept', 'mine');
    const result = spawn(join(copy, script), home, ['--force']);
    assert.notEqual(result.status, 0, script);
    assert.match(result.stderr, /expected two paths/, script);
    assert.deepEqual(readdirSync(home), ['kept'], script);
  }
});

test('uninstalls only the links into this repo', () => {
  const home = makeHome();
  run('install.sh', home);
  rmSync(join(home, '.zshrc'));
  write(home, 'other-zshrc', 'theirs');
  symlinkSync(join(home, 'other-zshrc'), join(home, '.zshrc'));
  run('uninstall.sh', home);
  assert.equal(readlinkSync(join(home, '.zshrc')), join(home, 'other-zshrc'));
  assert.equal(isLink(join(home, '.claude/CLAUDE.md')), false);
});
