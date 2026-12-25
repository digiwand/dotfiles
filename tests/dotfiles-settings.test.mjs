// Tests that this repo's Claude settings keep sandboxed commands off the files that run from the checkout.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { sandbox } = JSON.parse(read('.claude/settings.json'));
const isProtected = (file) =>
  sandbox.filesystem.denyWrite.some((entry) => `./${file}` === entry || `./${file}`.startsWith(`${entry}/`));

test('keeps every rule the template gives an adopted repo', () => {
  const lists = (settings) => ({
    allow: settings.permissions.allow ?? [],
    ask: settings.permissions.ask,
    deny: settings.permissions.deny,
    denyWrite: settings.sandbox.filesystem.denyWrite,
    excludedCommands: settings.sandbox.excludedCommands,
  });
  const own = lists(JSON.parse(read('.claude/settings.json')));
  for (const [name, rules] of Object.entries(lists(JSON.parse(read('template/.claude/settings.json')))))
    assert.deepEqual(
      rules.filter((rule) => !own[name].includes(rule)),
      [],
      name,
    );
});

test('protects every file install.sh links or runs', () => {
  const linked = read('home-links')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split(/\s+/)[0]);
  assert.ok(linked.length > 0);
  const named = [...read('install.sh').matchAll(/\$DOTFILES_ROOT\/([\w./-]+)/g)].map((match) => match[1]);
  const used = [...named, ...linked];
  // git/gitconfig is only compared against, to remove a link an earlier version made.
  for (const file of used.filter((path) => path !== 'git/gitconfig')) assert.ok(isProtected(file), file);
});

test('protects what the shell or the person runs from the checkout', () => {
  for (const file of ['install.sh', 'scripts/dotfiles-doctor.mjs', 'scripts/digikit-adopt', 'template/.githooks/pre-push', 'uninstall.sh', 'zsh/zshrc'])
    assert.ok(isProtected(file), file);
});

test('keeps everything the doctor imports inside scripts/', () => {
  for (const file of ['scripts/dotfiles-doctor.mjs', 'scripts/find-stale-installs.mjs'])
    for (const [, path] of read(file).matchAll(/from '(\.[^']*)'/g)) assert.match(path, /^\.\/[^/]+$/, `${file}: ${path}`);
});
