# Claude

Scaffold for [Claude Code](https://docs.anthropic.com/en/docs/claude-code) user config.

| Repo file | Installs to | Tracked? |
|-----------|-------------|----------|
| `CLAUDE.md` | `~/.claude/CLAUDE.md` (symlink via `install.sh`) | Yes |
| `settings.base.json` | Merged into `~/.claude/settings.json` by `install.sh` | Yes |

`install.sh` needs Node. The merge adds missing rules and keys, never removes or overrides yours, and backs the file up before changing it.

`~/.claude/settings.json` and any tokens stay local. Do not put API keys in this folder. To give Claude Code an API key without storing it here, see [Anthropic API Key Helper Script](guides/anthropic-key-helper-script.md).

For why each permission and sandbox rule was chosen or rejected, see [Permission choices](guides/permission-choices.md).

After cloning:

```shell
./install.sh
# ~/.claude/CLAUDE.md links to claude/CLAUDE.md, so editing it edits this repo
# ~/.claude/settings.json is yours to edit
```
