// Core-host + PostgreSQL + Entry OpenAPI/RBAC + GitHubSimulator + spec.archive@1.0.0 integration tests (SF-6 T011, D-11, R-orchestration-009).
// TC-ORCHESTRATION-012 — R-orchestration-009.S1: clarification question answered via message_queue resumes node execution; HTTP /api/orchestration/v1/works/:id/{pause,resume,cancel,takeover} enforce auth/RBAC/cross-org/audit and preserve branches on cancel.
// TC-ORCHESTRATION-013 — R-orchestration-009.S2: SoD rejects trigger self-approval and agent approval, independent reviewer + merge approver drive merge queue landing and automatic `spec.archive@1.0.0`, transitioning work to `completed` with verifiable PostgreSQL audit hash chain.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
  verifyAuditRecords,
} from '@fasrun/backend-defaults';
import type { AuthenticatedPrincipal, AuthService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  createConnectGatewayService,
  createCoreConnectWritebackService,
  createHttpConnectStoreClient,
  createMultiRepoMergeCoordinator,
  parseMasterKeyring,
  registerConnectGatewayInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import entryPlugin, {
  ALL_RESOURCE_HTTP_CONTRACTS,
  generateOpenApi31Document,
  M2_WORK_INTERVENTION_HTTP_CONTRACTS,
  mountUnifiedResourceRoutes,
  type UnifiedRouteHandler,
} from '@fasrun/plugin-entry-backend';
import {
  createAuthorizationRepository,
  createAuthorizationService,
  createAuthzService,
  createDirectoryService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import {
  createExecutionClosureCoordinator,
  createOrchestrationRepository,
  createStepCatalogRegistry,
  createWorkIntakeService,
  type DurableRuntime,
  type NodeControlFrameDispatch,
} from '@fasrun/plugin-orchestration-backend';
import { registerSpecCatalogSteps } from '@fasrun/plugin-spec-backend';
import {
  createGitHubSimulator,
  createTestDatabase,
  startTestBackend,
  type GitHubSimulatorHttpServer,
  type TestDatabase,
} from '@fasrun/test-utils';
import Fastify, { type FastifyInstance } from 'fastify';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const coreHosts: CoreHost[] = [];
const servers: FastifyInstance[] = [];
const simServers: GitHubSimulatorHttpServer[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(simServers.splice(0).map((s) => s.stop().catch(() => undefined)));
  await Promise.all(servers.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function setupClosureEnv() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
  pools.push(appPool);

  const storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t011-'));
  tempDirs.push(storageDir);
  const audit = createPostgresAuditService(appPool);

  const identityDb = createDatabaseService(appPool, 'identity');
  const directory = createDirectoryService({ repository: createIdentityDirectoryRepository(identityDb), audit });
  const authRepo = createAuthorizationRepository(identityDb);
  const authService = createAuthorizationService({ repository: authRepo, audit });
  const authz = createAuthzService({
    repository: createRbacRepository(identityDb),
    authorizationRepository: authRepo,
    audit,
  });

  const orgId = newId('org');
  const otherOrgId = newId('org');
  const projectId = newId('prj');

  const triggerMember = await directory.createMember({
    orgId,
    name: 'Trigger Dev',
    email: 'trigger@t011.local',
    actorId: 'sys',
  });
  const viewerMember = await directory.createMember({
    orgId,
    name: 'Viewer User',
    email: 'viewer@t011.local',
    actorId: 'sys',
  });
  const teamLeadMember = await directory.createMember({
    orgId,
    name: 'Team Lead',
    email: 'lead@t011.local',
    actorId: 'sys',
  });
  const reviewerMember = await directory.createMember({
    orgId,
    name: 'Independent Reviewer',
    email: 'reviewer@t011.local',
    actorId: 'sys',
  });
  const mergeApproverMember = await directory.createMember({
    orgId,
    name: 'Merge Approver',
    email: 'merger@t011.local',
    actorId: 'sys',
  });

  const assign = (
    memberId: string,
    roleCode: 'member' | 'viewer' | 'team_lead' | 'design_reviewer' | 'merge_approver',
  ) =>
    authz.assignRole({
      orgId,
      memberId,
      roleCode,
      scopeType: 'organization',
      scopeRefId: orgId,
      actorId: 'sys',
      requestId: `req_role_${memberId}`,
    });

  await assign(triggerMember.id, 'member');
  await assign(viewerMember.id, 'viewer');
  await assign(teamLeadMember.id, 'team_lead');
  await assign(reviewerMember.id, 'design_reviewer');
  await assign(mergeApproverMember.id, 'merge_approver');

  const internalToken = randomBytes(24).toString('hex');
  const masterKey = randomBytes(32).toString('base64');
  const simulator = createGitHubSimulator();
  const simHttp = await simulator.startHttpServer();
  simServers.push(simHttp);

  const coreHost = createCoreHost({
    env: {
      FASRUN_CORE_DATABASE_URL: db.appUrl,
      FASRUN_CORE_INTERNAL_TOKEN: internalToken,
      FASRUN_CORE_STORAGE_DIR: storageDir,
    },
    logger: silent,
  });
  coreHosts.push(coreHost);
  await coreHost.backend.start();
  await coreHost.backend.server.listen({ host: '127.0.0.1', port: 0 });
  const corePort = (coreHost.backend.server.server.address() as AddressInfo).port;
  const coreUrl = `http://127.0.0.1:${String(corePort)}`;

  const gateway = createConnectGatewayService({
    keyring: parseMasterKeyring(masterKey),
    storeClient: createHttpConnectStoreClient({ coreUrl, internalToken }),
    providers: new Map([['github', GITHUB_PROVIDER_ADAPTER]]),
  });
  const connectServer = Fastify({ logger: false });
  servers.push(connectServer);
  registerConnectGatewayInternalRoutes(connectServer, { resolveGateway: () => gateway, internalToken });
  await connectServer.listen({ host: '127.0.0.1', port: 0 });
  const connectPort = (connectServer.server.address() as AddressInfo).port;
  const writeback = createCoreConnectWritebackService({
    connectGatewayUrl: `http://127.0.0.1:${String(connectPort)}`,
    internalToken,
  });

  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const integration = await gateway.registerIntegration({
    orgId,
    actorId: 'sys',
    payload: {
      provider: 'github',
      name: 'GitHub T011',
      scope: ['fasrun/fasrun'],
      config: { appId: '303', installationId: '404', apiBaseUrl: simHttp.baseUrl },
      secrets: {
        private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        webhook_secret: simulator.webhookSecret,
      },
    },
  });

  const orchRepo = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
  const intake = createWorkIntakeService({
    repository: orchRepo,
    authz,
    authorizationService: authService,
    writeback,
    audit,
  });

  const stepCatalog = createStepCatalogRegistry();
  registerSpecCatalogSteps(stepCatalog);

  return {
    orgId,
    otherOrgId,
    projectId,
    triggerMember,
    viewerMember,
    teamLeadMember,
    reviewerMember,
    mergeApproverMember,
    authz,
    audit,
    simulator,
    writeback,
    integrationId: integration.id,
    orchRepo,
    intake,
    stepCatalog,
  };
}

describe('TC-ORCHESTRATION-012 & TC-ORCHESTRATION-013 intervention, question resume, SoD PR approval & auto-archive (R-orchestration-009)', () => {
  it('TC-ORCHESTRATION-012: exposes M2 intervention OpenAPI routes with auth/RBAC/cross-org/audit, resumes question via message_queue, preserves branch on cancel, and locks retry on takeover', async () => {
    const env = await setupClosureEnv();

    // 1. Verify OpenAPI 3.1.0 includes all M2 runtime intervention & answer-question routes.
    const openApiDoc = generateOpenApi31Document(ALL_RESOURCE_HTTP_CONTRACTS);
    expect(Object.keys(openApiDoc.paths)).toEqual(
      expect.arrayContaining([
        '/api/orchestration/v1/works/{id}/pause',
        '/api/orchestration/v1/works/{id}/resume',
        '/api/orchestration/v1/works/{id}/cancel',
        '/api/orchestration/v1/works/{id}/takeover',
        '/api/orchestration/v1/works/{id}/answer-question',
      ]),
    );
    const entryBackend = await startTestBackend({ features: [entryPlugin] });
    try {
      const specRes = await entryBackend.server.inject({ method: 'GET', url: '/api/entry/v1/openapi.json' });
      expect(specRes.statusCode).toBe(200);
      const specJson = specRes.json<{ paths: Record<string, unknown> }>();
      expect(specJson.paths['/api/orchestration/v1/works/{id}/cancel']).toBeDefined();
    } finally {
      await entryBackend.stop();
    }

    // 2. Create two works (work1 for question + pause/resume/cancel; work2 for takeover).
    const issue1 = env.simulator.createIssue({
      repo: 'fasrun/fasrun',
      title: 'Work 1 for question & cancel',
      body: 'Body 1',
      authorLogin: 'trigger',
    });
    const w1 = await env.intake.intake({
      orgId: env.orgId,
      projectId: env.projectId,
      sourceEventKey: `gh:w1:${String(issue1.number)}`,
      source: 'github:issue',
      title: issue1.title,
      discussionId: 'dsc_w1',
      triggerMemberId: env.triggerMember.id,
      memberActive: true,
      writebackTarget: { integrationId: env.integrationId, repo: 'fasrun/fasrun', issueNumber: issue1.number },
      requestId: 'req_w1',
    });
    expect(w1.accepted).toBe(true);
    if (!w1.accepted) return;

    const issue2 = env.simulator.createIssue({
      repo: 'fasrun/fasrun',
      title: 'Work 2 for takeover',
      body: 'Body 2',
      authorLogin: 'trigger',
    });
    const w2 = await env.intake.intake({
      orgId: env.orgId,
      projectId: env.projectId,
      sourceEventKey: `gh:w2:${String(issue2.number)}`,
      source: 'github:issue',
      title: issue2.title,
      discussionId: 'dsc_w2',
      triggerMemberId: env.triggerMember.id,
      memberActive: true,
      writebackTarget: { integrationId: env.integrationId, repo: 'fasrun/fasrun', issueNumber: issue2.number },
      requestId: 'req_w2',
    });
    expect(w2.accepted).toBe(true);
    if (!w2.accepted) return;

    // Track message_queue dispatches & node control frames.
    const messageQueueDispatches: Array<{ workId: string; body: string }> = [];
    const nodeFrames: NodeControlFrameDispatch[] = [];
    const fakeRuntime = {
      submitHumanMessage(input) {
        messageQueueDispatches.push({ workId: input.workId, body: input.body });
        return Promise.resolve({
          workflowId: `msg:${input.messageId}`,
          getResult: () =>
            Promise.resolve({
              messageId: input.messageId,
              workId: input.workId,
              handledAt: input.receivedAt,
              status: 'accepted' as const,
            }),
          getStatus: () => Promise.resolve('SUCCESS'),
        });
      },
    } as Pick<DurableRuntime, 'submitHumanMessage'> as DurableRuntime;

    const coordinator = createExecutionClosureCoordinator({
      repository: env.orchRepo,
      authz: env.authz,
      audit: env.audit,
      durableRuntime: fakeRuntime,
      sendNodeControlFrame: (frame) => {
        nodeFrames.push(frame);
        return true;
      },
    });

    // Mount M2 intervention HTTP routes with real AuthzService + Bearer auth.
    const tokens = new Map<string, AuthenticatedPrincipal>([
      ['tok-trigger', { principalId: env.triggerMember.id, orgId: env.orgId, kind: 'member' }],
      ['tok-viewer', { principalId: env.viewerMember.id, orgId: env.orgId, kind: 'member' }],
      ['tok-lead', { principalId: env.teamLeadMember.id, orgId: env.orgId, kind: 'member' }],
      ['tok-other-org', { principalId: 'usr_other', orgId: env.otherOrgId, kind: 'member' }],
    ]);
    const authService: AuthService = {
      authenticate(token) {
        const p = tokens.get(token);
        if (!p) throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Invalid bearer token');
        return Promise.resolve(p);
      },
      async authorize(input) {
        const dec = await env.authz.check({
          orgId: input.principal.orgId,
          principalId: input.principal.principalId,
          principalKind: input.principal.kind ?? 'member',
          permission: input.permission,
          scope: { orgId: input.principal.orgId },
          resource: { triggerMemberId: env.triggerMember.id },
          requestId: 'req_http_authz',
        });
        return { allowed: dec.allowed, ...(dec.reason ? { reason: dec.reason } : {}) };
      },
    };

    const server = Fastify({ logger: false });
    servers.push(server);

    const makeInterventionHandler =
      (action: 'pause' | 'resume' | 'cancel' | 'takeover'): UnifiedRouteHandler =>
      (ctx) => {
        const body = (ctx.body ?? {}) as { reason?: string; runId?: string; nodeId?: string; branchName?: string };
        return coordinator.interveneWork({
          orgId: ctx.principal!.orgId,
          workId: ctx.params['id']!,
          action,
          ...(body.reason ? { reason: body.reason } : {}),
          ...(body.runId ? { runId: body.runId } : {}),
          ...(body.nodeId ? { nodeId: body.nodeId } : {}),
          ...(body.branchName ? { branchName: body.branchName } : {}),
          actorId: ctx.principal!.principalId,
          requestId: ctx.request.id,
        });
      };

    mountUnifiedResourceRoutes(server, {
      contracts: M2_WORK_INTERVENTION_HTTP_CONTRACTS,
      auth: authService,
      handlers: {
        'orchestration.pause_work': makeInterventionHandler('pause'),
        'orchestration.resume_work': makeInterventionHandler('resume'),
        'orchestration.cancel_work': makeInterventionHandler('cancel'),
        'orchestration.takeover_work': makeInterventionHandler('takeover'),
        'orchestration.answer_question': (ctx) => {
          const body = ctx.body as { questionId: string; answer: string };
          return coordinator.answerExecutionQuestion({
            orgId: ctx.principal!.orgId,
            workId: ctx.params['id']!,
            questionId: body.questionId,
            answer: body.answer,
            actorId: ctx.principal!.principalId,
            requestId: ctx.request.id,
          });
        },
      },
    });

    // 3. Auth / RBAC / Cross-org enforcement on intervention HTTP endpoints.
    const unauth = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${w1.work.id}/pause`,
      payload: { reason: 'no token' },
    });
    expect(unauth.statusCode).toBe(401);

    const forbiddenViewer = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${w1.work.id}/pause`,
      headers: { authorization: 'Bearer tok-viewer' },
      payload: { reason: 'viewer cannot intervene' },
    });
    expect(forbiddenViewer.statusCode).toBe(403);

    const crossOrg = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${w1.work.id}/pause`,
      headers: { authorization: 'Bearer tok-other-org', 'x-fasrun-org-id': env.orgId },
      payload: { reason: 'cross org probe' },
    });
    expect(crossOrg.statusCode).toBe(403);

    // 4. Clarification question -> waiting_human_gate -> trigger answers via HTTP -> message_queue + node input_answer frame -> resumed!
    await coordinator.recordExecutionQuestion({
      orgId: env.orgId,
      workId: w1.work.id,
      runId: newId('run'),
      nodeId: 'nod_worker_1',
      questionId: 'q_1',
      prompt: 'Should retries preserve idempotency key?',
      actorId: 'svc_node',
      requestId: 'req_q1',
    });
    expect((await env.orchRepo.findWorkById(env.orgId, w1.work.id))?.status).toBe('waiting_human_gate');

    const ansRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${w1.work.id}/answer-question`,
      headers: { authorization: 'Bearer tok-trigger' },
      payload: { questionId: 'q_1', answer: 'Yes, reuse original idempotency key.' },
    });
    expect(ansRes.statusCode).toBe(200);
    expect(ansRes.json()).toMatchObject({
      workId: w1.work.id,
      questionId: 'q_1',
      resumed: true,
      dispatchedViaMessageQueue: true,
      nodeFrameSent: true,
    });
    expect(messageQueueDispatches).toHaveLength(1);
    expect(nodeFrames[0]!.kind).toBe('input_answer');
    expect((await env.orchRepo.findWorkById(env.orgId, w1.work.id))?.status).toBe('executing');

    // 5. Pause -> Resume -> Cancel (preserving agent branch & logs!).
    const pauseRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${w1.work.id}/pause`,
      headers: { authorization: 'Bearer tok-trigger' },
      payload: { reason: 'Check staging', nodeId: 'nod_worker_1' },
    });
    expect(pauseRes.statusCode).toBe(200);
    expect(pauseRes.json()).toMatchObject({ action: 'pause', status: 'waiting_human_gate' });

    const resumeRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${w1.work.id}/resume`,
      headers: { authorization: 'Bearer tok-trigger' },
      payload: { nodeId: 'nod_worker_1' },
    });
    expect(resumeRes.statusCode).toBe(200);
    expect(resumeRes.json()).toMatchObject({ action: 'resume', status: 'executing' });

    const branchName = `fasrun/${w1.work.id}/attempt-1`;
    const cancelRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${w1.work.id}/cancel`,
      headers: { authorization: 'Bearer tok-trigger' },
      payload: { reason: 'Requirements changed', nodeId: 'nod_worker_1', branchName },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json()).toMatchObject({
      action: 'cancel',
      status: 'cancelled',
      branchPreserved: true,
      branchName,
    });

    // 6. Takeover on work2 locks auto-retry and rejects resume with 409 Conflict!
    const takeoverRes = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${w2.work.id}/takeover`,
      headers: { authorization: 'Bearer tok-lead' },
      payload: { reason: 'Taking over locally', nodeId: 'nod_worker_1', branchName: `fasrun/${w2.work.id}/attempt-1` },
    });
    expect(takeoverRes.statusCode).toBe(200);
    expect(takeoverRes.json()).toMatchObject({
      action: 'takeover',
      status: 'needs_human',
      autoRetryLocked: true,
    });

    const resumeAfterTakeover = await server.inject({
      method: 'POST',
      url: `/api/orchestration/v1/works/${w2.work.id}/resume`,
      headers: { authorization: 'Bearer tok-lead' },
      payload: {},
    });
    expect(resumeAfterTakeover.statusCode).toBe(409);

    // 7. Verify PostgreSQL audit trail captured every intervention.
    const audits = (await env.audit.list?.(env.orgId)) ?? [];
    const actions = new Set(audits.map((a) => a.action));
    expect(actions.has('orchestration.execution.question_asked')).toBe(true);
    expect(actions.has('orchestration.execution.question_answered')).toBe(true);
    expect(actions.has('orchestration.work.paused')).toBe(true);
    expect(actions.has('orchestration.work.resumed')).toBe(true);
    expect(actions.has('orchestration.work.cancelled')).toBe(true);
    expect(actions.has('orchestration.work.taken_over')).toBe(true);
  });

  it('TC-ORCHESTRATION-013: enforces SoD on code PR review/merge approval, enqueues merge queue, auto-runs spec.archive@1.0.0, marks completed, and preserves valid audit hash chain', async () => {
    const env = await setupClosureEnv();
    env.simulator.configureRepo('fasrun/fasrun', { mergeQueueEnabled: true });

    const issue = env.simulator.createIssue({
      repo: 'fasrun/fasrun',
      title: 'Deliver SF-6 closure',
      body: 'Full delivery issue',
      authorLogin: 'trigger',
    });
    const admitted = await env.intake.intake({
      orgId: env.orgId,
      projectId: env.projectId,
      sourceEventKey: `gh:closure:${String(issue.number)}`,
      source: 'github:issue',
      title: issue.title,
      discussionId: 'dsc_closure',
      triggerMemberId: env.triggerMember.id,
      memberActive: true,
      writebackTarget: { integrationId: env.integrationId, repo: 'fasrun/fasrun', issueNumber: issue.number },
      requestId: 'req_closure_intake',
    });
    expect(admitted.accepted).toBe(true);
    if (!admitted.accepted) return;

    const codePr = env.simulator.createPullRequest({
      repo: 'fasrun/fasrun',
      title: 'feat(orchestration): full delivery PR',
      body: 'Implements feature with E2E evidence.',
      headBranch: `fasrun/${admitted.work.id}/attempt-1`,
      baseBranch: 'main',
      authorLogin: 'fasrun-dev[bot]',
    });

    const mergeCoordinator = createMultiRepoMergeCoordinator({
      writeback: env.writeback,
      audit: env.audit,
    });
    const coordinator = createExecutionClosureCoordinator({
      repository: env.orchRepo,
      authz: env.authz,
      audit: env.audit,
      stepCatalog: env.stepCatalog,
      mergeCoordinator,
    });

    // 1. Trigger self-approval MUST be rejected (SoD)!
    await expect(
      coordinator.recordCodePrApproval({
        orgId: env.orgId,
        workId: admitted.work.id,
        repo: 'fasrun/fasrun',
        pullNumber: codePr.number,
        approvalKind: 'independent_review',
        approverMemberId: env.triggerMember.id,
        requestId: 'req_self_approve',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // 2. AI review / agent principal approval MUST be rejected!
    await expect(
      coordinator.recordCodePrApproval({
        orgId: env.orgId,
        workId: admitted.work.id,
        repo: 'fasrun/fasrun',
        pullNumber: codePr.number,
        approvalKind: 'independent_review',
        approverMemberId: 'agt_reviewer',
        actorKind: 'agent',
        reviewKind: 'ai_review',
        requestId: 'req_ai_approve',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // 3. Independent reviewer approves (`pr.review`), then merge approver approves (`pr.merge`).
    const revState = await coordinator.recordCodePrApproval({
      orgId: env.orgId,
      workId: admitted.work.id,
      repo: 'fasrun/fasrun',
      pullNumber: codePr.number,
      approvalKind: 'independent_review',
      approverMemberId: env.reviewerMember.id,
      independentReviewerIds: [env.reviewerMember.id],
      requestId: 'req_human_review',
    });
    expect(revState.independentReviewerId).toBe(env.reviewerMember.id);

    const mergeAppState = await coordinator.recordCodePrApproval({
      orgId: env.orgId,
      workId: admitted.work.id,
      repo: 'fasrun/fasrun',
      pullNumber: codePr.number,
      approvalKind: 'merge_approval',
      approverMemberId: env.mergeApproverMember.id,
      requestId: 'req_merge_approve',
    });
    expect(mergeAppState.mergeApproverId).toBe(env.mergeApproverMember.id);

    // 4. Complete merge queue landing + automatic `spec.archive@1.0.0`!
    const specFiles: Record<string, string> = {
      'config.yaml': 'version: 1\n',
      'specs/demo/spec.md': '# demo\n\n## Requirements\n',
      'changes/SF-99-demo/meta.yaml': 'id: SF-99\ntitle: Demo Closure\nstatus: active\n',
      'changes/SF-99-demo/requirements.md': [
        '# SF-99 Demo Closure',
        '',
        '## 目标',
        '验证合并后自动归档。',
        '',
        '## 范围',
        '- 做：自动归档规格增量。',
        '- 不做：无。',
        '',
        '## 用户场景',
        '',
        '### US-1 自动归档（P1）',
        '合并代码 PR 后自动归档规格。',
        '独立验证：归档后增量合并进现状规格。',
        '实现它的需求条目：R-demo-001',
        '',
        '## 成功标准',
        '- 归档校验通过。',
        '',
        '## 待澄清',
      ].join('\n'),
      'changes/SF-99-demo/design.md': [
        '# 设计：SF-99 Demo Closure',
        '',
        '## 方案',
        '',
        '### D-1 自动归档',
        '对应需求：R-demo-001',
        '做法：合并后调用 spec.archive@1.0.0。',
        '',
        '## 接口与数据的变化',
        '- 无。',
        '',
        '## 影响范围',
        '- demo。',
        '',
        '## 风险与回退',
        '- 无。',
      ].join('\n'),
      'changes/SF-99-demo/tasks.md':
        '# 任务：SF-99\n\n- [x] T001 完成归档 — 对应 R-demo-001、D-1；修改范围 plugins/spec/；用例 TC-DEMO-001\n',
      'changes/SF-99-demo/specs/demo/spec.md': [
        '## ADDED Requirements',
        '',
        '### Requirement: R-demo-001 自动归档验证',
        '系统必须在合并后自动归档变更规格。',
        '#### Scenario: R-demo-001.S1 合并后自动归档',
        '- GIVEN 代码 PR 已通过职责分离评审并进入合并队列',
        '- WHEN 触发闭环归档',
        '- THEN 增量规格合并进现状规格并移入 archive 目录',
      ].join('\n'),
    };

    const closure = await coordinator.completeCodePrMergeAndArchive({
      orgId: env.orgId,
      workId: admitted.work.id,
      pullRequests: [
        {
          repo: 'fasrun/fasrun',
          pullNumber: codePr.number,
          integrationId: env.integrationId,
          dependsOnRepos: [],
          ciPassed: true,
          mergeQueueEnabled: true,
        },
      ],
      specFiles,
      changeDir: 'SF-99-demo',
      archiveDate: '2026-12-14',
      actorId: env.mergeApproverMember.id,
      requestId: 'req_complete_archive',
    });

    expect(closure.status).toBe('completed');
    expect(closure.work.status).toBe('completed');
    expect(env.simulator.getMergeQueue('fasrun/fasrun')).toEqual([codePr.number]);
    expect(closure.archiveResult?.sourcePrefix).toBe('changes/SF-99-demo');
    expect(closure.archiveResult?.archivePrefix).toBe('changes/archive/2026-12-14-SF-99-demo');
    expect(closure.archiveResult?.updatedSpecs['specs/demo/spec.md']).toContain('R-demo-001');

    // 5. Verify PostgreSQL audit hash chain integrity across the entire delivery!
    const allAudits = (await env.audit.list?.(env.orgId)) ?? [];
    expect(allAudits.length).toBeGreaterThanOrEqual(5);
    expect(verifyAuditRecords(allAudits).ok).toBe(true);
    expect(allAudits.some((a) => a.action === 'orchestration.code_pr.sod_violation')).toBe(true);
    expect(allAudits.some((a) => a.action === 'orchestration.code_pr.independent_review_approved')).toBe(true);
    expect(allAudits.some((a) => a.action === 'orchestration.code_pr.merge_approved')).toBe(true);
    expect(allAudits.some((a) => a.action === 'orchestration.work.completed_and_archived')).toBe(true);
  });
});
