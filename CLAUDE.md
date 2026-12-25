# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

No build. One command checks everything, here and in CI: tests, shell syntax and ShellCheck (skipped locally if not installed).

```bash
node --test 'tests/**/*.test.mjs'
./install.sh [--force]   # --force backs up and replaces existing files
./uninstall.sh           # removes only symlinks pointing into this repo
```

A new shell script goes in the lists in `tests/shell-syntax.test.mjs`.

## Where to look

Open only what the task needs.

| Task | Start at |
|---|---|
| Why a command was refused to an agent | `plugins/digikit/lib/shell-guard.mjs`, which names the rule files below |
| Parsing commands | `plugins/digikit/lib/parse-command.mjs` |
| Rules for every agent, then git | `plugins/digikit/lib/every-agent-rules.mjs`, `git-command-rules.mjs` |
| Implementer rules | `plugins/digikit/lib/implementer-rules.mjs` |
| Paths, file writes, npm and node | `plugins/digikit/lib/path-rules.mjs`, `file-write-rules.mjs`, `run-code-rules.mjs` |
| Reviewer rules | `plugins/digikit/lib/reviewer-rules.mjs` |
| Check after a turn | `plugins/digikit/hooks/check-turn.mjs` |
| The `.env` guard | `plugins/digikit/hooks/block-env.mjs` |
| `/digikit:feature`, `/digikit:pr`, agents | `plugins/digikit/skills/`, `plugins/digikit/agents/` |
| Adopting a repo | `scripts/digikit-adopt`, `template/`, `plugins/digikit/README.md` |
| What gets linked into `$HOME` | `home-links` |
| Stale links, hooks or plugin | `scripts/dotfiles-doctor.mjs` |
| Permission and sandbox rules | `claude/guides/permission-choices.md` |
| Protecting `main` | `git/docs/protect-main.md` |
| Claude API key setup | `claude/guides/anthropic-key-helper-script.md` |

## Non-obvious rules

- A change under `plugins/` or `template/` changes what agents may do, here and in adopted repos: give it a security review, as for `.claude/`.

- Never push to main. Work on a branch and open a pull request. The `.githooks/pre-push` hook blocks it once a clone runs `git config core.hooksPath .githooks`, and `scripts/digikit-adopt .` moves that to a copy outside the repo; the protect-main workflow reverts direct pushes (see `git/docs/protect-main.md`).
- `claude/CLAUDE.md` is symlinked to `~/.claude/CLAUDE.md`: it is the user's global instructions for every project. Editing it changes agent behavior everywhere. This root file is repo-only.
- `template/.githooks/pre-push` and `template/.github/workflows/protect-main.yml` are copies of this repo's own, and the template's deny and ask rules include those in `claude/settings.base.json`. A test keeps them in step.
- `plugins/digikit/hooks` must fail closed where they guard: exit 2 blocks, any other code lets the tool run.
- Git config is not symlinked. `configure_git` in `install.sh` writes defaults and aliases into the real `~/.gitconfig` with `git config --global --replace-all`. Add git aliases there; never put identity in the repo.
- A new symlinked file goes in `home-links`, which `install.sh`, `uninstall.sh` and the doctor read.
- Push with `git push origin HEAD`. A bare `git push` doesn't match the sandbox exclusion, so it has no network and fails.
- `claude/settings.base.json` is merged into `~/.claude/settings.json` by `claude/merge-settings.mjs`: additive only, never linked or overwritten. Keep tokens out of it.
- A change to a permission or sandbox rule updates `claude/guides/permission-choices.md` in the same change.
