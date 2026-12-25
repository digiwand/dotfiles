// Tests plugins/digikit/lib/repo-config.mjs.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { readRepoConfig, repoConfigPath } from '../plugins/digikit/lib/repo-config.mjs';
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

test('counts a config from before the rename, and refuses to read it', () => {
  const { repo } = make();
  write(repo, '.claude/ai-kit.json', '{"check":"x"}');
  assert.match(repoConfigPath(repo), /ai-kit\.json$/);
  assert.throws(() => readRepoConfig(repo), /run digikit-adopt/);
});

test('never takes the new name over a config from before the rename', () => {
  const { repo } = make();
  write(repo, '.claude/ai-kit.json', '{"check":"x"}');
  write(repo, '.claude/digikit.json', '{"check":"planted"}');
  assert.throws(() => readRepoConfig(repo), /run digikit-adopt/);
});

test('fills in the fields a config leaves out', () => {
  assert.deepEqual(readRepoConfig(make({ check: 'x' }).repo), { agentCommands: [], check: 'x', setup: null });
});

test("reads the main checkout's file from a worktree that changed its own", () => {
  const { repo, dir } = make({ check: 'trusted' });
  const unit = join(dir, 'unit');
  git(repo, 'worktree', 'add', '-q', unit, '-b', 'unit');
  write(unit, '.claude/digikit.json', '{"check":"widened","agentCommands":["sh"]}');
  assert.equal(readRepoConfig(unit).check, 'trusted');
});

test('finds the config of a submodule or a separate git dir', () => {
  const { dir } = make();
  const separate = join(dir, 'separate');
  git(dir, 'init', '-q', `--separate-git-dir=${join(dir, 'elsewhere.git')}`, separate);
  write(separate, '.claude/digikit.json', '{"check":"x"}');
  assert.equal(readRepoConfig(separate).check, 'x');

  const { repo } = make();
  git(repo, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', make({ check: 'sub' }).repo, 'sub');
  assert.equal(readRepoConfig(join(repo, 'sub')).check, 'sub');
});

for (const bad of ['{', '[]', '{"chek":"x"}', '{"check":""}', '{"agentCommands":"pytest"}', '{"agentCommands":[1]}']) {
  test(`refuses ${bad}`, () => assert.throws(() => readRepoConfig(make(bad).repo)));
}
