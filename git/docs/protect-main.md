# Protect main on GitHub Free private repos

This guide keeps `main` changing only through merged pull requests on private repos owned by a GitHub Free personal account. It's meant for repos where AI automation pushes from a second account.

## Using this guide

- Deciding on an approach: [Why not branch protection](#why-not-branch-protection).
- Setting up a repo: [Set up a repo](#set-up-a-repo).
- Checking it works: [Test it](#test-it).
- Planning around limits: [Actions minutes](#actions-minutes).

## Why not branch protection

GitHub Free doesn't enforce branch protection or rulesets on private repos. GitHub Pro (about $4/month on the owning account) does, and it's the only way to truly block a push. Without it, this guide uses two layers:

| Layer | Where it runs | Catches | Misses |
| --- | --- | --- | --- |
| `pre-push` hook | Your local clone | `git push` to `main` from that clone, before anything lands | `--no-verify`, fresh clones, cloud agents, web and API edits |
| `protect-main` workflow | GitHub Actions | Any push to `main` that didn't come from a merged PR, from any account or tool | Nothing, but it acts after the push has already landed |

The hook keeps mistakes off GitHub. The workflow is the backstop for anything that gets past the hook: it reverts `main` and fails the run, so GitHub emails you.

A collaborator on a personal repo has write access, so the automation account can push to `main`, though it can't delete the repo. The workflow is what covers that account.

## Set up a repo

Do this once per private repo.

### 1. Add the workflow

Copy [`.github/workflows/protect-main.yml`](../../.github/workflows/protect-main.yml) into the repo at the same path, then merge it through a PR. It only starts working once it's on `main`.

On every push to `main`, the workflow:

1. Looks for the merged PR that the pushed commit belongs to, retrying for up to 60 seconds while GitHub links them.
2. If it finds none, restores `main` to the file tree from before the push in a new commit. The reverted commits stay in history.
3. Fails the run, so GitHub sends you an email.

To get alerts without reverts, set `AUTO_REVERT: "false"` in the workflow.

Limits:

- The revert commit is pushed with `GITHUB_TOKEN`, which doesn't start other workflows, so it can't loop.
- Force pushes and new branches aren't reverted. The run logs an error, and you fix `main` yourself.

### 2. Add the pre-push hook

Git never tracks anything inside `.git/`, so the hook lives in a tracked `.githooks/` folder instead.

1. Copy [`.githooks/pre-push`](../../.githooks/pre-push) into the repo at the same path, keep it executable, and merge it through a PR:

   ```bash
   chmod +x .githooks/pre-push
   ```

2. In every clone that pushes, including clones made under the automation account, turn it on once:

   ```bash
   git config core.hooksPath .githooks
   ```

Git won't turn on hooks just because you cloned, so each new clone needs step 2 again. Check whether a clone has it with `git config --get core.hooksPath`, which should print `.githooks`.

With this setting, Git reads hooks only from `.githooks/` and ignores `.git/hooks/` for that repo. Move any other hooks you rely on into `.githooks/`.

Keep the setting per repo. Don't set a global `core.hooksPath` to share the hook across repos. It replaces every repo's own hooks, such as husky's, and it changes git behavior across the whole machine.

### 3. Limit the automation's token

Give the automation account a [fine-grained personal access token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#creating-a-fine-grained-personal-access-token) scoped to only the repos it works on. A token can't be limited to certain branches, but it keeps the automation out of everything else.

### 4. Tell agents to use branches

Add this to the repo's `CLAUDE.md` or `AGENTS.md`:

```markdown
Never push to main. Work on a branch and open a pull request.
```

It isn't enforced, but it stops most mistakes before the hook or workflow has to.

## Test it

After the workflow and hook are on `main`:

1. Push a trivial commit straight to `main`, skipping the hook:

   ```bash
   git push --no-verify origin HEAD:main
   ```

2. Check that the **Protect main** run fails and that GitHub emails you.
3. Check that a `Revert direct push to main` commit appears on `main`.
4. Pull it with `git pull`.

To check the hook, run `git push origin HEAD:main` without `--no-verify`. It should print `Direct push to main is blocked.` and push nothing.

## Actions minutes

GitHub Free includes 2,000 Actions minutes a month for private repos, shared across all private repos of the account that owns them. Public repos are unlimited. Each job is rounded up to a whole minute. Check current numbers under **Settings > Billing and plans**.

This workflow runs on GitHub's own Linux machines (`runs-on: ubuntu-latest`), so there's no runner to set up. Each run costs about:

- **1 minute** per PR merge.
- **2 minutes** per direct push.

With the default $0 spending limit, running out costs nothing, but jobs stop until the month resets, and protection stops with them. If automation merges often, keep an eye on usage.

Self-hosted runners have no minute limit, but workflow code runs on your machine. With AI-written changes in the repo, that's a bigger risk than the minutes are worth.
