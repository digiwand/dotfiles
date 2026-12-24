#!/usr/bin/env node
// Fills the missing check commands in a repo's .claude/ai-kit.json.
//
//   node fill-ai-kit-check.mjs <repo>
//
// The check runs outside the sandbox, so every command written here is one of the fixed strings below: nothing is
// copied out of the repo. Only npm repos with a lockfile are recognized.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const TYPECHECK_WITHOUT_SCRIPT = 'npx tsc --noEmit';
// What `npm init` writes; it always fails.
const PLACEHOLDER_TEST = /no test specified/;

/** The config keys to add for an npm repo, given its parsed package.json. */
export function detectNpmCommands({ packageJson, hasTsconfig }) {
  const { scripts = {}, dependencies = {}, devDependencies = {} } = packageJson;
  const needsTsc = !scripts.typecheck && hasTsconfig && Boolean(dependencies.typescript ?? devDependencies.typescript);
  const checks = [
    scripts.lint && 'npm run lint',
    scripts.typecheck && 'npm run typecheck',
    needsTsc && TYPECHECK_WITHOUT_SCRIPT,
    scripts.test && !PLACEHOLDER_TEST.test(scripts.test) && 'npm test',
  ].filter(Boolean);
  return {
    ...(needsTsc && { agentCommands: [TYPECHECK_WITHOUT_SCRIPT] }),
    ...(checks.length && { check: checks.join(' && ') }),
    setup: 'npm ci',
  };
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

function fillConfig(repo) {
  const path = join(repo, '.claude', 'ai-kit.json');
  const config = readJson(path);
  if (config.check) return console.log('OK  .claude/ai-kit.json (already has a check)');
  if (!existsSync(join(repo, 'package.json')) || !existsSync(join(repo, 'package-lock.json'))) return;

  const detected = detectNpmCommands({
    packageJson: readJson(join(repo, 'package.json')),
    hasTsconfig: existsSync(join(repo, 'tsconfig.json')),
  });
  if (!detected.check) return;
  const agentCommands = [...new Set([...(config.agentCommands ?? []), ...(detected.agentCommands ?? [])])];
  const filled = { ...detected, ...config, agentCommands, check: detected.check };
  writeFileSync(path, `${JSON.stringify(filled, null, 2)}\n`);
  console.log(`SET check in .claude/ai-kit.json: ${filled.check}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) fillConfig(process.argv[2]);
