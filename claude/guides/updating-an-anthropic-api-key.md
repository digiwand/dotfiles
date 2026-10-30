# Updating an Anthropic API Key

Claude Code runs the script set in [`apiKeyHelper`](https://code.claude.com/docs/en/settings-reference#apikeyhelper) and uses what it prints as the API key. How you replace the key depends on where it's stored.

> For first-time setup, including creating the script and configuring `apiKeyHelper`, see [Setting Up an Anthropic API Key](/claude/guides/setting-up-an-anthropic-api-key.md).

## Prerequisites

- `apiKeyHelper` in `~/.claude/settings.json` is set to `~/.claude/anthropic_key.sh`.
- `~/.claude/anthropic_key.sh` has `chmod 700` permissions (read, write, and execute for you only).
- `ANTHROPIC_API_KEY` is not set in your shell environment, since it takes precedence over `apiKeyHelper`.

## Check where the key is stored

Check which option the script uses, without printing its contents:

```bash
grep -q '^security ' ~/.claude/anthropic_key.sh && echo "Keychain" || echo "Key in script"
```

- If it prints `Keychain`, follow [Option A](#option-a-macos-keychain).
- If it prints `Key in script`, follow [Option B](#option-b-key-in-the-helper-script). If you're on macOS, consider switching to Keychain instead, as described under "Switching options later" in [Setting Up an Anthropic API Key](/claude/guides/setting-up-an-anthropic-api-key.md).

## Option A: macOS Keychain

To remove the key from Keychain instead of replacing it, see "Remove the key" in [Setting Up an Anthropic API Key](/claude/guides/setting-up-an-anthropic-api-key.md).

1. Replace the stored key:

   ```bash
   security add-generic-password -U -a "$USER" -s anthropic-api-key -w
   ```

   With nothing after `-w`, `security` prompts for the key twice (once to confirm), so it stays out of your shell history and the process list.
   `-U` creates the item if it doesn't exist and replaces it if it does, so you can rerun this command to rotate the key.

   **Using 1Password CLI instead:** if the key is stored in 1Password, you can read it with [`op read`](https://developer.1password.com/docs/cli/reference/commands/read/) and skip the prompts:

   ```bash
   security add-generic-password -U -a "$USER" -s anthropic-api-key \
     -w "$(op read "op://<vault-name>/<item-name>/password")"
   ```
   
   This keeps the key out of your shell history, but it's passed as a command-line argument, so it's briefly visible in the process list while the command runs. Use the prompt version above if that matters on your machine.

2. Check that the script can read the new key, without printing it:

   ```bash
   ~/.claude/anthropic_key.sh | cut -c1-7
   ```

   It should print `sk-ant-`. If macOS asks whether to allow access to the keychain item, choose **Always Allow**.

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

3. Once the new key works, delete the old key in the [Anthropic Console](https://console.anthropic.com/settings/keys) so it can't be used if a copy survives somewhere.
