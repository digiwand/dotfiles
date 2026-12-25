// Tests template/.githooks/ref-guard.mjs and its hook. The hook test runs real git in a throwaway repo whose
// hooksPath points at copies of the template's files.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { mainRefs } from '../template/.githooks/ref-guard.mjs';
import { git, scratchRepo } from './scratch-repo.mjs';

const ZERO = '0'.repeat(40);
const ONE = '1'.repeat(40);

describe('mainRefs', () => {
  test('finds main in any case and ignores other refs', () => {
    const input = [
      `${ZERO} ${ONE} HEAD`,
      `${ZERO} ${ONE} refs/heads/main`,
      `${ZERO} ${ONE} refs/heads/MAIN`,
      `${ZERO} ${ONE} refs/heads/mainline`,
      `${ZERO} ${ONE} refs/remotes/origin/main`,
      '',
    ].join('\n');
    assert.deepEqual(mainRefs(input), ['refs/heads/main', 'refs/heads/MAIN']);
  });
});

describe('reference-transaction hook', () => {
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
  // The first commit is made before the hooks are on.
  const { repo: main, dir, remove } = scratchRepo();
  after(remove);

  // Only this hook and its script, so the fixture commits don't depend on the other hooks.
  const hooks = join(dir, 'hooks');
  mkdirSync(hooks);
  for (const name of ['reference-transaction', 'ref-guard.mjs'])
    cpSync(join(repoRoot, 'template', '.githooks', name), join(hooks, name));

  const unit = join(dir, 'unit');
  git(main, 'config', 'core.hooksPath', hooks);
  git(main, 'switch', '-q', '-c', 'feature');
  git(main, 'worktree', 'add', '-q', unit, '-b', 'unit');

  test('lets a worktree commit on its own branch', () => {
    assert.equal(git(unit, 'commit', '-q', '--allow-empty', '-m', 'feat(harness): unit work').status, 0);
  });

  test('refuses every way a worktree tries to move main', () => {
    for (const args of [
      ['update-ref', 'refs/heads/main', 'HEAD'],
      ['update-ref', 'refs/heads/MAIN', 'HEAD'],
      ['branch', '-f', 'main', 'HEAD'],
    ]) {
      const result = git(unit, ...args);
      assert.notEqual(result.status, 0, args.join(' '));
    }
    // Landing on main isn't a ref update, but committing there is.
    assert.equal(git(unit, 'switch', '-q', 'main').status, 0);
    const commit = git(unit, 'commit', '-q', '--allow-empty', '-m', 'feat(harness): sneak onto main');
    assert.notEqual(commit.status, 0);
    assert.match(commit.stderr, /may not update refs\/heads\/main/);
    git(unit, 'switch', '-q', 'unit');
  });

  test('leaves the main checkout free to update main', () => {
    assert.equal(git(main, 'update-ref', 'refs/heads/main', 'HEAD').status, 0);
  });
});
