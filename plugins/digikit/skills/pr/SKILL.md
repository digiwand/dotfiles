---
name: pr
description: Push the current branch and open or update its pull request, with a review and the check result.
disable-model-invocation: true
argument-hint: "[--base <branch>] [PR title]"
allowed-tools: Bash(git status) Bash(git branch --show-current) Bash(gh pr view *)
---

# Pull request

Pushing and creating the PR are left out of `allowed-tools` on purpose, so the user approves each one.

0. **Arguments.** If `$ARGUMENTS` starts with `--base`, the base is the one word after it, for a PR stacked on an unmerged branch, and the rest is the title. Otherwise the base is `main` and all of `$ARGUMENTS` is the title. Stop unless the base is a plain branch name: only letters, digits and `._/-`, not starting with `-`. Run `git fetch origin -- <base>`, keeping the `--`, and stop if it fails.
1. **Branch.** Run `git branch --show-current`. Stop if it's `main` or empty (detached). Stop if `git status --short` shows uncommitted changes, and ask what to do with them.
2. **Commits.** Every subject in `git log --oneline origin/<base>..HEAD` must follow the repo's convention, otherwise Conventional Commits. Merge commits are fine. Ask before rewriting anything.
3. **Check.** Run the `check` command in `.claude/digikit.json` and stop if it fails. With no such file, run the checks the repo documents, or say in the PR that there are none.
4. **Review.** Take the first case that applies:
   - **Docs only:** read the diff yourself.
   - **Already reviewed:** `## Review` in an existing PR's body (`gh pr view --json body`) leads with a review of HEAD. Skip this step.
   - **Otherwise:** spawn the `digikit:reviewer` agent with `origin/<base>` as the base and, as its spec, the issue or the user's request if you have one.
     - Run it on Opus (`model: opus`) when the branch changes the harness or more than 10 files.
     - Never tell it to skip or downgrade a finding.

   Unless already reviewed, also run the `security-review` skill when the branch changes anything under `.claude/`, `.githooks/`, `.github/` or a path the repo's CLAUDE.md marks for security review, docs included. Count each finding it keeps as a must-fix.

   If the verdict is fix needed, stop before pushing: show the must-fixes and ask how to proceed. If the user says to go ahead anyway, record that in the verdict.
5. **Push.** `git push -u origin HEAD`. Never `--force`, never `--no-verify`, never to `main`.
6. **Pull request.** If `gh pr view` finds one for this branch, update its body with `gh pr edit`, keeping earlier `## Review` lines. Otherwise run `gh pr create --base <base>`, titled with the title argument or, if empty, one line that summarizes the whole branch, in the same convention as its commits and at most 72 characters. Write the body with the Write tool to a new file in a temp folder outside the repo, then pass its absolute path with `--body-file <path>`. Run the `gh` command on its own, with no heredoc, redirect, `cd` or chained command: any of these can keep it inside the sandbox, where it fails. The body:

   ```markdown
   ## Summary
   <one sentence, then the smallest sketch that makes the point, if one helps: pseudocode, a call or file tree, a diff, or a Mermaid diagram>

   ## Changes
   - …

   ## Why
   - …

   ## Screenshots
   <for UI changes only: the paths of the images to attach, one per line>

   ## Testing
   **Checks:** <the command and the commit it passed on>

   **Verified by hand:**
   - <what was done → its result>

   ## Risks
   **Door:** <two-way or one-way> · **Blast radius:** <a few words>

   **To verify:**
   - [ ] <the step to take → the expected result>

   ## Review
   <verdict and the commit it ran on>
   ```

   When a change adds, removes or rewires how parts connect, make the Summary sketch a Mermaid diagram of only those parts. List only screenshots that exist and checks you actually ran. Put each fact in one section only, and leave out a section or line with nothing to say. A door is one-way when a merge can't simply be reverted.
7. **Reply** with the PR URL, the review's verdict, and one line on what's left to verify.
