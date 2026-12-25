# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

No build. CI runs the tests and shell checks on pull requests and pushes to main, alongside the protect-main workflow. Test, install/uninstall and check shell changes by hand:

```bash
node --test 'tests/**/*.test.mjs'
./install.sh [--force]   # --force backs up and replaces existing files
./uninstall.sh           # removes only symlinks pointing into this repo
bash -n install.sh uninstall.sh scripts/git-stash-drop-at
shellcheck install.sh uninstall.sh scripts/git-stash-drop-at   # if installed: brew install shellcheck
zsh -n zsh/zshrc zsh/env.zsh zsh/aliases.zsh
```

## Non-obvious rules

- Never push to main. Work on a branch and open a pull request. The `.githooks/pre-push` hook blocks it once a clone runs `git config core.hooksPath .githooks`, and `scripts/digikit-adopt .` moves that to a copy outside the repo; the protect-main workflow reverts direct pushes (see `git/docs/protect-main.md`).
- `claude/CLAUDE.md` is symlinked to `~/.claude/CLAUDE.md`: it is the user's global instructions for every project. Editing it changes agent behavior everywhere. This root file is repo-only.
- `template/.githooks/pre-push` and `template/.github/workflows/protect-main.yml` are copies of this repo's own, and the template's deny and ask rules include those in `claude/settings.base.json`. A test keeps them in step.
- `plugins/digikit/hooks` must fail closed where they guard: exit 2 blocks, any other code lets the tool run.
- Git config is not symlinked. `configure_git` in `install.sh` writes defaults and aliases into the real `~/.gitconfig` with `git config --global --replace-all`. Add git aliases there; never put identity in the repo.
- A new symlinked file needs a `link_file` call in `install.sh` and a matching `unlink_if_ours` call in `uninstall.sh`.
- `claude/settings.base.json` is merged into `~/.claude/settings.json` by `claude/merge-settings.mjs`: additive only, never linked or overwritten. Keep tokens out of it.
- A change to a permission or sandbox rule updates `claude/guides/permission-choices.md` in the same change.
