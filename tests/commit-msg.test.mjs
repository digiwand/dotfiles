// Tests template/.githooks/commit-msg.mjs.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MAX_SUBJECT, subjectProblems } from '../template/.githooks/commit-msg.mjs';

describe('subjectProblems', () => {
  const ok = [
    'fix(web): unlock cue sounds on the first tap',
    'feat: add a tool',
    'feat(home)!: drop the old layout',
    'security(web): tighten the CSP',
    'Merge pull request #69 from digiwand/fix/web-open-expand',
    'Merge batch: README unlock wording',
    'Revert "fix(web): unlock cue sounds"',
    'fixup! fix(web): unlock cue sounds',
    '# Please enter the commit message\nfix(life): keep the turn order\n\nBody.',
  ];
  for (const message of ok) {
    test(`accepts ${JSON.stringify(message.split('\n').find((l) => !l.startsWith('#')))}`, () => {
      assert.deepEqual(subjectProblems(message), []);
    });
  }

  test('rejects a subject without a type', () => {
    assert.equal(subjectProblems('unlock cue sounds').length, 1);
  });

  test('rejects an unknown type', () => {
    assert.equal(subjectProblems('feature(web): unlock cue sounds').length, 1);
  });

  test('rejects a subject over the limit', () => {
    const subject = `test(web): ${'x'.repeat(MAX_SUBJECT)}`;
    assert.match(subjectProblems(subject).join(), /Shorten/);
  });

  test('accepts a subject exactly at the limit', () => {
    const prefix = 'fix(web): ';
    assert.deepEqual(subjectProblems(prefix + 'x'.repeat(MAX_SUBJECT - prefix.length)), []);
  });

  test('rejects a trailing period', () => {
    assert.match(subjectProblems('fix(web): unlock cue sounds.').join(), /period/);
  });

  test('reads a CRLF message without its carriage return', () => {
    assert.match(subjectProblems('feat: ok.\r\n').join(), /period/);
    assert.deepEqual(subjectProblems('feat: ok\r\n\r\nBody.\r\n'), []);
  });

  test('rejects an empty message', () => {
    assert.equal(subjectProblems('# only comments\n\n').length, 1);
  });
});
