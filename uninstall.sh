#!/usr/bin/env bash
set -euo pipefail

# Removes home symlinks that point into this repo. Does not delete local files
# (~/.gitconfig.local, ~/.claude/settings.json, ~/.aliases) or Oh My Zsh.

DOTFILES_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

unlink_if_ours() {
  local dest="$1"
  if [[ ! -L "$dest" ]]; then
    echo "OK  $dest (not a symlink; left in place)"
    return 0
  fi
  local current
  current="$(readlink "$dest")"
  case "$current" in
    "$DOTFILES_ROOT"/*)
      rm "$dest"
      echo "REMOVED $dest (was -> $current)"
      ;;
    *)
      echo "OK  $dest (points elsewhere: $current; left in place)"
      ;;
  esac
}

echo "Uninstalling symlinks for $DOTFILES_ROOT"

unlink_if_ours "$HOME/.zshrc"
unlink_if_ours "$HOME/.gitconfig"
unlink_if_ours "$HOME/.claude/CLAUDE.md"

echo
echo "uninstall.sh completed"
echo "Local files kept: ~/.gitconfig.local ~/.claude/settings.json ~/.aliases"
