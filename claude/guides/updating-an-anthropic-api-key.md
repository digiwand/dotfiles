# Updating an Anthropic API Key

Claude Code runs the script set in `apiKeyHelper` and uses what it prints as the API key. Write the key into the script with an editor rather than a shell command, so it never appears in your shell history or the process list.

> For first-time setup, including creating the script and configuring `apiKeyHelper`, see [Setting Up an Anthropic API Key](setting-up-an-anthropic-api-key.md).

## Prerequisites

- `apiKeyHelper` in `~/.claude/settings.json` is set to `~/.claude/anthropic_key.sh`.
- `~/.claude/anthropic_key.sh` has `chmod 700` permissions (read, write, and execute for you only).
- `ANTHROPIC_API_KEY` is not set in your shell environment, since it takes precedence over `apiKeyHelper`.

## Instructions

1. Open the helper script:

   ```bash
   vim --clean -n ~/.claude/anthropic_key.sh
   ```

   `--clean` ignores your vimrc and skips vim's history file, and `-n` skips the swap file, so the key isn't saved anywhere except the script.

2. Replace the key inside the `echo` line with your new key, then save and quit with `:wq`. The script should look like this:

   ```bash
   #!/bin/bash
   echo "<ANTHROPIC_API_KEY>"
   ```

3. Start Claude in a new session so it picks up the key.

4. In that session, run `/status`. It should show `apiKeyHelper` as the source of the API key.

## If the key is in macOS Keychain

If your script reads the key from Keychain (see [the optional Keychain setup](setting-up-an-anthropic-api-key.md#optional-store-the-key-in-macos-keychain)), skip steps 1–2 and update the stored key instead:

```bash
security add-generic-password -U -a "$USER" -s anthropic-api-key -w
```

`-U` replaces the existing item. With nothing after `-w`, `security` prompts for the key, so it stays out of your shell history and the process list. Then continue with steps 3–4.
