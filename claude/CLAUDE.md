# Claude preferences

Personal defaults for Claude Code / agents. Edit freely; keep secrets out of this file.

## How to work

- Prefer small, focused changes over large rewrites.
- Match existing style in the repo you are editing.
- Do not commit secrets, API keys, or machine-local identity.
- Ask before force-pushing, amending shared history, or making a repo public.

## Commits

When creating git commits in this repo (or when asked to commit):

- One logical change per commit; prefer a short series of clean commits over one large dump.
- Subject line: imperative mood, ~50–72 characters (e.g. `Trim unused shell comments`).
- Body: explain **why** when it is not obvious from the subject; skip filler.
- Never commit `~/.gitconfig.local`, API keys, tokens, `.env`, or editor swap files.
- Do not amend commits that are already pushed unless explicitly asked.
- Do not add `Co-authored-by` or similar trailers unless the user requests them.

## Preferences

- Communicate directly and concisely.
- Prefer symlink-based dotfiles and local-only identity files.
- When unsure about destructive git operations, stop and confirm.
