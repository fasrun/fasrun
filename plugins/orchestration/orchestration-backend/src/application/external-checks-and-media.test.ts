// Unit tests for external check blocking in check-pipeline and rich-media attachment filtering in planner context (SF-9 T005, R-connect-009.S1, TC-EXT-001).
import type { AuditService, FileStorageService } from '@fasrun/backend-plugin-api';
import { FasrunError, formatDataRef, newId } from '@fasrun/contracts-core';
import type { AuthorizationService, AuthzService } from '@fasrun/plugin-identity-node';
import type { OrchestrationDataObject, WorkRecord } from '@fasrun/plugin-orchestration-common';
import { createExternalCheckSimulator } from '@fasrun/test-utils';
import { describe, expect, it } from 'vitest';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import { createStepCatalogRegistry } from './catalog-registry.js';
import { createAiReviewStepEntry, createCheckPipelineService } from './check-pipeline.js';
import { createDataFlowEngine } from './data-flow-engine.js';
import {
  createTwoPhaseController,
  filterPlanningContextRefs,
  isMediaAttachmentDataRef,
} from './two-phase-controller.js';

function createMemoryAudit(): AuditService {
  return {
    record() {
      return Promise.resolve();
    },
  };
}

function createMemoryFileStorage(): FileStorageService {
  const blobs = new Map<string, Uint8Array>();
  return {
    put(key, data) {
      blobs.set(key, data);
      return Promise.resolve();
    },
    get(key) {
      return Promise.resolve(blobs.get(key));
    },
  };
}

describe('SF-9 T005 orchestration external checks and media_attachment planner isolation (TC-EXT-001)', () => {
  it('TC-EXT-001 blocks PR merge when external check simulator returns fail with detailsUrl and passes after fix', async () => {
    const sim = await createExternalCheckSimulator({
      initialVerdict: {
        status: 'fail',
        checkName: 'developer-portal-scorecard',
        summary: 'Scorecard gate failed: missing runbook link',
        reason: 'RUNBOOK_URL_MISSING',
      },
    });

    try {
      const stepCatalog = createStepCatalogRegistry();
      stepCatalog.registerStep(
        createAiReviewStepEntry({
          getReviewer: () => ({
            review: () => Promise.resolve({ findings: [], summary: 'No AI review issues' }),
          }),
        }),
      );

      const writebackBodies: string[] = [];
      const pipeline = createCheckPipelineService({
        stepCatalog,
        audit: createMemoryAudit(),
        writeback: {
          executeWriteback(req) {
            if (req.payload.actionKind === 'issue_comment') {
              writebackBodies.push(req.payload.body);
            }
            return Promise.resolve({
              receiptId: newId('wbr'),
              idempotencyKey: req.idempotencyKey,
              actionKind: req.payload.actionKind,
              deduplicated: false,
              recoveredViaFallbackQuery: false,
              externalObjectId: '101',
              externalNumber: null,
              responseSummary: {},
            });
          },
          reconcileRepository: () => Promise.reject(new Error('not used')),
        },
        externalCheckRunner: async (input) => {
          const res = await fetch(sim.evaluateUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(input),
          });
          const data = (await res.json()) as {
            checkName: string;
            status: 'pass' | 'warn' | 'fail';
            summary: string;
            detailsUrl?: string;
            reason?: string;
          };
          return [{ adapterKey: 'scorecard', ...data }];
        },
      });

      const repairResult = await pipeline.runExecutionWithRepairLoop({
        orgId: newId('org'),
        workId: newId('wrk'),
        repo: 'xinghe/billing-api',
        integrationId: newId('int'),
        actorId: newId('usr'),
        requestId: newId('req'),
        executorChain: [{ executor: 'claude-code', maxAttempts: 2 }],
        runCodingAttempt: ({ attemptNumber, repairFeedback }) => {
          if (attemptNumber === 2) {
            expect(repairFeedback).toContain('developer-portal-scorecard');
            expect(repairFeedback).toContain(sim.baseUrl);
            // Developer/agent fixes the missing runbook link -> external check flips to pass
            sim.setVerdict({
              status: 'pass',
              checkName: 'developer-portal-scorecard',
              summary: 'Scorecard gate passed (95/100)',
            });
          }
          return Promise.resolve({
            changedFiles: ['src/service.ts', 'docs/runbook.md'],
            diff: '+ runbook',
            ciPassed: true,
            pullNumber: 99,
          });
        },
      });

      expect(repairResult.totalAttempts).toBe(2);
      expect(repairResult.attempts[0]?.checkOutcome.passed).toBe(false);
      expect(repairResult.attempts[0]?.checkOutcome.stage).toBe('external_checks');
      expect(repairResult.attempts[0]?.checkOutcome.externalChecks?.ok).toBe(false);
      expect(repairResult.attempts[0]?.checkOutcome.externalChecks?.results[0]?.detailsUrl).toContain(sim.baseUrl);
      expect(repairResult.attempts[0]?.checkOutcome.humanApprovalState.readyForHumanReview).toBe(false);

      expect(repairResult.status).toBe('awaiting_human_review');
      expect(repairResult.finalCheckOutcome.passed).toBe(true);
      expect(repairResult.finalCheckOutcome.stage).toBe('completed');
      expect(repairResult.finalCheckOutcome.externalChecks?.ok).toBe(true);
      expect(repairResult.finalCheckOutcome.externalChecks?.results[0]?.status).toBe('pass');
      expect(writebackBodies.some((b) => b.includes('## External Checks') && b.includes(sim.baseUrl))).toBe(true);
    } finally {
      await sim.close();
    }
  });

  it('TC-EXT-001 filters media_attachment DataRefs out of planning context and rejects them in confirmedSpecRefs', async () => {
    const orgId = newId('org');
    const workId = newId('wrk');
    const authId = newId('auth');
    const userId = newId('usr');
    const objects = new Map<string, OrchestrationDataObject>();
    const repo = {
      insertDataObject(input: {
        orgId: string;
        workId: string | null;
        dataRef: string;
        storageKey: string;
        sourceLabel: string;
        trust: 'untrusted' | 'confirmed';
        isExcluded: boolean;
        readScope: readonly string[];
        sizeBytes: number;
        createdBy: string;
      }): Promise<OrchestrationDataObject> {
        const record: OrchestrationDataObject = {
          id: newId('dob'),
          ...input,
          createdAt: new Date().toISOString(),
        };
        objects.set(`${input.orgId}:${input.dataRef}`, record);
        return Promise.resolve(record);
      },
      findDataObjectByRef(oId: string, dataRef: string) {
        return Promise.resolve(objects.get(`${oId}:${dataRef}`));
      },
    } as unknown as OrchestrationRepository;

    const dataFlowEngine = createDataFlowEngine({
      repository: repo,
      fileStorage: createMemoryFileStorage(),
      audit: createMemoryAudit(),
    });

    const confirmedSpec = await dataFlowEngine.confirmObject({
      orgId,
      workId,
      logicalId: 'req-1',
      kind: 'spec_requirements',
      content: 'Requirement R-1: fix checkout button',
      confirmedBy: userId,
    });

    const imageRef = formatDataRef({
      plugin: 'connect',
      kind: 'media_attachment',
      id: 'att_img_1',
      version: 'a'.repeat(64),
    });
    const videoRef = formatDataRef({
      plugin: 'connect',
      kind: 'media_attachment',
      id: 'att_vid_1',
      version: 'b'.repeat(64),
    });

    expect(isMediaAttachmentDataRef(imageRef)).toBe(true);
    expect(isMediaAttachmentDataRef(videoRef)).toBe(true);
    expect(isMediaAttachmentDataRef(confirmedSpec.dataRef)).toBe(false);

    const filtered = filterPlanningContextRefs([
      { dataRef: confirmedSpec.dataRef, kind: 'spec_requirements' },
      { dataRef: imageRef, kind: 'media_attachment' },
      { dataRef: videoRef },
    ]);
    expect(filtered.allowedRefs).toHaveLength(1);
    expect(filtered.excludedMediaRefs).toHaveLength(2);

    const controller = createTwoPhaseController({
      repository: repo,
      dataFlowEngine,
      authz: {} as AuthzService,
      authorizationService: {
        getRecord: () =>
          Promise.resolve({
            id: authId,
            orgId,
            policyVersion: 'v1',
            scopeType: 'project',
            scopeRefId: 'prj_1',
            requestStrength: 'explicit',
            matchedRule: 'builtin.work.create',
            principalId: userId,
            source: 'workbench',
            grantedPermissions: ['work.create'],
            receiveScope: ['prj_1'],
            revokedAt: null,
            revokedBy: null,
            revokeReason: null,
            createdAt: new Date().toISOString(),
            createdBy: userId,
          }),
      } as unknown as AuthorizationService,
      planner: { plan: () => Promise.reject(new Error('not invoked')) },
      audit: createMemoryAudit(),
    });

    const mockWork: WorkRecord = {
      workKey: 'WRK-1001',
      workSeq: 1001,
      id: workId,
      orgId,
      projectId: 'prj_1',
      sourceEventKey: 'evt_1',
      title: 'Fix checkout button',
      workType: 'bug',
      source: 'external_ticket',
      callMode: 'team_api',
      teamId: 'tm_1',
      repo: 'xinghe/web',
      processTemplateId: null,
      scheduleRuleId: null,
      dispatchPriority: 0,
      status: 'front_running',
      phase: 'front',
      triggerMemberId: userId,
      authorizationRecordId: authId,
      currentCfvId: null,
      replanCount: 0,
      maxReplans: 3,
      pendingHumanItems: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: userId,
      version: 1,
    };

    // Valid confirmed spec + associated media attachments -> media attachments stripped, never enter planner context
    const ctx = await controller.buildTrustedPlannerContext({
      orgId,
      work: mockWork,
      workflowVersion: 'wf-1',
      envTemplateVersion: 'env-1',
      confirmedSpecRefs: [{ layer: 'requirements', dataRef: confirmedSpec.dataRef }],
      associatedDataRefs: [
        { kind: 'media_attachment', dataRef: imageRef },
        { kind: 'media_attachment', dataRef: videoRef },
      ],
    });
    expect(ctx.confirmedSpecs).toHaveLength(1);
    expect(JSON.stringify(ctx)).not.toContain('media_attachment');

    // Attempting to inject a media_attachment ref directly into confirmedSpecRefs is physically rejected
    await expect(
      controller.buildTrustedPlannerContext({
        orgId,
        work: mockWork,
        workflowVersion: 'wf-1',
        envTemplateVersion: 'env-1',
        confirmedSpecRefs: [{ layer: 'requirements', dataRef: imageRef }],
      }),
    ).rejects.toThrowError(FasrunError);
  });
});
