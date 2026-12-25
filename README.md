# dotfiles

Personal shell, git, scripts, and Claude Code setup.

## Prerequisite (if needed) - GitHub Setup

1. Set up SSH: https://docs.github.com/en/authentication/connecting-to-github-with-ssh
2. (Optional) GitHub > Settings > Keep my email addresses private
3. Set Git identity. Below are my author details as an example. Use your own.
```bash
git config --global user.name "digiwand"
git config --global user.email "20778143+digiwand@users.noreply.github.com"
```

## Quick start

```shell
# 1. Clone
git clone git@github.com:digiwand/dotfiles.git ~/git/dotfiles
cd ~/git/dotfiles

# 2. Oh My Zsh (https://github.com/ohmyzsh/ohmyzsh#basic-installation)
#    Prefers ~/.oh-my-zsh; also detects ~/git/.oh-my-zsh

# 3. Symlink configs and merge Claude rules (needs Node)
./install.sh

# 4. Optional: use zsh as login shell
chsh -s /bin/zsh
```

`install.sh` configures the shared Git defaults and aliases with `git config --global`. Use `./install.sh --force` only when you intend to replace an existing `~/.zshrc` or `~/.claude/CLAUDE.md`: a file is backed up first, a link pointing elsewhere is removed.

**`install.sh` turns off Claude Code's telemetry and error reporting.** It adds `DISABLE_TELEMETRY=1` and `DISABLE_ERROR_REPORTING=1`, from [`claude/settings.base.json`](claude/settings.base.json), to the `env` block of `~/.claude/settings.json`, which applies to every project.

- **You also lose:** features that need feature flags, such as `/ship`, `/steward`, channels and the advisor tool ([full list](https://code.claude.com/docs/en/env-vars#features-that-need-feature-flag-fetching)). Remote Control still works on Claude Code 2.1.283 or later, unless your organization requires Trusted Devices.
- **To undo:** delete the two variables from both files. If you leave them in the base file, the next `install.sh` adds them back.
`./uninstall.sh` removes symlinks that point into this repo and leaves global Git settings and local settings alone.

To find installed copies that fell behind this repo (links, git hooks, the plugin), run `dotfiles-doctor.mjs`. It changes nothing and prints the command that fixes each one. Fetch first, so it knows the latest plugin. Once this repo is adopted (`digikit-adopt .`), it also runs by itself after you merge or fast-forward pull into `main` a change to `home-links`, `plugins/` or `template/`, though not when Claude does.

## digikit: the Claude workflow for other repos

The `digikit` plugin adds a secrets guard, a check that runs when a turn changed code, `/digikit:feature` and `/digikit:pr`. To adopt, configure or update it, and for its known risks, see [plugins/digikit](plugins/digikit/README.md).

## Layout

```text
dotfiles/
  .claude-plugin/  # marketplace entry for digikit
  .github/         # CI: tests and protect-main
  claude/          # your Claude user config and guides
  git/docs/        # git and GitHub guides
  plugins/digikit/ # the digikit Claude plugin
  scripts/         # PATH utilities (digikit-adopt, dotfiles-doctor, git-stash-drop-at)
  template/        # files a repo gets from digikit-adopt
  tests/           # node --test 'tests/**/*.test.mjs'
  zsh/             # zshrc, env, aliases, Oh My Zsh theme
  home-links       # which files are linked into $HOME
  install.sh       # symlinks into $HOME
  uninstall.sh     # removes those symlinks
```

## Tracked vs local

| Tracked in this repo | Local only (never commit) |
|----------------------|---------------------------|
| `zsh/*`, `scripts/*`, `claude/CLAUDE.md` | `~/.gitconfig` (global settings and identity) |
| `claude/settings.base.json` | `~/.aliases` (optional machine aliases), `~/.claude/settings.json` |

## Notes

- `DOTFILES_HOME` is resolved from the sourced `zshrc` path (clone can live anywhere).
- `ZSH_CUSTOM` points at `$DOTFILES_HOME/zsh` so the custom `sea` theme loads from `zsh/themes/`.
- `scripts/` is on `PATH` via `zsh/env.zsh` (includes `git-stash-drop-at`).
- Repo aliases: `zsh/aliases.zsh`. Machine-local: `~/.aliases`.

## Todo
- add optional 1Password CLI instructions to `claude/guides/`
