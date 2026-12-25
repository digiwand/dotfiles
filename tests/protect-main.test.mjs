// Tests the push check in the protect-main workflow.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const workflow = readFileSync(new URL('../template/.github/workflows/protect-main.yml', import.meta.url), 'utf8');
// The first `run:` block, up to the next step.
// GitHub fills in its expressions before bash sees the script.
const script = workflow
  .split('        run: |\n')[1]
  .split('\n      - name:')[0]
  .replace(/\$\{\{[^}]*\}\}/g, 'x');

/** Runs the script with `gh` answering one pull request, filtered by the real jq. */
function runWithPull(pull, sha) {
  const dir = mkdtempSync(join(tmpdir(), 'protect-main-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'gh'), `#!/bin/sh\necho '${JSON.stringify([pull])}' | jq -r "$4"\n`, { mode: 0o755 });
  writeFileSync(join(dir, 'sleep'), '#!/bin/sh\n', { mode: 0o755 });
  const env = { GITHUB_OUTPUT: join(dir, 'out'), PATH: `${dir}:${process.env.PATH}`, SHA: sha };
  spawnSync('/bin/bash', ['-e', '-c', script], { env });
  return readFileSync(env.GITHUB_OUTPUT, 'utf8').trim();
}

const pull = { number: 1, merged_at: 'now', base: { ref: 'main' }, head: { sha: 'head' }, merge_commit_sha: 'merge' };

test('accepts the commit a merged pull request produced', () => {
  assert.equal(runWithPull(pull, 'merge'), 'direct=false');
});

test("counts a pull request's own head pushed to main as a direct push", () => {
  assert.equal(runWithPull(pull, 'head'), 'direct=true');
});

test("counts another commit from a merged pull request's branch as a direct push", () => {
  assert.equal(runWithPull(pull, 'earlier'), 'direct=true');
});

test('fails a force push without looking for a pull request', () => {
  // With no PATH, reaching `gh` would fail with a different message.
  const result = spawnSync('/bin/bash', ['-e', '-c', script], { encoding: 'utf8', env: { FORCED: 'true', PATH: '' } });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /Force push to main/);
});
