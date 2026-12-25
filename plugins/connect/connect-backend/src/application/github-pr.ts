import { z } from 'zod';
import { deliveryBranch, bundleLimit, pushDelivery } from './git-remote.js';
const sha = z.string().regex(/^[a-f0-9]{40}$/);
export const prCommands = (repo: z.ZodType<string>) =>
  [
    z.object({
      action: z.literal('publishPr'),
      id: z.string().min(1),
      repo,
      headBranch: deliveryBranch,
      baseBranch: z.string().min(1).max(255),
      commitSha: sha,
      baseCommitSha: sha,
      changedFiles: z.array(z.string().max(1024)).max(2000).optional(),
      bundleBase64: z
        .string()
        .min(1)
        .max(4 * Math.ceil(bundleLimit / 3)),
      title: z.string().min(1).max(512),
      body: z.string().max(32768),
      aiReviewComment: z.string().max(50000).optional(),
      idempotencyKey: z.string().regex(/^[\w.:-]{1,160}$/),
    }),
    z.object({ action: z.literal('syncPr'), id: z.string().min(1), repo, prNumber: z.number().int().positive() }),
  ] as const;
type Op = z.output<ReturnType<typeof prCommands>[number]>;
type Api = <T>(
  path: string,
  token: string,
  method?: string,
  data?: { body: string; key: string; fields?: Record<string, string> },
) => Promise<T>;
type Pull = {
  number: number;
  id: number;
  user: { login: string };
  title: string;
  head: { ref: string; sha: string; repo: { full_name: string } };
  base: { ref: string };
  state: string;
  merged: boolean;
  merged_at?: string | null;
  updated_at: string;
};
type Review = { user: { login: string; type: string; id?: number }; state: string; commit_id: string };
type Check = { name: string; status: string; conclusion?: string; html_url?: string };
type Status = { context: string; state: string; target_url?: string };
export type GithubPrSnapshot = Awaited<ReturnType<typeof snapshot>>;
async function snapshot(api: Api, token: string, repo: string, num: number) {
  const base = '/repos/' + repo,
    path = base + '/pulls/' + num;
  const pr = await api<Pull>(path, token);
  if (pr.number !== num || pr.head.repo.full_name.toLowerCase() !== repo || pr.head.ref === pr.base.ref)
    throw Error('Unexpected PR');
  deliveryBranch.parse(pr.head.ref);
  const commit = base + '/commits/' + sha.parse(pr.head.sha);
  const [reviews, runs, statuses] = await Promise.all([
    api<Review[]>(path + '/reviews?per_page=100', token),
    api<{ check_runs: Check[]; total_count: number }>(commit + '/check-runs?per_page=100', token),
    api<Status[]>(commit + '/statuses?per_page=100', token),
  ]);
  const humans = new Map<string, string>();
  for (const r of reviews) {
    const name = r.user?.login;
    if (
      !name ||
      name.toLowerCase() === pr.user.login.toLowerCase() ||
      r.user.type !== 'User' ||
      /\[bot\]$/i.test(name) ||
      !['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state)
    )
      continue;
    humans.set(name, r.commit_id === pr.head.sha ? r.state : 'STALE');
  }
  const reviewers = [...humans].map(([login, state]) => ({
    login,
    state,
    externalId: reviews.find((r) => r.user?.login === login)?.user.id?.toString(),
  }));
  const link = (url?: string) => (url?.startsWith('https://') ? { detailsUrl: url } : {});
  const checks = runs.check_runs.map((c) => ({
    name: c.name,
    status: c.status !== 'completed' ? 'running' : c.conclusion === 'success' ? 'passed' : 'failed',
    ...link(c.html_url),
  }));
  const seen = new Set<string>();
  for (const s of statuses)
    if (!seen.has(s.context)) {
      seen.add(s.context);
      checks.push({
        name: s.context,
        status: s.state === 'success' ? 'passed' : s.state === 'pending' ? 'running' : 'failed',
        ...link(s.target_url),
      });
    }
  if (reviews.length >= 100 || statuses.length >= 100 || runs.total_count > runs.check_runs.length)
    checks.push({ name: '检查或评审记录不完整', status: 'running' });
  return { ...pullInfo(pr, repo), reviewers, checks };
}
function pullInfo(pr: Pull, repo: string) {
  return {
    prNumber: pr.number,
    mergedAt: pr.merged_at ?? null,
    externalId: String(pr.id),
    author: pr.user.login,
    prUrl: 'https://github.com/' + repo + '/pull/' + pr.number,
    title: pr.title,
    headBranch: pr.head.ref,
    baseBranch: pr.base.ref,
    commitSha: pr.head.sha,
    state: pr.state,
    merged: pr.merged === true,
    updatedAt: pr.updated_at,
  };
}
export async function githubPr(api: Api, token: string, op: Op, defaultBranch: string, localRepo?: string) {
  const { repo } = op;
  if (op.action === 'syncPr') return snapshot(api, token, repo, op.prNumber);
  if (op.headBranch === defaultBranch || op.headBranch === op.baseBranch) throw Error('Invalid branch');
  const base = '/repos/' + repo,
    key = op.idempotencyKey;
  const marker = '<!-- fasrun:' + key + ' -->';
  const query = new URLSearchParams({
    state: 'open',
    head: repo.split('/')[0] + ':' + op.headBranch,
    base: op.baseBranch,
  });
  const [existing] = await api<Pull[]>(base + '/pulls?' + query.toString(), token);
  if (
    existing &&
    (existing.head.ref !== op.headBranch ||
      existing.head.repo.full_name.toLowerCase() !== repo ||
      existing.base.ref !== op.baseBranch)
  )
    throw Error();
  await pushDelivery(localRepo ?? 'https://github.com/' + repo + '.git', localRepo ? '' : token, op);
  const body = op.body + '\n\n' + op.headBranch.slice(7) + '\n' + marker;
  const payload = {
    body,
    key,
    fields: { title: op.title, ...(existing ? {} : { head: op.headBranch, base: op.baseBranch }) },
  };
  const pr = await api<Pull>(
    base + '/pulls' + (existing ? '/' + existing.number : ''),
    token,
    existing ? 'PATCH' : 'POST',
    payload,
  );
  const number = z.number().int().positive().parse(pr.number);
  try {
    if (op.aiReviewComment) {
      const path = base + '/issues/' + number + '/comments';
      for (let page = 1; page <= 20; page++) {
        const comments = await api<{ body: string }[]>(path + '?per_page=100&page=' + page, token);
        if (comments.some((c) => c.body.includes(marker))) break;
        if (comments.length < 100) {
          await api(path, token, 'POST', { body: op.aiReviewComment + '\n\n' + marker, key: key + '-comment' });
          break;
        }
      }
    }
    return await snapshot(api, token, repo, number);
  } catch {
    // A PR already exists. A failed status read must not downgrade it to local acceptance.
    return { ...pullInfo(pr, repo), reviewers: [], checks: [{ name: '等待同步评审与检查', status: 'running' }] };
  }
}
