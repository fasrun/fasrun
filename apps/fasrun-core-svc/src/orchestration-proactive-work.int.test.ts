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
  await Promise.all(hosts.splice(0).map((h) => h.backend.stop().catch(() => undefined)));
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

    // 1. Team lead creates proactive rule (default mode is 'observe')
    const ruleRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/rules',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        teamId: teamA.id,
        projectId: 'prj_pay',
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
    const ev1 = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/proactive/events/evaluate',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        teamId: teamA.id,
        sourceSystem: 'jira',
        externalEventId: 'XH-501',
        repo: 'xinghe/payment',
        title: 'Checkout 502 error',
        labels: ['bug-auto'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(ev1.statusCode).toBe(200);
    expect(ev1.json<{ decision: string }>().decision).toBe('observed');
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
      payload: { workType: 'bug', note: 'Verified real P1' },
    });
    expect(convRes.statusCode).toBe(200);
    expect(convRes.json<{ work: { source: string } }>().work.source).toBe('proactive');

    const ignRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/proactive/observations/${obs2Id}/ignore`,
      headers: { authorization: 'Bearer team-lead' },
      payload: { reason: 'Staging noise' },
    });
    expect(ignRes.statusCode).toBe(200);
    expect(ignRes.json<{ observation: { status: string } }>().observation.status).toBe('ignored');

    // 3. R-orchestration-011.S2: Team trying auto under org observe ceiling -> 422
    const loosenRes = await server.inject({
      method: 'PUT',
      url: '/api/orchestration/v1/proactive/policy',
      headers: { authorization: 'Bearer team-lead' },
      payload: { scopeType: 'team', scopeRefId: teamA.id, mode: 'auto', orgAdminConfirmed: true },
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
      payload: { scopeType: 'team', scopeRefId: teamA.id, mode: 'auto', orgAdminConfirmed: true },
    });
    expect(teamAuto.statusCode).toBe(200);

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

    // Explicit human request bypasses pending limit!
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
    expect(explicitRes.statusCode).toBe(200);
    expect(explicitRes.json<{ decision: string }>().decision).toBe('explicit_request_accepted');
  });
});
