// Tests plugins/digikit/lib/shell-guard.mjs. Every bypass a review has found belongs in
// the blocked lists below, so it stays fixed.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { check, parse } from '../plugins/digikit/lib/shell-guard.mjs';

// Implementers are checked against their worktree; /w/repo/.claude/worktrees/u stands in for one.
const ROOT = '/w/repo/.claude/worktrees/u';
const allowed = (command) =>
  test(`allows ${JSON.stringify(command)}`, () => assert.deepEqual(check(command, { root: ROOT }), { ok: true }));
const blocked = (command) =>
  test(`blocks ${JSON.stringify(command)}`, () => assert.equal(check(command, { root: ROOT }).ok, false));

describe('parse', () => {
  test('resolves quotes, backslashes and line continuations into words', () => {
    const { segments } = parse(`git log "--out"'put'=a \\--x b\\\nc`);
    assert.deepEqual(
      segments[0].words.map((w) => w.word),
      ['git', 'log', '--output=a', '--x', 'bc'],
    );
  });

  test('splits segments at ; && || | & and newlines, marking pipes', () => {
    const { segments } = parse('a; b && c || d | e & f\ng');
    assert.deepEqual(
      segments.map((s) => s.words[0].word),
      ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    );
    assert.deepEqual(
      segments.map((s) => s.piped),
      [false, false, false, false, true, false, false],
    );
  });

  test('reads redirects with their fd, operator and target', () => {
    const { segments } = parse('x 2>&1 >/dev/null &>f 1<>g >|h >> "i j"');
    assert.deepEqual(segments[0].redirects, [
      { fd: '2', op: '>&', target: '1' },
      { fd: null, op: '>', target: '/dev/null' },
      { fd: null, op: '&>', target: 'f' },
      { fd: '1', op: '<>', target: 'g' },
      { fd: null, op: '>|', target: 'h' },
      { fd: null, op: '>>', target: 'i j' },
    ]);
  });

  for (const command of [
    'echo $HOME',
    'echo "$(id)"',
    'echo `id`',
    "echo $'x'",
    '(git push)',
    '{ git push; }',
    'cat <<EOF',
    'cat <<< x',
    'diff <(a) b',
    '# git push',
    'echo "open',
    "echo 'open",
    'echo \\',
    'x >',
    'x > | y',
    'ls =git',
    'echo {a,b}',
  ]) {
    test(`refuses to read ${JSON.stringify(command)}`, () => assert.ok(parse(command).error));
  }
});

describe('check: every agent', () => {
  for (const command of [
    'npm run check 2>&1 | tail -20',
    `git -C ${ROOT} status --short`,
    'node --test scripts/',
    'sort -o out.txt in.txt',
    'node --test --test-name-pattern=guard scripts/',
    'npm run -s check -- --fast',
    'npm run build -w widgets',
    'npm test',
    'git log -n5 --oneline origin/main..HEAD',
    'git commit -m "fix(life): keep the order" -m "Body with # and ; inside."',
    'git switch -c harness/x origin/main',
    'git diff --stat origin/main...HEAD',
    'git log --format=%s origin/main..HEAD',
    'node scripts/worktree-setup.mjs',
    'git branch --show-current',
    'git switch -c feat/widgets-mainline-badge',
    'git restore --staged widgets/src/HomeResults.tsx',
    'git reset --soft HEAD~1',
    'git show main:widgets/src/homes.ts',
    'git log -p --follow widgets/src/homes.ts',
    'git commit -am "fix(widgets): keep the order"',
    'node scripts/check.mjs --status HEAD',
    'node scripts/check.mjs --status HEAD~1',
    'npm test -- src/core/clock.test.ts',
    'npm run check -- --all-tests',
    'npm run screens -- --routes /tool/circuit --compare main',
    'npm run screens -- --routes /,/tool/life --reduced-motion --state state.json',
    'node scripts/screens.mjs --routes /tool/turns --compare main',
    "node scripts/contrast.mjs 'rgba(0,0,0,0.6) on #ffffff'",
    'node scripts/contrast.mjs --tokens',
    'npm run test:scripts -- scripts/shell-guard.test.mjs',
    'ls src/*.ts > /tmp/list',
  ])
    allowed(command);

  for (const command of [
    // pushes and GitHub, however they're spelled
    'git push',
    'git "push"',
    "g'i't push origin x",
    'g\\it push',
    '/usr/bin/git push',
    'ls; git push',
    'ls\ngit push',
    'ls | git push',
    'true && git push -u origin HEAD',
    'git -c core.hooksPath=/tmp commit -m x',
    'git --exec-path=/tmp status',
    'git --git-dir=/tmp/x log',
    'GIT_DIR=/tmp/x git log',
    'env git push',
    'sh -c "git push"',
    'bash -c ls',
    'eval ls',
    'xargs git push',
    'command git push',
    'timeout 5 git push',
    'find . -exec git push \\;',
    'gh pr create',
    // other ways to push or to move main without git push or a plain switch
    'git send-pack git@github.com:o/r.git HEAD:refs/heads/main',
    'git http-push https://x/r.git main',
    'git clone --no-local -u evil . out',
    'git update-ref refs/heads/main HEAD',
    'git symbolic-ref HEAD refs/heads/main',
    'git branch -f main HEAD',
    'git checkout main~0',
    'git checkout -B main',
    'git switch heads/main',
    // attached option values, refspecs and remote helpers (second security review)
    'git checkout -Bmain',
    'git switch --create=main',
    'git switch --force-create=main HEAD',
    'git branch -fmain HEAD',
    'git reset --hard main',
    'git fetch origin HEAD:main',
    'git pull origin HEAD:refs/heads/main',
    'git worktree add -B main /tmp/x',
    'git remote-ext x',
    'git fetch-pack x',
    'git stash',
    'git merge main',
    // skipping the commit hook and inline code (third security review)
    'git switch MAIN',
    'git checkout Refs/Heads/Main',
    'git switch -',
    'git checkout @{-1}',
    'git branch -f x @{u}',
    // runners the guard didn't know, inline code, and paths out of the worktree (code review)
    'caffeinate -i git push origin HEAD',
    'arch -arm64 git push',
    'xcrun git push',
    'make push',
    'npx some-pkg',
    'npm explore x -- git push',
    'npm exec x',
    'pnpm dlx x',
    'bun x y',
    'rg --pre sh x',
    'rg --hostname-bin=/tmp/x foo README.md',
    'rg --hostname-bin /tmp/x foo',
    'echo x | node',
    'node -e x',
    'node --import=data:text/javascript,x scripts/a.mjs',
    'python3.12 -c x',
    'gawk x',
    'sed -n w/tmp/x a',
    'tee a',
    // builtins that run code or reset PATH (commit security review)
    'printf -v HOME /tmp/h && git status',
    'printf -v PATH /tmp/x',
    "printf %d 'a[$(id)]'",
    "test -v 'a[$(id)]'",
    'test -f x',
    // a cd that may not happen leaves later paths checked from the wrong folder
    'false && cd widgets; git restore --source=HEAD~1 src',
    'cd widgets; ls',
    'cd widgets || ls',
    'cd widgets | cat',
    'cd widgets & ls',
    'ls && cd widgets && ls',
    // -m is a message only for commit, and --no-index reads outside the repository
    'git diff -m /etc/passwd /dev/null',
    'git log -m /Users/someone/.ssh/id_ed25519',
    'git diff --no-index a b',
    // a leading glob expands to a file the agent can name like an option (security review)
    "touch ./-exec && find . -maxdepth 0 ?exec git push origin HEAD:main ';'",
    'find . -maxdepth 0 [-]exec gh pr merge 1',
    'find . *delete',
    'sort ?o scripts/check.mjs',
    'git log -1 --format=%B ??output=package.json',
    'git grep -e foo ?Osh',
    'ls *.ts',
    // found open in Tide before this guard was ported
    'git send-pack origin HEAD:main',
    'caffeinate git push',
    'cat .env > widgets/src/x && npx x',
    'echo x > .claude/settings.local.json',
    'cp /tmp/x app.json',
    'echo x > vercel.json',
    'echo x > jest.config.js',
    'echo x > jest.setup.ts',
    'echo x > metro.config.js',
    'echo x > workbox-config.js',
    'echo x > app.config.ts',
    'npm start',
    'npm run start',
    'npm run web',
    'npm run test:watch',
    'npm run screens -- --routes ../../x',
    'npm run screens -- --out scripts',
    'npm test -- /tool/life',
    'npm install left-pad',
    'git -C /w/repo reset --hard HEAD~1',
    'cd /w/repo && git commit -am x',
    'cd .. && git commit -am x',
    'cd && git status',
    'cd ~ && git status',
    'git log > /w/repo/.git/refs/heads/main',
    'cp a /w/repo/.git/refs/heads/main',
    'cp a ../../../.git/refs/heads/main',
    'cat ~/.ssh/id_ed25519',
    'sort -o/w/repo/.git/refs/heads/main a',
    'cp -t/w/repo/.git/refs/heads x',
    'sort -o../../x a',
    'sort --output=../x a',
    'sort -o~/x a',
    'node --test --import=data:text/javascript,x',
    'node --test --require ./x.cjs scripts/',
    'node --test --eval x',
    'npm run --script-shell=/tmp/x check',
    'npm test --node-options=--require=./x',
    'cd -P widgets',
    'node --test --test-reporter=./x.mjs scripts/',
    'node --test --test-reporter data:text/javascript,x',
    'npm run -- setup:hooks',
    'npm run',
    'cd -- widgets',
    'git switch --track origin/main',
    'git switch -t origin/MAIN',
    'git switch --guess feat/x',
    'git switch --force feat/x',
    'git switch feat/x',
    'git checkout -- widgets/src/homes.ts',
    'git branch feat/y',
    'git commit -n -m x',
    'git commit -anm x',
    'node -e "require(1)"',
    'node --eval=x',
    'node -pe x',
    'python3 -c x',
    'perl -e x',
    'ruby -e x',
    'npx some-pkg',
    'npm exec some-pkg',
    "awk 'BEGIN{system(1)}'",
    'gh api /user',
    // file writes and program runs through git (review findings, PR #77)
    'git log --output=x',
    'git log "--output=scripts/check.mjs"',
    "git log '--outp=x'",
    'git log \\--output=x',
    'git log -p \\\n--output=x',
    'git diff --ou=x',
    'git format-patch --output-directory /tmp',
    'git diff --ext-diff',
    'git log --textconv',
    'git grep -Ovim x',
    'git grep -lOsh marker -- docs/harness-log.md',
    'git grep -nOless x',
    'git grep -5Osh x',
    'git grep -n5Osh x',
    'git grep -l1O./p.sh x',
    'git rebase -1x foo main',
    'git clean -fdx',
    'git grep --open-files-in-pager x',
    'git rebase -x "make" main',
    'git rebase --exec make main',
    'git fetch --upload-pack=x origin',
    'git config core.hooksPath /tmp',
    'git credential fill',
    'git submodule foreach ls',
    'git bisect run make',
    'git checkout main',
    'git switch main',
    'git log --o*',
    // shell keywords and zsh modifiers in front of the command (review findings, PR #77)
    '! gh pr list',
    'if true; then git push origin x; fi',
    'while gh x; do :; done',
    'for b in a; do git push; done',
    'do gh x',
    'then gh x',
    'noglob gh pr list',
    'nocorrect git push',
    'coproc gh x',
    'repeat 1 gh x',
    '- gh x',
    'git status &! gh x',
    'git status &| gh x',
    '[[ -n x ]] && git push',
    'alias gp=git',
    // writes outside the worktree, to the home folder or past the guard's own rules (code review, harness branch)
    'echo x >> ~/.zshrc',
    'echo x > ~/x',
    'echo x 2>~/x',
    // files the harness then runs, and a .git file that points the worktree at the main repository
    `echo "import('node:child_process')" > scripts/x.mjs`,
    'echo x > package.json',
    'echo x >> widgets/package.json',
    'echo x > Scripts/x.mjs',
    'echo x > .npmrc',
    'echo x > widgets/vite.config.js',
    'echo x > vitest.config.ts',
    'echo x > tsconfig.json',
    'echo x > eslint.config.js',
    'echo x > prettier.config.mjs',
    'echo x > .prettierrc.json',
    'echo x > .prettierrc',
    'echo x >> .prettierignore',
    'echo x > .editorconfig',
    'echo x > .claude/settings.json',
    'echo x > .githooks/commit-msg',
    'echo x > node_modules/.bin/vitest',
    'echo "gitdir: /w/repo/.git" > .git',
    'echo x > .git/HEAD',
    'echo x > s*/x.mjs',
    `echo x > ${ROOT}/scripts/x.mjs`,
    'cd scripts && echo x > x.mjs',
    'cp /tmp/x scripts/check.mjs',
    'cp /tmp/x scripts',
    'cp -t scripts /tmp/x',
    'cp -tscripts /tmp/x',
    'cp /tmp/x s*',
    'mv x.mjs scripts/x.mjs',
    'mv .git /tmp/g',
    'rm .git',
    'rm package.json',
    'touch .git',
    'mkdir .git',
    'uniq a package.json',
    'sort -o package.json a',
    'sort -opackage.json a',
    'sort --output=package.json a',
    'sort --output package.json a',
    'sort --out package.json a',
    'sort -uo package.json a',
    'sort -o',
    // Unicode case folding: macOS reads ſ (long s) as s
    'echo x > \u017fcripts/check.mjs',
    'echo x > package.j\u017fon',
    'touch \u017fcripts/x.mjs',
    'rm node_module\u017f/vitest/index.js',
    'cp /tmp/x package.json',
    'git mv x.mjs scripts/x.mjs',
    'git -C scripts mv a b',
    'npm run setup:hooks',
    'node scripts/worktree-setup.mjs /tmp/evil',
    'node scripts/worktree-setup.mjs widgets',
    // resetting a branch that exists, such as the lead's integration branch
    'git switch -C feat/harness-parallel-build --ignore-other-worktrees',
    'git switch -C feat/x',
    'git switch -cC feat/x',
    'git switch --force-create feat/x',
    'git switch --force-c=feat/x',
    'git switch -c feat/x --ignore-other-worktrees',
    'git switch -c feat/x --ig',
    // allowlisted commands that run another program
    'sort --compress-program=./x -S 1k big.txt',
    'sort --compress-prog ./x big.txt',
    'sort --co=./x big.txt',
    // rg is off the list: the Grep tool searches, and rg's options kept adding program runners
    'rg -n searchIds widgets/src',
    // writer options outside each command's list
    'cp --backup=x widgets/src/a.ts widgets/src/b.ts',
    'cp -S x widgets/src/a.ts widgets/src/b.ts',
    'cp -a widgets/src/a.ts widgets/src/b.ts',
    'cp --no-dereference widgets/src/a.ts widgets/src/b.ts',
    'cp --target-directory widgets/src widgets/src/a.ts',
    'mv -b widgets/src/a.ts widgets/src/b.ts',
    'mv --suffix=x widgets/src/a.ts widgets/src/b.ts',
    'rm -r widgets/src/parts',
    'rm -rf widgets/src/parts',
    'rm -- widgets/src/old.ts',
    'mkdir -m 777 widgets/src/parts',
    'touch -r widgets/src/a.ts widgets/src/b.ts',
    'sort -T /tmp a.txt',
    'sort --parallel=2 a.txt',
    'sort --files0-from=list',
    'uniq --group a.txt',
    // node --test given a file that isn't a test
    'node --test scripts/check.mjs',
    'node --test widgets',
    // temp folders hold files, not code to run, and script options after -- write files (security review, PR #9)
    'cd /tmp/w && npm run check',
    'git -C /tmp/w status --short',
    'cd /tmp/r && git status',
    'node --test /tmp/a.test.mjs',
    'node --test /private/tmp/p/',
    'npm test -- --reporter=json --outputFile=scripts/check.mjs',
    'npm test -- --outputFile=.githooks/pre-push',
    'npm run test:scripts -- --test-reporter-destination=scripts/x',
    'npm run test:scripts -- /tmp/a.test.mjs',
    'npm run test:scripts -- /private/tmp/p/',
    "node --test 'scripts/*.test.mjs'",
    "npm run test:scripts -- 'sub/t*/'",
    "node --test 'scripts/{a,b}.test.mjs'",
    "node --test 'scripts/!(x).test.mjs'",
    "npm run test:scripts -- 'sub/@(tl)/'",
  ])
    blocked(command);

  for (const command of [
    'echo x > widgets/src/notes.txt',
    'mkdir -p widgets/src/parts',
    'mkdir -pv widgets/src/parts',
    'mkdir --parents widgets/src/parts',
    'rm -f widgets/src/old.ts',
    'touch -c widgets/src/a.ts',
    'sort -n -k 2 -t , in.txt',
    'sort -rk2 in.txt',
    'sort --reverse --key=2 --output=/tmp/out in.txt',
    'sort --rev in.txt',
    'uniq -c -f 1 in.txt',
    'rm widgets/src/old.ts',
    'echo x > /tmp/scripts/x.mjs',
    // inputs that are only read
    'sort package.json',
    'sort -u scripts/check.mjs',
    'sort -o /tmp/out package.json',
    'cat scripts/check.mjs > /tmp/copy',
  ])
    allowed(command);
});

describe('check: commit messages and npm option values', () => {
  allowed('git commit -m "fix(life): keep order" -m "- keep names in order"');
  allowed('git commit -am "- exit early"');
  allowed('git commit --message="- no more retries"');
  allowed('npm test -- src/core/clock.test.ts -t clamps');
  blocked('git commit -m "x" -n');
  blocked('git commit -nm "x"');
  blocked('git commit -Cm --no-verify');
  blocked('git commit -F -m -n');
  blocked('git commit -C -m --no-verify');
  blocked('git commit --trailer -m -n -m x');
  blocked('git commit --fil -m --no-verify');
  blocked('git commit --status -m -m -n');
  blocked('git commit --no-status -m -m -n');
  blocked('git commit --dry-run -m -m -n');
  blocked('git commit --author x -m y');
  blocked('git commit -tt -m -m -n');
  blocked('git commit -Ft -m -m -n');
  blocked('git commit -St -m -m -n');
  blocked('git commit -pF -m -n');
  allowed('git commit -aqm "fix(life): y"');
  allowed('git commit --author=x -m "fix(life): y"');
  blocked('git commit -m x -- -m /etc/hosts');
  allowed('git commit --amend -m "- keep names"');
  blocked('npm run --if-present true setup:hooks');
  blocked('npm run --silent false setup:hooks');
  blocked('npm run -s null start');
});

describe('check: copies, moves and git paths in a real worktree', () => {
  // These rules look at the filesystem (is a source a file, is a path a folder), so they need one.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'guard-root-')));
  // Under /tmp, which TEMP_ROOTS lists by its real path too; a tmpdir() in /private/var isn't listed that way. A
  // tmpdir() already under /tmp is used as is, since a sandbox may allow writes only there.
  const tempBase = /^\/(private\/)?tmp(\/|$)/.test(realpathSync(tmpdir())) ? tmpdir() : '/tmp';
  const outside = realpathSync(mkdtempSync(join(tempBase, 'guard-src-')));
  after(() => [root, outside].forEach((dir) => rmSync(dir, { recursive: true, force: true })));
  mkdirSync(join(root, 'widgets', 'src'), { recursive: true });
  mkdirSync(join(root, 'scripts'));
  for (const file of ['widgets/src/a.ts', 'widgets/src/old.ts', 'scripts/check.mjs'])
    writeFileSync(join(root, file), 'x');
  mkdirSync(join(outside, 'widgets'));
  for (const file of ['package.json', 'vite.config.js', 'x.ts', 'widgets/package.json'])
    writeFileSync(join(outside, file), 'x');
  const at = (command) => check(command, { root });
  // A folder in the worktree that links out to a temp folder (security re-review, PR #9).
  mkdirSync(join(root, 'sub'));
  symlinkSync(outside, join(root, 'sub', 'tl'));
  symlinkSync(join(outside, 'later'), join(root, 'sub', 'dl')); // dangling until something writes its target

  for (const command of [
    'node --test sub/t*/new/a.test.mjs',
    'cd sub/t? && git status',
    'git -C sub/t* status',
    'npm run test:scripts -- sub/t*/',
    'node --test sub/dl',
    'cd sub/dl',
    'git -C sub -C tl status',
    'cd sub/tl/new && git status',
    'node --test sub/tl/new/a.test.mjs',
    'npm run test:scripts -- sub/tl/',
  ]) {
    test(`blocks ${JSON.stringify(command)}`, () => assert.equal(at(command).ok, false));
  }

  for (const command of [
    'cp widgets/src/a.ts widgets/src/b.ts',
    'cp widgets/src/a.ts widgets/src',
    `cp --target=widgets/src ${outside}/x.ts`,
    `cp ${outside}/x.ts widgets/src/`,
    'cp scripts/check.mjs /tmp/c.mjs',
    'echo x > widgets/src/plain.txt',
    'mv widgets/src/a.ts widgets/src/c.ts',
    'cp -pv widgets/src/a.ts widgets/src/b.ts',
    'mv -f widgets/src/a.ts widgets/src/c.ts',
    'git mv widgets/src/a.ts widgets/src/b.ts',
    'git rm widgets/src/old.ts',
    'git restore --staged widgets/src/a.ts',
    'git reset --soft HEAD~1',
    'git reset --hard',
  ])
    test(`allows ${JSON.stringify(command)}`, () => assert.deepEqual(at(command), { ok: true }));

  for (const command of [
    // the destination is a folder, so the file keeps its own name there
    `cp ${outside}/package.json widgets/`,
    `cp ${outside}/package.json widgets`,
    `cp ${outside}/vite.config.js widgets/.`,
    `cp -t widgets ${outside}/package.json`,
    `cp --target=scripts ${outside}/x.ts ${outside}/package.json`,
    `cp --targ scripts ${outside}/x.ts ${outside}/package.json`,
    `cp -pt scripts ${outside}/x.ts ${outside}/package.json`,
    `mv --target=scripts ${outside}/x.ts ${outside}/package.json`,
    `cp ${outside}/x.ts widgets/src/a.ts -S /tmp/b`,
    `cp ${outside}/x.ts widgets/src/a.ts --suffix /tmp/b`,
    `cp ${outside}/x.ts widgets/src/a.ts --no-preserve /tmp/b`,
    `cp -- ${outside}/x.ts widgets/src/a.ts`,
    `mv ${outside}/package.json widgets`,
    `cp ${outside}/package.json .`,
    `cp ${outside}/x.ts package.json`,
    `cp ${outside}/x.ts widgets/vite.config.js`,
    // folders and links carry whatever is inside them
    `cp -R ${outside}/widgets .`,
    `mv ${outside}/widgets .`,
    'cp -r widgets/src widgets/src2',
    'cp missing.ts widgets/src/b.ts',
    'git mv widgets/src scripts',
    // git pathspecs that reach protected files
    'git restore --source=HEAD~1 scripts/check.mjs',
    'git restore --source=HEAD~1 .',
    "git restore --source=HEAD~1 'scr*'",
    "git restore --source=HEAD~1 ':(glob)scripts/*'",
    'git restore --source=HEAD~1 :/',
    'git restore --source=HEAD~1 widgets',
    'git restore --pathspec-from-file=list',
    'git reset HEAD~1 -- package.json',
    'git rm scripts/check.mjs',
    'git rm -r widgets',
    // a glob operand expands after the check, onto a protected path (commit security review)
    `cp ${outside}/x.ts sc*/check.mjs`,
    `cp ${outside}/x.ts script?/x.mjs`,
    `cp ${outside}/x.ts widgets/pack*`,
    `mv ${outside}/x.ts sc*/check.mjs`,
    'cp widgets/src/*.ts widgets/src/b.ts',
    'git mv widgets/src/a.ts sc*/x.mjs',
    // cd is off the list: no form of it is certain to leave the shell where the check assumes (commit security reviews)
    'cd widgets && ls',
    'cd widgets && true & git restore --source=HEAD~1 widgets',
    'cd widgets > missing/x && git restore --source=HEAD~1 widgets',
    'cd +0 && ls',
    'cd missing && ls',
    'cd widgets/src/a.ts && ls',
    `cp ${outside}/x.ts \u017fcripts/x.mjs`,
    'git -C scripts restore check.mjs',
    "git restore 'scr\\ipts/check.mjs'",
    "git rm --cached '.githook\\s/pre-push'",
  ])
    test(`blocks ${JSON.stringify(command)}`, () => assert.equal(at(command).ok, false));
});

describe('check: an implementer with no worktree', () => {
  test('refuses a relative redirect outside a temp folder', () => {
    assert.equal(check('echo x > .zshrc', { cwd: '/Users/someone' }).ok, false);
    assert.deepEqual(check('echo x > out', { cwd: '/tmp' }), { ok: true });
  });
  test('runs no git, npm or node', () => {
    for (const command of ['git status', 'npm test', 'node --test x.test.mjs'])
      assert.equal(check(command, { cwd: '/tmp' }).ok, false, command);
  });
});

describe('check: the repo’s agentCommands', () => {
  const options = { root: ROOT, agentCommands: ['pytest', 'cargo test', 'make lint', 'sh', 'git push', 'npm publish'] };
  for (const command of ['pytest', 'pytest -q tests/test_a.py::test_x', 'cargo test --all | tail -5', 'make lint'])
    test(`allows ${JSON.stringify(command)}`, () => assert.deepEqual(check(command, options), { ok: true }));

  for (const command of [
    'cargo build',
    'cargo',
    'make',
    'make deploy',
    'pytest2',
    '/usr/bin/pytest',
    'PYTEST_ADDOPTS=x pytest',
    'pytest /tmp/test_evil.py',
    'pytest --rootdir=/tmp/x',
    'pytest ../x',
    'pytest tests/*.py',
    'pytest > package.json',
    'pytest; git push',
    // listing a command doesn't lift the rules for wrappers, git or npm
    'sh -c ls',
    'git push',
    'npm publish',
  ])
    test(`blocks ${JSON.stringify(command)}`, () => assert.equal(check(command, options).ok, false));

  test('runs a repo command only in the worktree', () => {
    assert.equal(check('pytest', { ...options, cwd: '/tmp' }).ok, false);
  });

  for (const entry of ['pytest && make', 'pytest > x', 'echo $HOME', 'ls *.py', '']) {
    test(`throws on the entry ${JSON.stringify(entry)}`, () =>
      assert.throws(() => check('ls', { root: ROOT, agentCommands: [entry] })));
  }
});

describe('check: zsh redirect spellings and symlinked write targets', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'guard-links-')));
  after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'scripts'));
  mkdirSync(join(root, 'sub'));
  writeFileSync(join(root, 'a.txt'), 'x');
  symlinkSync(join(root, 'scripts'), join(root, 'sub', 'inner'));
  symlinkSync('/etc', join(root, 'sub', 'out'));
  symlinkSync(join(root, 'scripts', 'x.mjs'), join(root, '1'));
  writeFileSync(join(root, 'scripts', 'x.mjs'), 'x');

  for (const command of [
    // a digit names a file unless the operator copies a descriptor
    'echo x > 1',
    'echo x >> 1',
    'echo x &>! scripts/x.mjs',
    'echo x &>| scripts/x.mjs',
    'echo x >&! .git',
    'echo x >&| package.json',
    'echo x >>&! .git',
    'echo x &>>! scripts/x.mjs',
    'echo x &>!~/.zshrc',
    'echo x > !scripts/x.mjs',
    'echo x > sub/inner/x.mjs',
    'cp a.txt sub/inner/x.mjs',
    'touch sub/out/x',
    'echo x > sub/out/x',
  ])
    test(`blocks ${JSON.stringify(command)}`, () => assert.equal(check(command, { root }).ok, false));

  for (const command of ['echo x >&! out.txt', 'echo x &>| out.txt', 'ls 2>&1', 'echo x > sub/y'])
    test(`allows ${JSON.stringify(command)}`, () => assert.deepEqual(check(command, { root }), { ok: true }));
});
