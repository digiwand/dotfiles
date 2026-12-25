// Tests that every shell file parses and passes ShellCheck.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// `sh` and bash scripts: ShellCheck reads both.
const BASH = [
  '.githooks/pre-push',
  'install.sh',
  'scripts/digikit-adopt',
  'scripts/each-home-link.sh',
  'scripts/git-stash-drop-at',
  'template/.githooks/commit-msg',
  'template/.githooks/post-merge',
  'template/.githooks/pre-push',
  'template/.githooks/reference-transaction',
  'uninstall.sh',
];
const ZSH = ['zsh/aliases.zsh', 'zsh/env.zsh', 'zsh/themes/sea.zsh-theme', 'zsh/zshrc'];

const run = (command, args) => spawnSync(command, args, { cwd: root, encoding: 'utf8' });
const passes = (command, args) => {
  const { status, stdout, stderr, error } = run(command, args);
  assert.equal(status, 0, error?.message ?? `${stdout}${stderr}`);
};

test('lists every tracked shell script', () => {
  const tracked = run('git', ['grep', '-lE', '^#!.*[/ ](ba|z)?sh$']).stdout.trim().split('\n');
  assert.deepEqual(
    tracked.filter((file) => ![...BASH, ...ZSH].includes(file)),
    [],
  );
});

for (const file of BASH) test(`bash reads ${file}`, () => passes('bash', ['-n', file]));
for (const file of ZSH) test(`zsh reads ${file}`, () => passes('zsh', ['-n', file]));

// Optional on a developer's machine; CI installs it, so it never skips there.
const missing = !process.env.CI && run('shellcheck', ['--version']).status !== 0;
test('passes ShellCheck', { skip: missing && 'shellcheck is not installed' }, () => passes('shellcheck', BASH));
