// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import {
  workbenchApi,
  scopedStreamUrl,
  bindPortalScope,
  portalApi,
  scopeChangedMessage,
} from './web/api/portal-api.js';

it('pins writes to the document scope and signals a stale session without retrying', async () => {
  const stale = vi.fn();
  window.addEventListener('fasrun:scope-changed', stale);
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ problemCode: 'portal.scope_changed' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({}));
  vi.stubGlobal('fetch', send);
  try {
    bindPortalScope({ orgId: 'org-a', teamId: null });
    await expect(portalApi.reorder(['work-a'])).rejects.toThrow(scopeChangedMessage);
    expect(stale).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      headers: { 'x-fasrun-expected-org-id': 'org-a', 'x-fasrun-expected-team-id': '' },
    });
    bindPortalScope({ orgId: 'org-b', teamId: 'team-b' });
    await portalApi.summary(new AbortController().signal);
    expect(send.mock.calls[1]?.[1]?.headers).toMatchObject({
      'x-fasrun-expected-org-id': 'org-b',
      'x-fasrun-expected-team-id': 'team-b',
    });
  } finally {
    window.removeEventListener('fasrun:scope-changed', stale);
    vi.unstubAllGlobals();
  }
});

it('binds EventSource reconnects to the document scope, including all teams', () => {
  for (const teamId of [null, 'team-a']) {
    const url = new URL(scopedStreamUrl('/api/stream?since=3', { orgId: 'org-a', teamId }));
    expect(Object.fromEntries(url.searchParams)).toEqual({
      since: '3',
      _expectedOrg: 'org-a',
      _expectedTeam: teamId ?? '',
    });
  }
});

it('binds every experiment request to the selected team and handles absent runs and required previews', async () => {
  const api = workbenchApi({ orgId: 'o1', teamId: 't2' });
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response('', { status: 404 }))
    .mockResolvedValueOnce(Response.json({ problemCode: 'workflow.preview_required' }, { status: 422 }))
    .mockImplementation(() => Promise.resolve(Response.json({})));
  vi.stubGlobal('fetch', send);
  try {
    expect(await api.getWorkExperiment('w1')).toBeNull();
    await expect(api.create({ teamId: 't2' }, 'key')).rejects.toMatchObject({ code: 'workflow.preview_required' });
    await api.previewVerification({
      verificationMode: 'ai_auto',
      metricName: 'p99',
      direction: 'minimize',
      acceptanceCriteria: '降低延迟',
      files: [],
      immutableEvalPaths: [],
      writablePaths: [],
      teamId: 't2',
    });
    await api.sendExperimentCommand('ex', 'pause');
    await api.injectExperimentGuidance('ex', 1, '缓存');
    await api.promoteExperimentReview('ex', '通过测试');
    await api.getExperimentAttemptDetail('ex', 3);
    const base = '/api/workflow/v1/experiments/';
    expect(send.mock.calls.map(([url]) => url)).toEqual([
      base + 'by-work/w1',
      '/api/orchestration/v1/works',
      base + 'preview-verification',
      base + 'ex/command',
      base + 'ex/branches/1/guidance',
      base + 'ex/promote-review',
      base + 'ex/attempts/3',
    ]);
    for (const [, init] of send.mock.calls)
      expect(init?.headers).toMatchObject({
        'x-fasrun-surface': 'workbench',
        'x-fasrun-workbench-team': 't2',
        'x-fasrun-expected-org-id': 'o1',
      });
  } finally {
    vi.unstubAllGlobals();
  }
});
