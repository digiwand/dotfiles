# Setting Up an Anthropic API Key

Claude Code can get your API key from a helper script: the [`apiKeyHelper`](https://code.claude.com/docs/en/settings-reference#apikeyhelper) setting in `~/.claude/settings.json` points to `~/.claude/anthropic_key.sh`, and Claude Code uses whatever the script prints as the key.

> If the setup is already done and you only need to add or replace the key, see [Updating an Anthropic API Key](/claude/guides/updating-an-anthropic-api-key.md).

## Create the helper script

Both options use the same script. Create it with owner-only permissions before anything goes in, so it is never readable by anyone else:

```bash
install -m 700 /dev/null ~/.claude/anthropic_key.sh
```

If the file already exists, skip `install`, which would empty it, and restrict the existing file instead:

```bash
chmod 700 ~/.claude/anthropic_key.sh
```

## Choose where to store the key

Pick one option, follow its section, then continue with [Point Claude Code at the script](#point-claude-code-at-the-script).

| Option | Where the key lives | Use when |
| --- | --- | --- |
| [macOS Keychain](#option-a-macos-keychain-recommended) (recommended) | Encrypted in your login keychain | You're on macOS |
| [Key in the helper script](#option-b-key-in-the-helper-script) | Plain text in `~/.claude/anthropic_key.sh` | You're not on macOS, or Keychain isn't available (for example, over SSH with a locked keychain) |

Keychain is preferred because the key is encrypted at rest and the helper script holds no secret, so the key can't leak through backups, file syncing, or an accidental commit. With either option, any program running as your user can still read the key, so neither protects against malicious software on your account.

## Option A: macOS Keychain (recommended)

1. Add the key to Keychain:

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

2. Write the script. Its contents hold no secret, so a shell command is safe here, and it avoids an editor saving undo, swap, or backup copies of whatever the file held before:

   ```bash
   printf '#!/bin/bash\nsecurity find-generic-password -a "$USER" -s anthropic-api-key -w\n' > ~/.claude/anthropic_key.sh
   ```

   The single quotes keep `$USER` literal, so the script looks it up each time it runs. The script should now contain:

   ```bash
   #!/bin/bash
   security find-generic-password -a "$USER" -s anthropic-api-key -w
   ```

3. Check that the script can read the key, without printing it:

   ```bash
   ~/.claude/anthropic_key.sh | cut -c1-7
   ```

   It should print `sk-ant-`. If macOS asks whether to allow access to the keychain item, choose **Always Allow** so Claude Code isn't blocked by the prompt later.

Continue with [Point Claude Code at the script](#point-claude-code-at-the-script).

## Option B: Key in the helper script

The key is stored in plain text. Write it with an editor rather than a shell command, so it never appears in your shell history or the process list.

1. Open the script in vim without writing any extra copies of what you type:

   ```bash
   vim --clean -n ~/.claude/anthropic_key.sh
   ```

   - `--clean` ignores your vimrc and plugins, so settings like persistent undo or backup files can't save the key elsewhere. It also skips the viminfo file, so the key is not saved in vim's register or command history.
   - `-n` skips the swap file, so the key is not written to a second file while you edit.

   On Vim versions older than 8.0.1554, `--clean` is not available. To check, run `vim --clean --version > /dev/null && echo "supported"`. If it prints an error instead of `supported`, use this command instead:

   ```bash
   vim -n -i NONE -c 'set noundofile nobackup' ~/.claude/anthropic_key.sh
   ```

   `-c 'set noundofile nobackup'` turns off persistent undo and backup files for this session, in case your vimrc enables them.

2. Replace the script's contents with the following, replacing `<ANTHROPIC_API_KEY>` with your key, then save and quit with `:wq`:

   ```bash
   #!/bin/bash
   echo "<ANTHROPIC_API_KEY>"
   ```

Keep this file out of any synced or version-controlled folder. In particular, don't move it into this dotfiles repo.

## Point Claude Code at the script

These steps are the same for both options.

1. Add `apiKeyHelper` to `~/.claude/settings.json`. This file holds only the path to the script, not the key, so you can edit it normally.

   If the file doesn't exist yet, create it with this content:

   ```json
   {
     "apiKeyHelper": "~/.claude/anthropic_key.sh"
   }
   ```

   If it already exists (for example, `install.sh` copied it from `settings.json.example`), add the `"apiKeyHelper"` line inside the top-level braces, alongside your other settings. Put a comma between it and any neighboring entries so the file stays valid JSON.

2. If `ANTHROPIC_API_KEY` is set in your shell environment, unset it, because it takes precedence over `apiKeyHelper`:

   ```bash
   unset ANTHROPIC_API_KEY
   ```

   Also remove it from your shell profile (such as `~/.zshrc` or `~/.bashrc`) if it's set there.

## Verify the connection

1. Start Claude in a new session so it picks up the key.

2. In that session, run `/status`. It should show `apiKeyHelper` as the source of the API key.

## Switching options later

- **From the script to Keychain:** follow Option A. Its step 2 overwrites the `echo` line, which removes the plain-text key from the script. Backups or Time Machine snapshots may still hold the old file, so consider creating a new key in the [Anthropic Console](https://console.anthropic.com/settings/keys), storing that one in Keychain, and deleting the old key in the Console.
- **From Keychain to the script:** follow Option B, then delete the Keychain item as described in [Remove the key](#remove-the-key).

The `apiKeyHelper` setting doesn't change in either case.

## Remove the key

To stop Claude Code from using the key, or to clean up after switching options:

1. If the key is in Keychain, delete the Keychain item:

   ```bash
   security delete-generic-password -a "$USER" -s anthropic-api-key
   ```

   It prints `password has been deleted.` followed by the item's attributes; the key itself isn't shown. If it reports that the item could not be found in the keychain, there was nothing to delete.

2. If you're removing the setup entirely, also delete the script and remove the `"apiKeyHelper"` line from `~/.claude/settings.json`:

   ```bash
   rm ~/.claude/anthropic_key.sh
   ```

   Skip this step if you're switching to the key-in-script option, which still uses the script.

3. If the key won't be used anywhere else, delete it in the [Anthropic Console](https://console.anthropic.com/settings/keys) so it can't be used even if a copy survives somewhere.
