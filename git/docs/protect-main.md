# Protect main on GitHub Free private repos

This guide keeps `main` changing only through merged pull requests, on private repos owned by a GitHub Free personal account where AI automation works from a second account.

## Using this guide

- Deciding on an approach: [Why not branch protection](#why-not-branch-protection).
- Setting up a repo: [Set up a repo](#set-up-a-repo).
- Checking it works: [Test it](#test-it).
- Planning around limits: [Actions minutes](#actions-minutes).

## Why not branch protection

GitHub Free doesn't enforce branch protection or rulesets on private repos. GitHub Pro (about $4/month on the owning account) does, and it's the only way to truly block a push. Without it, this guide uses two layers:

| Layer | Where it runs | Catches | Misses |
| --- | --- | --- | --- |
| `pre-push` hook | Each local clone | `git push` to `main`, before anything reaches GitHub | `--no-verify`, clones where the hook isn't turned on, cloud agents, web and API edits |
| `protect-main` workflow | GitHub Actions | Any push to `main` that didn't come from a merged PR, from any account or tool | `[skip ci]` commits, a second direct push made before the first is reverted, and every push once Actions minutes run out. It fails on a force push but can't revert it. It can't revert changes to workflow files. It also acts only after the push lands. |

The hook stops mistakes early. The workflow is the backstop: it reverts `main` and fails the run, so GitHub emails you.

## Set up a repo

Do steps 1 and 3 once per repo, and step 2 in every clone.

With [digikit](../../plugins/digikit/README.md#adopt), `digikit-adopt` adds the workflow and hook of step 1 and does step 2 (run it in each clone; its hooks run from a copy outside the repo, not from `.githooks`). You still add the agent rule, merge, and do step 3.

### 1. Add the workflow, hook, and agent rule

In one PR, add:

- **The workflow:** copy [`.github/workflows/protect-main.yml`](../../.github/workflows/protect-main.yml) to the same path.
- **The hook:** copy [`.githooks/pre-push`](../../.githooks/pre-push) to the same path. Git never tracks anything inside `.git/`, so the hook lives in a tracked folder instead. Make it executable:

  ```bash
  chmod +x .githooks/pre-push
  ```

  `+x` with no `u`, `g` or `o` lets everyone on the machine run the file: you (owner), your group and all other users, minus anything your umask holds back. Git records only that the file is executable, not who can run it, so every clone gets it executable for that machine's users. The hook holds no secrets, so this is safe.
- **The agent rule:** add this line to the repo's `CLAUDE.md` or `AGENTS.md`. It isn't enforced, but it stops most mistakes before the hook or workflow has to:

  ```markdown
  Never push to main. Work on a branch and open a pull request.
  ```

Merge the PR. The workflow only runs once it's on `main`.

On every push to `main`, the workflow:

1. Looks for a PR whose merge into `main` produced the pushed commit, retrying for about 60 seconds while GitHub links them.
2. If it finds none, adds a commit that restores `main` to its file tree from before the push. The reverted commits stay in history.
3. Fails the run, so GitHub emails you.

To get alerts without reverts, set `AUTO_REVERT: "false"` in the workflow. The revert is pushed with `GITHUB_TOKEN`, which doesn't start other workflows, so it can't loop. Force pushes aren't reverted: the run fails, and you fix `main` yourself. Two direct pushes in quick succession can leave the changes on `main`: both runs fail, so check `main` after either email.

### 2. Turn on the hook in each clone

Git won't turn on hooks just because you cloned. In every clone that pushes, including the automation account's, run once:

```bash
git config core.hooksPath .githooks
```

Check a clone with `git config --get core.hooksPath`, which should print `.githooks`.

For that repo, Git now reads hooks only from `.githooks/` and ignores `.git/hooks/`. Move any other hooks you rely on into `.githooks/`.

Keep the setting per repo. A global `core.hooksPath` replaces every repo's own hooks, such as husky's, and changes git behavior across the whole machine.

### 3. Give the automation account access

Do this last, once steps 1 and 2 are in place, since this is the step that lets the automation push.

Add the automation account as a collaborator (**Settings > Collaborators**) only on the repos it should work on. A collaborator on a personal repo has write access, so it can push to `main`, which the workflow covers. It can't delete the repo or change its settings.

Its credentials reach only the repos it's a collaborator on, plus its own. Keep anything else out of that account.

Use an SSH key or a classic personal access token with the `repo` scope. [Fine-grained tokens don't support contributing as a collaborator](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations) to another account's repos.

## Test it

After the step 1 PR is merged, in a clone with the hook turned on:

1. On `main`, commit a small change to a file. Don't use an empty commit: with no file changes, the revert has nothing to commit and its step fails.
2. Run `git push origin main`. The hook should print `Direct push to main is blocked.` and push nothing.
3. Run `git push --no-verify origin main` to skip the hook.
4. Check that the **Protect main** run fails, GitHub emails you, and a `Revert direct push to main` commit appears on `main`.
5. Run `git pull` to bring the revert into your clone.

## Actions minutes

GitHub Free includes 2,000 Actions minutes a month for private repos, shared across all private repos of the account that owns them. Public repos are unlimited. Each job is rounded up to a whole minute. Check current numbers under **Settings > Billing and plans**.

The workflow runs on GitHub's own Linux machines (`runs-on: ubuntu-latest`), so there's no runner to set up. Each run costs about:

- **1 minute** per PR merge.
- **2 minutes** per direct push.

With the default $0 spending limit, running out costs nothing, but jobs stop until the month resets, and protection stops with them. If automation merges often, keep an eye on usage.

Self-hosted runners have no minute limit, but workflow code runs on your machine. With AI-written changes in the repo, that's a bigger risk than the minutes are worth.
