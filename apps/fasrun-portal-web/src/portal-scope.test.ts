// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { scopedStreamUrl, bindPortalScope, portalApi, scopeChangedMessage } from './web/api/portal-api.js';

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
