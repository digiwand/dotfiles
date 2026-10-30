# Updating an Anthropic API Key

Claude Code runs the script set in `apiKeyHelper` and uses what it prints as the API key. How you replace the key depends on where it's stored.

> For first-time setup, including creating the script and configuring `apiKeyHelper`, see [Setting Up an Anthropic API Key](setting-up-an-anthropic-api-key.md).

## Prerequisites

- `apiKeyHelper` in `~/.claude/settings.json` is set to `~/.claude/anthropic_key.sh`.
- `~/.claude/anthropic_key.sh` has `chmod 700` permissions (read, write, and execute for you only).
- `ANTHROPIC_API_KEY` is not set in your shell environment, since it takes precedence over `apiKeyHelper`.

## Check where the key is stored

Look at the last line of the script:

```bash
tail -n 1 ~/.claude/anthropic_key.sh
```

- If it starts with `security find-generic-password`, the key is in macOS Keychain. Follow [Option A](#option-a-macos-keychain).
- If it starts with `echo`, the key is in the script. Follow [Option B](#option-b-key-in-the-helper-script). Consider switching to Keychain instead, as described under "Switching options later" in [Setting Up an Anthropic API Key](setting-up-an-anthropic-api-key.md).

## Option A: macOS Keychain

1. Replace the stored key:

   ```bash
   security add-generic-password -U -a "$USER" -s anthropic-api-key -w
   ```

   `-U` replaces the existing item. With nothing after `-w`, `security` prompts for the key, so it stays out of your shell history and the process list. Paste the new key at both prompts.

2. Check that the script prints the new key:

   ```bash
   ~/.claude/anthropic_key.sh
   ```

   If macOS asks whether to allow access to the keychain item, choose **Always Allow**.

Continue with [Verify the connection](#verify-the-connection).

## Option B: Key in the helper script

Write the key with an editor rather than a shell command, so it never appears in your shell history or the process list.

1. Open the helper script:

   ```bash
   vim --clean -n ~/.claude/anthropic_key.sh
   ```

   `--clean` ignores your vimrc and skips vim's history file, and `-n` skips the swap file, so the key isn't saved anywhere except the script. On Vim versions older than 8.0.1554, use `vim -n -i NONE -c 'set noundofile nobackup' ~/.claude/anthropic_key.sh` instead.

2. Replace the key inside the `echo` line with your new key, then save and quit with `:wq`. The script should look like this:

   ```bash
   #!/bin/bash
   echo "<ANTHROPIC_API_KEY>"
   ```

## Verify the connection

1. Start Claude in a new session so it picks up the key.

2. In that session, run `/status`. It should show `apiKeyHelper` as the source of the API key.
