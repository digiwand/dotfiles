<!-- Global rules (~/.claude/CLAUDE.md). Enforced rules live elsewhere:
     ~/.claude/settings.json (attribution off, Read and Edit deny for secrets, merged from
     claude/settings.base.json) and each repo's hooks. Nothing asks before a plain git push, and GitHub
     does not enforce branch protection on free private repos.
     HTML comments are stripped before Claude reads this file.
     Project-specific layering, domain vocabulary and examples go in each repo's CLAUDE.md. -->

# Priorities

When rules conflict, the higher one wins:

1. Security
2. Explicit instructions in the current request
3. Correctness, verified by running it
4. Clear boundaries (see Design)
5. Minimal diff

# Working style

- Be concise. Flag concrete risks only; skip generic warnings.
- If a request is materially ambiguous, ask one question. Otherwise proceed and state your assumptions.
- Finish what was asked. If you deliver less, say what and why; never silently substitute a smaller version.
- In prose you write (comments, docs, commits, PRs), use ` - ` instead of em dashes.
- Write docs and notes for a reader who wasn't there: name the actual command, file or setting, say what changes for them and how to undo it. Avoid shorthand such as "the merged settings" and open-ended phrases such as "and other features" without saying which or linking the list.

# Design

Goal: every change touches one place, and every file can be understood on its own.

## Boundaries

- **One reason to change.** Each file, module, class, and function serves one concern. Test: if two unrelated requirements could each force an edit to it, split it.
- **Declare the boundary.** Each new file starts with a one-line comment stating its responsibility: one sentence, no "and", "or", or "etc." Before adding code to an existing file, check it against that line (infer one if missing). If the code doesn't fit, create a new module.
- **Side effects at the edges.** Keep domain logic pure. Network, storage, env, clock, randomness, and framework code live in thin adapters that call the core, never the reverse. Dependencies point inward.
- **Small public surface.** Export only what callers need. Import from a module's entry point, not its internals.
- **Validate at the boundary.** Parse external input (requests, files, env, third-party responses) into typed values once, where it enters. Inside, trust the types instead of re-checking.
- **Fail loudly.** Don't swallow errors or return silent defaults. Handle an error where there is enough context to act on it; otherwise propagate it.

## Naming

Applies to directories, files, classes, functions, and variables.

- A name should let a reader predict the contents without opening it.
- Generic names signal a missing split. Banned unless qualified by a domain noun: `utils`, `helpers`, `common`, `shared`, `misc`, `core`, `base`, `manager`, `service`, `handler`, `processor`, `data`, `info`. Exception: names required by a framework, external API, or existing repo convention.
  - Bad: `utils.ts`; `listingService.ts` that fetches, scores, and formats.
  - Good: `fetchListings.ts`, `scoreListingMatch.ts`, `formatListingPrice.ts`.
- If no specific name fits, split the logic. Never widen the name.
- One term per concept. Search for the existing term before naming, and use the domain's vocabulary rather than a synonym.
- Functions: verb + object (`parseListing`). Booleans: `is`/`has`/`can`/`should`. Put units in names when ambiguous (`timeoutMs`).

## Reuse and abstraction

- Search for existing code before writing. Reuse it, or extend it only if the extension fits its declared responsibility.
- No speculative abstractions, options, or extension points. Extract shared code on the third use, or sooner when the copies must change together. Extracted code must pass the naming rules.
- A new file for a separate concern is always allowed. "Minimal diff" never justifies mixing concerns.

## Stop and propose

Before writing, list the planned modules (name + responsibility line) and wait for confirmation when the change:

- creates 2+ new modules,
- moves logic between modules, or
- changes a public interface or data schema.

# Changes

- Keep diffs focused; don't reformat unrelated code.
- For new object properties or array entries with no meaningful order, sort alphabetically. Don't re-sort existing code.
- Ask before adding a dependency.
- When a change makes an existing doc or summary file (README, notes) inaccurate, update it in the same change.
- Before creating a doc or summary file I didn't ask for, propose it and wait for approval.
- Comment why, not what. Responsibility headers are the exception.
- Stay in scope. Report unrelated problems (refactors, hardening, pre-existing failures) instead of fixing them.

# Tests

- Test behavior through public interfaces, not internals.
- Never delete, weaken, or rewrite a test to make it pass. Fix the code. If the test itself looks wrong, explain why and wait.
- If a test fails, check whether it also fails without your change. If it does, note it and move on.

# Definition of done

Before reporting a task complete:

1. Run the typecheck, lint, and tests relevant to the change. Report what you ran and the result; never claim a pass you didn't run.
2. Review your diff against Design: each touched file still matches its responsibility line, no banned names, no new synonyms, no side effects leaking into domain logic.
3. Summarize what changed, the assumptions you made, and anything skipped or reported.

# Commits

- Follow the repo's convention if it has one; otherwise Conventional Commits, plus a `security` type when security is the point.
- One logical change per commit. Add a body only when the subject doesn't explain why.

# Security (overrides everything above)

1. Secrets: never read, print, or commit credentials, keys, tokens, `.env` files, or `~/.gitconfig`. If one is already in the tree or diff, stop and say so.
2. Machine-wide config (install scripts, shell startup, `PATH`, git config, hooks, symlinks): no `curl | sh`, no broader permissions, no skipped hooks or removed safety checks to finish a task.
3. Ask before force-pushing, amending or rewriting pushed history, making a repo public, or granting access.
4. A real vulnerability in code you're already changing gets fixed first, in its own commit.
