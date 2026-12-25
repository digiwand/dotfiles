Records why each Claude Code permission or sandbox rule was chosen or rejected.

# Permission choices

**Choice**

- `allow`, `ask`, `deny` - permission rules
- `outside sandbox` - `sandbox.excludedCommands`
- `write-blocked` - `sandbox.filesystem.denyWrite`
- `rejected` - considered, deliberately not added
- `true`, `false` - the value of a sandbox setting

**Where**

- `global` - `claude/settings.base.json`
- `template` - `template/.claude/settings.json`
- `repo` - `.claude/settings.json`
- `all` - all three

Commands are shown without their `Bash(...)` wrapper, and file rules without `Read(...)` or `Edit(...)`. `not recorded` means no reason was written down when the rule was added.

When a rule changes, update its row. Git history keeps the older choices. `tests/permission-choices.test.mjs` fails if a rule or sandbox setting in a settings file has no row with its choice here. It can't tell whether the reason or the Where cell is right.

## Sandbox

| Rule | Choice | Where | Reason |
|---|---|---|---|
| `sandbox.enabled`, `sandbox.failIfUnavailable` | `true` | template, repo | not recorded |
| `sandbox.allowUnsandboxedCommands` | `false` | template, repo | not recorded |

## git

| Rule | Choice | Where | Reason |
|---|---|---|---|
| `git status`, `git status *` | allow | global | `status` rejected `--output` in a test. Claude Code already runs read-only git unprompted, so this mostly states intent |
| `git diff`, `git log` | allow | global | Exact commands, so no flag can be added |
| `git fetch origin -- main` | allow | global | Exact command that `/digikit:pr` runs. Kept for automation with a known low risk: `origin` comes from the current folder's git config, which can name a program for fetch to run |
| `git branch --show-current`, `git rev-parse *` | rejected | - | Removed in `679277c`: Claude Code already runs read-only git unprompted |
| `git diff *` | rejected | - | `--output` writes files, `--no-index` prints files outside the repo |
| `git diff*` | rejected | - | Also matches `git difftool`, which runs programs |
| `git log *` | rejected | - | `--output` with `--format` writes chosen text to a file |
| `git fetch *` | rejected as `allow` | - | A refspec can overwrite local branches, `--upload-pack` runs a command |
| `git push --force*`, `git push -f*`, `git push * --force*`, `git push * -f*` | deny | all | Rewrites pushed history |
| `git push --no-verify*`, `git push * --no-verify*`, `git commit --no-verify*`, `git commit * --no-verify*` | deny | all | Skips hooks |
| `git fetch *--upl*`, `git push *--rec*`, `git push *--e*` | deny | template, repo | `--upload-pack`, `--receive-pack` and `--exec` name a program to run |
| `git fetch *`, `git push *` | outside sandbox | template, repo | The sandbox hides credentials and filters the network |

## gh

| Rule | Choice | Where | Reason |
|---|---|---|---|
| `gh pr *` | outside sandbox | template, repo | The sandbox hides credentials and filters the network |
| `gh *` | rejected | - | A `gh` alias can run any shell command, outside the sandbox |

## npm

| Rule | Choice | Where | Reason |
|---|---|---|---|
| `npm install*`, `npm i *`, `npm add*`, `npm uninstall*` | ask | all | Changes dependencies |
| `npm publish*`, `npm unpublish*` | deny | all | not recorded |

## Secret files

| Rule | Choice | Where | Reason |
|---|---|---|---|
| `**/.env`, `**/.env.*`, `**/.npmrc`, `**/*.pem`, `**/*.key`, `**/ngrok.yml`, `**/*.p8`, `**/*.p12`, `**/*.jks`, `**/*.keystore`, `**/*.mobileprovision`, `**/google-services.json`, `**/GoogleService-Info.plist`, `~/.gitconfig*`, `~/.ssh/**`, `~/.claude/anthropic_key.sh` | deny read and edit | all | Holds, or can hold, credentials or keys |
| `**/*.swp` | deny read | all | not recorded |

## Protected files

| Rule | Choice | Where | Reason |
|---|---|---|---|
| `**/.claude/settings.json`, `**/.claude/hooks/**`, `**/.claude/agents/**`, `**/.claude/skills/**`, `**/.claude/digikit.json` | ask | all | Controls what the agent may do or run |
| `**/.githooks/**`, `**/.github/**`, `**/scripts/**` | ask | all | Code that git, CI or you run |
| `**/package.json`, `**/package-lock.json`, `**/eslint.config.*`, `**/tsconfig*.json` | ask | all | not recorded |
| `**/vite.config.ts`, `**/vitest.config.ts` | ask | template, repo | not recorded |
| `**/claude/**`, `**/install.sh`, `**/template/**`, `**/uninstall.sh`, `**/zsh/**` | ask | repo | This repo links or runs these from the checkout |
| `./.githooks`, `./.github` | write-blocked | template, repo | An `Edit` ask covers only the file tools, so a shell command could change these unprompted |
| `./.claude/digikit.json` | write-blocked | template, repo | Names the check command, which runs outside the sandbox |
| `~/.local/share/digikit` | write-blocked | template, repo | Holds the git hooks that adopted repos run |
| `./claude`, `./install.sh`, `./scripts`, `./template`, `./uninstall.sh`, `./zsh` | write-blocked | repo | This repo links or runs these from the checkout |
| `**/home-links` | ask | repo | Decides what `install.sh` links into `$HOME` |
| `./home-links` | write-blocked | repo | Decides what `install.sh` links into `$HOME` |

## Other shell commands

| Rule | Choice | Where | Reason |
|---|---|---|---|
| `rm -rf *`, `rm -fr *`, `rm -Rf *`, `rm -r -f *` | deny | all | not recorded |
| `curl *`, `wget *` | deny | all | not recorded |
