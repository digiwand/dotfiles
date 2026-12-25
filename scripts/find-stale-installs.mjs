// Decides which installed copies are behind this repo.

export const PLUGIN = 'digikit@digiwand-dotfiles';
const UPDATE = `claude plugin update ${PLUGIN} --scope project`;

/** A word the shell reads as is. */
const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`;

function staleLinks(repoRoot, links) {
  return links
    .filter(({ source, target }) => target !== `${repoRoot}/${source}`)
    .map(({ source, dest, target, exists }) => {
      const state = target !== null ? `links to ${target}` : exists ? 'is not a link' : 'is missing';
      return { problem: `~/${dest} ${state}, so ${source} isn't in use`, fix: `${quote(`${repoRoot}/install.sh`)} --force` };
    });
}

/** `installed` is null when no repo was ever adopted; hook contents are keyed by file name. */
function staleHooks(repoRoot, { dir, installed, template }, adoptedRepo) {
  if (installed === null) return [];
  const changed = Object.keys(template)
    .filter((name) => installed[name] !== template[name])
    .map((name) => ({
      problem: `the installed ${name} hook differs from template/.githooks`,
      fix: `${quote(`${repoRoot}/scripts/digikit-adopt`)} ${adoptedRepo ? quote(adoptedRepo) : '<an adopted repo>'}`,
    }));
  // digikit-adopt copies over the folder and removes nothing, so a dropped hook has to be deleted by hand.
  const dropped = Object.keys(installed)
    .filter((name) => !Object.hasOwn(template, name))
    .map((name) => ({
      problem: `the installed ${name} hook is no longer in template/.githooks`,
      fix: `rm ${quote(`${dir}/${name}`)}`,
    }));
  return [...changed, ...dropped];
}

/** `commitsBehind` counts plugin changes the install lacks, or is null when its version is unknown here. */
function stalePlugins(plugins) {
  return plugins
    .filter(({ commitsBehind }) => commitsBehind !== 0)
    .map(({ projectPath, version, commitsBehind }) => ({
      problem:
        commitsBehind === null
          ? `${projectPath} has plugin version ${version}, which this clone doesn't know (run git fetch)`
          : `${projectPath} has plugin version ${version}, ${commitsBehind} commit(s) behind`,
      fix: `cd ${quote(projectPath)} && ${UPDATE}`,
    }));
}

/** Every problem found, each with the command that fixes it. */
export function findStaleInstalls({ repoRoot, links, hooks, plugins }) {
  return [
    ...staleLinks(repoRoot, links),
    // One copy of the hooks serves every adopted repo, so any of them will do.
    ...staleHooks(repoRoot, hooks, plugins[0]?.projectPath),
    ...stalePlugins(plugins),
  ];
}
