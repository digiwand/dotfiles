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

FORCE=0
for arg in "$@"; do
  case "$arg" in
    --force|-f) FORCE=1 ;;
    --help|-h)
      echo "Usage: ./install.sh [--force]"
      echo "  Symlinks zsh/git/claude configs into your home directory."
      echo "  Does not write user.name / user.email — copy git/gitconfig.local.example to ~/.gitconfig.local."
      exit 0
      ;;
  esac
done

echo "Installing from $DOTFILES_ROOT"

link_file "$DOTFILES_ROOT/zsh/zshrc" "$HOME/.zshrc" "$FORCE"
link_file "$DOTFILES_ROOT/git/gitconfig" "$HOME/.gitconfig" "$FORCE"

mkdir -p "$HOME/.claude"
link_file "$DOTFILES_ROOT/claude/CLAUDE.md" "$HOME/.claude/CLAUDE.md" "$FORCE"

if [[ ! -f "$HOME/.claude/settings.json" ]]; then
  if [[ -f "$DOTFILES_ROOT/claude/settings.json.example" ]]; then
    cp "$DOTFILES_ROOT/claude/settings.json.example" "$HOME/.claude/settings.json"
    echo "CREATED $HOME/.claude/settings.json from example (edit locally; not tracked)"
  fi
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
echo "install.sh completed"
echo "Next: edit ~/.gitconfig.local with your Git identity (not committed to this repo)."
