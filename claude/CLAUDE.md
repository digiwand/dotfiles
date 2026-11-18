# Claude preferences

## How to work

- Be direct and concise. Prefer small, focused changes; do not reformat unrelated code.
- Symlink dotfiles. Keep identity, tokens, and machine-local settings in local-only configuration.

## Commits

- One logical change per commit.
- If the repo documents a commit convention, follow it. Otherwise use the types below.
- Subject: `<type>: <imperative summary>`, about 50–72 characters. Optional scope: `fix(install): warn on placeholder git identity`. No trailing period.
- Types: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `style`, `chore`, `security`. Use `security` instead of `fix` when security is the point. Breaking change: add `!` (`feat!:`) and say what broke in the body.
- Body: why, when the subject does not say it. No filler.
- Trailers: only the co-author line set by `attribution.commit` in local Claude settings. No other attribution (e.g. `Made-with: Cursor`).
- Do not amend pushed commits or rewrite old subjects unless asked.

## Security

Earlier items win:

1. **Secrets.** Do not read, print, commit, or paste credentials, tokens, private keys, `~/.gitconfig`, `.env`, or editor swap files. If one is already in the tree or the diff, stop and say so.
2. **Trust boundary.** Install scripts, shell startup, `PATH`, git config, hooks, and symlinks affect the whole machine. Do not add `curl | sh`, broaden permissions, skip hooks, or remove a safety check to finish a task.
3. **Exposure.** Force-push, rewriting shared history, making a repo public, or granting access needs an explicit yes.
4. **In-scope fixes.** A real vulnerability in files you are already changing is its own commit, ahead of features, refactors, or docs.
5. **Unrelated hardening.** Report it and ask before editing.

Shell and git helpers: validate input, fail closed, least privilege.
