// Tests plugins/ai-kit/lib/repo-config.mjs.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { readRepoConfig } from '../plugins/ai-kit/lib/repo-config.mjs';
import { git, scratchRepo, write } from './scratch-repo.mjs';

const repos = [];
const make = (config) => {
  repos.push(scratchRepo(config));
  return repos.at(-1);
};
after(() => repos.forEach((r) => r.remove()));

test('is null without a config file', () => {
  assert.equal(readRepoConfig(make().repo), null);
});

test('fills in the fields a config leaves out', () => {
  assert.deepEqual(readRepoConfig(make({ check: 'x' }).repo), { agentCommands: [], check: 'x', setup: null });
});

test("reads the main checkout's file from a worktree that changed its own", () => {
  const { repo, dir } = make({ check: 'trusted' });
  const unit = join(dir, 'unit');
  git(repo, 'worktree', 'add', '-q', unit, '-b', 'unit');
  write(unit, '.claude/ai-kit.json', '{"check":"widened","agentCommands":["sh"]}');
  assert.equal(readRepoConfig(unit).check, 'trusted');
});

for (const bad of ['{', '[]', '{"chek":"x"}', '{"check":""}', '{"agentCommands":"pytest"}', '{"agentCommands":[1]}']) {
  test(`refuses ${bad}`, () => assert.throws(() => readRepoConfig(make(bad).repo)));
}
