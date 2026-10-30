# Setting Up an Anthropic API Key

Claude Code can get your API key from a helper script: the `apiKeyHelper` setting in `~/.claude/settings.json` points to `~/.claude/anthropic_key.sh`, and Claude Code uses whatever the script prints as the key.

> If the setup is already done and you only need to add or replace the key, see [Updating an Anthropic API Key](updating-an-anthropic-api-key.md).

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
   security add-generic-password -a "$USER" -s anthropic-api-key -w
   ```

   With nothing after `-w`, `security` prompts for the key, so it stays out of your shell history and the process list. Paste the key at both prompts.

2. Create the script with owner-only permissions:

   ```bash
   install -m 700 /dev/null ~/.claude/anthropic_key.sh
   ```

   If the file already exists, skip `install`, which would empty it, and restrict the existing file instead:

   ```bash
   chmod 700 ~/.claude/anthropic_key.sh
   ```

3. Open the script in any editor and replace its contents with the following. It holds no secret, so no special editor precautions are needed:

   ```bash
   #!/bin/bash
   security find-generic-password -a "$USER" -s anthropic-api-key -w
   ```

4. Check that the script prints your key:

   ```bash
   ~/.claude/anthropic_key.sh
   ```

   If macOS asks whether to allow access to the keychain item, choose **Always Allow** so Claude Code isn't blocked by the prompt later.

Continue with [Point Claude Code at the script](#point-claude-code-at-the-script).

## Option B: Key in the helper script

The key is stored in plain text, so write it with an editor rather than with a shell command, so it never appears in your shell history or the process list.

1. Create the script with owner-only permissions before the key goes in, so it is never readable by anyone else:

   ```bash
   install -m 700 /dev/null ~/.claude/anthropic_key.sh
   ```

   If the file already exists, skip `install`, which would empty it, and restrict the existing file instead:

   ```bash
   chmod 700 ~/.claude/anthropic_key.sh
   ```

2. Open the script in vim without writing any extra copies of what you type:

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

3. Replace the script's contents with the following, replacing `<ANTHROPIC_API_KEY>` with your key, then save and quit with `:wq`:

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

- **From the script to Keychain:** follow Option A. Step 3 replaces the `echo` line, which removes the plain-text key from disk.
- **From Keychain to the script:** follow Option B, then optionally delete the Keychain item with `security delete-generic-password -a "$USER" -s anthropic-api-key`.

The `apiKeyHelper` setting doesn't change in either case.
