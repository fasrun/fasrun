import {
  createConnectStoreRepository,
  encryptSecretEnvelope,
  parseMasterKeyring,
  createModelCallRepository,
} from '@fasrun/plugin-connect-backend';
// Full-stack PostgreSQL RLS + CoreHost HTTP integration test for SF-9 T003 proactive work rules,
// three-tier reception mode (off/observe/auto), pending-decision limit pause, and observation triage closure
// (SF-9 T003, D-3, R-orchestration-011.S1, R-orchestration-011.S2, TC-ORCHESTRATION-011).
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import { createOrchestrationRepository, createProactiveWorkRepository } from '@fasrun/plugin-orchestration-backend';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const hosts: CoreHost[] = [];

afterEach(async () => {
  await Promise.all(hosts.splice(0).map((h) => h.stop()));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

describe('SF-9 T003: Proactive Work Rules, 3-Tier Reception Mode & Observation Closure (R-orchestration-011)', () => {
  it('TC-ORCHESTRATION-011 verifies PostgreSQL RLS, observe->convert/ignore closure, team<=org ceiling, org_admin auto confirmation + audit, pending limit pause, and explicit request bypass', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 8 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const rbacRepo = createRbacRepository(identityDb);
    const authRecordRepo = createAuthorizationRepository(identityDb);
    const authz = createAuthzService({ repository: rbacRepo, authorizationRepository: authRecordRepo, audit });

    const orgA = await directoryRepo.createOrganization({
      name: '星河科技',
      slug: 'xinghe-proactive-a',
      createdBy: 'sys',
    });
    const orgB = await directoryRepo.createOrganization({
      name: '隔离组织',
      slug: 'xinghe-proactive-b',
      createdBy: 'sys',
    });
    const teamA = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '支付研发组',
      slug: 'pay-dev',
      createdBy: 'sys',
    });

    const orgAdmin = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '林管理',
      email: 'admin@proactive.test',
      source: 'local',
      createdBy: 'sys',
    });
    const teamLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周负责',
      email: 'lead@proactive.test',
      source: 'local',
      createdBy: 'sys',
    });
    const orgBAdmin = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '外部管理',
      email: 'admin@orgb.test',
      source: 'local',
      createdBy: 'sys',
    });

    await authz.assignRole({
      orgId: orgA.id,
      memberId: orgAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: 'req_g1',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: teamLead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: teamA.id,
      actorId: 'sys',
      requestId: 'req_g2',
    });
    await authz.assignRole({
      orgId: orgB.id,
      memberId: orgBAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgB.id,
      actorId: 'sys',
      requestId: 'req_g3',
    });

    const tokens = new Map<string, { memberId: string; orgId: string; roles: string[] }>([
      ['org-admin', { memberId: orgAdmin.id, orgId: orgA.id, roles: ['org_admin'] }],
      ['team-lead', { memberId: teamLead.id, orgId: orgA.id, roles: ['team_lead'] }],
      ['orgb-admin', { memberId: orgBAdmin.id, orgId: orgB.id, roles: ['org_admin'] }],
    ]);

    const auth: AuthService = {
      authenticate(credential) {
        const entry = tokens.get(credential);
        if (!entry) return Promise.reject(new Error('Invalid token'));
        return Promise.resolve({
          kind: 'member',
          principalId: entry.memberId,
          memberId: entry.memberId,
          orgId: entry.orgId,
          roles: entry.roles,
        });
      },
      authorize: async (input) => {
        if (input.permission === 'authenticated') return { allowed: true };
        const decision = await authz.check({
          orgId: input.principal.orgId,
          principalId: input.principal.principalId,
          principalKind: 'member',
          permission: input.permission,
          scope: {
            orgId: input.principal.orgId,
            ...(input.principal.orgId === orgA.id ? { teamId: teamA.id } : {}),
          },
          requestId: newId('req'),
        });
        return {
          allowed: decision.allowed,
          ...(decision.matchedRule ? { matchedRule: decision.matchedRule } : {}),
          ...(decision.reason ? { reason: decision.reason } : {}),
        };
      },
    };

    const host = createCoreHost({
      env: {
        FASRUN_CORE_INTERNAL_TOKEN: 'test-inbox-token'.repeat(3),
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
      },
      logger: silent,
      auth,
    });
    hosts.push(host);
    await host.backend.start();
    const server = host.backend.server;

    for (const memberId of [orgAdmin.id, teamLead.id])
      await directoryRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamA.id, memberId, createdBy: 'sys' });
    const setting = await host.knowledgeService.upsertRepoSetting({
      orgId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
      payload: { repo: 'xinghe/payment', teamId: teamA.id, autonomyLevel: 'L1' },
    });
    expect(
      (await host.todoNotificationService.checkTeamPendingDecisionCapacity(orgA.id, teamA.id, 'proactive'))
        .maxPendingDecisions,
    ).toBe(10);
    // 1. Team lead creates proactive rule (default mode is 'observe')
    const ruleRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/rules',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        teamId: teamA.id,
        projectId: setting.id,
        name: 'Jira Auto Bug Triage',
        sourceSystem: 'jira',
        repoPattern: 'xinghe/*',
        matchLabels: ['bug-auto'],
        matchFields: { severity: 'P1' },
        processTemplateId: 'tpl_bugfix',
        priority: 100,
      },
    });
    expect(ruleRes.statusCode).toBe(201);

    // 2. R-orchestration-011.S1: Observe mode produces 2 observations, 0 works; convert #1 & ignore #2
    // Probe from another PostgreSQL session while the adapter is still running.
    const lockProbes: { event: boolean; rule: boolean }[] = [];
    const probeRuleId = ruleRes.json<{ rule: { id: string } }>().rule.id;
    const queries: string[] = [];
    host.contextSourceService.registerAdapter({
      key: 'test-readonly',
      displayName: '测试诊断',
      queryReadOnly: async ({ query }) => {
        queries.push(query);
        if (queries.length === 1) {
          const connection = await appPool.connect();
          try {
            await connection.query('BEGIN');
            await connection.query("select set_config('fasrun.org_id',$1,true)", [orgA.id]);
            const key = orgA.id + ':proactive:jira:XH-501';
            const event = await connection.query<{ free: boolean }>(
              'select pg_try_advisory_xact_lock(hashtextextended($1,0)) as free',
              [key],
            );
            const rule = await connection.query(
              'select id from orchestration.proactive_rule where org_id=$1 and id=$2 for update nowait',
              [orgA.id, probeRuleId],
            );
            lockProbes.push({ event: event.rows[0]?.free === true, rule: rule.rowCount === 1 });
          } finally {
            await connection.query('ROLLBACK');
            connection.release();
          }
        }
        return Promise.resolve({
          items: [{ kind: 'error', id: 'i', repo: 'xinghe/payment', title: 'private raw finding', data: {} }],
          fetchedAt: new Date().toISOString(),
        });
      },
    });
    await host.contextSourceService.registerSource({
      orgId: orgA.id,
      actorId: orgAdmin.id,
      requestId: newId('req'),
      payload: {
        name: 'diagnostic',
        sourceKind: 'diagnostic_errors',
        adapterKey: 'test-readonly',
        endpointUrl: 'https://example.test',
        cacheTtlSeconds: 120,
        readOnly: true,
        config: { teamId: teamA.id, repo: 'XingHe/PAYMENT' },
      },
    });
    const ev1 = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/events/evaluate',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        teamId: teamA.id,
        sourceSystem: 'jira',
        externalEventId: 'XH-501',
        repo: 'xinghe/payment',
        bodyText: '复现步骤 private stack',
        title: 'Checkout 502 error',
        labels: ['bug-auto'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(ev1.statusCode).toBe(200);
    expect(ev1.json<{ decision: string }>().decision).toBe('observed');
    expect(ev1.json()).toMatchObject({
      observation: {
        confidence: 'high',
        payload: { triage: { readOnly: true, codeModified: false, confidence: 'high' } },
      },
    });
    expect(lockProbes).toEqual([{ event: true, rule: true }]);
    expect(queries).toEqual(['xinghe/payment errors']);
    expect(ev1.body).toContain('正文包含复现步骤');
    expect(ev1.body).toContain('获得 1 条线索');
    expect(ev1.body).not.toContain('private');
    expect(await audit.list!(orgA.id)).toContainEqual(
      expect.objectContaining({ action: 'knowledge.triage_report.generated' }),
    );
    const obs1Id = ev1.json<{ observation: { id: string } }>().observation.id;

    const ev2 = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/events/evaluate',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        teamId: teamA.id,
        sourceSystem: 'jira',
        externalEventId: 'XH-502',
        repo: 'xinghe/payment',
        title: 'Stale staging alert',
        labels: ['bug-auto'],
        fields: { severity: 'P1' },
        confidence: 'low',
      },
    });
    expect(ev2.statusCode).toBe(200);
    const obs2Id = ev2.json<{ observation: { id: string } }>().observation.id;

    const viewer = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '观察成员',
      email: 'viewer@proactive.test',
      source: 'local',
      createdBy: 'sys',
    });
    await directoryRepo.addMemberToTeam({ orgId: orgA.id, teamId: teamA.id, memberId: viewer.id, createdBy: 'sys' });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: viewer.id,
      roleCode: 'viewer',
      scopeType: 'team',
      scopeRefId: teamA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    tokens.set('viewer', { orgId: orgA.id, memberId: viewer.id, roles: ['viewer'] });
    const observationsUrl = '/api/orchestration/v1/proactive/observations';
    const viewerHeaders = { authorization: 'Bearer viewer', 'x-fasrun-team-id': teamA.id };
    for (const auth of [viewerHeaders, { authorization: 'Bearer team-lead' }]) {
      const visible = await server.inject({
        method: 'GET',
        url: observationsUrl + '?teamId=' + teamA.id,
        headers: auth,
      });
      expect(visible.statusCode, visible.body).toBe(200);
      expect(visible.json()).toMatchObject({ count: 2, items: [{ teamId: teamA.id }, { teamId: teamA.id }] });
    }
    const otherTeam = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '结算组',
      slug: 'settlement',
      createdBy: 'sys',
    });
    expect(
      (await server.inject({ method: 'GET', url: observationsUrl + '?teamId=' + otherTeam.id, headers: viewerHeaders }))
        .statusCode,
    ).toBe(403);
    for (const action of ['convert', 'ignore']) {
      const denied = await server.inject({
        method: 'POST',
        url: observationsUrl + '/' + obs1Id + '/' + action,
        headers: viewerHeaders,
        payload: action === 'convert' ? { workType: 'bug' } : { reason: '重复事件' },
      });
      expect(denied.statusCode, denied.body).toBe(403);
    }

    const runs = (token: string, teamId?: string) =>
      server.inject({
        method: 'GET',
        url:
          '/api/orchestration/v1/proactive/runs?decision=observed&ruleId=' +
          probeRuleId +
          (teamId ? '&teamId=' + teamId : ''),
        headers: { authorization: 'Bearer ' + token },
      });
    const replayResponse = await runs('team-lead', teamA.id);
    expect(replayResponse.statusCode, replayResponse.body).toBe(200);
    const traces = replayResponse.json<{ items: { id: string; steps: unknown[] }[] }>().items;
    expect(traces).toHaveLength(2);
    expect(traces[0]?.id).toMatch(/^prr_/);
    expect(traces[0]?.steps).toHaveLength(8);
    expect(replayResponse.body).not.toContain('private');
    expect((await runs('viewer', teamA.id)).statusCode).toBe(403);
    expect((await runs('team-lead', otherTeam.id)).statusCode).toBe(403);
    expect((await runs('orgb-admin')).statusCode).toBe(403);
    expect((await appPool.query('select id from orchestration.proactive_rule_run')).rowCount).toBe(0);
    // Cross-org RLS check: Org B sees 0 rules and 0 observations from Org A
    const orgBObs = await server.inject({
      method: 'GET',
      url: '/api/orchestration/v1/proactive/observations',
      headers: { authorization: 'Bearer orgb-admin' },
    });
    expect(orgBObs.statusCode).toBe(200);
    expect(orgBObs.json<{ count: number }>().count).toBe(0);

    // Convert obs1 -> creates authorized work; ignore obs2 -> ignored
    const convRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/proactive/observations/${obs1Id}/convert`,
      headers: { authorization: 'Bearer team-lead' },
      payload: { workType: 'bug', note: '   ' },
    });
    expect(convRes.statusCode).toBe(200);
    expect(convRes.json()).toMatchObject({ observation: { decisionReason: null } });
    expect(convRes.json<{ work: { source: string } }>().work.source).toBe('proactive');

    const ignRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/proactive/observations/${obs2Id}/ignore`,
      headers: { authorization: 'Bearer team-lead' },
      payload: { reason: 'Staging noise' },
    });
    expect(ignRes.statusCode).toBe(200);
    expect(ignRes.json<{ observation: { status: string } }>().observation.status).toBe('ignored');

    const root = '/api/orchestration/v1/proactive/';
    const headers = { authorization: 'Bearer org-admin' };
    const calibration = await server.inject({ method: 'GET', url: root + 'policy?teamId=' + teamA.id, headers });
    expect(calibration.json()).toMatchObject({
      calibration: {
        windowDays: 7,
        totalMatched: 2,
        convertedCount: 1,
        ignoredCount: 1,
        adoptionRate: 0.5,
        readyForAuto: false,
        ignoreReasonBreakdown: { 其他: 1 },
      },
    });
    const evaluate = (externalEventId: string, extra: Record<string, unknown> = {}) =>
      server.inject({
        method: 'POST',
        url: root + 'evaluate',
        headers,
        payload: {
          teamId: teamA.id,
          sourceSystem: 'jira',
          externalEventId,
          repo: 'xinghe/payment',
          title: '缺陷诊断',
          labels: ['bug-auto'],
          fields: { severity: 'P1' },
          ...extra,
        },
      });
    expect((await evaluate('fake', { explicitRequesterId: teamLead.id })).statusCode).toBe(422);
    const otherSetting = await host.knowledgeService.upsertRepoSetting({
      orgId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
      payload: { repo: 'xinghe/other', teamId: otherTeam.id, autonomyLevel: 'L1' },
    });
    const foreignDraft = await server.inject({
      method: 'POST',
      url: root + 'rules/dry-run',
      headers,
      payload: {
        teamId: teamA.id,
        projectId: otherSetting.id,
        name: '跨团队试跑',
        sourceSystem: 'jira',
      },
    });
    expect(foreignDraft.statusCode, foreignDraft.body).toBe(403);
    const invalid = await evaluate('wrong-repo', { repo: 'xinghe/other' });
    expect(
      (
        await server.inject({
          method: 'POST',
          url: root + 'observations/' + invalid.json<{ observation: { id: string } }>().observation.id + '/convert',
          headers,
          payload: {},
        })
      ).statusCode,
    ).toBe(422);
    const observed = (await evaluate('XH-503')).json<{ observation: { id: string } }>().observation;
    // 3. R-orchestration-011.S2: Team trying auto under org observe ceiling -> 422
    const loosenRes = await server.inject({
      method: 'PUT',
      url: '/api/orchestration/v1/proactive/policy',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        scopeType: 'team',
        scopeRefId: teamA.id,
        mode: 'auto',
        orgAdminConfirmed: true,
        highConfidenceOnly: true,
        confirmReason: '确认自动接收',
      },
    });
    expect(loosenRes.statusCode).toBe(422);

    // Org admin confirms org=auto and team=auto
    const orgAuto = await server.inject({
      method: 'PUT',
      url: '/api/orchestration/v1/proactive/policy',
      headers: { authorization: 'Bearer org-admin' },
      payload: {
        scopeType: 'organization',
        scopeRefId: orgA.id,
        mode: 'auto',
        orgAdminConfirmed: true,
        confirmReason: 'Enable auto pilot',
      },
    });
    expect(orgAuto.statusCode).toBe(200);
    const teamAuto = await server.inject({
      method: 'PUT',
      url: '/api/orchestration/v1/proactive/policy',
      headers: { authorization: 'Bearer org-admin' },
      payload: {
        scopeType: 'team',
        scopeRefId: teamA.id,
        mode: 'auto',
        orgAdminConfirmed: true,
        highConfidenceOnly: true,
        confirmReason: '确认自动接收',
      },
    });
    expect(teamAuto.statusCode).toBe(200);

    expect(teamAuto.json()).toMatchObject({ policy: { highConfidenceOnly: true } });
    // Auto mode with available pending capacity -> creates work automatically
    const autoWorkRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/events/evaluate',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        teamId: teamA.id,
        sourceSystem: 'jira',
        externalEventId: 'XH-503',
        repo: 'xinghe/payment',
        title: 'Auto created P1 fix',
        labels: ['bug-auto'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(autoWorkRes.statusCode).toBe(200);
    expect(autoWorkRes.json<{ decision: string }>().decision).toBe('auto_work_created');

    const workId = autoWorkRes.json<{ work: { id: string } }>().work.id;
    const works = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
    const manualId = convRes.json<{ work: { id: string } }>().work.id;
    for (const id of [manualId, workId]) {
      expect(await works.findWorkById(orgA.id, id)).toMatchObject({
        triageConfidence: 'high',
        triageConfidenceReason: '事件置信度高，未发现进行中的重复工作',
      });
    }
    expect((await evaluate('XH-503')).json()).toMatchObject({ decision: 'auto_work_created', work: { id: workId } });
    expect((await evaluate('simulated-only', { simulate: true })).json()).toMatchObject({
      decision: 'simulated',
      effectiveMode: 'auto',
    });
    const items = (await server.inject({ method: 'GET', url: root + 'observations', headers })).json<{
      items: { externalEventId: string }[];
    }>().items;
    expect(items.some((o) => o.externalEventId === 'simulated-only')).toBe(false);

    expect(
      (await host.todoNotificationService.listTodos({ orgId: orgA.id, workId })).some((t) =>
        t.gateId.startsWith('intake:'),
      ),
    ).toBe(false);
    expect(
      (await server.inject({ method: 'GET', url: root + 'observations?status=converted', headers })).json<{
        items: unknown[];
      }>().items,
    ).toContainEqual(expect.objectContaining({ id: observed.id, convertedWorkId: workId }));
    expect(
      (
        await createOrchestrationRepository(createDatabaseService(appPool, 'orchestration')).listStepRunsByWork(
          orgA.id,
          workId,
        )
      ).length,
    ).toBeGreaterThan(0);
    const rule = ruleRes.json<{ rule: { id: string; preAuthorizationRecordId: string } }>().rule;
    for (const sourceSystem of ['feishu', 'feishu_group']) {
      const res = await server.inject({
        method: 'POST',
        url: root + 'rules',
        headers,
        payload: { teamId: teamA.id, projectId: setting.id, name: sourceSystem, sourceSystem },
      });
      expect(res.statusCode, res.body).toBe(201);
      expect((await evaluate('only-' + sourceSystem, { sourceSystem })).json()).toMatchObject({
        decision: 'observed',
        observation: { status: 'pending' },
      });
      expect(
        (
          await server.inject({
            method: 'DELETE',
            url: root + 'rules/' + res.json<{ rule: { id: string; preAuthorizationRecordId: string } }>().rule.id,
            headers,
          })
        ).statusCode,
      ).toBe(200);
    }
    // Recheck the live team and principal independently of the existing grant.
    const patchRule = async (payload: object) => {
      const res = await server.inject({ method: 'PATCH', url: root + 'rules/' + rule.id, headers, payload });
      expect(res.statusCode, res.body).toBe(200);
    };
    const history = await createProactiveWorkRepository(createDatabaseService(appPool, 'orchestration')).recentWork!(
      orgA.id,
      teamA.id,
      'xinghe/payment',
      new Date(0),
      'XH-501',
    );
    expect(history.find((item) => item.workId === manualId)).toMatchObject({ sameFingerprint: true });
    expect(history.find((item) => item.workId === workId)).toMatchObject({ sameFingerprint: false });
    await patchRule({ autoMinConfidence: 'medium', cooldownMinutes: 0 });
    expect((await evaluate('medium-only', { confidence: 'medium', title: '中等信号' })).json()).toMatchObject({
      decision: 'observed',
      observation: { degradedReason: 'below_confidence_threshold' },
    });
    for (const extra of [{ fingerprint: 'XH-501', title: '不同的标题' }, { title: 'Checkout 502 error' }]) {
      const result = await evaluate('dup-' + (extra.fingerprint ?? 'title'), { confidence: 'high', ...extra });
      expect(result.json()).toMatchObject({
        decision: 'observed',
        observation: {
          confidence: 'low',
          degradedReason: 'active_duplicate',
          payload: { triage: { duplicateCandidates: [{ workId: manualId }] } },
        },
      });
    }
    await patchRule({ autoMinConfidence: 'high', cooldownMinutes: 1440 });
    const low = (await evaluate('low-confidence', { confidence: 'low' })).json<{ observation: { id: string } }>();
    expect(low).toMatchObject({ decision: 'observed', observation: { degradedReason: 'below_confidence_threshold' } });
    for (const fingerprint of ['XH-501', 'XH-502']) {
      expect((await evaluate('repeat-' + fingerprint, { confidence: 'high', fingerprint })).json()).toMatchObject({
        observation: { degradedReason: 'cooldown_deduped' },
      });
    }
    // The original conversion precedes this cutoff. The new duplicate must not extend its window.
    const cutoff = new Date();
    expect((await evaluate('repeat', { confidence: 'high', fingerprint: 'XH-503' })).json()).toMatchObject({
      observation: { degradedReason: 'cooldown_deduped' },
    });
    const repo = createProactiveWorkRepository(createDatabaseService(appPool, 'orchestration'));
    expect(await repo.guardUsage!(orgA.id, rule.id, 'XH-503', '', new Date(0), cutoff)).toEqual({
      count: 1,
      duplicate: false,
    });
    await patchRule({ dailyLimit: 1 });
    expect((await evaluate('over-quota', { confidence: 'high' })).json()).toMatchObject({
      observation: { degradedReason: 'daily_limit_reached' },
    });
    const list = async () =>
      (await server.inject({ method: 'GET', url: root + 'observations', headers })).json<unknown>();
    const before = await list();
    const dry = await server.inject({
      method: 'POST',
      url: root + 'rules/dry-run',
      headers,
      payload: {
        name: '试跑',
        teamId: teamA.id,
        projectId: setting.id,
        sourceSystem: 'jira',
        autoMinConfidence: 'medium',
        conditionGroup: { must: [{ field: 'severity', operator: 'eq', value: 'P1' }] },
      },
    });
    expect(dry.statusCode, dry.body).toBe(200);
    expect(dry.json<{ autoCount: number }>().autoCount).toBeGreaterThan(0);
    expect(await list()).toEqual(before);
    const ignored = await server.inject({
      method: 'POST',
      url: root + 'observations/' + low.observation.id + '/ignore',
      headers,
      payload: { reason: '重复', appendExclusion: { field: 'fingerprint', operator: 'eq', value: 'low-confidence' } },
    });
    expect(ignored.statusCode, ignored.body).toBe(200);
    expect((await evaluate('excluded', { fingerprint: 'low-confidence' })).json()).toMatchObject({
      decision: 'unmatched',
    });
    expect((await evaluate('legacy', { labels: [] })).json()).toMatchObject({ decision: 'unmatched' });
    expect(await audit.list!(orgA.id)).toContainEqual(
      expect.objectContaining({ action: 'orchestration.proactive_rule.exclusion_appended' }),
    );
    await patchRule({ dailyLimit: 20 });
    const alertIntegration = await createConnectStoreRepository(
      createDatabaseService(appPool, 'connect'),
    ).createIntegrationWithEnvelopes({
      orgId: orgA.id,
      createdBy: orgAdmin.id,
      name: '监控',
      provider: 'custom',
      scope: ['xinghe/payment'],
      healthStatus: 'healthy',
      config: { provider: 'alert', teamId: teamA.id, repo: 'xinghe/payment' },
      envelopes: [
        encryptSecretEnvelope(
          parseMasterKeyring('v1:' + Buffer.alloc(32, 4).toString('base64')),
          'webhook_secret',
          'test-alert-secret',
        ),
      ],
    });
    const alertRule = await server.inject({
      method: 'POST',
      url: root + 'rules',
      headers,
      payload: {
        name: '告警',
        dailyLimit: 1,
        teamId: teamA.id,
        projectId: setting.id,
        sourceSystem: 'alert',
      },
    });
    expect(alertRule.statusCode, alertRule.body).toBe(201);
    for (const [severity, priority, confidence] of [
      ['low', '', 'low'],
      ['INFO', '', 'low'],
      ['note', '', 'low'],
      ['warning', '', 'medium'],
      ['unknown', 'Highest', 'high'],
      ['error', '', 'high'],
      ['fatal', '', 'high'],
    ] as const) {
      const alert = await server.inject({
        method: 'POST',
        url: '/internal/connect/v1/inbox',
        headers: { 'x-fasrun-internal-token': 'test-inbox-token'.repeat(3) },
        payload: {
          orgId: orgA.id,
          integrationId: alertIntegration.id,
          provider: 'custom',
          eventType: 'alert',
          deliveryId: 'signal-' + severity,
          payloadSummary: {
            repo: 'xinghe/payment',
            title: '告警 ' + severity,
            severity,
            priority,
            proactiveSignal: true,
          },
        },
      });
      expect(alert.json(), alert.body).toMatchObject({
        intake: priority === 'Highest' ? 'auto_work_created' : 'observed',
      });
      if (priority !== 'Highest')
        expect(await list()).toMatchObject({
          items: expect.arrayContaining([
            expect.objectContaining({
              title: '告警 ' + severity,
              confidence,
              degradedReason: confidence === 'high' ? 'daily_limit_reached' : 'below_confidence_threshold',
            }),
          ]) as unknown,
        });
    }
    expect(
      (
        await server.inject({
          method: 'DELETE',
          url: root + 'rules/' + alertRule.json<{ rule: { id: string } }>().rule.id,
          headers,
        })
      ).statusCode,
    ).toBe(200);
    const modelCallRepo = createModelCallRepository(createDatabaseService(appPool, 'connect'));
    const runTeamApi = await modelCallRepo.createRecord({
      orgId: orgA.id,
      workId,
      executionRunId: newId('run'),
      callMode: 'team_api',
      provider: 'openrouter',
      model: 'claude-sonnet-4-5',
      scopedKeyId: 'th_key_1',
      status: 'active',
      createdBy: teamLead.id,
    });
    await modelCallRepo.finalizeRecord({
      orgId: orgA.id,
      recordId: runTeamApi.id,
      status: 'completed',
      revokedAt: new Date(),
      promptTokens: 80000,
      completionTokens: 20000,
      estimatedCostCents: 25000, // $250.00
    });

    await host.governanceBudgetService.upsertBudgetPolicy({
      orgId: orgA.id,
      payload: {
        scopeType: 'team',
        scopeRefId: teamA.id,
        currency: 'USD',
        monthlyLimit: 100,
        mode: 'hard_limit',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
      },
      actorId: orgAdmin.id,
      requestId: newId('req'),
    });
    expect((await evaluate('hard-cap', { confidence: 'high' })).json()).toMatchObject({
      decision: 'observed',
      observation: { degradedReason: 'budget_blocked' },
    });
    for (const inactive of ['team', 'suspended', 'departed']) {
      const client = await appPool.connect();
      try {
        await client.query('BEGIN');
        await client.query("select set_config('fasrun.org_id',$1,true)", [orgA.id]);
        await client.query('UPDATE identity.team SET deactivated_at=CASE WHEN $1 THEN now() END WHERE id=$2', [
          inactive === 'team',
          teamA.id,
        ]);
        await client.query(
          'UPDATE identity.member SET deactivated_at=CASE WHEN $1 THEN now() END, suspended=$2 WHERE id=$3',
          [inactive !== 'team', inactive === 'suspended', teamLead.id],
        );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      expect((await evaluate('inactive-' + inactive)).json()).toMatchObject({
        decision: 'observed',
        observation: { status: 'pending', payload: { reason: '预授权已失效，请重新检查规则授权' } },
      });
    }
    await directoryRepo.reactivateMember(orgA.id, teamLead.id, orgAdmin.id);
    await authRecordRepo.insertAuthorizationRevocation({
      orgId: orgA.id,
      authorizationRecordId: rule.preAuthorizationRecordId,
      revokedBy: orgAdmin.id,
      createdBy: orgAdmin.id,
      reason: '权限回收',
    });
    expect((await evaluate('revoked')).json()).toMatchObject({
      decision: 'observed',
      observation: { payload: { reason: '预授权已失效，请重新检查规则授权' } },
    });
    // Set team pending decision limit = 1 and create 1 pending todo -> proactive auto pauses, explicit request succeeds!
    await host.todoNotificationService.configureTeamPendingLimit({
      orgId: orgA.id,
      teamId: teamA.id,
      memberCount: 1,
      maxPendingDecisions: 1,
      actorId: teamLead.id,
      requestId: 'req_limit_1',
    });

    await host.todoNotificationService.createTodo({
      orgId: orgA.id,
      workId: autoWorkRes.json<{ work: { id: string } }>().work.id,
      gateId: newId('gat'),
      teamId: teamA.id,
      kind: 'release_approval',
      title: 'Pending approval filling team limit',
      assigneeMemberIds: [teamLead.id],
      decisionCard: {
        blockingReason: 'Waiting for team lead decision',
        options: [{ id: 'ok', label: 'Approve', value: 'ok', recommended: true }],
        recommendedOptionId: 'ok',
        allowFreeTextAnswer: false,
      },
      actorId: teamLead.id,
      requestId: 'req_cap_todo',
    });

    const pausedRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/events/evaluate',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        teamId: teamA.id,
        sourceSystem: 'jira',
        externalEventId: 'XH-504',
        repo: 'xinghe/payment',
        title: 'Should pause due to pending limit',
        labels: ['bug-auto'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(pausedRes.statusCode).toBe(200);
    expect(pausedRes.json<{ decision: string }>().decision).toBe('paused_by_pending_limit');

    // Neither public alias can impersonate a human.
    const explicitRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/events/evaluate',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        teamId: teamA.id,
        sourceSystem: 'jira',
        externalEventId: 'XH-505',
        repo: 'xinghe/payment',
        title: 'Explicit urgent request by team lead',
        labels: [],
        fields: {},
        confidence: 'high',
        explicitRequesterId: teamLead.id,
      },
    });
    expect(explicitRes.statusCode).toBe(422);
    const pending = await server.inject({ method: 'GET', url: root + 'observations?status=pending', headers });
    expect(pending.json<{ items: unknown[] }>().items).toContainEqual(
      expect.objectContaining({
        externalEventId: 'XH-504',
        payload: expect.objectContaining({ reason: '团队待决定数量已达上限' }) as unknown,
      }),
    );
    for (const [method, path] of [
      ['GET', 'organization-summary'],
      ['POST', 'organization-emergency-stop'],
    ] as const) {
      expect(
        (await server.inject({ method, url: root + path, headers: { authorization: 'Bearer team-lead' } })).statusCode,
      ).toBe(403);
    }
    const stopped = await server.inject({ method: 'POST', url: root + 'organization-emergency-stop', headers });
    expect(stopped.json()).toMatchObject({ mode: 'observe' });
    const summary = (await server.inject({ method: 'GET', url: root + 'organization-summary', headers })).json<{
      teams: { teamId: string; calibration: { estimatedWeeklyCostUsd: number } }[];
    }>();
    expect(summary.teams).toHaveLength(2);
    const teamSummary = summary.teams.find((team) => team.teamId === teamA.id);
    expect(teamSummary?.calibration.estimatedWeeklyCostUsd).toBeGreaterThan(0);
    expect(teamSummary).toMatchObject({
      mode: 'auto',
      effectiveMode: 'observe',
      calibration: { windowDays: 7, readyForAuto: false },
      enabledRules: 1,
      maxPendingDecisions: 1,
    });
    expect(summary).toMatchObject({
      ceiling: 'observe',
      confirmedBy: orgAdmin.name,
    });
    // An explicit assignee event can target a component even with two repositories in the organization.
    const jira = await createConnectStoreRepository(
      createDatabaseService(appPool, 'connect'),
    ).createIntegrationWithEnvelopes({
      orgId: orgA.id,
      createdBy: orgAdmin.id,
      name: 'Jira',
      provider: 'jira',
      scope: ['XH'],
      healthStatus: 'healthy',
      config: { projectKey: 'XH', botAccountId: 'bot' },
      envelopes: [
        encryptSecretEnvelope(
          parseMasterKeyring('v1:' + Buffer.alloc(32, 3).toString('base64')),
          'access_token',
          'test-value',
        ),
      ],
    });
    await directoryRepo.upsertExternalAccountLink({
      orgId: orgA.id,
      provider: 'jira',
      externalUserId: 'operator',
      memberId: orgAdmin.id,
      status: 'linked',
      createdBy: 'sys',
    });
    const assign = (assignedBy: string, num: number) =>
      server.inject({
        method: 'POST',
        url: '/internal/connect/v1/inbox',
        headers: { 'x-fasrun-internal-token': 'test-inbox-token'.repeat(3) },
        payload: {
          orgId: orgA.id,
          integrationId: jira.id,
          provider: 'jira',
          deliveryId: 'assigned-' + num,
          eventType: 'jira:issue_updated',
          action: 'updated',
          payloadSummary: { components: ['payment'], assignedBy, assignedTo: 'bot', issueType: 'Bug' },
          workItem: {
            repo: 'XH',
            externalNumber: num,
            externalId: 'XH-' + num,
            title: 'Jira 指派',
            kind: 'issue',
            state: 'open',
            bodyText: '',
            assignees: ['bot'],
            authorExternalId: 'reporter',
            labels: [],
          },
        },
      });
    const outsider = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '未授权',
      email: 'outsider@proactive.test',
      source: 'local',
      createdBy: 'sys',
    });
    await directoryRepo.upsertExternalAccountLink({
      orgId: orgA.id,
      provider: 'jira',
      externalUserId: 'outsider',
      memberId: outsider.id,
      status: 'linked',
      createdBy: 'sys',
    });
    const denied = await assign('outsider', 701);
    expect(denied.json(), denied.body).toMatchObject({ intake: 'unmanaged' });
    const assignment = await assign('operator', 700);
    expect(assignment.json(), assignment.body).toMatchObject({ intake: 'accepted' });
    expect(
      (await createOrchestrationRepository(createDatabaseService(appPool, 'orchestration')).listWorks(orgA.id)).find(
        (w) => w.title === 'Jira 指派',
      ),
    ).toMatchObject({ teamId: teamA.id, repo: 'xinghe/payment', workType: 'bug', triggerMemberId: orgAdmin.id });
    const deletionId = newId('req');
    expect(
      (
        await server.inject({
          method: 'DELETE',
          url: root + 'rules/' + rule.id,
          headers: { ...headers, 'x-request-id': deletionId },
        })
      ).statusCode,
    ).toBe(200);
    expect(await audit.list!(orgA.id)).toContainEqual(
      expect.objectContaining({
        action: 'orchestration.proactive_rule.deleted',
        requestId: deletionId,
        details: { ruleId: rule.id },
      }),
    );
    expect((await evaluate('deleted')).json<{ decision: string }>().decision).toBe('unmatched');

    // A newly provisioned team has no repositories, and its system presets grant no execution rights.
    const fresh = await server.inject({
      method: 'POST',
      url: '/api/identity/v1/teams',
      headers,
      payload: { name: '零仓库团队', slug: 'no-repos' },
    });
    expect(fresh.json(), fresh.body).toMatchObject({ team: { name: '零仓库团队' } });
    const teamId = fresh.json<{ team: { id: string } }>().team.id;
    const catalog = createProactiveWorkRepository(createDatabaseService(appPool, 'orchestration'));
    const presetList = () => catalog.listRules(orgA.id, { teamId });
    const seeded = await presetList();
    expect(seeded).toHaveLength(5);
    expect(seeded.map((r) => r.enabled)).toEqual([true, true, true, true, false]);
    expect(seeded.every((r) => r.projectId === '*' && r.preAuthorizedBy === 'system:proactive-preset')).toBe(true);
    expect(seeded[4]?.sourceSystem).toBe('feishu_group');
    expect((await catalog.getPolicy(orgA.id, 'organization', orgA.id))?.mode).toBe('observe');
    const importPresets = (token: string, presetKeys?: string[]) =>
      server.inject({
        method: 'POST',
        url: root + 'rules/presets',
        headers: { authorization: 'Bearer ' + token },
        payload: { teamId, presetKeys },
      });
    for (const token of ['viewer', 'team-lead', 'orgb-admin'])
      expect((await importPresets(token)).statusCode).toBe(403);
    expect((await importPresets('org-admin')).json()).toEqual({ created: 0, skipped: 5 });
    expect((await importPresets('org-admin', ['unknown'])).statusCode).toBe(422);
    expect((await importPresets('org-admin', ['jira-agent-ok', 'jira-agent-ok'])).statusCode).toBe(422);
    const imports = await Promise.all([
      importPresets('org-admin', ['jira-agent-ok']),
      importPresets('org-admin', ['jira-agent-ok']),
    ]);
    expect(imports.map((r) => r.json<{ created: number }>().created).sort()).toEqual([0, 1]);
    expect((await presetList()).find((r) => r.sourceSystem === 'jira')?.preAuthorizedBy).toBe(orgAdmin.id);
    const presetRepo = 'xinghe/presets';
    const bound = await host.knowledgeService.upsertRepoSetting({
      orgId: orgA.id,
      actorId: orgAdmin.id,
      requestId: newId('req'),
      payload: { repo: presetRepo, teamId, autonomyLevel: 'L1' },
    });
    const eventCases: [string, Record<string, string>][] = [
      ['github', { eventType: 'dependabot_alert', severity: 'critical' }],
      ['github', { eventType: 'code_scanning_alert', severity: 'high' }],
      ['github', { eventType: 'workflow_run', branch: 'main', conclusion: 'failure' }],
      ['github', { eventType: 'issues', state: 'open', senderType: 'User' }],
      ['alert', { eventType: 'alert', severity: 'error' }],
    ];
    for (const [sourceSystem, fields] of eventCases) {
      const res = await server.inject({
        method: 'POST',
        url: root + 'evaluate',
        headers,
        payload: {
          teamId,
          projectId: bound.id,
          repo: presetRepo,
          fields,
          labels: ['agent-ok'],
          sourceSystem,
          externalEventId: newId('req'),
          title: '预设 ' + fields.eventType,
          confidence: 'high',
        },
      });
      expect(res.json(), res.body).toMatchObject({
        decision: 'observed',
        observation: { payload: { projectId: bound.id } },
      });
    }
    const presetDry = await server.inject({
      method: 'POST',
      url: root + 'rules/dry-run',
      headers,
      payload: { teamId, projectId: '*', sourceSystem: 'github', name: '全仓试跑' },
    });
    expect(presetDry.json(), presetDry.body).toMatchObject({ matchCount: 4 });
    const enable = await server.inject({
      method: 'PATCH',
      url: root + 'rules/' + seeded[4]!.id,
      headers,
      payload: { enabled: true },
    });
    expect(enable.json(), enable.body).toMatchObject({ rule: { preAuthorizedBy: orgAdmin.id } });
    for (const scopeType of ['organization', 'team']) {
      const auto = await server.inject({
        method: 'PUT',
        url: root + 'policy',
        headers,
        payload: {
          scopeType,
          scopeRefId: scopeType === 'team' ? teamId : orgA.id,
          mode: 'auto',
          orgAdminConfirmed: true,
          confirmReason: '预设接收确认',
        },
      });
      expect(auto.statusCode, auto.body).toBe(200);
    }
    for (const row of await presetList()) {
      expect(row.preAuthorizedBy).toBe(orgAdmin.id);
      expect(await authRecordRepo.findAuthorizationRecordById(orgA.id, row.preAuthorizationRecordId)).toMatchObject({
        principalId: orgAdmin.id,
        scopeRefId: teamId,
        grantedPermissions: ['work.create', 'work.view'],
      });
    }
    expect((await importPresets('org-admin')).json()).toEqual({ created: 0, skipped: 5 });
    expect((await presetList()).find((r) => r.sourceSystem === 'feishu_group')?.enabled).toBe(true);
    expect((await catalog.getPolicy(orgA.id, 'organization', orgA.id))?.mode).toBe('auto');
    expect((await catalog.getPolicy(orgA.id, 'team', teamId))?.mode).toBe('auto');
    const createdUnderAuto = await server.inject({
      method: 'POST',
      url: '/api/identity/v1/teams',
      headers,
      payload: { name: '新观察团队', slug: 'observe-first' },
    });
    const newTeam = createdUnderAuto.json<{ team: { id: string } }>().team.id;
    const initialPolicy = await catalog.getPolicy(orgA.id, 'team', newTeam);
    expect(initialPolicy).toMatchObject({ mode: 'observe', orgAdminConfirmedBy: null, version: 1 });
    const reimport = await server.inject({
      method: 'POST',
      url: root + 'rules/presets',
      headers,
      payload: { teamId: newTeam },
    });
    expect(reimport.json()).toEqual({ created: 0, skipped: 5 });
    expect(await catalog.getPolicy(orgA.id, 'team', newTeam)).toEqual(initialPolicy);
    const newRepo = 'xinghe/observe-first';
    await host.knowledgeService.upsertRepoSetting({
      orgId: orgA.id,
      actorId: orgAdmin.id,
      requestId: newId('req'),
      payload: { repo: newRepo, teamId: newTeam, autonomyLevel: 'L1' },
    });
    const newTeamEvent = await server.inject({
      method: 'POST',
      url: root + 'evaluate',
      headers,
      payload: {
        teamId: newTeam,
        repo: newRepo,
        fields: { eventType: 'check_run', branch: 'main', conclusion: 'failure' },
        sourceSystem: 'github',
        externalEventId: newId('req'),
        title: '新团队主干构建失败',
        confidence: 'high',
      },
    });
    expect(newTeamEvent.json(), newTeamEvent.body).toMatchObject({
      decision: 'observed',
      effectiveMode: 'observe',
      observation: { status: 'pending', degradedReason: null },
    });
    const run = await server.inject({
      method: 'POST',
      url: root + 'evaluate',
      headers,
      payload: {
        teamId,
        repo: presetRepo,
        fields: { eventType: 'check_run', branch: 'main', conclusion: 'failure' },
        sourceSystem: 'github',
        externalEventId: newId('req'),
        title: '主干构建异常需排查',
        confidence: 'high',
      },
    });
    expect(run.json(), run.body).toMatchObject({
      decision: 'auto_work_created',
      work: { projectId: bound.id, triggerMemberId: orgAdmin.id },
    });
  });
});
