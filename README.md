# dotfiles

Personal shell, git, scripts, and Claude Code setup.

```text
dotfiles/
  zsh/          # zshrc, env, aliases, Oh My Zsh theme
  git/          # shared gitconfig (identity is local-only)
  scripts/      # PATH utilities
  claude/       # Claude Code scaffolds
  install.sh    # symlinks into $HOME
```

## Tracked vs local

| Tracked in this repo | Local only (never commit) |
|----------------------|---------------------------|
| `zsh/*`, `git/gitconfig`, `scripts/*`, `claude/CLAUDE.md` | `~/.gitconfig.local` (name/email) |
| `git/gitconfig.local.example` (placeholders) | `~/.aliases` (optional machine aliases) |
| `claude/settings.json.example` | `~/.claude/settings.json` |

## Install

##### 1. SSH (if needed)

https://docs.github.com/en/authentication/connecting-to-github-with-ssh

##### 2. Clone into `~/git`

```shell
git clone git@github.com:digiwand/dotfiles.git ~/git/dotfiles
cd ~/git/dotfiles
```

##### 3. Install Oh My Zsh

https://github.com/ohmyzsh/ohmyzsh#basic-installation

This repo expects Oh My Zsh at `~/git/.oh-my-zsh` (see `zsh/zshrc`). Either install there or change `ZSH` in `zsh/zshrc`.

##### 4. Symlink configs

```shell
./install.sh
```

Use `./install.sh --force` only if you intend to replace existing `~/.zshrc` / `~/.gitconfig` (existing files are backed up first).

##### 5. Set Git identity (local)

```shell
# created from the example on first install — edit in place:
$EDITOR ~/.gitconfig.local
```

Do not put `user.name` / `user.email` in the tracked `git/gitconfig`.

##### 6. Default shell (if needed)

```shell
chsh -s /bin/zsh
```

## Layout notes

- `DOTFILES_HOME` defaults to `$HOME/git/dotfiles`.
- `ZSH_CUSTOM` points at `$DOTFILES_HOME/zsh` so the `sea` theme loads from `zsh/themes/`.
- Repo aliases live in `zsh/aliases.zsh`; optional machine-local aliases in `~/.aliases`.
- `scripts/` is prepended to `PATH` from `zsh/env.zsh`.
