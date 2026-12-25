#!/usr/bin/env bash
# Removes home symlinks that point into this repo.
# Global Git settings, local Claude settings, aliases and Oh My Zsh stay.
set -euo pipefail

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

while read -r source dest <&3 || [[ -n "$source" ]]; do
  [[ -z "$source" || "$source" == \#* ]] && continue
  unlink_if_ours "$HOME/$dest"
done 3<"$DOTFILES_ROOT/home-links"
# Clean up a legacy ~/.gitconfig symlink from older installer versions.
unlink_if_ours "$HOME/.gitconfig"

echo
echo "uninstall.sh completed"
echo "Global Git settings and local files kept: ~/.gitconfig ~/.claude/settings.json ~/.aliases"
