---
name: feature
description: Build a feature with parallel agents, from an approved plan to a draft pull request. Run it yourself with the goal.
disable-model-invocation: true
argument-hint: "[goal]"
allowed-tools: Bash(gh pr view *) Bash(git worktree list)
---

# Feature: $ARGUMENTS

You are the lead. You coordinate; the implementers write the code. Keep your own context small: delegate the reading, building and reviewing, and keep only the agents' reports.

## 0. Preflight

- `git status --short` must be clean. If it isn't, stop and ask.
- `.claude/digikit.json` must exist and name a `check`. `.claude/settings.json` must set `worktree.baseRef` to `head`, or the units branch from the default branch instead of this one. If either is missing, stop and say so.
- Note `git branch --show-current`. This branch is the integration branch: units branch from its latest commit and merge back into it.
- **Ledger.** Keep the run's state in `.git/digikit/feature-<branch>.md`, with each `/` in the branch name written as `-`. If it exists, read it and `git log` before anything else and resume from them, not from memory. Once the branch exists, append one line whenever state changes: plan approved, unit started (agent id, branch, worktree), each review's verdict and commit, each fix round, each merge, each should-fix.

## 1. Plan, then wait

Spawn `digikit:planner` with the goal and any constraints. Show the user its plan as returned, plus one line on cost: each implementer is a separate agent with its own token use.

**Stop here until the user approves.** Apply their changes. Anything under "Needs your OK" needs an explicit yes. If you started on `main`, create the plan's branch now (`git switch -c <branch>`).

## 2. Foundation first

Add each approved dependency yourself on this branch and commit it with the lockfile: implementers install only what's committed.

If the plan has a unit 0, spawn one `digikit:implementer` for it alone and wait. Verify and review it as in step 4, merge it with `git merge --no-ff <unit-branch>`, and run the check. The other units start from this commit.

## 3. Build in parallel

For each wave, spawn one `digikit:implementer` per unit in a single message, at most 3 at a time. Give each, verbatim from the plan: unit id, goal, files it owns, files it reads, "done when", and the user's approvals.

## 4. Verify and review each unit as it reports

- **Status:** **done:** go on. **done with concerns:** pass them to the reviewer. **blocked** or **needs context:** answer with `SendMessage`. A file the unit doesn't own, an approval or a refused command is the user's call: ask them, and don't run the refused command for the implementer.
- **Scope:** `git diff --name-only HEAD...<unit-branch>` must list only files the unit owns. Any other file is a must-fix.
- **Review:** spawn `digikit:reviewer` with the worktree path, this branch as the base, the unit's goal and "done when" verbatim as its spec, and the implementer's report. Never tell it to skip or downgrade a finding; if you think one is wrong, tell the user.

Send each must-fix back to the **same** implementer with `SendMessage`, so it keeps its context and worktree. Each fix round ends with a re-review whose base is the commit the last review ran on and whose spec is the open must-fixes, verbatim. Allow at most 2 rounds per unit, then stop and show the user what's still open.

## 5. Integrate

Merge each passing unit, one at a time, with `git merge --no-ff <unit-branch>`. A conflict means two units shared a file: stop and ask. After the last merge, run the check.

## 6. Review the whole branch

Spawn one `digikit:reviewer` on Opus (`model: opus`) on this branch with `main` as the base, and as its spec the goal and every unit's "done when", plus the ledger's should-fixes to sort. If the branch changes anything under `.claude/`, `.githooks/`, `.github/` or a path the repo's CLAUDE.md marks for security review, also run the `security-review` skill and treat each finding it keeps as a must-fix.

For these must-fixes, spawn one fresh implementer that owns exactly the files they name, verify and review it as in step 4, merge it and run the check. Allow at most 2 rounds. Every later change the user asks for goes the same way.

## 7. Open a draft pull request

**Ask first:** approving the plan didn't approve pushing. Show which units merged, the check result and the review's verdict, and stop until the user says yes.

Then follow steps 1–6 of the pull request skill (read `../pr/SKILL.md` from this skill's folder), skipping its review because step 6 here did it, with `--draft` on `gh pr create`. Put every unit's To verify lines under Risks.

## 8. Hand off

Tell the user, in under 150 words: the draft PR's URL (or the branch name, if they declined the push), which units merged, the check result, the review's verdict, and what only a person can check.

Then remove each merged unit's worktree with `git worktree remove <path>` and its branch with `git branch -d <branch>`. Never use `-D` or `--force`.
