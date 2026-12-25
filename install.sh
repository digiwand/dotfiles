#!/usr/bin/env bash
# Installs this repo's config into $HOME.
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
    local backup
    backup="${dest}.bak.$(date +%Y%m%d%H%M%S)"
    mv "$dest" "$backup"
    echo "BACKED UP $dest -> $backup"
  fi

  mkdir -p "$(dirname "$dest")"
  ln -s "$src" "$dest"
  echo "LINK $dest -> $src"
}

is_placeholder_identity() {
  local name email
  name="$(git config --global --get user.name 2>/dev/null || true)"
  email="$(git config --global --get user.email 2>/dev/null || true)"
  [[ -z "$name" || -z "$email" \
    || "$name" == "YOUR_GITHUB_USERNAME" \
    || "$email" == *"YOUR_ID"* \
    || "$email" == *"USERNAME@users.noreply"* ]]
}

configure_git() {
  local gitconfig="$HOME/.gitconfig"

  if [[ -L "$gitconfig" ]]; then
    local current
    current="$(readlink "$gitconfig")"
    if [[ "$current" == "$DOTFILES_ROOT/git/gitconfig" ]]; then
      rm "$gitconfig"
      echo "REMOVED $gitconfig (replacing legacy dotfiles symlink)"
    else
      echo "ERROR $gitconfig is a symlink to $current; refusing to modify it." >&2
      return 1
    fi
  fi

  git config --global --replace-all init.defaultBranch main
  git config --global --replace-all pager.branch false
  git config --global --replace-all alias.br branch
  git config --global --replace-all alias.ci commit
  git config --global --replace-all alias.co checkout
  git config --global --replace-all alias.cp cherry-pick
  git config --global --replace-all alias.last "log -1 HEAD"
  git config --global --replace-all alias.ss "stash --include-untracked"
  git config --global --replace-all alias.st status
  git config --global --replace-all alias.unstage "reset HEAD --"
  git config --global --replace-all alias.l "log --color --graph --pretty=format:'%Cred%h%Creset -%C(yellow)%d%Creset %s %Cgreen(%cr) %C(bold blue)<%an>%Creset' --abbrev-commit"
  echo "CONFIGURED shared Git defaults in $gitconfig"
}

link_home_files() {
  local force="$1"
  local source dest extra
  while read -r source dest extra <&3 || [[ -n "$source" ]]; do
    [[ -z "$source" || "$source" == \#* ]] && continue
    # An empty destination would be $HOME itself, which --force would move away.
    if [[ -z "$dest" || -n "$extra" ]]; then
      echo "ERROR home-links: expected two paths, got: $source $dest $extra" >&2
      return 1
    fi
    link_file "$DOTFILES_ROOT/$source" "$HOME/$dest" "$force"
  done 3<"$DOTFILES_ROOT/home-links"
}

FORCE=0
for arg in "$@"; do
  case "$arg" in
    --force|-f) FORCE=1 ;;
    --help|-h)
      echo "Usage: ./install.sh [--force]"
      echo "  Symlinks the files in home-links, merges Claude permission rules and configures Git defaults globally."
      echo "  Set user.name and user.email with git config --global."
      exit 0
      ;;
  esac
done

echo "Installing from $DOTFILES_ROOT"

link_home_files "$FORCE"
configure_git

# Settings stay local; the tracked base rules are added to them, never linked over them.
node "$DOTFILES_ROOT/claude/merge-settings.mjs" \
  "$DOTFILES_ROOT/claude/settings.base.json" "$HOME/.claude/settings.json"

echo
if is_placeholder_identity; then
  echo "WARNING: Git identity is missing or still a placeholder."
  echo "  Set it with: git config --global user.name \"Your Name\""
  echo "              git config --global user.email \"you@example.com\""
else
  echo "Git identity: $(git config --global --get user.name) <$(git config --global --get user.email)>"
fi

echo
echo "install.sh completed"
