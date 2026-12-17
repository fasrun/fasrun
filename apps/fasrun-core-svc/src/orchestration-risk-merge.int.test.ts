// Full-stack PostgreSQL RLS + CoreHost HTTP integration test for SF-9 T004 Risk-Graded Auto-Merge Engine
// (SF-9 T004, D-4, R-orchestration-012.S1, R-orchestration-012.S2, TC-MRG-002, TC-MRG-003).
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
import type { AutoApproveAndEnqueueInput } from '@fasrun/plugin-orchestration-backend';
import type { MergeRiskEvaluationResult } from '@fasrun/plugin-orchestration-common';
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

describe('SF-9 T004: Risk-Graded Auto-Merge Engine + 5 Mandatory Human Guards + PostgreSQL RLS (R-orchestration-012)', () => {
  it('TC-MRG-002 TC-MRG-003 verifies observation-before-auto, non-negative AI delta, L3 low-risk auto-approval + merge queue, all 5 mandatory manual PR classes, and cross-org RLS', async () => {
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

    const orgA = await directoryRepo.createOrganization({ name: '星河科技', slug: 'xinghe-mrg-a', createdBy: 'sys' });
    const orgB = await directoryRepo.createOrganization({ name: '隔离组织', slug: 'xinghe-mrg-b', createdBy: 'sys' });
    const teamA = await directoryRepo.createTeam({
      orgId: orgA.id,
      name: '平台研发组',
      slug: 'plat-dev',
      createdBy: 'sys',
    });

    const orgAdmin = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '林管理',
      email: 'admin@mrg.test',
      source: 'local',
      createdBy: 'sys',
    });
    const teamLead = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周负责',
      email: 'lead@mrg.test',
      source: 'local',
      createdBy: 'sys',
    });
    const orgBAdmin = await directoryRepo.createMember({
      orgId: orgB.id,
      name: '外组管理',
      email: 'admin@mrgb.test',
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
      requestId: 'r1',
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: teamLead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: teamA.id,
      actorId: 'sys',
      requestId: 'r2',
    });
    await authz.assignRole({
      orgId: orgB.id,
      memberId: orgBAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgB.id,
      actorId: 'sys',
      requestId: 'r3',
    });

    const tokens = new Map<string, { memberId: string; orgId: string }>([
      ['org-admin', { memberId: orgAdmin.id, orgId: orgA.id }],
      ['team-lead', { memberId: teamLead.id, orgId: orgA.id }],
      ['orgb-admin', { memberId: orgBAdmin.id, orgId: orgB.id }],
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
        });
      },
      authorize: async (input) => {
        if (input.permission === 'authenticated') return { allowed: true };
        const decision = await authz.check({
          orgId: input.principal.orgId,
          principalId: input.principal.principalId,
          principalKind: 'member',
          permission: input.permission,
          scope: { orgId: input.principal.orgId, ...(input.principal.orgId === orgA.id ? { teamId: teamA.id } : {}) },
          requestId: newId('req'),
        });
        return { allowed: decision.allowed };
      },
    };

    const mergeQueueEvents: AutoApproveAndEnqueueInput[] = [];
    const host = createCoreHost({
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl, FASRUN_CORE_HOST: '127.0.0.1', FASRUN_CORE_PORT: '0' },
      logger: silent,
      auth,
      onAutoApproveAndEnqueueMerge: (ev) => {
        mergeQueueEvents.push(ev);
        return Promise.resolve({ enqueued: true });
      },
    });
    hosts.push(host);
    await host.backend.start();
    const server = host.backend.server;

    // 1. Org sets ceiling threshold=30 (observe mode)
    const orgRuleRes = await server.inject({
      method: 'PUT',
      url: '/api/orchestration/v1/merge-rules',
      headers: { authorization: 'Bearer org-admin' },
      payload: {
        scopeType: 'organization',
        scopeRefId: orgA.id,
        name: 'Xinghe Org Merge Ceiling',
        ruleVersion: '1.0.0',
        mode: 'observe',
        maxRiskScore: 30,
        orgMaxThreshold: 30,
      },
    });
    expect(orgRuleRes.statusCode).toBe(200);

    // 2. Team cannot switch to auto with 0 observation records -> 422
    const earlyAuto = await server.inject({
      method: 'PUT',
      url: '/api/orchestration/v1/merge-rules',
      headers: { authorization: 'Bearer team-lead' },
      payload: { scopeType: 'team', scopeRefId: teamA.id, name: 'Team Auto', mode: 'auto', maxRiskScore: 25 },
    });
    expect(earlyAuto.statusCode).toBe(422);

    // 3. Evaluate in observe mode (with negative AI delta -> clamped to 0!) -> observed_candidate
    const obsRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/merge-assessments/evaluate',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        workId: 'wrk_obs_1',
        teamId: teamA.id,
        repo: 'xinghe/portal',
        pullNumber: 100,
        prKind: 'code',
        repoAutonomyLevel: 'L3',
        changedFiles: ['src/copy.ts'],
        linesChanged: 15,
        testsAddedOrModified: true,
        aiReview: { findings: [], requestedScoreDelta: -20 },
      },
    });
    expect(obsRes.statusCode).toBe(200);
    const obsData = obsRes.json<MergeRiskEvaluationResult>();
    expect(obsData.assessment.decision).toBe('observed_candidate');
    expect(obsData.assessment.aiDelta).toBe(0);
    expect(obsData.assessment.finalScore).toBe(obsData.assessment.deterministicFloor);
    expect(mergeQueueEvents).toHaveLength(0);

    // 4. Now team switches to auto (threshold 25 <= org ceiling 30) -> 200
    const autoRuleRes = await server.inject({
      method: 'PUT',
      url: '/api/orchestration/v1/merge-rules',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        scopeType: 'team',
        scopeRefId: teamA.id,
        name: 'Team-L3-LowRisk',
        ruleVersion: '2.0.0',
        mode: 'auto',
        maxRiskScore: 25,
        extraHighRiskPaths: ['migrations/'],
      },
    });
    expect(autoRuleRes.statusCode).toBe(200);

    // 5. TC-MRG-003: Qualifying L3 low-risk code PR -> auto_approved + enqueued with ruleName, ruleVersion, score!
    const lowRiskRes = await server.inject({
      method: 'POST',
      url: '/api/orchestration/v1/merge-assessments/evaluate',
      headers: { authorization: 'Bearer team-lead' },
      payload: {
        workId: 'wrk_l3_ok',
        teamId: teamA.id,
        repo: 'xinghe/portal',
        pullNumber: 101,
        prKind: 'code',
        repoAutonomyLevel: 'L3',
        changedFiles: ['src/utils/format.ts'],
        linesChanged: 18,
        testsAddedOrModified: true,
        fasfileHighRiskPaths: ['migrations/', 'auth/'],
      },
    });
    expect(lowRiskRes.statusCode).toBe(200);
    const lowRisk = lowRiskRes.json<MergeRiskEvaluationResult>();
    expect(lowRisk.assessment.decision).toBe('auto_approved');
    expect(lowRisk.assessment.enqueuedMergeQueue).toBe(true);
    expect(lowRisk.assessment.approvalComment).toContain('Team-L3-LowRisk');
    expect(lowRisk.assessment.approvalComment).toContain('v2.0.0');
    expect(mergeQueueEvents).toHaveLength(1);

    // 6. TC-MRG-003: ALL 5 mandatory manual interception classes MUST return manual_required and NEVER enqueue!
    const fiveMandatoryCases = [
      {
        label: 'high_risk_path_touched',
        payload: {
          workId: 'wrk_m1',
          teamId: teamA.id,
          repo: 'xinghe/portal',
          pullNumber: 102,
          prKind: 'code',
          repoAutonomyLevel: 'L3',
          changedFiles: ['migrations/0010_add_col.sql'],
          linesChanged: 10,
          fasfileHighRiskPaths: ['migrations/'],
        },
        expectedReason: 'high_risk_path_touched',
      },
      {
        label: 'spec_pr',
        payload: {
          workId: 'wrk_m2',
          teamId: teamA.id,
          repo: 'xinghe/portal',
          pullNumber: 103,
          prKind: 'spec',
          repoAutonomyLevel: 'L3',
          changedFiles: ['fasrun/changes/SF-9/requirements.md'],
          linesChanged: 10,
        },
        expectedReason: 'spec_pr',
      },
      {
        label: 'ci_config_modified',
        payload: {
          workId: 'wrk_m3',
          teamId: teamA.id,
          repo: 'xinghe/portal',
          pullNumber: 104,
          prKind: 'code',
          repoAutonomyLevel: 'L3',
          changedFiles: ['.github/workflows/ci.yml'],
          linesChanged: 5,
        },
        expectedReason: 'ci_config_modified',
      },
      {
        label: 'upstream_fork_pr',
        payload: {
          workId: 'wrk_m4',
          teamId: teamA.id,
          repo: 'upstream/oss',
          pullNumber: 105,
          prKind: 'code',
          repoAutonomyLevel: 'L3',
          isUpstreamFork: true,
          changedFiles: ['src/fix.ts'],
          linesChanged: 5,
        },
        expectedReason: 'upstream_fork_pr',
      },
      {
        label: 'multi_repo_group_ineligible',
        payload: {
          workId: 'wrk_m5',
          teamId: teamA.id,
          repo: 'xinghe/portal',
          pullNumber: 106,
          prKind: 'code',
          repoAutonomyLevel: 'L3',
          changedFiles: ['src/client.ts'],
          linesChanged: 8,
          multiRepoGroup: {
            groupId: 'mgrp_1',
            peers: [
              { repo: 'xinghe/portal', pullNumber: 106, eligibleForAutoMerge: true },
              { repo: 'xinghe/core', pullNumber: 205, eligibleForAutoMerge: false, reason: 'high_risk_path_touched' },
            ],
          },
        },
        expectedReason: 'multi_repo_group_ineligible',
      },
    ];

    for (const c of fiveMandatoryCases) {
      const res = await server.inject({
        method: 'POST',
        url: '/api/orchestration/v1/merge-assessments/evaluate',
        headers: { authorization: 'Bearer team-lead' },
        payload: c.payload,
      });
      expect(res.statusCode, c.label).toBe(200);
      const body = res.json<MergeRiskEvaluationResult>();
      expect(body.assessment.decision, c.label).toBe('manual_required');
      expect(body.assessment.enqueuedMergeQueue, c.label).toBe(false);
      expect(body.assessment.mandatoryManualReasons, c.label).toContain(c.expectedReason);
    }
    expect(mergeQueueEvents).toHaveLength(1);

    // 7. Cross-org RLS check: Org B sees 0 rules and 0 assessments from Org A
    const orgBAssessments = await server.inject({
      method: 'GET',
      url: '/api/orchestration/v1/merge-assessments',
      headers: { authorization: 'Bearer orgb-admin' },
    });
    expect(orgBAssessments.statusCode).toBe(200);
    expect(orgBAssessments.json<{ count: number }>().count).toBe(0);
  });
});
