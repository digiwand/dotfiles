// Decides whether an agent's command may run.
//
// Rules never look at raw shell text. The shell rewrites text before anything runs: `"--output=x"`, `\--output`,
// a backslash-newline, `&>file` and `1<>file` all reach git or the filesystem in forms a regex over the text
// misses. So the command is parsed (parse-command.mjs) and the rules check the words and redirects.
//
//   check(command, { root })  implementers, whose worktree is `root` (implementer-rules.mjs): only the commands in
//                             AGENT_COMMANDS or the repo's `agentCommands` (exact word prefixes), and the git
//                             subcommands in GIT_ALLOWED; no GitHub CLI; no switch to or move of main; no git option
//                             that writes files or runs programs; and every path (git -C, redirects, absolute or `..`
//                             arguments) inside `root` or a temp folder. Without `root`, any such path is refused. No
//                             shell writes to the files the harness runs or trusts (path-rules.mjs).
//   checkReadOnly(command)    reviewers, who only read (reviewer-rules.mjs).
//
// Shell aliases from the user's profile are outside what any parser can see.
export { check } from './implementer-rules.mjs';
export { parse } from './parse-command.mjs';
export { checkReadOnly } from './reviewer-rules.mjs';
