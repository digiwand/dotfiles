#!/usr/bin/env bash
set -euo pipefail

DOTFILES_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

link_file() {
  local src="$1"
  local dest="$2"
  local force="${3:-0}"

  if [[ -L "$dest" ]]; then
    local current
    current="$(readlink "$dest")"
    if [[ "$current" == "$src" ]]; then
      echo "OK  $dest -> $src"
      return 0
    fi
    if [[ "$force" != "1" ]]; then
      echo "SKIP $dest (symlink points elsewhere: $current). Re-run with --force to replace."
      return 0
    fi
    rm "$dest"
  elif [[ -e "$dest" ]]; then
    if [[ "$force" != "1" ]]; then
      echo "SKIP $dest (exists). Back it up or re-run with --force to replace with a symlink."
      return 0
    fi
    local backup="${dest}.bak.$(date +%Y%m%d%H%M%S)"
    mv "$dest" "$backup"
    echo "BACKED UP $dest -> $backup"
  fi

  mkdir -p "$(dirname "$dest")"
  ln -s "$src" "$dest"
  echo "LINK $dest -> $src"
}

is_placeholder_identity() {
  local name email
  # --global selects one file and skips [include] unless --includes is set.
  name="$(git config --global --includes user.name 2>/dev/null || true)"
  email="$(git config --global --includes user.email 2>/dev/null || true)"
  [[ -z "$name" || -z "$email" \
    || "$name" == "YOUR_GITHUB_USERNAME" \
    || "$email" == *"YOUR_ID"* \
    || "$email" == *"USERNAME@users.noreply"* ]]
}

FORCE=0
for arg in "$@"; do
  case "$arg" in
    --force|-f) FORCE=1 ;;
    --help|-h)
      echo "Usage: ./install.sh [--force]"
      echo "  Symlinks zsh/git/claude configs into your home directory."
      echo "  Does not write user.name / user.email — edit ~/.gitconfig.local after install."
      exit 0
      ;;
  esac
done

echo "Installing from $DOTFILES_ROOT"

link_file "$DOTFILES_ROOT/zsh/zshrc" "$HOME/.zshrc" "$FORCE"
link_file "$DOTFILES_ROOT/git/gitconfig" "$HOME/.gitconfig" "$FORCE"

mkdir -p "$HOME/.claude"
link_file "$DOTFILES_ROOT/claude/CLAUDE.md" "$HOME/.claude/CLAUDE.md" "$FORCE"

# Settings stay local; only create from example if missing (not a symlink into the repo).
if [[ ! -e "$HOME/.claude/settings.json" ]]; then
  cp "$DOTFILES_ROOT/claude/settings.json.example" "$HOME/.claude/settings.json"
  echo "CREATED $HOME/.claude/settings.json from example (edit locally; not tracked)"
else
  echo "OK  $HOME/.claude/settings.json (left in place)"
fi

if [[ ! -f "$HOME/.gitconfig.local" ]]; then
  cp "$DOTFILES_ROOT/git/gitconfig.local.example" "$HOME/.gitconfig.local"
  echo "CREATED $HOME/.gitconfig.local — edit name/email before committing"
else
  echo "OK  $HOME/.gitconfig.local (left in place)"
fi

echo
if is_placeholder_identity; then
  echo "WARNING: Git identity is missing or still a placeholder."
  echo "  Edit ~/.gitconfig.local, then verify with: git config --global --includes --get-regexp '^user\\.'"
else
  echo "Git identity: $(git config --global --includes user.name) <$(git config --global --includes user.email)>"
fi

echo
echo "install.sh completed"
