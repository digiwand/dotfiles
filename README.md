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

`install.sh` configures the shared Git defaults and aliases with `git config --global`. Use `./install.sh --force` only when you intend to replace an existing `~/.zshrc` (it is backed up first).
`./uninstall.sh` removes symlinks that point into this repo and leaves global Git settings and local settings alone.

## digikit: the Claude workflow for other repos

The `digikit` plugin adds a secrets guard, a check that runs when a turn changed code, `/digikit:feature` and `/digikit:pr`. The hooks need Node, whatever the project's language.

**Adopt** it in a repo:

```shell
digikit-adopt ~/git/my-repo    # copies template/, merges settings, installs the plugin
```

The git hooks run from a copy in `~/.local/share/digikit/githooks`, so checking out a branch can't replace them. Run `digikit-adopt` again in each new clone, and to pick up changed hooks.

Claude sessions in adopted repos ignore your global git config, which the sandbox can't read, so `digikit-adopt` copies your `user.name` and `user.email` into the repo's config. Check the address it prints.

An npm repo with a lockfile gets its commands filled into `.claude/digikit.json` if it has none, plus a `typecheck` script if it uses TypeScript without one. Check them, or set them yourself, then commit:

```json
{
  "agentCommands": ["uv sync", "pytest"],
  "check": "pytest",
  "setup": "uv sync"
}
```

`agentCommands` are exact word prefixes an implementer may run besides git, npm, node and file tools, so list `setup` and `check` there too.

The plugin is installed for that project only, never for your user: its hooks run the command a repo declares. If `digikit-adopt` couldn't install it, run this in the repo:

```shell
claude plugin marketplace add digiwand/dotfiles --scope project
claude plugin install digikit@digiwand-dotfiles --scope project
```

**Update** with `claude plugin update digikit@digiwand-dotfiles --scope project`.

### Known risks

The sandbox and guards prevent mistakes. They don't contain a hostile or prompt-injected agent.

- **The check runs outside the sandbox.** The Stop hook runs `check`, so it runs whatever code Claude just wrote, with your access. Editing a test file is enough.
- **Some commands run outside the sandbox.** `git push`, `git fetch` and `gh pr` go through permission rules only.
- **The agent guards are not a security boundary.** The implementer guard blocks `git push`, but it allows tests, and a test can push. The reviewer is held to reading.
- **The `.env` hook is a backstop.** It matches command text, so a glob such as `.en?` or a script still reaches the file.
- **`main` is only partly protected** on a private repo without branch protection. See [what the workflow misses](git/docs/protect-main.md#why-not-branch-protection).

Repos adopted before `gh *` was narrowed to `gh pr *` keep the old entry, since adopting only adds settings. In each, remove `"gh *"` from `sandbox.excludedCommands` in `.claude/settings.json`, and copy over `template/.github/workflows/protect-main.yml`.

Running `digikit-adopt` again adds `./.github` to `sandbox.filesystem.denyWrite` in repos adopted without it. With it, a sandboxed `git switch`, `pull`, `merge` or `rebase` that changes `.github` fails, so run those in your own terminal.

**Coming from `ai-kit`** (the plugin's old name): run `digikit-adopt` on the repo. It renames `.claude/ai-kit.json`, moves the hooks and installs `digikit`. Then remove the `ai-kit` entries from `.claude/settings.json`, and commit.

## Layout

```text
dotfiles/
  claude/       # Claude Code scaffolds and guides
  git/docs/     # git and GitHub guides (protect-main.md)
  plugins/      # the digikit Claude plugin
  scripts/      # optional PATH utilities (digikit-adopt)
  template/     # files a repo gets from digikit-adopt
  tests/        # node --test 'tests/**/*.test.mjs'
  zsh/          # zshrc, env, aliases, Oh My Zsh theme
  install.sh    # symlinks into $HOME
  uninstall.sh  # removes those symlinks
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
- add optional 1Password CLI instructions to `claude/docs/..`
