#!/usr/bin/env node
// Gives an adopted npm repo its missing check commands.
//
//   node fill-digikit-check.mjs <repo>
//
// The check runs outside the sandbox, so every command written here is one of the fixed strings below: nothing is
// copied out of the repo. Only npm repos with a lockfile are recognized. A TypeScript repo without a `typecheck` script
// gets one, so Claude can run it without the prompt that `npx` asks for.
import { existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const TYPECHECK_SCRIPT = 'tsc --noEmit';
// What `npm init` writes; it always fails.
const PLACEHOLDER_TEST = /no test specified/;

/** The config keys and package.json scripts to add for an npm repo, given its parsed package.json. */
export function detectNpmCommands({ packageJson, hasTsconfig }) {
  const { scripts = {}, dependencies = {}, devDependencies = {} } = packageJson;
  const needsScript = !scripts.typecheck && hasTsconfig && Boolean(dependencies.typescript ?? devDependencies.typescript);
  const checks = [
    scripts.lint && 'npm run lint',
    (scripts.typecheck || needsScript) && 'npm run typecheck',
    scripts.test && !PLACEHOLDER_TEST.test(scripts.test) && 'npm test',
  ].filter(Boolean);
  return {
    config: { ...(checks.length && { check: checks.join(' && ') }), setup: 'npm ci' },
    scripts: needsScript ? { typecheck: TYPECHECK_SCRIPT } : {},
  };
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
// Keeps the file's own indentation, so an edit shows up as only the lines that changed.
const writeJson = (path, value) => {
  const indent = existsSync(path) ? (readFileSync(path, 'utf8').match(/^[ \t]+/m)?.[0] ?? 2) : 2;
  writeFileSync(path, `${JSON.stringify(value, null, indent)}\n`);
};

function fillConfig(repo) {
  const path = join(repo, '.claude', 'digikit.json');
  const config = readJson(path);
  if (config.check) return console.log('OK  .claude/digikit.json (already has a check)');
  const packagePath = join(repo, 'package.json');
  if (!existsSync(packagePath) || !existsSync(join(repo, 'package-lock.json'))) return;
  // A linked package.json could point outside the repo.
  if (lstatSync(packagePath).isSymbolicLink()) return console.log('WARNING: package.json is a link; set the check yourself');

  const packageJson = readJson(packagePath);
  const detected = detectNpmCommands({ packageJson, hasTsconfig: existsSync(join(repo, 'tsconfig.json')) });
  if (!detected.config.check) return;
  if (detected.scripts.typecheck) {
    writeJson(packagePath, { ...packageJson, scripts: { ...packageJson.scripts, ...detected.scripts } });
    console.log(`ADDED the typecheck script to package.json: ${detected.scripts.typecheck}`);
  }
  const filled = { agentCommands: [], ...config, ...detected.config };
  // A setup the repo already chose stays.
  if (config.setup) filled.setup = config.setup;
  writeJson(path, filled);
  console.log(`SET check in .claude/digikit.json: ${filled.check}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) fillConfig(process.argv[2]);
