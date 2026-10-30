# Setting Up an Anthropic API Key

Claude Code can get your API key from a helper script: the `apiKeyHelper` setting in `~/.claude/settings.json` points to `~/.claude/anthropic_key.sh`, and Claude Code uses whatever the script prints as the key. Write the key into the script with an editor rather than with a shell command, so it never appears in your shell history or the process list.

> If the setup is already done and you only need to add or replace the key, see [Updating an Anthropic API Key](updating-an-anthropic-api-key.md).

## Store the key in a helper script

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

3. Add the following, replacing `<ANTHROPIC_API_KEY>` with your key, then save and quit with `:wq`:

   ```bash
   #!/bin/bash
   echo "<ANTHROPIC_API_KEY>"
   ```

## Point Claude Code at the script

4. Add `apiKeyHelper` to `~/.claude/settings.json`. This file holds only the path to the script, not the key, so you can edit it normally.

   If the file doesn't exist yet, create it with this content:

   ```json
   {
     "apiKeyHelper": "~/.claude/anthropic_key.sh"
   }
   ```

   If it already exists, add the `"apiKeyHelper"` line inside the top-level braces, alongside your other settings. Put a comma between it and any neighboring entries so the file stays valid JSON.

5. If `ANTHROPIC_API_KEY` is set in your shell environment, unset it, because it takes precedence over `apiKeyHelper`:

   ```bash
   unset ANTHROPIC_API_KEY
   ```

   Also remove it from your shell profile (such as `~/.zshrc` or `~/.bashrc`) if it's set there.

## Verify the connection

6. Start Claude in a new session so it picks up the key.

7. In that session, run `/status`. It should show `apiKeyHelper` as the source of the API key.

## Optional: store the key in macOS Keychain

On macOS, you can keep the key in Keychain so the helper script contains no secret. This replaces steps 1–3; steps 4–7 stay the same.

1. Add the key to Keychain:

   ```bash
   security add-generic-password -a "$USER" -s anthropic-api-key -w
   ```

   With nothing after `-w`, `security` prompts for the key, so it stays out of your shell history and the process list.

2. Create the script with owner-only permissions (or run `chmod 700` on it if it already exists):

   ```bash
   install -m 700 /dev/null ~/.claude/anthropic_key.sh
   ```

3. Open the script in any editor and add the following. It holds no secret, so the vim flags above aren't needed:

   ```bash
   #!/bin/bash
   security find-generic-password -a "$USER" -s anthropic-api-key -w
   ```
