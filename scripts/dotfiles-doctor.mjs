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
import { git } from '../plugins/digikit/lib/git-query.mjs';
import { findStaleInstalls } from './find-stale-installs.mjs';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function readLinks() {
  return readFileSync(join(repoRoot, 'home-links'), 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '' && !line.startsWith('#'))
    .map((line) => {
      const [source, dest, ...extra] = line.trim().split(/\s+/);
      if (!dest || extra.length) throw new Error(`home-links: expected two paths, got: ${line}`);
      const path = join(homedir(), dest);
      const stat = lstatSync(path, { throwIfNoEntry: false });
      const target = stat?.isSymbolicLink() ? readlinkSync(path) : null;
      return { source, dest, target, exists: Boolean(stat) };
    });
}

const readFolder = (dir) =>
  Object.fromEntries(readdirSync(dir).map((name) => [name, readFileSync(join(dir, name), 'utf8')]));

function readHooks() {
  const installed = join(homedir(), '.local/share/digikit/githooks');
  return {
    installed: existsSync(installed) ? readFolder(installed) : null,
    template: readFolder(join(repoRoot, 'template', '.githooks')),
  };
}

/** How many plugin commits on origin/main the installed version lacks, or null when git can't tell. */
function countCommitsBehind(version) {
  if (!/^[0-9a-f]{7,40}$/.test(version)) return null;
  const count = git(['rev-list', '--count', `${version}..origin/main`, '--', 'plugins/digikit'], repoRoot);
  return count === null ? null : Number(count);
}

function readPlugins() {
  const listed = JSON.parse(
    execFileSync('claude', ['plugin', 'list', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
  );
  if (!Array.isArray(listed)) throw new Error('claude plugin list --json did not print a list');
  return listed
    .filter((plugin) => plugin?.id === 'digikit@digiwand-dotfiles')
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

const stale = findStaleInstalls({
  repoRoot,
  links: attempt('the links', readLinks, []),
  hooks: attempt('the git hooks', readHooks, { installed: null, template: {} }),
  plugins: attempt('the plugin', readPlugins, []),
});
for (const { problem, fix } of stale) console.log(`STALE ${problem}\n      fix: ${fix}`);
for (const error of errors) console.log(`ERROR ${error}`);
if (!stale.length && !errors.length) console.log('OK nothing is stale (plugin versions as of your last fetch)');
process.exitCode = stale.length || errors.length ? 1 : 0;
