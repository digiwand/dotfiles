# Anthropic API Key Helper Script

This guide sets up `~/.claude/anthropic_key.sh`, a helper script that hands Claude Code your Anthropic API key. The [`apiKeyHelper`](https://code.claude.com/docs/en/settings-reference#apikeyhelper) setting in `~/.claude/settings.json` points to the script, and Claude Code uses whatever the script prints as the key.

## Using this guide

- Deciding between auth methods: [Ways to authenticate Claude Code](#ways-to-authenticate-claude-code).
- First time: [Set up the key](#set-up-the-key).
- Already set up: [Replace the key](#replace-the-key).
- Changing storage: [Switch where the key is stored](#switch-where-the-key-is-stored).
- Done with it: [Remove the setup](#remove-the-setup).

## Ways to authenticate Claude Code

The helper script is one of several options. See [Authentication](https://code.claude.com/docs/en/authentication) for the full list.

| Method | How | Notes |
| --- | --- | --- |
| Subscription login | `/login` or `claude auth login` | Uses a Claude subscription (Pro, Max, Team, Enterprise), not an API key. Credentials are stored in the macOS Keychain. |
| Console login | `claude auth login --console` | Bills to an Anthropic Console account without a key for you to manage. |
| Environment variable | `export ANTHROPIC_API_KEY=...` | Simplest for CI and one-off runs. In interactive mode, Claude Code asks once whether to use it. |
| Helper script | `apiKeyHelper` → `~/.claude/anthropic_key.sh` | This guide. |
| Long-lived OAuth token | `claude setup-token`, then `CLAUDE_CODE_OAUTH_TOKEN` | A subscription token for headless use, such as CI. |

**Cursor Settings > Models > API Keys** configures Cursor's own built-in models. It doesn't apply to Claude Code, including the Claude Code extension running in Cursor, which uses the methods above.

When more than one is set, `ANTHROPIC_API_KEY` wins over `apiKeyHelper`, and both win over `/login`.

### When to use the helper script

Use it when you pay with an API key rather than a subscription, on your own machine:

- **The key can be encrypted at rest.** The script can read the key from the macOS Keychain, so no file holds it in plain text. You can copy it into Keychain from 1Password.
- **Only Claude Code gets the key.** See [Why not `ANTHROPIC_API_KEY`](#why-not-anthropic_api_key).
- **One setup covers the CLI and the VS Code extension**, since both read `~/.claude/settings.json`.

Use something else when:

- **You have a Claude subscription:** `/login` is simpler and needs no key.
- **It's CI or a container:** see [CI and containers](#ci-and-containers).

### Why not `ANTHROPIC_API_KEY`

On your own machine, the difference is how the key is delivered, not where it's stored:

- **An exported variable spreads.** Every process started from your shell inherits a copy without asking for it: `npm` install scripts, build tools, dev servers, and anything they start. It also shows up in `env` output and sometimes in crash reports.
- **A shell profile is the wrong place for a secret.** `export ANTHROPIC_API_KEY=...` in `~/.zshrc` keeps the key in plain text in a file that's often synced or committed. `export ANTHROPIC_API_KEY="$(security find-generic-password ...)"` keeps it off disk, but every process still inherits it, and every new shell reads Keychain even when you aren't using Claude.
- **The helper script is run only by Claude Code.** Claude Code runs the script when it needs the key and keeps the output to itself, so no other process gets a copy. With [Option A](#option-a-macos-keychain), the script holds no secret either: it contains a `security` command, and the key stays encrypted in Keychain.

For a single run, setting the variable for just that command is fine, since it ends with the process. Pull the key from Keychain rather than typing it, so it stays out of your shell history:

```bash
ANTHROPIC_API_KEY="$(security find-generic-password -a "$USER" -s anthropic-api-key -w)" claude -p "..."
```

The helper script prevents accidental exposure, not credential theft by code running as you, such as a supply-chain attack through a compromised package. See [Store the key](#3-store-the-key) for what each option protects against.

### CI and containers

The helper script isn't used in CI. Store the key in the CI platform's secret store and expose it to the job as `ANTHROPIC_API_KEY`.

Create a separate key for CI in the [Anthropic Console](https://console.anthropic.com/settings/keys) rather than reusing your local one. Either key can then be revoked or rotated without breaking the other, and their usage shows up separately.

For GitHub Actions, do one of these:

- **Let Claude Code set it up:** run `/install-github-app` in Claude Code. It creates the workflow and the repository secret.
- **Add the secret yourself:** run `gh secret set ANTHROPIC_API_KEY` and paste the key at the prompt, which doesn't echo it. If you keep the CI key in Keychain under its own item, pipe it in instead, so it never appears on screen:

  ```bash
  security find-generic-password -a "$USER" -s anthropic-api-key-ci -w | gh secret set ANTHROPIC_API_KEY
  ```

  Then reference it in the workflow as `${{ secrets.ANTHROPIC_API_KEY }}`.

## Set up the key

### 1. Point Claude Code at the script

1. Add the `apiKeyHelper` setting to `~/.claude/settings.json`. When you're done, the file should contain this inside its top-level braces, alongside any other settings:

   ```json
   {
     "apiKeyHelper": "~/.claude/anthropic_key.sh"
   }
   ```

   You can edit the file by hand, or run this command to add the setting for you. It keeps your other settings, creates the file if needed, and requires `jq`, which is included with macOS 15 and later:

   ```bash
   f=~/.claude/settings.json; tmp=$(mktemp)
   [ -s "$f" ] || echo '{}' > "$f"
   jq '.apiKeyHelper = "~/.claude/anthropic_key.sh"' "$f" > "$tmp" && cat "$tmp" > "$f"; rm -f "$tmp"
   ```

   If `jq` reports a parse error, the file isn't valid JSON and was left unchanged. Fix it and run the command again.

2. Make sure `ANTHROPIC_API_KEY` isn't set. It takes precedence over `apiKeyHelper`, so the script would be ignored. Check without printing the key:

   ```bash
   [ -n "${ANTHROPIC_API_KEY+x}" ] && echo "set" || echo "not set"
   grep -l ANTHROPIC_API_KEY ~/.zshrc ~/.zprofile ~/.bashrc ~/.bash_profile ~/.profile 2>/dev/null
   ```

   If the first line prints `set`, run `unset ANTHROPIC_API_KEY`. If the second line lists any files, remove the `ANTHROPIC_API_KEY` line from each, then open a new terminal.

### 2. Create the helper script

Create the script with owner-only permissions before anything goes in, so no other user can read it. If it already exists, it's left as is and only its permissions are restricted:

```bash
[ -e ~/.claude/anthropic_key.sh ] || install -m 700 /dev/null ~/.claude/anthropic_key.sh
chmod 700 ~/.claude/anthropic_key.sh
```

### 3. Store the key

Choose one option:

| Option | Where the key lives | Use when |
| --- | --- | --- |
| [A: macOS Keychain](#option-a-macos-keychain) (recommended) | Encrypted in your login keychain | You're on macOS |
| [B: Plain text in the script](#option-b-plain-text-in-the-script) | In `~/.claude/anthropic_key.sh`, unencrypted | You're not on macOS, or Keychain isn't available (for example, over SSH with a locked keychain) |

Keychain is preferred because the key is encrypted at rest and the script holds no secret, so the key can't leak through backups, file syncing, or an accidental commit. Both options keep the key from other users on the machine. Neither stops a program running as you, such as a malicious package or extension, which can read the script or run `security` itself.

#### Option A: macOS Keychain

1. Add the key to Keychain. Run one of these. Both keep the key out of your shell history; they differ in where else it might show up:

   - **Paste the key at a prompt:**

     ```bash
     security add-generic-password -U -a "$USER" -s anthropic-api-key -w
     ```

     `security` asks for the key twice to confirm it. The key never appears in the process list. If you copy it to paste it, a clipboard manager or synced clipboard may keep a copy.

   - **Copy it from 1Password** with the [1Password CLI](https://developer.1password.com/docs/cli/reference/commands/read/), signed in:

     ```bash
     security add-generic-password -U -a "$USER" -s anthropic-api-key \
       -w "$(op read "op://<vault-name>/<item-name>/password")"
     ```

     Replace `op://<vault-name>/<item-name>/password` with your item's secret reference. In 1Password, open the item, select the field's menu, and choose **Copy Secret Reference**. The key never touches the clipboard, but it's passed as an argument, so it's briefly visible in the process list while the command runs.

   `-U` replaces the item if it already exists, so either command also works for replacing the key later.

2. Write the script. It holds no secret, so a shell command is safe here. Using `printf` instead of an editor also avoids undo, swap, or backup files of what the script held before:

   ```bash
   printf '#!/bin/bash\nsecurity find-generic-password -a "$USER" -s anthropic-api-key -w\n' > ~/.claude/anthropic_key.sh
   ```

   The script should now contain exactly:

   ```bash
   #!/bin/bash
   security find-generic-password -a "$USER" -s anthropic-api-key -w
   ```

   `$USER` stays as written; the script looks it up each time it runs.

3. Check that the script can read the key, without printing it:

   ```bash
   ~/.claude/anthropic_key.sh | cut -c1-7
   ```

   It should print `sk-ant-`. If macOS asks whether to allow access to the keychain item, choose **Always Allow** so the prompt doesn't block Claude Code later. If it prints an error saying the item could not be found, repeat step 1 of this option.

#### Option B: Plain text in the script

The key is stored unencrypted in the script. Write it with an editor, not a shell command, so it never appears in your shell history or the process list.

1. Open the script in vim without writing any extra copies of what you type:

   ```bash
   vim --clean -n ~/.claude/anthropic_key.sh
   ```

   - `--clean` ignores your vimrc and plugins, so settings like persistent undo or backup files can't save the key elsewhere. It also skips the viminfo file, so the key isn't saved in vim's register or command history.
   - `-n` skips the swap file, so the key isn't written to a second file while you edit.

   `--clean` requires Vim 8.0.1554 or later. If vim reports `--clean` as an unknown option, use this instead:

   ```bash
   vim -n -i NONE -c 'set noundofile nobackup' ~/.claude/anthropic_key.sh
   ```

2. Replace the script's entire contents with the following, with your key in place of `<ANTHROPIC_API_KEY>`. Then save and quit with `:wq`:

   ```bash
   #!/bin/bash
   echo "<ANTHROPIC_API_KEY>"
   ```

3. Check that the script prints the key, without showing it:

   ```bash
   ~/.claude/anthropic_key.sh | cut -c1-7
   ```

   It should print `sk-ant-`.

Leave the script in `~/.claude`. Don't move or copy it into a synced or version-controlled folder, such as a dotfiles repo.

### 4. Verify the connection

Check which credential Claude Code uses, either way:

- **Without a session:** in a terminal, run the following. `authMethod` should be `api_key_helper`.

  ```bash
  claude auth status
  ```

- **In a session:** run `/status`. It should show `apiKeyHelper` as the API key source. Use a session started after setup, since a session checks for credentials when it starts.

If it shows `api_key` (`ANTHROPIC_API_KEY`) instead, the variable is still set; repeat [step 1](#1-point-claude-code-at-the-script) part 2. If Claude Code reports that the `apiKeyHelper` script is failing, run the check from step 3 of your option.

## Replace the key

You don't need to repeat setup steps 1 and 2.

1. Check which option the script uses, without printing its contents:

   ```bash
   grep -q '^security ' ~/.claude/anthropic_key.sh && echo "Keychain" || echo "Plain text"
   ```

2. Store the new key:

   - **`Keychain`:** run either command from [Option A](#option-a-macos-keychain) step 1. The script doesn't change.
   - **`Plain text`:** open the script as in [Option B](#option-b-plain-text-in-the-script) step 1 and replace the key inside the quotes on the `echo` line. On macOS, consider [switching to Keychain](#switch-where-the-key-is-stored) instead.

3. Check it with `~/.claude/anthropic_key.sh | cut -c1-7`, which should print `sk-ant-`.

4. [Verify the connection](#4-verify-the-connection).

5. Once the new key works, delete the old key in the [Anthropic Console](https://console.anthropic.com/settings/keys) so a leftover copy can't be used.

## Switch where the key is stored

The `apiKeyHelper` setting stays the same in both directions.

- **Plain text to Keychain:** follow [Option A](#option-a-macos-keychain). Its step 2 overwrites the script, which removes the plain-text key. Backups or Time Machine snapshots may still hold the old file, so for this switch, use a new key: create one in the [Anthropic Console](https://console.anthropic.com/settings/keys), store it in Keychain, then delete the old one in the Console.
- **Keychain to plain text:** follow [Option B](#option-b-plain-text-in-the-script), then delete the Keychain item:

  ```bash
  security delete-generic-password -a "$USER" -s anthropic-api-key
  ```

## Remove the setup

1. If the key is in Keychain, delete the item:

   ```bash
   security delete-generic-password -a "$USER" -s anthropic-api-key
   ```

   It prints `password has been deleted.` followed by the item's attributes, but not the key. If it reports that the item could not be found, there was nothing to delete.

2. Delete the script:

   ```bash
   rm ~/.claude/anthropic_key.sh
   ```

3. Remove the `apiKeyHelper` setting, keeping your other settings:

   ```bash
   f=~/.claude/settings.json; tmp=$(mktemp)
   jq 'del(.apiKeyHelper)' "$f" > "$tmp" && cat "$tmp" > "$f"; rm -f "$tmp"
   ```

   Without `jq`, delete the `"apiKeyHelper"` line by hand, and fix any comma left behind so the file stays valid JSON.

4. If the key isn't used anywhere else, delete it in the [Anthropic Console](https://console.anthropic.com/settings/keys) so a leftover copy can't be used.
