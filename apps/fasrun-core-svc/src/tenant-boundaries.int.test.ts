import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabaseService, discoverPluginMigrations, runMigrations } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { MCP_PROTOCOL_VERSION_TARGET } from '@fasrun/plugin-entry-common';
import { createSpecRepository } from '@fasrun/plugin-spec-backend';
import { createGovernanceRepository } from '@fasrun/plugin-governance-backend';
import { createIdentityDirectoryRepository, createRbacRepository } from '@fasrun/plugin-identity-backend';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { it, expect, inject } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

it('keeps HTTP and MCP reads, writes and approvals within the active team and assignee boundary', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  const storage = mkdtempSync(join(tmpdir(), 'fasrun-team-'));
  let host: CoreHost | undefined;
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../..', import.meta.url))),
    });
    const identity = createDatabaseService(pool, 'identity');
    const directory = createIdentityDirectoryRepository(identity);
    const createdBy = 'test';
    const { id: orgId } = await directory.createOrganization({ name: 'Boundary', slug: 'boundary', createdBy });
    const team = async (slug: string) => (await directory.createTeam({ orgId, name: slug, slug, createdBy })).id;
    const a = await team('first'),
      b = await team('second');
    const member = async (name: string, teamId: string) => {
      const { id } = await directory.createMember({ orgId, name, email: name + '@test.org', createdBy });
      await directory.addMemberToTeam({ orgId, teamId, memberId: id, createdBy });
      return id;
    };
    const lead = await member('lead', a),
      peer = await member('peer', a),
      other = await member('other', b);
    await createRbacRepository(identity).insertRoleAssignment({
      orgId,
      memberId: lead,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: a,
      createdBy,
    });
    // The general organization role alone cannot grant access to another team's records.
    await createRbacRepository(identity).insertRoleAssignment({
      orgId,
      memberId: lead,
      roleCode: 'member',
      scopeType: 'organization',
      scopeRefId: orgId,
      createdBy,
    });
    host = createCoreHost({
      env: {
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
        FASRUN_CORE_STORAGE_DIR: storage,
      },
      logger: pino({ level: 'silent' }),
      auth: {
        authenticate: () =>
          Promise.resolve({ orgId, principalId: lead, memberId: lead, kind: 'member', actorDisplay: 'Lead' }),
        // Grant the endpoint permission, leaving the resource ownership checks under test.
        authorize: (input) =>
          Promise.resolve({
            allowed: input.scopeType === 'team' ? input.scopeId === a : input.permission !== 'knowledge.edit',
          }),
      },
    });
    await host.backend.start();
    const {
      backend: { server },
      orchestrationRepository: works,
      todoNotificationService: todos,
    } = host;
    const work = (teamId: string, triggerMemberId: string, repo: string) =>
      works.insertWork({
        orgId,
        teamId,
        triggerMemberId,
        repo,
        title: repo,
        createdBy,
        projectId: 'project',
        sourceEventKey: newId('evt'),
        authorizationRecordId: newId('auth'),
        status: 'front_running',
        phase: 'front',
      });
    const own = await work(a, lead, 'test/a'),
      foreign = await work(b, other, 'test/b');
    const todo = (teamId: string, workId: string, assignee: string) =>
      todos.createTodo({
        orgId,
        workId,
        teamId,
        gateId: newId('gat'),
        kind: 'spec_review',
        title: 'Review',
        assigneeMemberIds: [assignee],
        actorId: createdBy,
        requestId: newId('req'),
        decisionCard: { blockingReason: 'Review required', options: [{ id: 'yes', label: 'yes', value: 'approve' }] },
      });
    const assigned = await todo(a, own.id, peer),
      outside = await todo(b, foreign.id, other);
    const auth = { authorization: 'Bearer lead' },
      headers = { ...auth, 'x-fasrun-team-id': a };
    const inbox = await server.inject({ url: '/api/entry/v1/todos?mineOnly=false', headers: auth });
    expect(inbox.statusCode, inbox.body).toBe(200);
    expect(inbox.json<{ items: unknown[] }>().items).toMatchObject([{ id: assigned.id }]);
    await expect(
      todos.resolveTodo({
        orgId,
        todoId: assigned.id,
        actorId: lead,
        actorName: 'Lead',
        channel: 'mcp',
        requestId: newId('req'),
        answerText: 'ok',
      }),
    ).rejects.toThrow('Todo not assigned');
    const service = await host.serviceAccountService.createServiceAccount({
      orgId,
      payload: { name: 'Team integration', description: 'List assigned team work', scopeType: 'team', scopeRefId: a },
      actorId: lead,
      requestId: newId('req'),
    });
    const token = await host.serviceAccountService.issueToken({
      orgId,
      serviceAccountId: service.id,
      payload: { scopes: ['work.view'], expiresInDays: 1 },
      actorId: lead,
      requestId: newId('req'),
    });
    const serviceHeaders = { authorization: 'Bearer ' + token.plaintextToken };
    const scoped = await server.inject({ url: '/api/orchestration/v1/works', headers: serviceHeaders });
    expect(scoped.statusCode, scoped.body).toBe(200);
    expect(scoped.json<{ items: { id: string }[] }>().items.map((row) => row.id)).toEqual([own.id]);
    const lockedMcp = (teamId?: string) =>
      server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp',
        headers: {
          ...serviceHeaders,
          ...(teamId ? { 'x-fasrun-team-id': teamId } : {}),
          'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET,
        },
        payload: {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'orchestration.list_works', arguments: {} },
        },
      });
    const listed = await lockedMcp();
    expect(listed.body).toContain(own.id);
    expect(listed.body).not.toContain(foreign.id);
    expect((await lockedMcp(b)).statusCode).toBe(403);
    const gov = createGovernanceRepository(createDatabaseService(pool, 'governance'));
    const policy = {
      scopeType: 'team' as const,
      scopeRefId: b,
      monthlyLimit: 1,
      mode: 'hard_limit' as const,
      currency: 'USD',
      warnThresholdPct: 80,
      hardThresholdPct: 100,
    };
    const budget = await gov.upsertBudgetPolicy({
      ...policy,
      orgId,
      parentPolicyId: null,
      downgradeModelProfile: null,
      actorId: other,
    });
    const release = await gov.createBudgetRelease({
      orgId,
      workId: foreign.id,
      executionId: newId('exe'),
      budgetPolicyId: budget.id,
      requestedBy: other,
      actorId: other,
      reason: null,
    });
    for (const path of ['budgets', 'budget-releases']) {
      const list = await server.inject({ url: '/api/governance/v1/' + path, headers: auth });
      expect(list.statusCode, list.body).toBe(200);
      expect(list.json<{ items: unknown[] }>().items).toEqual([]);
    }
    const retro = await host.onboardingRetrospectiveService.createArchiveRetrospective({
      orgId,
      actorId: other,
      requestId: newId('req'),
      payload: {
        workId: foreign.id,
        repo: 'test/b',
        workTitle: 'Foreign retrospective',
        repairReasons: ['foreign repair'],
        clarificationQuestions: [],
        rejectionReasons: [],
        stageDurationsMs: {},
        feedbackSummary: {},
        evalCandidate: false,
        proposals: [],
      },
    });
    const weekly = await server.inject({
      url: '/api/knowledge/v1/retrospectives/weekly-report',
      method: 'POST',
      headers,
      payload: {},
    });
    expect(weekly.statusCode, weekly.body).toBe(200);
    expect(weekly.json()).toMatchObject({ report: { totalRetrospectives: 0 } });
    expect(weekly.body).not.toContain('foreign repair');
    const otherAccount = await host.serviceAccountService.createServiceAccount({
      orgId,
      payload: { name: 'Scheduled tasks', description: 'Team B automation', scopeType: 'team', scopeRefId: b },
      actorId: other,
      requestId: newId('req'),
    });
    const rule = await host.scheduleRuleService.createRule({
      orgId,
      actorId: other,
      requestId: newId('req'),
      payload: {
        teamId: b,
        projectId: 'project',
        repo: 'test/b',
        name: 'Foreign schedule',
        cronExpr: '0 9 * * 1',
        timezone: 'Asia/Shanghai',
        enabled: true,
        serviceAccountId: otherAccount.id,
      },
    });
    const schedulePath = '/api/orchestration/v1/schedules/' + rule.id;
    expect(
      (await server.inject({ method: 'PUT', url: schedulePath, headers, payload: { enabled: false } })).statusCode,
    ).toBe(403);
    expect(
      (await server.inject({ method: 'POST', url: schedulePath + '/trigger', headers, payload: {} })).statusCode,
    ).toBe(403);
    const paths: [string, Record<string, unknown>?][] = [
      ['knowledge/v1/retrospectives/' + retro.retrospective.id + '/eval-candidate', { evalCandidate: true }],
      ['knowledge/v1/retrospectives/weekly-report', { teamId: b }],
      [
        'governance/v1/budgets/evaluate',
        {
          teamId: b,
          workId: foreign.id,
          executionId: newId('exe'),
          callMode: 'team_api',
          estimatedCostUsd: 80,
          allowDowngrade: true,
        },
      ],
      ['orchestration/v1/schedules?teamId=' + b],
      [
        'orchestration/v1/schedules',
        {
          teamId: b,
          repo: 'test/b',
          projectId: 'project',
          name: 'Rule',
          cronExpr: '0 0 * * *',
          serviceAccountId: 'sac_other',
        },
      ],
      ['orchestration/v1/works/' + foreign.id + '/triage-confidence', { confidence: 'high', reason: 'test' }],
      ['orchestration/v1/works/' + foreign.id + '/transfer', { newTriggerMemberId: lead }],
      ['orchestration/v1/dispatch/reorder', { orderedWorkIds: [own.id, foreign.id] }],
      ['orchestration/v1/dispatch/reorder', { teamId: b, orderedWorkIds: [own.id] }],
      ['orchestration/v1/dispatch/budget-release', { releaseId: release.id, decision: 'approved' }],
      ['governance/v1/budget-releases/' + release.id + '/decide', { decision: 'approved' }],
      ['governance/v1/plugins/install/config?teamId=' + b],
      ['governance/v1/budgets?teamId=' + b],
      ['governance/v1/budgets', policy],
      ['knowledge/v1/retrospectives?teamId=' + b],
      ['knowledge/v1/retrospectives', { workId: foreign.id, repo: 'test/b', workTitle: 'Private' }],
      ['knowledge/v1/context-sources', {}],
      ['connect/v1/external-checks/evaluate', { workId: foreign.id, repo: 'test/b', pullNumber: 1 }],
      ['connect/v1/external-checks/evaluate', { workId: own.id, repo: 'test/b', pullNumber: 1 }],
      ['insight/v1/metrics/gates?teamId=' + b],
      ['insight/v1/usage?teamId=' + b],
      ['insight/v1/usage/export', { teamId: b }],
      ['insight/v1/product-events', { teamId: b }],
    ];
    for (const [path, payload] of paths) {
      const res = await server.inject({
        url: '/api/' + path,
        headers,
        ...(payload ? { method: 'POST' as const, payload } : { method: 'GET' as const }),
      });
      expect.soft(res.statusCode, path + ' ' + res.body).toBe(403);
    }
    const mcp = (name: string, args: Record<string, unknown>, teamId = a) =>
      server.inject({
        method: 'POST',
        url: '/api/entry/v1/mcp',
        headers: { ...auth, 'x-fasrun-team-id': teamId, 'mcp-protocol-version': MCP_PROTOCOL_VERSION_TARGET },
        payload: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
      });
    const ok = await mcp('orchestration.get_work', { workId: own.id });
    expect(ok.body).toContain(own.id);
    expect((await mcp('orchestration.get_work', { workId: foreign.id }, b)).statusCode).toBe(403);
    const denied = async (name: string, args: Record<string, unknown>) => {
      const res = await mcp(name, args);
      expect.soft(res.body, name).toMatch(/FASRUN_FORBIDDEN|identity.scope_forbidden/);
      expect.soft(res.json<{ result?: { isError?: boolean } }>().result?.isError, name + ' ' + res.body).toBe(true);
    };
    const layer = await createSpecRepository(createDatabaseService(pool, 'spec')).insertSpecLayer({
      orgId,
      workId: own.id,
      layer: 'requirements',
      contentDataRef: 'ref://spec/requirements/' + newId('dat'),
      createdBy,
    });
    await denied('spec.get_spec_layer', { specLayerId: layer.id });
    await host.knowledgeService.upsertRepoSetting({
      orgId,
      actorId: lead,
      requestId: newId('req'),
      payload: { repo: 'test/a', teamId: a, autonomyLevel: 'L1' },
    });
    const permitted = await mcp('spec.get_spec_layer', { specLayerId: layer.id });
    expect(permitted.body).toContain(layer.contentDataRef);
    for (const id of [assigned.id, outside.id]) await denied('entry.answer_todo', { todoId: id, answerText: 'ok' });
    await denied('orchestration.get_work', { workId: foreign.id });
    await denied('orchestration.start_work', {
      teamId: b,
      repo: 'test/b',
      projectId: 'project',
      title: 'Cross team',
      goal: 'forbidden',
    });
    for (const [workId, isExcluded, readScope] of [
      [own.id, true, ['org']],
      [foreign.id, false, ['org']],
      [own.id, false, [peer]],
    ] as const) {
      const dataRef = 'ref://orchestration/ticket/' + newId('dat');
      await works.insertDataObject({
        orgId,
        workId,
        dataRef,
        storageKey: 'ticket',
        sourceLabel: 'external_ticket_body',
        trust: 'untrusted',
        isExcluded,
        readScope: [...readScope],
        sizeBytes: 1,
        createdBy,
      });
      await denied('orchestration.read_data_ref', { dataRef });
    }
    expect((await todos.getTodo(orgId, assigned.id))?.status).toBe('pending');
  } finally {
    await host?.stop();
    await pool.end();
    await db.drop();
    rmSync(storage, { recursive: true, force: true });
  }
});
