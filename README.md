# dotfiles

Personal setup for macOS, kept in one repo and linked into `$HOME`.

| Area | What you get |
|---|---|
| Shell | zsh config, the `sea` Oh My Zsh theme and a few macOS aliases |
| Git | `main` as the default branch and short aliases (`co`, `st`, `l`, `unstage` and more) |
| Scripts | [`digikit-adopt`](#digikit-the-claude-workflow-for-other-repos), `dotfiles-doctor.mjs` and `git-stash-drop-at`, on your `PATH` |
| Claude Code | global instructions, permission rules, telemetry turned off |
| digikit | a Claude Code plugin and template that bring the same workflow and guards to other repos |

## Quick start

For a first install. You need git, zsh, Node and [Oh My Zsh](https://github.com/ohmyzsh/ohmyzsh#basic-installation) (in `~/.oh-my-zsh` or `~/git/.oh-my-zsh`), plus [Claude Code](https://code.claude.com/docs/en/setup) to use digikit. New to GitHub on this machine? Do the [GitHub setup](#first-time-github-setup) first.

```shell
git clone git@github.com:digiwand/dotfiles.git ~/git/dotfiles
cd ~/git/dotfiles
./install.sh
chsh -s /bin/zsh   # optional: make zsh your login shell
```

Then open a new terminal, so the scripts are on your `PATH`. `install.sh` skips a file you already have; see [what it changes](#what-installsh-changes).

## Common tasks

Run these from this repo unless the command names another folder.

| I want to | Run |
|---|---|
| Set up digikit in another repo | `digikit-adopt ~/git/my-repo` |
| Set up digikit and its git hooks in this repo, including the check after a pull | `digikit-adopt .` (see the note below) |
| See what's out of date | `git fetch`, then `dotfiles-doctor.mjs` |
| Replace an existing `~/.zshrc` or `~/.claude/CLAUDE.md` | `./install.sh --force` |
| Link another file into `$HOME` | add it to [`home-links`](home-links), then `./install.sh` |
| Drop several stashes at once | `git stash-drop-at --dry-run 0 3`, then again without `--dry-run` |
| Remove the links | `./uninstall.sh` |
| Run all checks | `node --test 'tests/**/*.test.mjs'` |

`digikit-adopt` also copies any template file the repo lacks. In this repo that adds five hook files under `.githooks/`. Delete them: git runs the installed copies in `~/.local/share/digikit/githooks`, and the originals are already in `template/.githooks/`.

`dotfiles-doctor.mjs` checks the links, the git hooks and the digikit plugin, and prints the command that fixes each problem. It changes nothing. After `digikit-adopt .`, it also runs by itself when you merge or fast-forward pull into `main` a change to `home-links`, `plugins/` or `template/`, though not when Claude does.

## What `install.sh` changes

- **Links:** the files in [`home-links`](home-links), so editing `~/.zshrc` or `~/.claude/CLAUDE.md` edits this repo. With `--force`, an existing file is backed up first, and a link pointing elsewhere is removed.
- **Git:** sets the default branch and aliases in `~/.gitconfig` with `git config --global`, replacing values of the same name. It never sets your name or email.
- **Claude Code:** adds the rules in [`claude/settings.base.json`](claude/settings.base.json) to `~/.claude/settings.json`, backing it up first. It never removes or overrides what you have.

**It also turns off Claude Code's telemetry and error reporting** in every project, by adding `DISABLE_TELEMETRY=1` and `DISABLE_ERROR_REPORTING=1` to the `env` block of `~/.claude/settings.json`.

- **You also lose:** features that need feature flags, such as `/ship`, `/steward`, channels and the advisor tool ([full list](https://code.claude.com/docs/en/env-vars#features-that-need-feature-flag-fetching)). Remote Control still works on Claude Code 2.1.283 or later, unless your organization requires Trusted Devices.
- **To undo:** delete the two variables from both files. If you leave them in the base file, the next `install.sh` adds them back.

`./uninstall.sh` removes only the links that point into this repo. Your Git settings, Claude settings and backups stay.

## digikit: the Claude workflow for other repos

The `digikit` plugin adds a secrets guard, a check that runs when a turn changed code, `/digikit:feature` and `/digikit:pr`. To adopt, configure or update it, and for its known risks, see [plugins/digikit](plugins/digikit/README.md).

## Guides

| Guide | Read it to |
|---|---|
| [Permission choices](claude/guides/permission-choices.md) | learn why each Claude Code permission or sandbox rule was chosen or rejected |
| [API key helper script](claude/guides/anthropic-key-helper-script.md) | give Claude Code an Anthropic API key without storing it in a repo |
| [Protect main](git/docs/protect-main.md) | keep `main` changing only through pull requests on a free private repo |

## Layout

```text
dotfiles/
  .claude-plugin/  # marketplace entry for digikit
  .github/         # CI: tests and protect-main
  claude/          # your Claude user config
    guides/        # Claude Code guides
  git/docs/        # git and GitHub guides
  plugins/digikit/ # the digikit Claude plugin
  scripts/         # PATH utilities, added by zsh/env.zsh
  template/        # files a repo gets from digikit-adopt
  tests/           # node --test 'tests/**/*.test.mjs'
  zsh/             # zshrc, env, aliases; themes/ holds sea, found through ZSH_CUSTOM
  home-links       # which files are linked into $HOME
  install.sh       # sets up this machine
  uninstall.sh     # removes the links
```

The clone can live anywhere: `zshrc` sets `DOTFILES_HOME` from its own location.

## Tracked vs local

| Tracked in this repo | Local only (never commit) |
|----------------------|---------------------------|
| `zsh/*`, `scripts/*`, `claude/CLAUDE.md` | `~/.gitconfig` (global settings and identity) |
| `zsh/aliases.zsh` (shared aliases) | `~/.aliases` (this machine's aliases) |
| `claude/settings.base.json` | `~/.claude/settings.json` |

## First-time GitHub setup

1. [Set up SSH](https://docs.github.com/en/authentication/connecting-to-github-with-ssh).
2. Optional: in GitHub, go to Settings > Emails > Keep my email addresses private.
3. Set your Git identity. These are the author's details, so use your own:

```shell
git config --global user.name "digiwand"
git config --global user.email "20778143+digiwand@users.noreply.github.com"
```
