// Tests that every permission or sandbox rule in the tracked settings is listed in the permission choices guide.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const listed = new Set([...read('claude/guides/permission-choices.md').matchAll(/`([^`\n]+)`/g)].map((match) => match[1]));
const unwrap = (rule) => rule.replace(/^(?:Bash|Edit|Read)\((.*)\)$/, '$1');

for (const file of ['claude/settings.base.json', 'template/.claude/settings.json', '.claude/settings.json']) {
  test(`the guide lists every rule in ${file}`, () => {
    const { permissions, sandbox } = JSON.parse(read(file));
    const rules = [
      ...Object.values({ allow: permissions.allow, ask: permissions.ask, deny: permissions.deny }).flatMap(
        (list) => list ?? [],
      ),
      ...(sandbox?.excludedCommands ?? []),
      ...(sandbox?.filesystem?.denyWrite ?? []),
    ];
    assert.ok(rules.length > 0);
    assert.deepEqual(rules.map(unwrap).filter((rule) => !listed.has(rule)), []);
  });
}
