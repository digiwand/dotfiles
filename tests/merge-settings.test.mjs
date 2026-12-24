// Tests claude/merge-settings.mjs through its command line.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../claude/merge-settings.mjs', import.meta.url));
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'merge-settings-'));
  writeFileSync(
    join(dir, 'base.json'),
    JSON.stringify({ attribution: { commit: '' }, permissions: { deny: ['a', 'b'] } }),
  );
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const target = () => join(dir, 'settings.json');
const merge = () => spawnSync(process.execPath, [script, join(dir, 'base.json'), target()], { encoding: 'utf8' });
const read = () => JSON.parse(readFileSync(target(), 'utf8'));
const backups = () => readdirSync(dir).filter((name) => name.includes('.bak.'));

test('creates a missing settings file', () => {
  assert.equal(merge().status, 0);
  assert.deepEqual(read(), { attribution: { commit: '' }, permissions: { deny: ['a', 'b'] } });
  assert.equal(backups().length, 0);
});

test('adds rules without removing or overriding local ones', () => {
  const local = { attribution: { commit: 'mine' }, model: 'x', permissions: { allow: ['z'], deny: ['b', 'c'] } };
  writeFileSync(target(), JSON.stringify(local));
  assert.equal(merge().status, 0);
  assert.deepEqual(read(), {
    attribution: { commit: 'mine' },
    model: 'x',
    permissions: { allow: ['z'], deny: ['b', 'c', 'a'] },
  });
  assert.equal(backups().length, 1);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, backups()[0]), 'utf8')), local);
});

test('changes nothing the second time', () => {
  writeFileSync(target(), '{}');
  merge();
  const first = readFileSync(target(), 'utf8');
  assert.equal(merge().status, 0);
  assert.equal(readFileSync(target(), 'utf8'), first);
  assert.equal(backups().length, 1);
});

for (const [name, text] of [
  ['invalid JSON', '{ nope'],
  ['a list', '[]'],
  ['a deny rule that is not a list', '{"permissions":{"deny":"a"}}'],
]) {
  test(`leaves ${name} untouched and fails`, () => {
    writeFileSync(target(), text);
    assert.notEqual(merge().status, 0);
    assert.equal(readFileSync(target(), 'utf8'), text);
    assert.equal(backups().length, 0);
  });
}
