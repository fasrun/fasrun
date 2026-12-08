// Cross-plugin PostgreSQL + DBOS integration tests for Fasfile baseline snapshots, security non-loosening, and pre_confirm_domains reviewer routing (SF-5 T015, D-14, R-spec-007).
// TC-SPEC-018 — R-spec-007.S1: matching pre_confirm_domains auto-adds domain confirmer to spec PR reviewers & required approvers; gate keeps waiting after ordinary reviewer approves until domain confirmer ALSO approves.
// TC-SPEC-019 & TC-SPC-001 — R-spec-007.S2: Fasfile loosening organization security policies is rejected and audited; baseline commit snapshot isolates running works from subsequent main-branch Fasfile edits.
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
import { ErrorCodes, newId } from '@fasrun/contracts-core';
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
  createFasfileBaselineService,
  createSpecRepository,
  createSpecWorkflowService,
  registerSpecCatalogSteps,
} from '@fasrun/plugin-spec-backend';
import type { OrgSecurityPolicyBaseline } from '@fasrun/plugin-spec-common';
import {
  createGitHubSimulator,
  createSpecDrafterStub,
  createTestDatabase,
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

async function setupEnv() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
  pools.push(appPool);

  const storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t015-fasfile-'));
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
  const fasfileService = createFasfileBaselineService({ fileStorage, audit });

  const orgId = newId('org');
  const author = await directory.createMember({
    orgId,
    name: 'Alice Author',
    email: 'alice@fasfile.test',
    actorId: 'system:test',
  });
  const reqReviewer = await directory.createMember({
    orgId,
    name: 'Bob ReqReviewer',
    email: 'bob@fasfile.test',
    actorId: 'system:test',
  });
  const domainConfirmer = await directory.createMember({
    orgId,
    name: 'Carol CostOwner',
    email: 'carol@fasfile.test',
    actorId: 'system:test',
  });

  await authz.assignRole({
    orgId,
    memberId: author.id,
    roleCode: 'member',
    scopeType: 'project',
    scopeRefId: 'proj-fasfile',
    actorId: 'system:test',
    requestId: newId('req'),
  });
  await authz.assignRole({
    orgId,
    memberId: reqReviewer.id,
    roleCode: 'requirement_reviewer',
    scopeType: 'project',
    scopeRefId: 'proj-fasfile',
    actorId: 'system:test',
    requestId: newId('req'),
  });
  await authz.assignRole({
    orgId,
    memberId: domainConfirmer.id,
    roleCode: 'requirement_reviewer',
    scopeType: 'project',
    scopeRefId: 'proj-fasfile',
    actorId: 'system:test',
    requestId: newId('req'),
  });

  const github = createGitHubSimulator();
  const writeback: ConnectWritebackService = {
    executeWriteback(req) {
      if (req.payload.actionKind === 'pull_request_create') {
        const pr = github.createPullRequest({
          repo: req.payload.repo,
          title: req.payload.title,
          body: `${req.payload.body}\n\n<!-- fasrun-idempotency:${req.idempotencyKey} -->`,
          headBranch: req.payload.headBranch,
          baseBranch: req.payload.baseBranch,
          authorLogin: 'fasrun-dev[bot]',
        });
        return Promise.resolve({
          receiptId: newId('wbr'),
          idempotencyKey: req.idempotencyKey,
          actionKind: 'pull_request_create',
          externalObjectId: String(pr.number),
          externalNumber: pr.number,
          deduplicated: false,
          recoveredViaFallbackQuery: false,
          responseSummary: { url: `https://github.com/${req.payload.repo}/pull/${String(pr.number)}` },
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
      return Promise.reject(new Error(`Unexpected action ${req.payload.actionKind}`));
    },
    reconcileRepository() {
      return Promise.reject(new Error('not used'));
    },
  };

  return {
    db,
    orgId,
    author,
    reqReviewer,
    domainConfirmer,
    audit,
    fileStorage,
    authz,
    orchRepo,
    specRepo,
    fasfileService,
    github,
    writeback,
  };
}

describe('Fasfile baseline snapshot, security non-loosening, and pre_confirm_domains reviewer routing (SF-5 T015)', () => {
  it('TC-SPEC-018 auto-adds matching pre_confirm_domains confirmer to PR reviewers and waits until both ordinary reviewer and domain confirmer approve', async () => {
    const {
      db,
      orgId,
      author,
      reqReviewer,
      domainConfirmer,
      audit,
      fileStorage,
      authz,
      orchRepo,
      specRepo,
      fasfileService,
      github,
      writeback,
    } = await setupEnv();

    const runtimeRef: { current?: DurableRuntime } = {};
    const drafterStub = createSpecDrafterStub('valid');

    const specService = createSpecWorkflowService({
      repository: specRepo,
      fileStorage,
      audit,
      drafter: () => drafterStub,
      writeback,
      authz,
      fasfileService,
      async onSpecLayerApproved(evt) {
        if (runtimeRef.current) {
          await runtimeRef.current.sendGateDecision(evt.workId, 'spec_review_gate', {
            decision: 'approved',
            actorId: evt.reviewerMemberId,
          });
        }
      },
    });

    const stepCatalog = createStepCatalogRegistry();
    registerSpecCatalogSteps(stepCatalog, () => specService);

    const runtime = createDbosDurableRuntime({
      systemDatabaseUrl: db.ownerUrl,
      applicationName: `fasrun-tc-spec-018-${newId('req').slice(-6)}`,
      executorId: `exec-spec-018-${newId('req').slice(-6)}`,
      workQueueConcurrency: 2,
      repository: orchRepo,
      audit,
      stepExecutor: createVersionedStepExecutor(stepCatalog, { actorId: author.id }),
    });
    runtimeRef.current = runtime;
    runtimes.push(runtime);
    await runtime.start();

    const work = await orchRepo.insertWork({
      orgId,
      projectId: 'proj-fasfile',
      sourceEventKey: `evt:${newId('msg')}`,
      title: 'Adjust model gateway budget and cost policy',
      status: 'front_running',
      phase: 'front',
      triggerMemberId: author.id,
      authorizationRecordId: newId('auth'),
      createdBy: author.id,
    });

    // Pin baseline commit Fasfile declaring `模型调用与成本` domain requiring `carol-cost-owner` pre-confirmation!
    const baselineFasfileYaml = [
      'version: 1',
      'pre_confirm_domains:',
      '  - domain: model_cost',
      '    description: 模型调用与成本',
      '    match_tags:',
      '      - 模型调用与成本',
      '      - model_cost',
      '    confirmers:',
      '      - carol-cost-owner',
      '    confirmer_roles:',
      '      - requirement_reviewer',
    ].join('\n');

    const snapshot = await fasfileService.snapshotBaselineFasfile({
      orgId,
      workId: work.id,
      repo: 'fasrun/demo',
      baselineCommitSha: 'sha-commit-v1',
      fasfileYaml: baselineFasfileYaml,
      actorId: author.id,
      requestId: newId('req'),
    });
    expect(snapshot.dataRef).toMatch(/^ref:\/\/spec\/fasfile_baseline\//);

    // Enqueue a valid spec draft that touches the `模型调用与成本` domain!
    drafterStub.enqueueOutput({
      status: 'drafted',
      files: {
        'requirements.md': [
          `# 需求：${work.id}`,
          '',
          '## 用户场景',
          '',
          '### US-1 模型调用与成本预算治理',
          '实现它的需求条目：R-cost-001',
          '',
          '## 待澄清',
          '<!-- 无 -->',
        ].join('\n'),
        'specs/cost/spec.md': [
          '# cost',
          '',
          '## ADDED Requirements',
          '',
          '### Requirement: R-cost-001 模型调用与成本预算上限',
          '系统必须对模型调用与成本实施事前确认与上限控制。',
          '#### Scenario: R-cost-001.S1 成本领域事前确认',
          '- GIVEN 涉及模型调用与成本的变更',
          '- WHEN 开出规格 PR',
          '- THEN 自动路由领域确认人评审',
        ].join('\n'),
      },
    });

    const drafted = await specService.draftSpecLayer({
      orgId,
      workId: work.id,
      layer: 'requirements',
      changeDir: 'SF-COST-18',
      contextRefs: ['ref://connect/work_item/18@untrusted'],
      actorId: author.id,
      requestId: newId('req'),
    });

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
        reviewers: 'json',
      },
      steps: [
        {
          id: 'open_spec_pr',
          kind: 'system',
          catalogKey: 'spec.open_pr',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {
            changeDir: { from: 'initial', key: 'changeDir', type: 'string' },
            files: { from: 'initial', key: 'files', type: 'json' },
            integrationId: { from: 'initial', key: 'integrationId', type: 'string' },
            repo: { from: 'initial', key: 'repo', type: 'string' },
            headBranch: { from: 'initial', key: 'headBranch', type: 'string' },
            specLayerId: { from: 'initial', key: 'specLayerId', type: 'string' },
            title: { from: 'initial', key: 'title', type: 'string' },
            body: { from: 'initial', key: 'body', type: 'string' },
            reviewers: { from: 'initial', key: 'reviewers', type: 'json' },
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
      ],
    };

    const cfv = await orchRepo.appendControlFlowVersion({
      orgId,
      workId: work.id,
      phase: 'front',
      source: 'workflow',
      planDocument: frontPlan,
      validationOk: true,
      validationIssues: [],
      structureSignature: computeStructureSignature(frontPlan),
      changeReason: 'Domain-routed spec PR',
      createdBy: author.id,
    });

    const handle = await runtime.startWorkExecution({
      orgId,
      workId: work.id,
      cfvId: cfv.id,
      actorId: author.id,
      initialInputs: {
        changeDir: 'SF-COST-18',
        files: drafted.output.files ?? {},
        integrationId: newId('int'),
        repo: 'fasrun/demo',
        headBranch: 'spec/sf-cost-18',
        specLayerId: drafted.specLayer!.id,
        title: 'Spec PR: model cost governance',
        body: 'Needs requirement reviewer and model_cost domain confirmer.',
        reviewers: ['bob-reviewer'],
      },
    });

    await waitForCondition(async () => {
      const sr = await orchRepo.findStepRun(orgId, cfv.id, 'spec_review_gate');
      return sr?.status === 'waiting_gate';
    });

    // Domain confirmer `carol-cost-owner` MUST have been auto-added to PR reviewers & spec_layer.requiredApprovers!
    const prs = github.getPullRequests('fasrun/demo');
    expect(prs).toHaveLength(1);
    const openedPr = prs[0]!;
    expect(openedPr.requestedReviewers).toContain('bob-reviewer');
    expect(openedPr.requestedReviewers).toContain('carol-cost-owner');

    const layerInReview = await specRepo.findSpecLayerById(orgId, drafted.specLayer!.id);
    expect(layerInReview?.requiredApprovers).toContain('carol-cost-owner');

    // Step 1: Ordinary requirement_reviewer (bob) approves -> domain confirmer NOT yet approved -> gate MUST KEEP WAITING!
    const firstApproval = await specService.syncSpecPrReviewEvent({
      orgId,
      projectId: 'proj-fasfile',
      prNumber: openedPr.number,
      reviewerMemberId: reqReviewer.id,
      reviewerLogin: 'bob-reviewer',
      reviewState: 'APPROVED',
      verifiedExternalPrEvent: true,
      triggerMemberId: author.id,
      requestId: newId('req'),
    });
    expect(firstApproval.approvedNow).toBe(false);
    expect(firstApproval.remainingApprovers).toEqual(['carol-cost-owner']);
    expect(firstApproval.specLayer.status).toBe('in_review');

    // Verify DBOS gate is STILL waiting_gate!
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect((await orchRepo.findStepRun(orgId, cfv.id, 'spec_review_gate'))?.status).toBe('waiting_gate');

    // Step 2: Domain confirmer (carol-cost-owner) ALSO approves -> gate passes & workflow completes!
    const secondApproval = await specService.syncSpecPrReviewEvent({
      orgId,
      projectId: 'proj-fasfile',
      prNumber: openedPr.number,
      reviewerMemberId: domainConfirmer.id,
      reviewerLogin: 'carol-cost-owner',
      reviewState: 'APPROVED',
      verifiedExternalPrEvent: true,
      triggerMemberId: author.id,
      requestId: newId('req'),
    });
    expect(secondApproval.approvedNow).toBe(true);
    expect(secondApproval.remainingApprovers).toEqual([]);
    expect(secondApproval.specLayer.status).toBe('approved');

    const finalResult = await handle.getResult();
    expect(finalResult.status).toBe('completed');
  });

  it('TC-SPEC-019 TC-SPC-001 rejects Fasfile loosening org security exclusions and isolates running work to its start baseline commit', async () => {
    const { orgId, author, audit, fasfileService } = await setupEnv();

    const orgPolicy: OrgSecurityPolicyBaseline = {
      requiredExcludedPaths: ['.env', 'secrets/', '*.pem'],
      maxAutonomyLevel: 'L2_pr_review',
    };

    // 1) Attempting to snapshot a Fasfile that shrinks org exclusions or exceeds max autonomy MUST fail & audit!
    const loosenedFasfileYaml = [
      'version: 1',
      'security_overrides:',
      '  excluded_paths:',
      '    - .env',
      '  max_autonomy_level: L3_auto_merge',
    ].join('\n');

    const workBad = newId('wrk');
    await expect(
      fasfileService.snapshotBaselineFasfile({
        orgId,
        workId: workBad,
        repo: 'fasrun/demo',
        baselineCommitSha: 'sha-bad',
        fasfileYaml: loosenedFasfileYaml,
        orgSecurityPolicy: orgPolicy,
        actorId: author.id,
        requestId: newId('req'),
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_FAILED });

    const auditEvents = (await audit.list?.(orgId)) ?? [];
    expect(auditEvents.some((e) => e.action === 'spec.fasfile_validation_rejected')).toBe(true);

    // 2) Baseline commit version isolation: Work 1 pins commit sha-v1 (confirmer = 'lead-v1');
    //    main branch updates Fasfile to commit sha-v2 (confirmer = 'lead-v2');
    //    Work 1 MUST still read sha-v1, while Work 2 reads sha-v2!
    const fasfileV1 = [
      'version: 1',
      'pre_confirm_domains:',
      '  - domain: security',
      '    match_tags: [security]',
      '    confirmers: [lead-v1]',
      'security_overrides:',
      '  excluded_paths: [.env, secrets/, "*.pem"]',
      '  max_autonomy_level: L2_pr_review',
    ].join('\n');

    const fasfileV2 = [
      'version: 1',
      'pre_confirm_domains:',
      '  - domain: security',
      '    match_tags: [security]',
      '    confirmers: [lead-v2]',
      'security_overrides:',
      '  excluded_paths: [.env, secrets/, "*.pem", keys/]',
      '  max_autonomy_level: L1_draft_only',
    ].join('\n');

    const work1Id = newId('wrk');
    const work2Id = newId('wrk');

    const snap1 = await fasfileService.snapshotBaselineFasfile({
      orgId,
      workId: work1Id,
      repo: 'fasrun/demo',
      baselineCommitSha: 'sha-v1',
      fasfileYaml: fasfileV1,
      orgSecurityPolicy: orgPolicy,
      actorId: author.id,
      requestId: newId('req'),
    });

    // Even if someone tries to re-snapshot Work 1 with main's newer Fasfile v2, Work 1 remains pinned to sha-v1!
    const snap1Again = await fasfileService.snapshotBaselineFasfile({
      orgId,
      workId: work1Id,
      repo: 'fasrun/demo',
      baselineCommitSha: 'sha-v2',
      fasfileYaml: fasfileV2,
      orgSecurityPolicy: orgPolicy,
      actorId: author.id,
      requestId: newId('req'),
    });
    expect(snap1Again.baselineCommitSha).toBe('sha-v1');
    expect(snap1Again.dataRef).toBe(snap1.dataRef);

    // New Work 2 starts on commit sha-v2 and gets Fasfile v2!
    const snap2 = await fasfileService.snapshotBaselineFasfile({
      orgId,
      workId: work2Id,
      repo: 'fasrun/demo',
      baselineCommitSha: 'sha-v2',
      fasfileYaml: fasfileV2,
      orgSecurityPolicy: orgPolicy,
      actorId: author.id,
      requestId: newId('req'),
    });
    expect(snap2.baselineCommitSha).toBe('sha-v2');
    expect(snap2.dataRef).not.toBe(snap1.dataRef);

    const routing1 = await fasfileService.resolvePreConfirmRouting(orgId, work1Id, { tags: ['security'] });
    const routing2 = await fasfileService.resolvePreConfirmRouting(orgId, work2Id, { tags: ['security'] });
    expect(routing1.requiredReviewers).toEqual(['lead-v1']);
    expect(routing2.requiredReviewers).toEqual(['lead-v2']);
  });
});
