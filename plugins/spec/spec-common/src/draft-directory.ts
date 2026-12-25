export const sfChangeDir = /^(SF-\d+)-[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$/;

/** Both ends of the node handoff enforce one live change, never archive or arbitrary repository files. */
export function specDraftDirectory(files: readonly string[], workKey?: string) {
  const dir = files[0]?.split('/')[2];
  if (!dir || !(sfChangeDir.test(dir) || (/^WRK-\d+-spec$/.test(dir) && (!workKey || dir === workKey + '-spec'))))
    return;
  const prefix = 'fasrun/changes/' + dir + '/';
  const allowed = /^(?:meta\.yaml|(?:requirements|design|tasks)\.md|specs\/[A-Za-z0-9_-]+\/spec\.md)$/;
  return files.every((file) => file.startsWith(prefix) && allowed.test(file.slice(prefix.length))) ? dir : undefined;
}
