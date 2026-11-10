#!/usr/bin/env zsh
# Shell PATH and machine-local aliases. NVM is loaded via the Oh My Zsh `nvm` plugin.

PATH="$HOME/.local/bin:$HOME/bin:$DOTFILES_HOME/scripts:$PATH"

if [ -f "$DOTFILES_HOME/zsh/aliases.zsh" ]; then
  # shellcheck source=/dev/null
  source "$DOTFILES_HOME/zsh/aliases.zsh"
fi

# Machine-local aliases (untracked)
if [ -f "$HOME/.aliases" ]; then
  # shellcheck source=/dev/null
  source "$HOME/.aliases"
fi
