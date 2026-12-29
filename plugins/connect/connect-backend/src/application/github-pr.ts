import { redactSecretString } from '@fasrun/contracts-core';
import { enqueuePullRequest, alreadyInMergeQueue, type GithubQueueResult } from '@fasrun/plugin-connect-common';
import { z } from 'zod';
import { isArchiveBranch, deliveryBranch, bundleLimit, pushDelivery, mergeLocalPull } from './git-remote.js';
const sha = z.string().regex(/^[a-f0-9]{40}$/);
export const approvalTarget = z.object({
  action: z.literal('approvePr'),
  id: z.string().min(1),
  prNumber: z.number().int().positive(),
  expectedHeadSha: sha,
});
export const prCommands = (repo: z.ZodType<string>) =>
  [
    z.object({
      action: z.literal('publishPr'),
      id: z.string().min(1),
      repo,
      headBranch: deliveryBranch.refine((v) => !isArchiveBranch(v)),
      baseBranch: z.string().min(1).max(255),
      commitSha: sha,
      baseCommitSha: sha,
      repairPrNumber: z.number().int().positive().optional(),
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
    z.object({
      action: z.literal('mergePr'),
      id: z.string().min(1),
      repo,
      prNumber: z.number().int().positive(),
      expectedHeadSha: sha,
      externalApproval: z
        .object({ githubId: z.string().regex(/^[1-9]\d*$/), requiredChecks: z.array(z.string()) })
        .optional(),
      mergeMethod: z.enum(['squash', 'merge', 'rebase']).default('squash'),
      commitTitle: z.string().max(256).optional(),
      idempotencyKey: z.string().regex(/^[\w.:-]{1,160}$/),
    }),
    z.object({
      action: z.literal('syncPr'),
      checkQueue: z.boolean().optional(),
      id: z.string().min(1),
      repo,
      prNumber: z.number().int().positive(),
    }),
  ] as const;
type Op = z.output<ReturnType<typeof prCommands>[number]>;
type Api = <T>(
  path: string,
  token: string,
  method?: string,
  data?: { body?: string; key: string; fields?: Record<string, unknown> },
) => Promise<T>;
type Pull = {
  node_id?: string;
  number: number;
  id: number;
  user: { login: string; id?: number };
  title: string;
  head: { ref: string; sha: string; repo: { full_name: string } };
  base: { ref: string };
  state: string;
  merged: boolean;
  merged_at?: string | null;
  updated_at: string;
};
function diagnostic(text: unknown, limit = 1200) {
  return typeof text === 'string'
    ? redactSecretString(text.slice(0, 8192))
        .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [REDACTED]')
        .replace(
          /\b(password|passwd|api[_-]?key|secret|(?:access[_-]?|refresh[_-]?)?token|authorization|cookie)\b["']?\s*[:=]\s*[^\r\n]+/gi,
          '$1=[REDACTED]',
        )
        .replace(/\b(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{8,}/g, '[REDACTED]')
        .replace(/(https?:\/\/)[^/\s]+@/gi, '$1[REDACTED]@')
        .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*/g, '[REDACTED]')
        .slice(0, limit)
    : '';
}
type Review = { body?: string; user: { login: string; type: string; id?: number }; state: string; commit_id: string };
type Check = {
  output?: { title?: string; summary?: string };
  details_url?: string;
  name: string;
  status: string;
  conclusion?: string;
  html_url?: string;
};
type Status = { context: string; state: string; target_url?: string };
export type GithubPrSnapshot = Awaited<ReturnType<typeof snapshot>> & {
  mergeQueued?: boolean;
  mergeQueuePosition?: number | null;
};
type Protection = {
  headRefOid?: string;
  reviewDecision?: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null;
  mergeStateStatus?: string | null;
  mergeQueueEntry?: { position: number | null } | null;
};
async function protection(api: Api, token: string, id: string, queue: boolean) {
  const result = await api<{ data: { node: Protection | null } }>('/graphql', token, 'POST', {
    key: 'protection.' + id,
    fields: {
      query:
        'query Protection($id: ID!) { node(id: $id) { ... on PullRequest { headRefOid reviewDecision mergeStateStatus ' +
        (queue ? 'mergeQueueEntry { position }' : '') +
        ' } } }',
      variables: { id },
    },
  });
  return result.data.node;
}
async function snapshot(api: Api, token: string, repo: string, num: number, localRepo?: string, queue = false) {
  const base = '/repos/' + repo,
    path = base + '/pulls/' + num;
  const pr = await api<Pull>(path, token);
  if (pr.number !== num || pr.head.repo.full_name.toLowerCase() !== repo || pr.head.ref === pr.base.ref)
    throw Error('Unexpected PR');
  deliveryBranch.parse(pr.head.ref);
  const commit = base + '/commits/' + sha.parse(pr.head.sha);
  const [policy, reviews, runs, statuses] = await Promise.all([
    !localRepo && pr.node_id ? protection(api, token, pr.node_id, queue) : null,
    api<Review[]>(path + '/reviews?per_page=100', token),
    api<{ check_runs: Check[]; total_count: number }>(commit + '/check-runs?per_page=100', token),
    api<Status[]>(commit + '/statuses?per_page=100', token),
  ]);
  if (policy?.headRefOid && policy.headRefOid !== pr.head.sha) throw new GithubMergeError(409);
  const comments = await api<{ body?: string; commit_id?: string }[]>(path + '/comments?per_page=100', token).catch(
    () => [],
  );
  const reviewComments = [...reviews, ...(Array.isArray(comments) ? comments : [])]
    .filter((c) => c.commit_id === pr.head.sha && c.body)
    .slice(-10)
    .map((c) => ({ taint: 'untrusted' as const, summary: diagnostic(c.body) }));
  const humans = new Map<string, { login: string; state: string; externalId: string | undefined }>();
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
    const externalId = r.user.id && Number.isSafeInteger(r.user.id) ? String(r.user.id) : undefined;
    humans.set(externalId ?? name.toLowerCase(), {
      login: name,
      state: r.commit_id === pr.head.sha ? r.state : 'STALE',
      externalId,
    });
  }
  const reviewers = [...humans.values()];
  const link = (url?: string) =>
    url?.startsWith('https://') && !url.includes('@') ? { detailsUrl: url.split(/[?#]/)[0]!.slice(0, 1024) } : {};
  const checks = runs.check_runs.map((c) => ({
    name: diagnostic(c.name, 160),
    ...(c.status === 'completed' && c.conclusion !== 'success'
      ? {
          taint: 'untrusted' as const,
          conclusion: diagnostic(c.conclusion, 40),
          title: diagnostic(c.output?.title, 200),
          summary: diagnostic(c.output?.summary),
        }
      : {}),
    status: c.status !== 'completed' ? 'running' : c.conclusion === 'success' ? 'passed' : 'failed',
    ...link(c.details_url ?? c.html_url),
  }));
  const seen = new Set<string>();
  for (const s of statuses)
    if (!seen.has(s.context)) {
      seen.add(s.context);
      checks.push({
        name: diagnostic(s.context, 160),
        status: s.state === 'success' ? 'passed' : s.state === 'pending' ? 'running' : 'failed',
        ...link(s.target_url),
      });
    }
  if (reviews.length >= 100 || statuses.length >= 100 || runs.total_count > runs.check_runs.length)
    checks.push({ name: '检查或评审记录不完整', status: 'running' });
  return {
    ...pullInfo(pr, repo),
    reviewers,
    checks,
    reviewComments,
    reviewDecision: policy?.reviewDecision ?? null,
    mergeStateStatus: policy?.mergeStateStatus ?? null,
    ...(queue && !pr.merged && pr.state === 'open' && policy?.mergeQueueEntry !== undefined
      ? {
          mergeQueued: !!policy.mergeQueueEntry,
          mergeQueuePosition: policy.mergeQueueEntry?.position ?? null,
        }
      : {}),
  };
}
function pullInfo(pr: Pull, repo: string) {
  return {
    ...(pr.node_id ? { nodeId: pr.node_id } : {}),
    prNumber: pr.number,
    mergedAt: pr.merged_at ?? null,
    externalId: String(pr.id),
    author: pr.user.login,
    ...(pr.user.id ? { authorId: String(pr.user.id) } : {}),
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
export class GithubMergeError extends Error {
  constructor(
    readonly status?: number,
    readonly responseText = '',
    graphql = false,
  ) {
    super(
      graphql
        ? diagnostic(responseText, 190) || 'GitHub 入队失败'
        : status === 409
          ? 'PR 提交已变化，请同步后重新评审。'
          : status === 405
            ? 'PR 存在合并冲突或分支保护限制，请在 GitHub 核对。'
            : 'GitHub 未确认合并成功，请同步 PR 后重试。',
    );
  }
}
export async function githubPr(api: Api, token: string, op: Op, defaultBranch: string, localRepo?: string) {
  const { repo } = op;
  if (op.action === 'syncPr') {
    const pr = await snapshot(api, token, repo, op.prNumber, localRepo, op.checkQueue);
    if (pr.mergeQueued !== false) return pr;
    // A merge may complete between the REST read and the queue lookup.
    return {
      ...(await snapshot(api, token, repo, op.prNumber, localRepo)),
      mergeQueued: false,
      mergeQueuePosition: null,
    };
  }
  if (op.action === 'mergePr') {
    const pr = await snapshot(api, token, repo, op.prNumber, localRepo);
    if (pr.commitSha !== op.expectedHeadSha) throw new GithubMergeError(409);
    if (pr.state !== 'open' || pr.merged) throw new GithubMergeError(405);
    // Revalidate the exact approval just before writing, including a dismissal on an unchanged HEAD.
    const approval = op.externalApproval;
    if (
      approval &&
      (!pr.reviewers.some((r) => r.state === 'APPROVED' && r.externalId === approval.githubId) ||
        pr.reviewDecision === 'CHANGES_REQUESTED' ||
        pr.reviewers.some((r) => r.state === 'CHANGES_REQUESTED') ||
        !pr.checks.length ||
        pr.checks.some((c) => c.status !== 'passed') ||
        approval.requiredChecks.some((name) => !pr.checks.some((c) => c.name === name)))
    )
      throw new GithubMergeError(405);
    if (localRepo) {
      await mergeLocalPull(localRepo, pr.baseBranch, pr.headBranch, op.expectedHeadSha).catch(() => {
        throw new GithubMergeError(405);
      });
      const now = new Date().toISOString();
      return { ...pr, merged: true, state: 'closed', mergedAt: now, updatedAt: now };
    }
    try {
      const result = await api<{ merged: boolean }>(
        '/repos/' + repo + '/pulls/' + op.prNumber + '/merge',
        token,
        'PUT',
        {
          key: op.idempotencyKey,
          fields: {
            sha: op.expectedHeadSha,
            merge_method: op.mergeMethod,
            ...(op.commitTitle ? { commit_title: op.commitTitle } : {}),
          },
        },
      );
      if (result.merged !== true) throw new GithubMergeError();
    } catch (error) {
      if (!(
        error instanceof GithubMergeError &&
        error.status === 405 &&
        /merge queue/i.test(error.responseText) &&
        pr.nodeId
      ))
        throw error;
      let position: number | null = null;
      try {
        const result = await api<GithubQueueResult>('/graphql', token, 'POST', {
          key: op.idempotencyKey,
          fields: enqueuePullRequest(pr.nodeId, op.expectedHeadSha),
        });
        const entry = result.data?.enqueuePullRequest?.mergeQueueEntry;
        if (!entry?.id) throw new GithubMergeError();
        position = entry.position ?? null;
      } catch (err) {
        if (!(err instanceof GithubMergeError && err.responseText.split(', ').every(alreadyInMergeQueue))) throw err;
      }
      const fresh = await snapshot(api, token, repo, op.prNumber, localRepo);
      if (
        fresh.commitSha !== op.expectedHeadSha ||
        fresh.headBranch !== pr.headBranch ||
        fresh.baseBranch !== pr.baseBranch ||
        fresh.nodeId !== pr.nodeId
      )
        throw new GithubMergeError(409);
      if (fresh.merged) return fresh;
      if (fresh.state !== 'open') throw new GithubMergeError(405);
      return { ...fresh, mergeQueued: true, mergeQueuePosition: position };
    }
    const merged = await snapshot(api, token, repo, op.prNumber, localRepo);
    if (
      !merged.merged ||
      merged.commitSha !== pr.commitSha ||
      merged.baseBranch !== pr.baseBranch ||
      merged.headBranch !== pr.headBranch
    )
      throw new GithubMergeError();
    return merged;
  }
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
  if (op.repairPrNumber) {
    if (!existing || existing.number !== op.repairPrNumber || existing.state !== 'open' || existing.merged)
      throw Error('Repair requires the original open PR');
    if (existing.head.sha === op.commitSha) return snapshot(api, token, repo, existing.number, localRepo);
    if (existing.head.sha !== op.baseCommitSha) throw Error('Repair head changed');
  }
  await pushDelivery(localRepo ?? 'https://github.com/' + repo + '.git', localRepo ? '' : token, op);
  if (op.repairPrNumber) {
    const result = await snapshot(api, token, repo, op.repairPrNumber);
    if (result.commitSha !== op.commitSha) throw Error('PR head not updated');
    await api(base + '/issues/' + op.repairPrNumber + '/comments', token, 'POST', {
      body: '原分支续修 ' + op.commitSha + '\n' + (op.aiReviewComment ?? '') + '\n' + marker,
      key: key + '-repair',
    });
    return result;
  }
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
    return await snapshot(api, token, repo, number, localRepo);
  } catch {
    // A PR already exists. A failed status read must not downgrade it to local acceptance.
    return {
      ...pullInfo(pr, repo),
      reviewDecision: null,
      mergeStateStatus: null,
      reviewers: [],
      checks: [{ name: '等待同步评审与检查', status: 'running' }],
    };
  }
}
