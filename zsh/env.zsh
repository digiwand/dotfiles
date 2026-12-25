#!/usr/bin/env zsh
# Prepares the interactive shell's environment.
# NVM is loaded by the Oh My Zsh `nvm` plugin, not here.

PATH="$HOME/.local/bin:$HOME/bin:$DOTFILES_HOME/scripts:$PATH"

# Homebrew postgresql@18 is keg-only, so its tools are not on PATH by default
if [ -d /opt/homebrew/opt/postgresql@18/bin ]; then
  PATH="/opt/homebrew/opt/postgresql@18/bin:$PATH"
fi

if [ -f "$DOTFILES_HOME/zsh/aliases.zsh" ]; then
  # shellcheck source=/dev/null
  source "$DOTFILES_HOME/zsh/aliases.zsh"
fi

# Machine-local aliases (untracked)
if [ -f "$HOME/.aliases" ]; then
  # shellcheck source=/dev/null
  source "$HOME/.aliases"
fi
