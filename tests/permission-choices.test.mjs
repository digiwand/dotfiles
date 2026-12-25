// Tests that the permission choices guide records the choice made by every tracked permission or sandbox setting.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const rows = read('claude/guides/permission-choices.md')
  .split('\n')
  .filter((line) => line.startsWith('| `'))
  .map((line) => {
    const [, ruleCell, choice] = line.split('|').map((cell) => cell.trim());
    return { rules: [...ruleCell.matchAll(/`([^`]+)`/g)].map((match) => match[1]), choice };
  });
// startsWith lets "deny read and edit" record a deny, while "rejected as `allow`" records no allow.
const isRecorded = ([rule, choice]) => rows.some((row) => row.rules.includes(rule) && row.choice.startsWith(choice));
const unwrap = (rule) => rule.replace(/^(?:Bash|Edit|Read)\((.*)\)$/, '$1');

for (const file of ['claude/settings.base.json', 'template/.claude/settings.json', '.claude/settings.json']) {
  test(`the guide records every choice in ${file}`, () => {
    const { permissions, sandbox = {} } = JSON.parse(read(file));
    const { excludedCommands = [], filesystem, ...flags } = sandbox;
    const choices = [
      ...['allow', 'ask', 'deny'].flatMap((kind) => (permissions[kind] ?? []).map((rule) => [unwrap(rule), kind])),
      ...excludedCommands.map((command) => [command, 'outside sandbox']),
      ...(filesystem?.denyWrite ?? []).map((path) => [path, 'write-blocked']),
      ...Object.entries(flags).map(([name, value]) => [`sandbox.${name}`, `\`${value}\``]),
    ];
    assert.ok(choices.length > 0);
    assert.deepEqual(choices.filter((choice) => !isRecorded(choice)), []);
  });
}
