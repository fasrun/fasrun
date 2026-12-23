export const platforms = ['github', 'gitlab', 'gitee', 'custom'] as const;
export type RepositoryProvider = (typeof platforms)[number];
export function platformName(p: RepositoryProvider, msg: (key: string) => string) {
  return { github: 'GitHub', gitlab: 'GitLab', gitee: 'Gitee', custom: msg('自建 Git') }[p];
}

export function repositoryAddress(raw: string, provider: RepositoryProvider) {
  const value = raw.trim();
  const remote = /^(?:https:\/\/([a-z0-9.-]+(?::\d+)?)\/|git@([a-z0-9.-]+):)([\w./-]+?)\/?$/i.exec(value);
  const host = (remote?.[1] ?? remote?.[2])?.toLowerCase();
  const path = (remote?.[3] ?? value).replace(/\.git$/i, '');
  const protocol = remote?.[2] ? 'SSH' : remote ? 'HTTPS' : '';
  if (provider === 'github') {
    const valid =
      (!host || host === 'github.com') &&
      /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?\/(?!\.{1,2}$)[a-z0-9._-]{1,100}$/i.test(path);
    return { valid, repo: path.toLowerCase(), protocol };
  }
  const parts = path.split('/');
  const domain =
    host ??
    (parts.length > 2 && parts[0]?.includes('.') ? parts.shift()?.toLowerCase() : undefined) ??
    (provider === 'gitlab' ? 'gitlab.com' : provider === 'gitee' ? 'gitee.com' : '');
  const repo = [domain, ...parts].join('/');
  const valid =
    repo.length <= 256 &&
    /^(?:[a-z0-9][a-z0-9-]*\.)+[a-z0-9][a-z0-9-]*(?::\d{1,5})?$/.test(domain) &&
    domain !== 'github.com' &&
    (provider === 'gitee') === (domain === 'gitee.com') &&
    (provider !== 'custom' || domain !== 'gitlab.com') &&
    parts.length >= 2 &&
    parts.every((p) => /^[a-zA-Z0-9_][\w.-]*$/.test(p));
  return { valid, repo, protocol };
}
