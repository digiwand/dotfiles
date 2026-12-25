// Tests the push check in the protect-main workflow.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const workflow = readFileSync(new URL('../template/.github/workflows/protect-main.yml', import.meta.url), 'utf8');
// The first `run:` block, up to the next step.
// GitHub fills in its expressions before bash sees the script.
const script = workflow
  .split('        run: |\n')[1]
  .split('\n      - name:')[0]
  .replace(/\$\{\{[^}]*\}\}/g, 'x');

test('fails a force push without looking for a pull request', () => {
  // With no PATH, reaching `gh` would fail with a different message.
  const result = spawnSync('/bin/bash', ['-e', '-c', script], { encoding: 'utf8', env: { FORCED: 'true', PATH: '' } });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /Force push to main/);
});
