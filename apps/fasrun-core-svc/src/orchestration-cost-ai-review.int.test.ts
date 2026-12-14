// Core-host + PostgreSQL + GitHubSimulator integration test for SF-6 T010 (D-10, R-orchestration-008).
// TC-ORCHESTRATION-011 — R-orchestration-008.S1: confirmSpecAndPlanExecution emits non-blocking `orchestration.work.cost_estimated` reminder to trigger member after 5 plan validations pass.
// TC-MRG-001 — R-orchestration-008.S1 & R-orchestration-008.S2: full check pipeline (`spec.check_execution_scope@1.0.0` + CI + `review.ai_review@1.0.0`) enforces Fasfile review_rules, triggers repair loop on blocking findings, posts COMMENT only to GitHubSimulator, and NEVER creates an APPROVED review.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createEventsService,
  createLocalFileStorage,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import {
  createConnectGatewayService,
  createCoreConnectWritebackService,
  createHttpConnectStoreClient,
  parseMasterKeyring,
  registerConnectGatewayInternalRoutes,
} from '@fasrun/plugin-connect-backend';
import { GITHUB_PROVIDER_ADAPTER } from '@fasrun/plugin-connect-backend-module-github';
import {
  createAuthorizationRepository,
  createAuthorizationService,
  createAuthzService,
  createDirectoryService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import {
  createAiReviewStepEntry,
  createCheckPipelineService,
  createDataFlowEngine,
  createOrchestrationRepository,
  createStepCatalogRegistry,
  createTwoPhaseController,
  createWorkIntakeService,
} from '@fasrun/plugin-orchestration-backend';
import {
  WORK_COST_ESTIMATED_TOPIC,
  type PlanDocument,
  type WorkCostEstimateReminder,
} from '@fasrun/plugin-orchestration-common';
import { registerSpecCatalogSteps } from '@fasrun/plugin-spec-backend';
import { parseAndValidateFasfile } from '@fasrun/plugin-spec-common';
import {
  createGitHubSimulator,
  createTestDatabase,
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
const connectServers: FastifyInstance[] = [];
const simServers: GitHubSimulatorHttpServer[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(simServers.splice(0).map((s) => s.stop().catch(() => undefined)));
  await Promise.all(connectServers.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(coreHosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('TC-ORCHESTRATION-011 & TC-MRG-001 cost estimate reminder, check pipeline & AI review on core host (R-orchestration-008)', () => {
  it('TC-ORCHESTRATION-011 & TC-MRG-001: emits non-blocking cost estimate on execution entry, blocks on Fasfile review_rules into repair loop, posts COMMENT only, and keeps 0 human approvals', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
    pools.push(appPool);

    const storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t010-'));
    tempDirs.push(storageDir);
    const fileStorage = createLocalFileStorage(storageDir);
    const audit = createPostgresAuditService(appPool);
    const events = createEventsService();

    // 1. Setup identity org + trigger member + RBAC.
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
    const projectId = newId('prj');
    const triggerMember = await directory.createMember({
      orgId,
      name: 'Trigger User',
      email: 'trigger@t010.local',
      actorId: 'usr_sys',
    });
    await authz.assignRole({
      orgId,
      memberId: triggerMember.id,
      roleCode: 'member',
      scopeType: 'organization',
      scopeRefId: orgId,
      actorId: 'usr_sys',
      requestId: 'req_assign',
    });

    // 2. Setup connect gateway + GitHubSimulator for real PR COMMENT writeback.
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
    connectServers.push(connectServer);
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
      actorId: 'usr_sys',
      payload: {
        provider: 'github',
        name: 'GitHub T010',
        scope: ['fasrun/fasrun'],
        config: { appId: '101', installationId: '202', apiBaseUrl: simHttp.baseUrl },
        secrets: {
          private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
          webhook_secret: simulator.webhookSecret,
        },
      },
    });

    // 3. Register step catalog with spec.check_execution_scope@1.0.0 + env.execute@1.0.0 + review.ai_review@1.0.0 + gate.pr_review@1.0.0.
    const stepCatalog = createStepCatalogRegistry();
    registerSpecCatalogSteps(stepCatalog);
    stepCatalog.registerStep({
      key: 'env.execute',
      version: '1.0.0',
      kind: 'agent',
      requiredPermissions: ['work.view'],
      execute: () => Promise.resolve({ outputs: { ok: true } }),
    });
    stepCatalog.registerStep({
      key: 'gate.pr_review',
      version: '1.0.0',
      kind: 'human_gate',
      requiredPermissions: ['work.view'],
      execute: () => Promise.resolve({ outputs: {} }),
    });
    stepCatalog.registerStep(
      createAiReviewStepEntry({
        getReviewer: () => ({
          review(input) {
            const hasRule = input.matchedReviewRules.some((r) => r.id === 'rule-orch-safety');
            if (hasRule && input.diff.includes('UNSAFE_MUTATION')) {
              return Promise.resolve({
                findings: [
                  {
                    file: 'plugins/orchestration/src/runner.ts',
                    line: 42,
                    severity: 'blocking',
                    ruleId: 'rule-orch-safety',
                    domain: 'orchestration',
                    message: 'Direct unguarded state mutation violates rule-orch-safety.',
                  },
                ],
              });
            }
            return Promise.resolve({
              findings: [
                {
                  file: 'plugins/orchestration/src/runner.ts',
                  line: 42,
                  severity: 'info',
                  ruleId: 'rule-orch-safety',
                  domain: 'orchestration',
                  message: 'State transition verified safe.',
                },
              ],
            });
          },
        }),
        getWriteback: () => writeback,
        getAudit: () => audit,
      }),
    );

    // 4. Intake work, confirm spec, and enter execution phase -> TC-ORCHESTRATION-011 non-blocking cost reminder!
    const orchRepo = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
    const dataFlowEngine = createDataFlowEngine({ repository: orchRepo, fileStorage, audit });
    const intake = createWorkIntakeService({
      repository: orchRepo,
      authz,
      authorizationService: authService,
      writeback,
      audit,
    });

    const issue = simulator.createIssue({
      repo: 'fasrun/fasrun',
      title: 'Implement check pipeline',
      body: 'Issue body',
      authorLogin: 'trigger',
    });

    const intakeRes = await intake.intake({
      orgId,
      projectId,
      sourceEventKey: `github:fasrun/fasrun:issue:${String(issue.number)}:assigned`,
      source: 'github:issue',
      title: 'Implement check pipeline',
      discussionId: `dsc_issue_${String(issue.number)}`,
      triggerMemberId: triggerMember.id,
      memberActive: true,
      writebackTarget: { integrationId: integration.id, repo: 'fasrun/fasrun', issueNumber: issue.number },
      requestId: 'req_intake',
    });
    expect(intakeRes.accepted).toBe(true);
    if (!intakeRes.accepted) return;

    const confirmedSpec = await dataFlowEngine.confirmObject({
      orgId,
      workId: intakeRes.work.id,
      logicalId: 'tasks-v1',
      kind: 'spec_tasks',
      content: '- [ ] T010 check pipeline',
      confirmedBy: triggerMember.id,
    });

    const receivedEvents: WorkCostEstimateReminder[] = [];
    events.subscribe(WORK_COST_ESTIMATED_TOPIC, (payload) => {
      receivedEvents.push(payload as WorkCostEstimateReminder);
      return Promise.resolve();
    });

    const executionPlan: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: 'wf@1',
      initialInputs: { specRef: 'data_ref' },
      steps: [
        {
          id: 'step_code',
          catalogKey: 'env.execute',
          catalogVersion: '1.0.0',
          kind: 'agent',
          dependsOn: [],
          inputs: { spec: { from: 'initial', key: 'specRef', type: 'data_ref' } },
          outputs: { diff: 'data_ref' },
          requiredPermissions: ['work.view'],
          taskRef: 'T010',
          estimatedCostCents: 200,
          retry: { maxRetries: 2, backoffSeconds: 10 },
        },
        {
          id: 'step_scope',
          catalogKey: 'spec.check_execution_scope',
          catalogVersion: '1.0.0',
          kind: 'system',
          dependsOn: ['step_code'],
          inputs: {},
          outputs: { ok: 'boolean' },
          requiredPermissions: ['spec.read'],
          estimatedCostCents: 0,
        },
        {
          id: 'step_ai_review',
          catalogKey: 'review.ai_review',
          catalogVersion: '1.0.0',
          kind: 'agent',
          dependsOn: ['step_scope'],
          inputs: {},
          outputs: { passed: 'boolean' },
          requiredPermissions: ['pr.comment'],
          taskRef: 'T010',
          estimatedCostCents: 50,
          retry: { maxRetries: 1, backoffSeconds: 5 },
        },
        {
          id: 'step_human_review',
          catalogKey: 'gate.pr_review',
          catalogVersion: '1.0.0',
          kind: 'human_gate',
          dependsOn: ['step_ai_review'],
          inputs: {},
          outputs: { decision: 'review_decision' },
          requiredPermissions: ['work.view'],
          gate: { requiredRoles: ['independent_reviewer'], timeoutSeconds: 3600 },
          estimatedCostCents: 0,
        },
      ],
    };

    const controller = createTwoPhaseController({
      repository: orchRepo,
      dataFlowEngine,
      authz,
      authorizationService: authService,
      planner: { plan: () => Promise.resolve(executionPlan) },
      audit,
      events,
    });

    const planned = await controller.confirmSpecAndPlanExecution({
      orgId,
      workId: intakeRes.work.id,
      workflowVersion: 'wf@1',
      envTemplateVersion: 'env@1',
      confirmedSpecRefs: [{ layer: 'tasks', dataRef: confirmedSpec.dataRef }],
      validationContext: {
        stepCatalog,
        grantedPermissions: ['work.view', 'spec.read', 'pr.comment'],
        budget: { remainingCents: 5000, hardCapCents: 10000 },
        specTasks: ['T010'],
        requiredGateRoles: ['independent_reviewer'],
      },
      actorId: triggerMember.id,
      requestId: 'req_plan_exec',
    });

    // TC-ORCHESTRATION-011: cost reminder emitted (200*3 + 50*2 = 700 cents), non-blocking, work moved to executing!
    expect(planned.work.status).toBe('executing');
    expect(planned.costEstimateReminder.nonBlocking).toBe(true);
    expect(planned.costEstimateReminder.estimatedTotalCostCents).toBe(700);
    expect(receivedEvents).toHaveLength(1);
    expect(receivedEvents[0]!.triggerMemberId).toBe(triggerMember.id);

    // 5. Open code PR on GitHubSimulator and run check pipeline + repair loop -> TC-MRG-001!
    const codePr = simulator.createPullRequest({
      repo: 'fasrun/fasrun',
      title: 'feat(orchestration): check pipeline',
      body: 'Implements check pipeline.',
      headBranch: `fasrun/${intakeRes.work.id}/attempt-1`,
      baseBranch: 'main',
      authorLogin: 'fasrun-dev[bot]',
    });

    const fasfileParsed = parseAndValidateFasfile(
      [
        'version: 1',
        'forbidden_paths:',
        '  - .github/CODEOWNERS',
        'review_rules:',
        '  - id: rule-orch-safety',
        '    domain: orchestration',
        '    match_paths:',
        '      - plugins/orchestration/**',
        '    instructions: Reject unguarded state mutations.',
        '    severity: blocking',
      ].join('\n'),
    );
    expect(fasfileParsed.ok).toBe(true);
    if (!fasfileParsed.ok) return;

    const pipeline = createCheckPipelineService({ stepCatalog, audit });
    const repairResult = await pipeline.runExecutionWithRepairLoop({
      orgId,
      workId: intakeRes.work.id,
      repo: 'fasrun/fasrun',
      integrationId: integration.id,
      actorId: triggerMember.id,
      requestId: 'req_check_loop',
      executorChain: [{ executor: 'claude-code', maxAttempts: 2 }],
      allowedPaths: ['plugins/orchestration/'],
      forbiddenPaths: fasfileParsed.document.forbidden_paths,
      expectedTestCases: ['TC-MRG-001'],
      reviewRules: fasfileParsed.document.review_rules,
      runCodingAttempt({ attemptNumber }) {
        return Promise.resolve({
          pullNumber: codePr.number,
          ciPassed: true,
          changedFiles: ['plugins/orchestration/src/runner.ts', 'plugins/orchestration/src/runner.test.ts'],
          testFiles: {
            'plugins/orchestration/src/runner.test.ts': "it('TC-MRG-001 verified', () => {});",
          },
          diff: attemptNumber === 1 ? '+ UNSAFE_MUTATION(work);' : '+ safeTransition(work);',
        });
      },
    });

    expect(repairResult.status).toBe('awaiting_human_review');
    expect(repairResult.totalAttempts).toBe(2);
    expect(repairResult.attempts[0]!.checkOutcome.stage).toBe('ai_review');
    expect(repairResult.finalCheckOutcome.passed).toBe(true);
    expect(repairResult.humanApprovalState.aiCountsAsApproval).toBe(false);
    expect(repairResult.humanApprovalState.independentReviewerApproved).toBe(false);
    expect(repairResult.humanApprovalState.readyForHumanReview).toBe(true);

    // GitHubSimulator has 2 AI review COMMENTs on the PR and ZERO APPROVED reviews!
    const comments = simulator.getIssueComments('fasrun/fasrun', codePr.number);
    expect(comments).toHaveLength(2);
    expect(comments[0]!.body).toContain('BLOCKING');
    expect(comments[1]!.body).toContain('Informational Check Only');
    expect(simulator.getReviews('fasrun/fasrun', codePr.number)).toEqual([]);

    // PostgreSQL audit trail contains cost_estimated + ai_review (countsAsHumanApproval: false).
    const audits = (await audit.list?.(orgId)) ?? [];
    expect(audits.some((a) => a.action === WORK_COST_ESTIMATED_TOPIC)).toBe(true);
    expect(
      audits.some(
        (a) =>
          a.action === 'orchestration.ai_review.completed' &&
          a.details['reviewKind'] === 'ai_review' &&
          a.details['countsAsHumanApproval'] === false,
      ),
    ).toBe(true);
  });
});
