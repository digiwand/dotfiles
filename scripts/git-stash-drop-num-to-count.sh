#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "Usage: $(basename "$0") <stash-number> <count>"
  echo "  Drops stash@{<stash-number>} repeatedly <count> times."
  exit 1
}

if [[ $# -ne 2 ]]; then
  usage
fi

STASH_NUM="$1"
COUNT="$2"

if ! [[ "$STASH_NUM" =~ ^[0-9]+$ && "$COUNT" =~ ^[0-9]+$ ]]; then
  echo "Error: stash-number and count must be non-negative integers."
  usage
fi

if [[ "$COUNT" -eq 0 ]]; then
  echo "Nothing to do (count=0)."
  exit 0
fi

for ((i = 1; i <= COUNT; i++)); do
  git stash drop "stash@{$STASH_NUM}"
done
