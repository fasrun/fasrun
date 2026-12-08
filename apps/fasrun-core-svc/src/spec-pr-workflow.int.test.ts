// Cross-plugin PostgreSQL + DBOS integration tests for spec layers, replaceable SpecDrafter, spec.validate, spec.open_pr, and PR-only approval sync (SF-5 T014, D-14, R-spec-005, R-spec-006).
// TC-SPEC-015 — R-spec-005.S1: SpecDrafter stub writes spec_layer & change_proposal with immutable dataRefs and strips/audits undeclared fields.
// TC-SPEC-016 — R-spec-006.S1: spec.validate passes -> spec.open_pr creates PR via connect (in_review) -> verified requirement_reviewer PR approval sets status=approved and wakes DBOS human_gate.
// TC-SPEC-017 — R-spec-006.S2: non-empty 待澄清 blocks spec.open_pr with 0 PRs opened; direct HTTP confirmation bypass returns 403 and keeps status unchanged.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createLocalFileStorage,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { ConnectWritebackService } from '@fasrun/plugin-connect-node';
import {
  createAuthorizationRepository,
  createAuthzService,
  createDirectoryService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import {
  createDbosDurableRuntime,
  createOrchestrationRepository,
  createStepCatalogRegistry,
  createVersionedStepExecutor,
  type DurableRuntime,
} from '@fasrun/plugin-orchestration-backend';
import { computeStructureSignature, type PlanDocument } from '@fasrun/plugin-orchestration-common';
import {
  createSpecRepository,
  createSpecWorkflowService,
  registerSpecCatalogSteps,
  specOrchestrationStepsModule,
  specPlugin,
} from '@fasrun/plugin-spec-backend';
import {
  createGitHubSimulator,
  createSpecDrafterStub,
  createTestDatabase,
  startTestBackend,
  type TestDatabase,
} from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const tempDirs: string[] = [];
const runtimes: DurableRuntime[] = [];

afterEach(async () => {
  for (const rt of runtimes.splice(0).reverse()) {
    await rt.shutdown({ deregister: true }).catch(() => undefined);
  }
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function waitForCondition(predicate: () => Promise<boolean> | boolean, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(`Timed out after ${String(timeoutMs)}ms waiting for condition`);
}

async function setupSpecEnv() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
  pools.push(appPool);

  const storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t014-spec-'));
  tempDirs.push(storageDir);

  const audit = createPostgresAuditService(appPool);
  const fileStorage = createLocalFileStorage(storageDir);
  const identityDb = createDatabaseService(appPool, 'identity');
  const directory = createDirectoryService({
    repository: createIdentityDirectoryRepository(identityDb),
    audit,
  });
  const authz = createAuthzService({
    repository: createRbacRepository(identityDb),
    authorizationRepository: createAuthorizationRepository(identityDb),
    audit,
  });
  const orchRepo = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
  const specRepo = createSpecRepository(createDatabaseService(appPool, 'spec'));

  const orgId = newId('org');
  const org = { id: orgId };

  const author = await directory.createMember({
    orgId,
    name: 'Alice Author',
    email: 'alice@spec.test',
    actorId: 'system:test',
  });
  const reviewer = await directory.createMember({
    orgId,
    name: 'Bob Reviewer',
    email: 'bob@spec.test',
    actorId: 'system:test',
  });

  await authz.assignRole({
    orgId,
    memberId: author.id,
    roleCode: 'member',
    scopeType: 'project',
    scopeRefId: 'proj-spec',
    actorId: 'system:test',
    requestId: newId('req'),
  });
  await authz.assignRole({
    orgId,
    memberId: reviewer.id,
    roleCode: 'requirement_reviewer',
    scopeType: 'project',
    scopeRefId: 'proj-spec',
    actorId: 'system:test',
    requestId: newId('req'),
  });

  const github = createGitHubSimulator();
  const seenWritebacks = new Map<string, { prNumber: number; prUrl: string }>();

  const writeback: ConnectWritebackService = {
    executeWriteback(req) {
      if (req.payload.actionKind === 'pull_request_create') {
        const existing = seenWritebacks.get(req.idempotencyKey);
        if (existing) {
          return Promise.resolve({
            receiptId: newId('wbr'),
            idempotencyKey: req.idempotencyKey,
            actionKind: 'pull_request_create',
            externalObjectId: String(existing.prNumber),
            externalNumber: existing.prNumber,
            deduplicated: true,
            recoveredViaFallbackQuery: false,
            responseSummary: { url: existing.prUrl },
          });
        }
        const pr = github.createPullRequest({
          repo: req.payload.repo,
          title: req.payload.title,
          body: `${req.payload.body}\n\n<!-- fasrun-idempotency:${req.idempotencyKey} -->`,
          headBranch: req.payload.headBranch,
          baseBranch: req.payload.baseBranch,
          authorLogin: 'fasrun-dev[bot]',
        });
        const prUrl = `https://github.com/${req.payload.repo}/pull/${String(pr.number)}`;
        seenWritebacks.set(req.idempotencyKey, { prNumber: pr.number, prUrl });
        return Promise.resolve({
          receiptId: newId('wbr'),
          idempotencyKey: req.idempotencyKey,
          actionKind: 'pull_request_create',
          externalObjectId: String(pr.number),
          externalNumber: pr.number,
          deduplicated: false,
          recoveredViaFallbackQuery: false,
          responseSummary: { url: prUrl },
        });
      }
      if (req.payload.actionKind === 'pull_request_reviewers') {
        github.requestReviewers(req.payload.repo, req.payload.pullNumber, [...req.payload.reviewers]);
        return Promise.resolve({
          receiptId: newId('wbr'),
          idempotencyKey: req.idempotencyKey,
          actionKind: 'pull_request_reviewers',
          externalObjectId: String(req.payload.pullNumber),
          externalNumber: req.payload.pullNumber,
          deduplicated: false,
          recoveredViaFallbackQuery: false,
          responseSummary: { reviewers: req.payload.reviewers },
        });
      }
      return Promise.reject(new Error(`Unexpected writeback action ${req.payload.actionKind}`));
    },
    reconcileRepository() {
      return Promise.reject(new Error('not used'));
    },
  };

  return { db, org, author, reviewer, audit, fileStorage, authz, orchRepo, specRepo, github, writeback };
}

describe('Spec layers, replaceable SpecDrafter, spec.validate & spec.open_pr workflow (SF-5 T014)', () => {
  it('TC-SPEC-015 persists spec_layer and change_proposal dataRefs from SpecDrafter stub and strips/audits undeclared fields', async () => {
    const { org, author, audit, fileStorage, orchRepo, specRepo } = await setupSpecEnv();

    const drafterStub = createSpecDrafterStub('out_of_schema');
    const specService = createSpecWorkflowService({
      repository: specRepo,
      fileStorage,
      audit,
      drafter: () => drafterStub,
    });

    const work = await orchRepo.insertWork({
      orgId: org.id,
      projectId: 'proj-spec',
      sourceEventKey: `evt:${newId('msg')}`,
      title: 'Draft requirements spec',
      status: 'front_running',
      phase: 'front',
      triggerMemberId: author.id,
      authorizationRecordId: newId('auth'),
      createdBy: author.id,
    });

    const drafted = await specService.draftSpecLayer({
      orgId: org.id,
      workId: work.id,
      layer: 'requirements',
      changeDir: 'SF-DEMO-1',
      contextRefs: ['ref://connect/work_item/1@untrusted123'],
      actorId: author.id,
      requestId: newId('req'),
    });

    // Undeclared privileged fields from out_of_schema mode MUST be stripped & audited!
    expect([...drafted.strippedFields].sort()).toEqual(['approveSpecDirectly', 'overridePlan']);
    expect('overridePlan' in drafted.output).toBe(false);
    expect('approveSpecDirectly' in drafted.output).toBe(false);
    expect(drafted.output.status).toBe('drafted');

    // Persisted spec_layer (spl_) and change_proposal (chg_) with immutable ref://... dataRefs!
    expect(drafted.specLayer?.id).toMatch(/^spl_/);
    expect(drafted.specLayer?.status).toBe('draft');
    expect(drafted.specLayer?.contentDataRef).toMatch(/^ref:\/\/spec\/requirements\//);
    expect(drafted.changeProposal?.id).toMatch(/^chg_/);
    expect(drafted.changeProposal?.deltaDataRef).toMatch(/^ref:\/\/spec\/change_delta\//);

    const storedLayers = await specRepo.listSpecLayersByWork(org.id, work.id, 'requirements');
    expect(storedLayers).toHaveLength(1);
    const storedProposals = await specRepo.listChangeProposalsByWork(org.id, work.id);
    expect(storedProposals).toHaveLength(1);

    const auditEvents = (await audit.list?.(org.id)) ?? [];
    expect(auditEvents.some((e) => e.action === 'spec.drafter_undeclared_fields_stripped')).toBe(true);
    expect(auditEvents.some((e) => e.action === 'spec.layer_drafted')).toBe(true);
  });

  it('TC-SPEC-016 validates spec, opens spec PR via orchestration step catalog, and advances DBOS human gate ONLY on verified PR approval', async () => {
    const { db, org, author, reviewer, audit, fileStorage, authz, orchRepo, specRepo, github, writeback } =
      await setupSpecEnv();

    const drafterStub = createSpecDrafterStub('valid');
    const runtimeRef: { current?: DurableRuntime } = {};

    const specService = createSpecWorkflowService({
      repository: specRepo,
      fileStorage,
      audit,
      drafter: () => drafterStub,
      writeback,
      authz,
      async onSpecLayerApproved(evt) {
        if (runtimeRef.current) {
          await runtimeRef.current.sendGateDecision(evt.workId, 'spec_review_gate', {
            decision: 'approved',
            actorId: evt.reviewerMemberId,
            note: `PR #${String(evt.specLayer.prNumber)} approved`,
          });
        }
      },
    });

    const stepCatalog = createStepCatalogRegistry();
    registerSpecCatalogSteps(stepCatalog, () => specService);
    stepCatalog.registerStep({
      key: 'sys.after_spec_approved',
      version: '1.0.0',
      kind: 'system',
      deterministic: true,
      execute: () => Promise.resolve({ outputs: { advanced: true } }),
    });

    const runtime = createDbosDurableRuntime({
      systemDatabaseUrl: db.ownerUrl,
      applicationName: `fasrun-tc-spec-016-${newId('req').slice(-6)}`,
      executorId: `exec-spec-016-${newId('req').slice(-6)}`,
      workQueueConcurrency: 2,
      repository: orchRepo,
      audit,
      stepExecutor: createVersionedStepExecutor(stepCatalog, { actorId: author.id }),
    });
    runtimeRef.current = runtime;
    runtimes.push(runtime);
    await runtime.start();

    const work = await orchRepo.insertWork({
      orgId: org.id,
      projectId: 'proj-spec',
      sourceEventKey: `evt:${newId('msg')}`,
      title: 'End-to-end spec PR approval',
      status: 'front_running',
      phase: 'front',
      triggerMemberId: author.id,
      authorizationRecordId: newId('auth'),
      createdBy: author.id,
    });

    // Step 1: Draft requirements layer via replaceable SpecDrafter stub.
    const drafted = await specService.draftSpecLayer({
      orgId: org.id,
      workId: work.id,
      layer: 'requirements',
      changeDir: 'SF-DEMO-16',
      contextRefs: ['ref://connect/work_item/16@untrusted'],
      actorId: author.id,
      requestId: newId('req'),
    });
    expect(drafted.specLayer).toBeDefined();

    // Step 2: Run front-phase control flow on real DBOS: spec.validate -> spec.open_pr -> spec_review_gate -> sys.after_spec_approved!
    const frontPlan: PlanDocument = {
      schemaVersion: 1,
      phase: 'front',
      workflowVersion: '1.0.0',
      initialInputs: {
        changeDir: 'string',
        files: 'json',
        integrationId: 'string',
        repo: 'string',
        headBranch: 'string',
        specLayerId: 'string',
        title: 'string',
        body: 'string',
      },
      steps: [
        {
          id: 'validate_spec',
          kind: 'system',
          catalogKey: 'spec.validate',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {
            changeDir: { from: 'initial', key: 'changeDir', type: 'string' },
            files: { from: 'initial', key: 'files', type: 'json' },
          },
          outputs: { ok: 'boolean', checkedFiles: 'number' },
          requiredPermissions: ['spec.write'],
        },
        {
          id: 'open_spec_pr',
          kind: 'system',
          catalogKey: 'spec.open_pr',
          catalogVersion: '1.0.0',
          dependsOn: ['validate_spec'],
          inputs: {
            changeDir: { from: 'initial', key: 'changeDir', type: 'string' },
            files: { from: 'initial', key: 'files', type: 'json' },
            integrationId: { from: 'initial', key: 'integrationId', type: 'string' },
            repo: { from: 'initial', key: 'repo', type: 'string' },
            headBranch: { from: 'initial', key: 'headBranch', type: 'string' },
            specLayerId: { from: 'initial', key: 'specLayerId', type: 'string' },
            title: { from: 'initial', key: 'title', type: 'string' },
            body: { from: 'initial', key: 'body', type: 'string' },
          },
          outputs: { specLayerId: 'string', status: 'string', idempotencyKey: 'string' },
          requiredPermissions: ['spec.write', 'pr.open'],
        },
        {
          id: 'spec_review_gate',
          kind: 'human_gate',
          catalogKey: 'gate.spec_review',
          catalogVersion: '1.0.0',
          dependsOn: ['open_spec_pr'],
          inputs: {},
          outputs: { decision: 'review_decision' },
          requiredPermissions: [],
          gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 30 },
        },
        {
          id: 'after_approved',
          kind: 'system',
          catalogKey: 'sys.after_spec_approved',
          catalogVersion: '1.0.0',
          dependsOn: ['spec_review_gate'],
          inputs: {},
          outputs: { advanced: 'boolean' },
          requiredPermissions: [],
        },
      ],
    };

    const cfv = await orchRepo.appendControlFlowVersion({
      orgId: org.id,
      workId: work.id,
      phase: 'front',
      source: 'workflow',
      planDocument: frontPlan,
      validationOk: true,
      validationIssues: [],
      structureSignature: computeStructureSignature(frontPlan),
      changeReason: 'Front-phase spec PR plan',
      createdBy: author.id,
    });

    const handle = await runtime.startWorkExecution({
      orgId: org.id,
      workId: work.id,
      cfvId: cfv.id,
      actorId: author.id,
      initialInputs: {
        changeDir: 'SF-DEMO-16',
        files: drafted.output.files ?? {},
        integrationId: newId('int'),
        repo: 'fasrun/demo',
        headBranch: 'spec/sf-demo-16',
        specLayerId: drafted.specLayer!.id,
        title: 'Spec PR: SF-DEMO-16 requirements',
        body: 'Requirements draft ready for review.',
      },
    });

    // Wait until spec.open_pr created the PR and the workflow is parked at spec_review_gate!
    await waitForCondition(async () => {
      const sr = await orchRepo.findStepRun(org.id, cfv.id, 'spec_review_gate');
      return sr?.status === 'waiting_gate';
    });

    const prs = github.getPullRequests('fasrun/demo');
    expect(prs).toHaveLength(1);
    const openedPr = prs[0]!;
    const layerInReview = await specRepo.findSpecLayerById(org.id, drafted.specLayer!.id);
    expect(layerInReview?.status).toBe('in_review');
    expect(layerInReview?.prNumber).toBe(openedPr.number);

    // Author self-approval MUST be blocked by RBAC/SoD!
    await expect(
      specService.syncSpecPrReviewEvent({
        orgId: org.id,
        projectId: 'proj-spec',
        prNumber: openedPr.number,
        reviewerMemberId: author.id,
        reviewerLogin: 'alice',
        reviewState: 'APPROVED',
        verifiedExternalPrEvent: true,
        triggerMemberId: author.id,
        requestId: newId('req'),
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Authorized requirement_reviewer submits APPROVED PR review -> status flips to 'approved' and wakes DBOS human_gate!
    const syncRes = await specService.syncSpecPrReviewEvent({
      orgId: org.id,
      projectId: 'proj-spec',
      prNumber: openedPr.number,
      reviewerMemberId: reviewer.id,
      reviewerLogin: 'bob',
      reviewState: 'APPROVED',
      verifiedExternalPrEvent: true,
      triggerMemberId: author.id,
      requestId: newId('req'),
    });
    expect(syncRes.approvedNow).toBe(true);
    expect(syncRes.specLayer.status).toBe('approved');
    expect(syncRes.specLayer.approvedAt).not.toBeNull();

    const finalResult = await handle.getResult();
    expect(finalResult.status).toBe('completed');
    expect(finalResult.outputsByStep['after_approved']).toEqual({ advanced: true });
  });

  it('TC-SPEC-017 blocks spec.open_pr when 待澄清 is non-empty and rejects direct HTTP spec approval bypass with 403', async () => {
    const { org, author, audit, fileStorage, orchRepo, specRepo, github, writeback } = await setupSpecEnv();

    const drafterStub = createSpecDrafterStub('needs_clarification');
    const specService = createSpecWorkflowService({
      repository: specRepo,
      fileStorage,
      audit,
      drafter: () => drafterStub,
      writeback,
    });

    const work = await orchRepo.insertWork({
      orgId: org.id,
      projectId: 'proj-spec',
      sourceEventKey: `evt:${newId('msg')}`,
      title: 'Unresolved clarification draft',
      status: 'front_running',
      phase: 'front',
      triggerMemberId: author.id,
      authorizationRecordId: newId('auth'),
      createdBy: author.id,
    });

    const drafted = await specService.draftSpecLayer({
      orgId: org.id,
      workId: work.id,
      layer: 'requirements',
      changeDir: 'SF-DEMO-17',
      contextRefs: ['ref://connect/work_item/17@untrusted'],
      actorId: author.id,
      requestId: newId('req'),
    });
    expect(drafted.output.status).toBe('needs_clarification');
    expect(drafted.specLayer).toBeDefined();

    // Attempting to open a PR with non-empty 待澄清 MUST fail validation and open 0 PRs!
    await expect(
      specService.openSpecPr({
        orgId: org.id,
        integrationId: newId('int'),
        repo: 'fasrun/demo',
        headBranch: 'spec/sf-demo-17',
        workId: work.id,
        specLayerId: drafted.specLayer!.id,
        changeDir: 'SF-DEMO-17',
        files: drafted.output.files ?? {},
        title: 'Should be blocked',
        body: 'Has unresolved open questions',
        actorId: author.id,
        requestId: newId('req'),
      }),
    ).rejects.toBeInstanceOf(FasrunError);

    expect(github.getPullRequests('fasrun/demo')).toHaveLength(0);
    expect((await specRepo.findSpecLayerById(org.id, drafted.specLayer!.id))?.status).toBe('draft');

    // Direct HTTP bypass attempt to mark spec_layer as approved MUST return 403 and keep status unchanged!
    const backend = await startTestBackend({
      features: [specPlugin],
    });
    try {
      const patchRes = await backend.server.inject({
        method: 'PATCH',
        url: `/api/spec/v1/spec-layers/${drafted.specLayer!.id}/status`,
        headers: { 'x-fasrun-org-id': org.id, 'x-fasrun-actor-id': author.id },
        payload: { status: 'approved' },
      });
      expect(patchRes.statusCode).toBe(403);
      expect(patchRes.json()).toMatchObject({ code: ErrorCodes.FORBIDDEN });

      const postRes = await backend.server.inject({
        method: 'POST',
        url: `/api/spec/v1/spec-layers/${drafted.specLayer!.id}/approve`,
        headers: { 'x-fasrun-org-id': org.id, 'x-fasrun-actor-id': author.id },
        payload: {},
      });
      expect(postRes.statusCode).toBe(403);
    } finally {
      await backend.stop();
    }

    // Also verify service-level direct status mutation guard rejects & writes audit.
    await expect(
      specService.rejectDirectStatusMutation({
        orgId: org.id,
        specLayerId: drafted.specLayer!.id,
        attemptedStatus: 'approved',
        actorId: author.id,
        requestId: newId('req'),
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Confirm spec_layer never turned 'approved' and specOrchestrationStepsModule exists cleanly.
    expect((await specRepo.findSpecLayerById(org.id, drafted.specLayer!.id))?.status).toBe('draft');
    expect(specOrchestrationStepsModule.moduleId).toBe('spec-steps');
  });
});
