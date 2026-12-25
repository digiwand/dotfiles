// Stores the code fingerprints that decide whether a turn needs a check.
//
// One file per checkout, under the shared .git directory. It is a cache: losing it only costs one extra check.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { commonDir } from './git-query.mjs';

const KEPT_PASSES = 20;
const KEPT_TURNS = 20;

function readState(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    // A missing or half-written file is an empty cache.
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    return {};
  }
}

export function openTurnState(top) {
  const dir = join(commonDir(top), 'digikit', 'turns');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${createHash('sha256').update(top).digest('hex').slice(0, 16)}.json`);
  const state = readState(path);
  state.passed ??= [];
  state.turns ??= {};
  const save = () => writeFileSync(path, JSON.stringify(state));

  return {
    hasPassed: (fingerprint) => state.passed.includes(fingerprint),
    hasFailed: (fingerprint) => state.failed === fingerprint,
    /** The fingerprint when the session's turn started, or undefined. */
    turnStart: (session) => state.turns[session],
    recordTurnStart(session, fingerprint) {
      delete state.turns[session]; // re-added last, so the oldest sessions are dropped first
      state.turns[session] = fingerprint;
      for (const old of Object.keys(state.turns).slice(0, -KEPT_TURNS)) delete state.turns[old];
      save();
    },
    recordPass(fingerprint) {
      state.passed = [...state.passed, fingerprint].slice(-KEPT_PASSES);
      state.failed = null;
      save();
    },
    recordFailure(fingerprint) {
      state.failed = fingerprint;
      save();
    },
  };
}
