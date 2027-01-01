import Fastify from 'fastify';
import { it, expect, vi } from 'vitest';
import { defaultMappings } from '@fasrun/plugin-connect-common';
import { registerConnectAdminRoutes, type RegisterConnectAdminRoutesOptions } from './connect-admin-routes.js';
it('previews only the authorized connector summary without persistence or untrusted fields', async () => {
  const server = Fastify();
  server.addHook('onRequest', (req, _reply, done) => {
    Object.assign(req, { fasrunPrincipal: { orgId: 'org-a' } });
    done();
  });
  const sample = vi.fn().mockResolvedValueOnce({
    issueKey: 'QA-24',
    jiraStatus: 'In QA',
    authorization: 'credential',
    secret: 'private',
    title: 'token=hidden',
    proactive: { fields: { priority: 'High' }, labels: ['bug', 'Bearer hidden'] },
  });
  const audit = vi.fn();
  const find = vi.fn().mockResolvedValue({ provider: 'jira', config: { teamId: 'team-a' } });
  registerConnectAdminRoutes(server, {
    management: {
      repository: { recentMappingSample: sample, findIntegrationById: find },
      teamIds: () => Promise.resolve(['team-a']),
      audit: { record: audit },
    },
    mcpClientRegistryService: {},
  } as unknown as RegisterConnectAdminRoutesOptions);
  const mappings = defaultMappings('jira');
  const send = (extra: Record<string, unknown>) =>
    server.inject({ method: 'POST', url: '/integrations/int-test/mappings/preview', payload: { mappings, ...extra } });
  try {
    const result = await send({});
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({
      sourceKind: 'recent_inbox_event',
      sourceSample: { labels: ['bug', '[REDACTED]'] },
      mappedWork: { fasrunStatus: 'todo', priority: 'P1', mappedTeamId: 'team-a' },
    });
    expect(result.body).toContain('未配置映射');
    expect(result.body).not.toMatch(/private|credential|hidden|authorization/);
    expect(sample).toHaveBeenCalledWith('org-a', 'int-test');
    const custom = await send({ sample: { title: 'sample', status: 'Done', issueType: 'Bug' } });
    expect(custom.json()).toMatchObject({
      sourceKind: 'custom_sample',
      mappedWork: { workType: 'bug', fasrunStatus: 'done' },
    });
    expect((await send({ sample: { title: 'sample', teamId: 'elsewhere' } })).statusCode).toBe(422);
    expect(sample).toHaveBeenCalledTimes(1);
    expect((await send({})).json()).toMatchObject({ sourceKind: 'builtin_sample' });
    find.mockResolvedValueOnce({ config: { kind: 'plugin_secret' } });
    expect((await send({})).statusCode).toBe(404);
    expect(sample).toHaveBeenCalledTimes(2);
    find.mockResolvedValueOnce(undefined);
    expect((await send({})).statusCode).toBe(404);
    expect(audit).not.toHaveBeenCalled();
  } finally {
    await server.close();
  }
});

it('checks team management and rejects scope escalation before saving or auditing', async () => {
  const app = Fastify(),
    save = vi.fn().mockResolvedValue(true),
    record = vi.fn();
  app.addHook('onRequest', (req, _reply, done) => {
    Object.assign(req, { fasrunPrincipal: { orgId: 'org-a', memberId: 'mem-a' } });
    done();
  });
  registerConnectAdminRoutes(app, {
    manageTeam: (_req: unknown, team: string) => Promise.resolve(team === 'T'),
    management: {
      repository: {
        findIntegrationById: () => Promise.resolve({ orgId: 'org-a', scope: ['PAY'], config: {}, provider: 'jira' }),
        saveTeamBinding: save,
      },
      teamIds: () => Promise.resolve(['T', 'B']),
      audit: { record },
    },
    mcpClientRegistryService: {},
  } as unknown as RegisterConnectAdminRoutesOptions);
  const put = (teamId: string, projectOrBoardKey: string) =>
    app.inject({
      method: 'PUT',
      url: '/integrations/int-a/team-bindings/' + teamId,
      payload: { teamId, projectOrBoardKey },
    });
  try {
    expect((await put('T', 'OTHER')).statusCode).toBe(422);
    expect((await put('B', 'PAY')).statusCode).toBe(403);
    expect(save).not.toHaveBeenCalled();
    expect((await put('T', 'PAY')).statusCode).toBe(200);
    expect(record).toHaveBeenCalledWith(expect.anything(), 'connect.team_binding_updated', {
      integrationId: 'int-a',
      teamId: 'T',
    });
  } finally {
    await app.close();
  }
});
