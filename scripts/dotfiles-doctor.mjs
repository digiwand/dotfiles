#!/usr/bin/env node
// Reports stale installs on this machine.
//
//   dotfiles-doctor.mjs
//
// Read-only: it prints the commands that fix things and never runs them. Exits 1 when something is stale or couldn't be
// checked. Plugin versions are compared with origin/main as of the last fetch.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// Imports only from scripts/, which sandboxed commands can't write: this runs outside the sandbox.
import { findStaleInstalls, PLUGIN } from './find-stale-installs.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function readLinks() {
  return readFileSync(join(repoRoot, 'home-links'), 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => {
      const [source, dest, ...extra] = line.split(/\s+/);
      if (!dest || extra.length) throw new Error(`home-links: expected two paths, got: ${line}`);
      const path = join(homedir(), dest);
      const stat = lstatSync(path, { throwIfNoEntry: false });
      const target = stat?.isSymbolicLink() ? readlinkSync(path) : null;
      return { source, dest, target, exists: Boolean(stat) };
    });
}

/** Each file's content by name. Dotfiles such as .DS_Store aren't hooks, and digikit-adopt doesn't copy them. */
const readFolder = (dir) =>
  Object.fromEntries(
    readdirSync(dir)
      .filter((name) => !name.startsWith('.'))
      .map((name) => [name, readFileSync(join(dir, name), 'utf8')]),
  );

function readHooks() {
  const installed = join(homedir(), '.local/share/digikit/githooks');
  return {
    dir: installed,
    installed: existsSync(installed) ? readFolder(installed) : null,
    template: readFolder(join(repoRoot, 'template', '.githooks')),
  };
}

/** How many plugin commits on origin/main the installed version lacks, or null when git can't tell. */
function countCommitsBehind(version) {
  if (!/^[0-9a-f]{7,40}$/.test(version)) return null;
  const args = ['rev-list', '--count', `${version}..origin/main`, '--', 'plugins/digikit'];
  try {
    return Number(execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    return null; // reported as a version this clone doesn't know
  }
}

function readPlugins() {
  const listed = JSON.parse(
    execFileSync('claude', ['plugin', 'list', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
  );
  if (!Array.isArray(listed)) throw new Error('claude plugin list --json did not print a list');
  return listed
    .filter((plugin) => plugin?.id === PLUGIN)
    .map(({ projectPath, version }) => {
      if (typeof projectPath !== 'string' || typeof version !== 'string')
        throw new Error('claude plugin list --json: a digikit entry has no projectPath or version');
      return { projectPath, version, commitsBehind: countCommitsBehind(version) };
    });
}

const errors = [];
/** A check that can't run is reported, so it never reads as up to date. */
const attempt = (what, read, fallback) => {
  try {
    return read();
  } catch (error) {
    errors.push(`couldn't check ${what}: ${error.message}`);
    return fallback;
  }
};

const links = attempt('the links', readLinks, []);
const hooks = attempt('the git hooks', readHooks, { installed: null, template: {} });
const plugins = attempt('the plugin', readPlugins, []);
const stale = findStaleInstalls({ repoRoot, links, hooks, plugins });
for (const { problem, fix } of stale) console.log(`STALE ${problem}\n      fix: ${fix}`);
for (const error of errors) console.log(`ERROR ${error}`);
if (!stale.length && !errors.length) console.log('OK nothing is stale');
if (plugins.length) console.log('Plugin versions are compared with origin/main as of your last fetch.');
process.exitCode = stale.length || errors.length ? 1 : 0;
