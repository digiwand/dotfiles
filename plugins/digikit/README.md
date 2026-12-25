# digikit

The Claude workflow for other repos: a secrets guard, a check that runs when a turn changed code, `/digikit:feature` and `/digikit:pr`. The hooks need Node, whatever the project's language.

- [Adopt it in a repo](#adopt)
- [Configure the check](#configure)
- [Install or update the plugin](#install-or-update-the-plugin)
- [Known risks](#known-risks)

## Adopt

```shell
digikit-adopt ~/git/my-repo    # copies template/, merges settings, installs the plugin
```

The command is on your `PATH` once this repo's `install.sh` has run. It copies from your local dotfiles checkout, so pull that first.

| When | Why |
|---|---|
| A repo doesn't use digikit yet | Sets it up. Commit the changes it makes. |
| You cloned an adopted repo | The git hooks and your identity live in each clone's git config, which cloning doesn't copy. |
| `template/.githooks` changed | Recopies the hooks. All adopted repos on the machine share one copy, so running it in any one of them is enough. |
| `template/` gained a file or setting | Adds it. Run it in each repo that needs it. |

A re-run only adds: it never overwrites a file or setting the repo already has, so copy a changed template file over by hand. You don't need it to [update the plugin](#install-or-update-the-plugin).

- The git hooks run from a copy in `~/.local/share/digikit/githooks`, so checking out a branch can't replace them.
- Claude sessions in adopted repos ignore your global git config, which the sandbox can't read, so `digikit-adopt` copies your `user.name` and `user.email` into the repo's config. Check the address it prints.

## Configure

`.claude/digikit.json` in the adopted repo:

```json
{
  "agentCommands": ["uv sync", "pytest"],
  "check": "pytest",
  "setup": "uv sync"
}
```

| Key | What it is |
|---|---|
| `check` | Run when a turn changed code, and by `/digikit:pr`. |
| `setup` | Run by an implementer in its new worktree. |
| `agentCommands` | Exact word prefixes an implementer may run besides git, npm, node and file tools. List `setup` and `check` here too. |

For an npm repo with a lockfile and no `check`, `digikit-adopt` fills in the commands, and adds a `typecheck` script if the repo uses TypeScript without one. Check them, then commit.

## Install or update the plugin

The plugin is installed per project, never for your user: its hooks run the command a repo declares. `digikit-adopt` installs it. If that failed, run this in the repo:

```shell
claude plugin marketplace add digiwand/dotfiles --scope project
claude plugin install digikit@digiwand-dotfiles --scope project
```

Update with:

```shell
claude plugin update digikit@digiwand-dotfiles --scope project
```

## Known risks

The sandbox and guards prevent mistakes. They don't contain a hostile or prompt-injected agent.

- **The check runs outside the sandbox.** The Stop hook runs `check`, so it runs whatever code Claude just wrote, with your access. Editing a test file is enough.
- **Some commands run outside the sandbox.** `git push`, `git fetch` and `gh pr` go through permission rules only.
- **The agent guards are not a security boundary.** The implementer guard blocks `git push`, but it allows tests, and a test can push. The reviewer is held to reading.
- **The `.env` hook is a backstop.** It matches command text, so a glob such as `.en?` or a script still reaches the file.
- **`main` is only partly protected** on a private repo without branch protection. See [what the workflow misses](../../git/docs/protect-main.md#why-not-branch-protection).

Sandboxed writes to `.github` are blocked, so a `git switch`, `pull`, `merge` or `rebase` that changes it fails inside a session. Run those in your own terminal.
