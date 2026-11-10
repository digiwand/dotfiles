# dotfiles

Personal shell, git, scripts, and Claude Code setup.

## Prerequisite (if needed) - GitHub Setup

1. Set up SSH: https://docs.github.com/en/authentication/connecting-to-github-with-ssh
2. (Optional) GitHub > Settings > Keep my email addresses private
3. Configure email and name
```bash
git config --global user.email "youremail@here.com"
git config --global user.name "your name" 
```

## Quick start

```shell
# 1. Clone
git clone git@github.com:digiwand/dotfiles.git ~/git/dotfiles
cd ~/git/dotfiles

# 2. Oh My Zsh (https://github.com/ohmyzsh/ohmyzsh#basic-installation)
#    Prefers ~/.oh-my-zsh; also detects ~/git/.oh-my-zsh

# 3. Symlink configs
./install.sh

# 4. Set Git identity (local only — never commit this file)
$EDITOR ~/.gitconfig.local

# 5. Optional: use zsh as login shell
chsh -s /bin/zsh
```

Use `./install.sh --force` only when you intend to replace existing `~/.zshrc` / `~/.gitconfig` (files are backed up first).  
`./uninstall.sh` removes symlinks that point into this repo and leaves local identity/settings alone.

## Layout

```text
dotfiles/
  claude/       # Claude Code scaffolds and guides
  git/          # shared gitconfig (identity is local-only)
  scripts/      # optional PATH utilities
  zsh/          # zshrc, env, aliases, Oh My Zsh theme
  install.sh    # symlinks into $HOME
  uninstall.sh  # removes those symlinks
```

## Tracked vs local

| Tracked in this repo | Local only (never commit) |
|----------------------|---------------------------|
| `zsh/*`, `git/gitconfig`, `scripts/*`, `claude/CLAUDE.md` | `~/.gitconfig.local` (name/email) |
| `git/gitconfig.local.example` (placeholders) | `~/.aliases` (optional machine aliases) |
| `claude/settings.json.example` | `~/.claude/settings.json` |

## Notes

- `DOTFILES_HOME` is resolved from the sourced `zshrc` path (clone can live anywhere).
- `ZSH_CUSTOM` points at `$DOTFILES_HOME/zsh` so the custom `sea` theme loads from `zsh/themes/`.
- `scripts/` is on `PATH` via `zsh/env.zsh` (includes `git-stash-drop-at`).
- Repo aliases: `zsh/aliases.zsh`. Machine-local: `~/.aliases`.

## Todo
- update `claude/settings.json.example`
- add optional 1Password CLI instructions to `claude/docs/..`
