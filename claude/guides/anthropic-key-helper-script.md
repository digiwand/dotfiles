# Anthropic API Key Helper Script

This guide sets up `~/.claude/anthropic_key.sh`, a helper script that hands Claude Code your Anthropic API key. The [`apiKeyHelper`](https://code.claude.com/docs/en/settings-reference#apikeyhelper) setting in `~/.claude/settings.json` points to the script, and Claude Code uses whatever it prints as the key.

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

Use it when you bill through an API key rather than a subscription and want the key kept out of your environment:

- **The key can live in a secret store.** The script can read from Keychain and/or 1Password instead of holding the key in plain text.
- **Nothing else sees the key.** Only Claude Code runs the script. See [Why not `ANTHROPIC_API_KEY`](#why-not-anthropic_api_key).
- **One setup covers the CLI and the VS Code extension**, since both read `~/.claude/settings.json`.

Use something else when:

- **You have a Claude subscription:** `/login` is simpler and needs no key.
- **It's CI or a container:** store the key in the CI platform's secret store and expose it to the job as `ANTHROPIC_API_KEY`. The helper script doesn't apply there; CI gets its own copy of a key. Create a separate key for CI in the [Anthropic Console](https://console.anthropic.com/settings/keys) rather than reusing your local one, so either can be revoked or rotated without breaking the other, and usage shows up separately.

  For GitHub Actions, running `/install-github-app` in Claude Code sets up the workflow and the repository secret. To add the secret yourself, run `gh secret set ANTHROPIC_API_KEY`, which prompts for the value without echoing it. If you keep the CI key in Keychain under its own item, pipe it in instead, so it never appears on screen or in your shell history:

  ```bash
  security find-generic-password -a "$USER" -s anthropic-api-key-ci -w | gh secret set ANTHROPIC_API_KEY
  ```

  Then reference it in the workflow as `${{ secrets.ANTHROPIC_API_KEY }}`.

### Why not `ANTHROPIC_API_KEY`

Locally, the difference is how the key is delivered, not where it's stored:

- **An exported variable spreads.** Every process started from your shell inherits a copy without asking for it: `npm` install scripts, build tools, dev servers, and anything they start. It also shows up in `env` output and sometimes in crash reports.
- **A profile is the wrong place for a secret.** `export ANTHROPIC_API_KEY=...` in `~/.zshrc` keeps the key in plain text in a file that's often synced or committed. Using `export ANTHROPIC_API_KEY="$(security find-generic-password ...)"` keeps it off disk, but every process still inherits it, and every new shell reads Keychain even when you aren't using Claude.
- **The helper script is called only by Claude Code.** Claude Code runs the script when it needs the key and keeps the output to itself, so no other process gets a copy. With [Option A](#option-a-macos-keychain), the script holds no secret either: it's a `security` command, and the key stays encrypted in Keychain.

For a single run, setting the variable just for that command is fine, since it doesn't outlive the process. Pull the key from Keychain rather than typing it, so it stays out of your shell history:

```bash
ANTHROPIC_API_KEY="$(security find-generic-password -a "$USER" -s anthropic-api-key -w)" claude -p "..."
```

The helper script prevents accidental exposure, not credential theft by code running as you, such as a supply-chain attack through a compromised package. See [Choose where to store the key](#choose-where-to-store-the-key) for what it does and doesn't protect against.

## Using this guide

- First time: [Set up the key](#set-up-the-key).
- Already set up: [Replace the key](#replace-the-key).
- Changing storage: [Switch where the key is stored](#switch-where-the-key-is-stored).
- Done with it: [Remove the key](#remove-the-key).

## Choose where to store the key

| Option | Where the key lives | Use when |
| --- | --- | --- |
| [A: macOS Keychain](#option-a-macos-keychain) (recommended) | Encrypted in your login keychain | You're on macOS |
| [B: Helper script](#option-b-helper-script) | Plain text in `~/.claude/anthropic_key.sh` | You're not on macOS, or Keychain isn't available (for example, over SSH with a locked keychain) |

Keychain is preferred because the key is encrypted at rest and the script holds no secret, so the key can't leak through backups, file syncing, or an accidental commit. Either option keeps the key from other users on the machine, but neither stops a program running as you, such as a malicious package or extension, which can read the script or run `security` itself.

## Set up the key

### 1. Create the helper script

Create it with owner-only permissions before anything goes in, so it is never readable by anyone else:

```bash
install -m 700 /dev/null ~/.claude/anthropic_key.sh
```

If the file already exists, skip `install`, which would empty it, and restrict the existing file instead:

```bash
chmod 700 ~/.claude/anthropic_key.sh
```

### 2. Point Claude Code at the script

1. Set `apiKeyHelper` in `~/.claude/settings.json`:

   ```json
   {
     "apiKeyHelper": "~/.claude/anthropic_key.sh"
   }
   ```

   To add it without touching your other settings, run this. It creates the file if needed and requires `jq` (included with macOS 15 and later):

   ```bash
   f=~/.claude/settings.json; tmp=$(mktemp)
   [ -s "$f" ] || echo '{}' > "$f"
   jq '.apiKeyHelper = "~/.claude/anthropic_key.sh"' "$f" > "$tmp" && cat "$tmp" > "$f"; rm -f "$tmp"
   ```

   If `jq` reports a parse error, the file isn't valid JSON. It's left unchanged, so fix it and run the command again.

2. `ANTHROPIC_API_KEY` takes precedence over `apiKeyHelper`, so unset it if it's in your environment:

   ```bash
   unset ANTHROPIC_API_KEY
   ```

   Also remove it from your shell profile (such as `~/.zshrc` or `~/.bashrc`) if it's set there.

### 3. Store the key

Follow one option from [Choose where to store the key](#choose-where-to-store-the-key): [A: macOS Keychain](#option-a-macos-keychain) or [B: Helper script](#option-b-helper-script).

#### Option A: macOS Keychain

1. Add the key to Keychain:

   ```bash
   security add-generic-password -U -a "$USER" -s anthropic-api-key -w
   ```

   With nothing after `-w`, `security` prompts for the key twice (once to confirm), so it stays out of your shell history and the process list. `-U` creates the item if it doesn't exist and replaces it if it does.


   **With 1Password CLI:** if the key is stored in 1Password, read it with [`op read`](https://developer.1password.com/docs/cli/reference/commands/read/) and skip the prompts:

   ```bash
   security add-generic-password -U -a "$USER" -s anthropic-api-key \
     -w "$(op read "op://<vault-name>/<item-name>/password")"
   ```

   This keeps the key out of your shell history, but it's passed as a command-line argument, so it's briefly visible in the process list while the command runs. Use the prompt version if that matters on your machine.

2. Write the script. It holds no secret, so a shell command is safe here, and it avoids an editor saving undo, swap, or backup copies of whatever the file held before:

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

#### Option B: Helper script

The key is stored in plain text. Write it with an editor rather than a shell command, so it never appears in your shell history or the process list.

1. Open the script in vim without writing any extra copies of what you type:

   ```bash
   vim --clean -n ~/.claude/anthropic_key.sh
   ```

   - `--clean` ignores your vimrc and plugins, so settings like persistent undo or backup files can't save the key elsewhere. It also skips the viminfo file, so the key isn't saved in vim's register or command history.
   - `-n` skips the swap file, so the key isn't written to a second file while you edit.

   `--clean` requires Vim 8.0.1554 or later. To check, run `vim --clean --version > /dev/null && echo "supported"`. If it prints an error instead of `supported`, use this instead:

   ```bash
   vim -n -i NONE -c 'set noundofile nobackup' ~/.claude/anthropic_key.sh
   ```

2. Replace the script's contents with the following, replacing `<ANTHROPIC_API_KEY>` with your key, then save and quit with `:wq`:

   ```bash
   #!/bin/bash
   echo "<ANTHROPIC_API_KEY>"
   ```

Keep this file out of any synced or version-controlled folder, such as a dotfiles repo.

### 4. Verify the connection

1. Start Claude in a new session so it picks up the key.
2. Run `/status`. It should show `apiKeyHelper` as the source of the API key.

## Replace the key

1. Check which option the script uses, without printing its contents:

   ```bash
   grep -q '^security ' ~/.claude/anthropic_key.sh && echo "Keychain" || echo "Key in script"
   ```

2. Store the new key:
   - **Keychain:** replace the stored key. The script doesn't change.

     ```bash
     security add-generic-password -U -a "$USER" -s anthropic-api-key -w
     ```

     Or, if the key is in 1Password (see [Option A](#option-a-macos-keychain) step 1 for the tradeoff):

     ```bash
     security add-generic-password -U -a "$USER" -s anthropic-api-key \
       -w "$(op read "op://<vault-name>/<item-name>/password")"
     ```

     Then check it with `~/.claude/anthropic_key.sh | cut -c1-7`, which should print `sk-ant-`.
   - **Key in script:** open the script as in [Option B](#option-b-helper-script) step 1 and replace the key inside the `echo` line. On macOS, consider [switching to Keychain](#switch-where-the-key-is-stored) instead.

3. [Verify the connection](#4-verify-the-connection).

4. Once the new key works, delete the old key in the [Anthropic Console](https://console.anthropic.com/settings/keys) so it can't be used if a copy survives somewhere.

The `apiKeyHelper` setting and `ANTHROPIC_API_KEY` steps don't need repeating unless something changed.

## Switch where the key is stored

The `apiKeyHelper` setting doesn't change in either direction.

- **Script to Keychain:** follow [Option A](#option-a-macos-keychain). Its step 2 overwrites the `echo` line, removing the plain-text key from the script. Backups or Time Machine snapshots may still hold the old file, so consider creating a new key in the [Anthropic Console](https://console.anthropic.com/settings/keys), storing that one in Keychain, and deleting the old one.
- **Keychain to script:** follow [Option B](#option-b-helper-script), then delete the Keychain item as in [Remove the key](#remove-the-key) step 1.

## Remove the key

1. If the key is in Keychain, delete the item:

   ```bash
   security delete-generic-password -a "$USER" -s anthropic-api-key
   ```

   It prints `password has been deleted.` followed by the item's attributes; the key itself isn't shown. If it reports that the item could not be found, there was nothing to delete.

2. To remove the setup entirely, delete the script and remove the `"apiKeyHelper"` line from `~/.claude/settings.json`. Skip this if you're switching to Option B, which still uses the script.

   ```bash
   rm ~/.claude/anthropic_key.sh
   ```

3. If the key won't be used anywhere else, delete it in the [Anthropic Console](https://console.anthropic.com/settings/keys) so it can't be used even if a copy survives somewhere.
