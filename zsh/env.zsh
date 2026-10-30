#!/usr/bin/env zsh
PATH="$HOME/bin:$DOTFILES_HOME/scripts:$PATH"

# Repo aliases
if [ -f "$DOTFILES_HOME/zsh/aliases.zsh" ]; then
  # shellcheck source=/dev/null
  source "$DOTFILES_HOME/zsh/aliases.zsh"
  echo "Aliases added from $DOTFILES_HOME/zsh/aliases.zsh"
fi

# Machine-local aliases (untracked)
if [ -f "$HOME/.aliases" ]; then
  # shellcheck source=/dev/null
  source "$HOME/.aliases"
  echo "Aliases added from $HOME/.aliases"
fi

##### Node / nvm ##############################################################
# Install node and nvm per user

export NVM_DIR="$HOME/.nvm"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck source=/dev/null
  . "$NVM_DIR/nvm.sh"
fi

if [ -s "$NVM_DIR/bash_completion" ]; then
  # shellcheck source=/dev/null
  . "$NVM_DIR/bash_completion"
fi

# Optional: pin a specific node version on PATH
# export PATH="$HOME/.nvm/versions/node/v25.6.1/bin:$PATH"

##### JAVA ####################################################################
# https://reactnative.dev/docs/set-up-your-environment?platform=android
# export JAVA_HOME=/Library/Java/JavaVirtualMachines/zulu-17.jdk/Contents/Home

##### Ruby ####################################################################
# export GEM_HOME=$HOME/.gem
# PATH=$GEM_HOME/bin:$PATH
# export LDFLAGS="-L/opt/homebrew/opt/ruby/lib"
# export CPPFLAGS="-I/opt/homebrew/opt/ruby/include"
