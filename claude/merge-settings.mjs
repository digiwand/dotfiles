#!/usr/bin/env node
// Merges tracked base settings into a Claude settings file.
//
//   node claude/merge-settings.mjs <base.json> <settings.json>
//
// Additive only: permission lists are unioned and a missing key is copied, so nothing local is removed or
// overridden. The old file is backed up before any change. A file that isn't a JSON object is left untouched.
import { randomUUID } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function mergeValue(current, base, key) {
  if (current === undefined) return structuredClone(base);
  if (Array.isArray(base)) {
    if (!Array.isArray(current)) throw new Error(`${key} should be a list`);
    return [...current, ...base.filter((item) => !current.some((own) => isDeepStrictEqual(own, item)))];
  }
  if (isObject(base)) {
    if (!isObject(current)) throw new Error(`${key} should be an object`);
    const merged = { ...current };
    for (const [name, value] of Object.entries(base)) merged[name] = mergeValue(current[name], value, `${key}.${name}`);
    return merged;
  }
  return current;
}

export const mergeSettings = (current, base) => mergeValue(current, base, 'settings');

function readSettings(path) {
  const settings = JSON.parse(readFileSync(path, 'utf8'));
  if (!isObject(settings)) throw new Error(`${path} is not a JSON object`);
  return settings;
}

function writeMerged(basePath, targetPath) {
  const exists = existsSync(targetPath);
  // Write through a symlink, so a settings file kept elsewhere stays linked.
  const target = exists ? realpathSync(targetPath) : targetPath;
  const current = exists ? readSettings(target) : {};
  const merged = mergeSettings(current, readSettings(basePath));
  if (exists && isDeepStrictEqual(current, merged)) return console.log(`OK  ${targetPath} (already has the base rules)`);

  if (exists) {
    const backup = `${target}.bak.${new Date().toISOString().replace(/\D/g, '')}`;
    copyFileSync(target, backup, constants.COPYFILE_EXCL);
    console.log(`BACKED UP ${targetPath} -> ${backup}`);
  }
  mkdirSync(dirname(target), { recursive: true });
  // A new file under a name nobody can guess, so a link planted beside the target is never written through.
  const staged = `${target}.${randomUUID()}.tmp`;
  const mode = exists ? statSync(target).mode : 0o600;
  writeFileSync(staged, `${JSON.stringify(merged, null, 2)}\n`, { flag: 'wx', mode });
  renameSync(staged, target);
  console.log(`MERGED ${basePath} into ${targetPath}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [basePath, targetPath] = process.argv.slice(2);
  if (!basePath || !targetPath) throw new Error('usage: merge-settings.mjs <base.json> <settings.json>');
  writeMerged(basePath, targetPath);
}
