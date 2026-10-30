# Claude

Scaffold for [Claude Code](https://docs.anthropic.com/en/docs/claude-code) user config.

| Repo file | Installs to | Tracked? |
|-----------|-------------|----------|
| `CLAUDE.md` | `~/.claude/CLAUDE.md` (symlink via `install.sh`) | Yes |
| `settings.json.example` | Copied once to `~/.claude/settings.json` | Example only |

`~/.claude/settings.json` and any tokens stay local (see root `.gitignore`). Do not put API keys in this folder. To give Claude Code an API key without storing it here, see [Setting Up an Anthropic API Key](guides/setting-up-an-anthropic-api-key.md) or [Updating an Anthropic API Key](guides/updating-an-anthropic-api-key.md).

`CLAUDE.md` also defines commit standards for agents working in this repo (focused commits, conventional types, no secrets, no unexpected amend/force-push) and the order for applying security.

After cloning:

```shell
./install.sh
# edit ~/.claude/CLAUDE.md and ~/.claude/settings.json as needed
```
