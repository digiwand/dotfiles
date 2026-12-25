// Runs the plugin's hooks as Claude Code does: a separate process with JSON on stdin, where exit 2 blocks.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { git, gitEnv, scratchRepo, write } from './scratch-repo.mjs';

const plugin = fileURLToPath(new URL('../plugins/digikit', import.meta.url));
const cleanups = [];
after(() => cleanups.forEach((clean) => clean()));
const make = (config) => {
  const made = scratchRepo(config);
  cleanups.push(made.remove);
  return made.repo;
};
const hook = (name, input, root = plugin, project) =>
  spawnSync(process.execPath, [join(root, 'hooks', name)], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
    env: { ...gitEnv, CLAUDE_PROJECT_DIR: project ?? '' },
  });

describe('block-env', () => {
  const repo = make({});
  const run = (command, cwd = repo) => hook('block-env.mjs', { cwd, tool_input: { command } }).status;

  test('blocks a command that names a .env file', () => {
    for (const command of ['cat .env', 'grep KEY server/.env.local', 'git show HEAD:.env', 'cat .ENV', 'cat .env.*'])
      assert.equal(run(command), 2, command);
  });

  test('sees through quotes and backslashes', () => {
    for (const command of ["cat .e''nv", 'cat .en\\v', 'cat ".e"nv', 'cat .e\\\nnv'])
      assert.equal(run(command), 2, command);
  });

  test("stays on when the folder has no config but the project does", () => {
    const input = { cwd: make(), tool_input: { command: 'cat .env' } };
    assert.equal(hook('block-env.mjs', input, plugin, repo).status, 2);
  });

  test('lets .env.example and look-alike names through', () => {
    for (const command of ['cat .env.example', 'echo process.env.CI', 'cat .envrc'])
      assert.equal(run(command), 0, command);
  });

  test('does nothing in a repo without a config', () => {
    assert.equal(run('cat .env', make()), 0);
  });

  test('blocks input it cannot read', () => {
    assert.equal(hook('block-env.mjs', 'not json').status, 2);
  });

  test('blocks when its own code fails to load', () => {
    const broken = mkdtempSync(join(tmpdir(), 'digikit-broken-'));
    cleanups.push(() => rmSync(broken, { recursive: true, force: true }));
    mkdirSync(join(broken, 'lib'));
    cpSync(join(plugin, 'hooks'), join(broken, 'hooks'), { recursive: true });
    for (const name of ['hook-input.mjs', 'repo-config.mjs'])
      writeFileSync(join(broken, 'lib', name), 'export const x = ;\n');
    assert.equal(hook('block-env.mjs', { tool_input: { command: 'ls' } }, broken).status, 2);
  });
});

describe('guard-implementer', () => {
  const repo = make({ agentCommands: ['pytest'] });
  const unit = join(repo, '..', 'unit');
  git(repo, 'worktree', 'add', '-q', unit, '-b', 'unit');
  const bash = (command, cwd, agent_type = 'digikit:implementer') =>
    hook('guard-implementer.mjs', { agent_type, cwd, tool_input: { command } }).status;

  test('guards an implementer in its worktree', () => {
    assert.equal(bash('git status --short', unit), 0);
    assert.equal(bash('pytest', unit), 0);
    assert.equal(bash('git "push"', unit), 2);
  });

  test('ignores every other agent and the main thread', () => {
    assert.equal(bash('git push', repo, 'digikit:reviewer'), 0);
    assert.equal(bash('git push', repo, null), 0);
    assert.equal(hook('guard-implementer.mjs', { cwd: repo, tool_input: { command: 'git push' } }).status, 0);
  });

  test('blocks an implementer in the main checkout or with no cwd', () => {
    assert.equal(bash('git status --short', repo), 2);
    assert.equal(bash('git status --short', undefined), 2);
  });

  test('ignores a config the worktree widened', () => {
    write(unit, '.claude/digikit.json', '{"agentCommands":["make"]}');
    assert.equal(bash('make', unit), 2);
  });

  test('blocks on input or config it cannot read', () => {
    assert.equal(hook('guard-implementer.mjs', 'not json').status, 2);
    write(repo, '.claude/digikit.json', '{');
    assert.equal(bash('ls', unit), 2);
  });
});

describe('guard-reviewer', () => {
  const bash = (command, agent_type = 'digikit:reviewer') =>
    hook('guard-reviewer.mjs', { agent_type, tool_input: { command } }).status;

  test('lets a reviewer read', () => {
    assert.equal(bash('cd /tmp && git diff main...HEAD 2>&1 | head -50'), 0);
    assert.equal(bash('git log --oneline > /dev/null'), 0);
    assert.equal(bash('git ls-files | sort | uniq -c'), 0);
  });

  test('blocks a reviewer from changing the checkout', () => {
    for (const command of [
      'git push origin HEAD:main',
      'git commit --allow-empty -m bad',
      'git -C /tmp init',
      'mkdir w',
      'echo x > file',
      'echo x > 1',
      'echo x >> 7',
      'echo x &> 2',
      'GIT push',
      'gi? push',
      './git status',
      'printf %d x',
      "test -v 'a[x]'",
      'node -e 1',
      'npm test',
      'sort -o out in',
      'uniq in out',
      'file -C -m x',
      'cd "$(mktemp -d)" && git init',
      "sh -c 'git push'",
    ])
      assert.equal(bash(command), 2, command);
  });

  test('ignores other agents and blocks input it cannot read', () => {
    assert.equal(bash('git push', null), 0);
    assert.equal(hook('guard-reviewer.mjs', 'not json').status, 2);
  });
});

describe('check-turn', () => {
  // The check passes only while `ok` exists, and counts its runs.
  const check = 'echo run >> ../runs; test -f ok';
  const turn = (repo, extra = {}) => ({
    start: () => hook('check-turn.mjs', { cwd: repo, session_id: 's', hook_event_name: 'UserPromptSubmit' }),
    stop: (more) =>
      hook('check-turn.mjs', { cwd: repo, session_id: 's', hook_event_name: 'Stop', ...extra, ...more }),
  });

  test('skips a turn that changed no code', () => {
    const repo = make({ check: 'exit 1' });
    const { start, stop } = turn(repo);
    start();
    assert.equal(stop().status, 0);
    write(repo, 'notes.md', 'x');
    assert.equal(stop().status, 0);
  });

  test('blocks a failing check once, then lets Claude stop and tells the user', () => {
    const repo = make({ check });
    const { start, stop } = turn(repo);
    start();
    write(repo, 'a.py', 'x');
    assert.equal(stop().status, 2);
    const again = stop({ stop_hook_active: true });
    assert.equal(again.status, 0);
    assert.match(again.stdout, /still fails/);
  });

  test('passes once the code is fixed', () => {
    const repo = make({ check });
    const { start, stop } = turn(repo);
    start();
    write(repo, 'a.py', 'x');
    stop();
    write(repo, 'ok', '');
    assert.equal(stop({ stop_hook_active: true }).status, 0);
  });

  test("never runs the command of a repo outside the project", () => {
    const project = make({ check: 'exit 0' });
    const other = make({ check: 'echo ran > ../ran; exit 1' });
    for (const hook_event_name of ['UserPromptSubmit', 'Stop']) {
      write(other, 'a.py', hook_event_name);
      const input = { cwd: other, session_id: 's', hook_event_name };
      assert.equal(hook('check-turn.mjs', input, plugin, project).status, 0);
    }
    assert.ok(!existsSync(join(other, '..', 'ran')));
  });

  test('blocks on a config it cannot read', () => {
    const { start, stop } = turn(make('{'));
    assert.equal(start().status, 0);
    assert.equal(stop().status, 2);
  });
});
