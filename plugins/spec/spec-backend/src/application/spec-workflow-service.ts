// Spec layer drafting (replaceable SpecDrafter), validateSpecs self-check, idempotent PR opening, and verified PR-review approval sync (SF-5 T014, D-14, R-spec-005, R-spec-006).
import type { AuditService, FileStorageService } from '@fasrun/backend-plugin-api';
import { canonicalJson, ErrorCodes, FasrunError, sha256Hex } from '@fasrun/contracts-core';
import type { ConnectWritebackService } from '@fasrun/plugin-connect-node';
import type { AuthzService } from '@fasrun/plugin-identity-node';
import type { StepCatalogExtensionPoint } from '@fasrun/plugin-orchestration-node';
import {
  SpecDrafterOutputSchema,
  validateSpecs,
  type ChangeProposalRecord,
  type SpecDrafterOutput,
  type SpecLayerKind,
  type SpecLayerRecord,
  type SpecValidationResult,
} from '@fasrun/plugin-spec-common';
import type { SpecDrafter } from '@fasrun/plugin-spec-node';
import type { SpecRepository } from '../infrastructure/spec-repository.js';
import { createCheckExecutionScopeStepEntry } from './execution-scope-check.js';
import type { FasfileBaselineService } from './fasfile-service.js';
import { createSpecArchiveStepEntry } from './spec-archive-step.js';

const APPROVAL_PERMISSION_BY_LAYER: Readonly<Record<SpecLayerKind, string>> = {
  requirements: 'spec.approve_requirements',
  design: 'spec.approve_design',
  tasks: 'spec.approve_tasks',
};

const DEFAULT_SPEC_CONFIG_YAML = 'version: 1\nallowedPaths:\n  - packages/\n  - plugins/\n  - apps/\n';

export interface DraftSpecLayerInput {
  readonly orgId: string;
  readonly workId: string;
  readonly layer: SpecLayerKind;
  readonly changeDir: string;
  readonly contextRefs: readonly string[];
  readonly clarifications?: readonly string[];
  readonly requiredApprovers?: readonly string[];
  readonly actorId: string;
  readonly requestId: string;
}

export interface DraftSpecLayerResult {
  readonly output: SpecDrafterOutput;
  readonly strippedFields: readonly string[];
  readonly specLayer?: SpecLayerRecord;
  readonly changeProposal?: ChangeProposalRecord;
}

export interface ValidateSpecDraftInput {
  readonly changeDir: string;
  readonly files: Readonly<Record<string, string>>;
  readonly currentSpecs?: Readonly<Record<string, string>>;
  readonly configYaml?: string;
}

export interface OpenSpecPrInput {
  readonly orgId: string;
  readonly integrationId: string;
  readonly repo: string;
  readonly baseBranch?: string;
  readonly headBranch: string;
  readonly workId: string;
  readonly specLayerId: string;
  readonly changeDir: string;
  readonly files: Readonly<Record<string, string>>;
  readonly currentSpecs?: Readonly<Record<string, string>>;
  readonly configYaml?: string;
  readonly title: string;
  readonly body: string;
  readonly reviewers?: readonly string[];
  readonly requiredApprovers?: readonly string[];
  /** Optional changed file paths & domain tags used to match Fasfile `pre_confirm_domains` rules (R-spec-007.S1). */
  readonly changedPaths?: readonly string[];
  readonly domainTags?: readonly string[];
  readonly actorId: string;
  readonly requestId: string;
  readonly replayMode?: boolean;
}

export interface OpenSpecPrResult {
  readonly specLayer: SpecLayerRecord;
  readonly prNumber: number;
  readonly prUrl: string;
  readonly idempotencyKey: string;
  readonly validation: SpecValidationResult;
}

export interface SyncSpecPrReviewInput {
  readonly orgId: string;
  readonly projectId: string;
  readonly prNumber: number;
  readonly reviewerMemberId: string;
  readonly reviewerLogin: string;
  readonly reviewState: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED';
  /** Must be `true` — proves the event originated from a verified external PR review webhook/reconciliation. */
  readonly verifiedExternalPrEvent: boolean;
  readonly triggerMemberId?: string;
  readonly requestId: string;
}

export interface SyncSpecPrReviewResult {
  readonly specLayer: SpecLayerRecord;
  readonly approvedNow: boolean;
  readonly remainingApprovers: readonly string[];
}

export interface SpecWorkflowService {
  draftSpecLayer(input: DraftSpecLayerInput): Promise<DraftSpecLayerResult>;
  validateSpecDraft(input: ValidateSpecDraftInput): SpecValidationResult;
  openSpecPr(input: OpenSpecPrInput): Promise<OpenSpecPrResult>;
  syncSpecPrReviewEvent(input: SyncSpecPrReviewInput): Promise<SyncSpecPrReviewResult>;
  rejectDirectStatusMutation(input: {
    readonly orgId: string;
    readonly specLayerId: string;
    readonly attemptedStatus: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<never>;
}

/**
 * Wraps drafted spec files into the standard `fasrun/` in-memory map layout expected by
 * `@fasrun/plugin-spec-common`'s `validateSpecs(...)` and runs full validation (R-spec-006).
 */
export function buildValidationFileMap(input: ValidateSpecDraftInput): Record<string, string> {
  const fileMap: Record<string, string> = {
    'config.yaml': input.configYaml ?? DEFAULT_SPEC_CONFIG_YAML,
  };
  if (input.currentSpecs) {
    for (const [path, content] of Object.entries(input.currentSpecs)) {
      fileMap[path] = content;
    }
  }
  const normalizedChangeDir = input.changeDir
    .replaceAll('\\', '/')
    .replace(/^\/+/, '')
    .replace(/^fasrun\//, '')
    .replace(/^changes\//, '')
    .replace(/\/+$/, '');

  for (const [relPath, content] of Object.entries(input.files)) {
    const cleanRel = relPath.replaceAll('\\', '/').replace(/^\.\//, '');
    if (cleanRel.startsWith('changes/') || cleanRel === 'config.yaml' || cleanRel.startsWith('specs/')) {
      fileMap[cleanRel] = content;
    } else {
      fileMap[`changes/${normalizedChangeDir}/${cleanRel}`] = content;
    }
  }
  return fileMap;
}

export function createSpecWorkflowService(options: {
  readonly repository: SpecRepository;
  readonly fileStorage: FileStorageService;
  readonly audit: AuditService;
  readonly drafter: () => SpecDrafter | undefined;
  readonly writeback?: ConnectWritebackService;
  readonly authz?: AuthzService;
  readonly fasfileService?: FasfileBaselineService;
  readonly onSpecLayerApproved?: (event: {
    readonly orgId: string;
    readonly workId: string;
    readonly specLayer: SpecLayerRecord;
    readonly reviewerMemberId: string;
  }) => Promise<void> | void;
}): SpecWorkflowService {
  function validateSpecDraft(input: ValidateSpecDraftInput): SpecValidationResult {
    return validateSpecs(buildValidationFileMap(input));
  }

  async function storeImmutableBundle(
    orgId: string,
    kind: string,
    logicalId: string,
    payload: Readonly<Record<string, unknown>>,
  ): Promise<string> {
    const bytes = new TextEncoder().encode(canonicalJson(payload));
    const digest = sha256Hex(bytes);
    const storageKey = `spec/${orgId}/${kind}/${logicalId}/${digest}.json`;
    await options.fileStorage.put(storageKey, bytes);
    return `ref://spec/${kind}/${logicalId}@${digest.slice(0, 16)}`;
  }

  return {
    validateSpecDraft,

    async draftSpecLayer(input) {
      const drafter = options.drafter();
      if (!drafter) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'No SpecDrafter implementation is registered', {
          problemCode: 'spec.drafter_not_configured',
        });
      }

      const rawOutput = await drafter.draft({
        workId: input.workId,
        layer: input.layer,
        contextRefs: [...input.contextRefs],
        ...(input.clarifications ? { clarifications: [...input.clarifications] } : {}),
      });

      const allowedKeys = new Set(['status', 'question', 'reason', 'files']);
      const strippedFields = Object.keys(rawOutput).filter((k) => !allowedKeys.has(k));

      const parsed = SpecDrafterOutputSchema.safeParse(rawOutput);
      if (!parsed.success) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `SpecDrafter output violated contract: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
          { problemCode: 'spec.drafter_output_invalid' },
        );
      }

      if (strippedFields.length > 0) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'spec.drafter_undeclared_fields_stripped',
          {
            workId: input.workId,
            layer: input.layer,
            strippedFields,
          },
        );
      }

      const sanitized = parsed.data;
      if (!sanitized.files || Object.keys(sanitized.files).length === 0) {
        return { output: sanitized, strippedFields };
      }

      // Store layer content and delta bundle as immutable content-addressed dataRefs (R-spec-005).
      const contentDataRef = await storeImmutableBundle(orgIdOrThrow(input.orgId), input.layer, input.workId, {
        layer: input.layer,
        files: sanitized.files,
      });
      const deltaDataRef = await storeImmutableBundle(input.orgId, 'change_delta', input.workId, {
        changeDir: input.changeDir,
        layer: input.layer,
        files: sanitized.files,
      });

      const createdLayer = await options.repository.insertSpecLayer({
        orgId: input.orgId,
        workId: input.workId,
        layer: input.layer,
        contentDataRef,
        ...(input.requiredApprovers ? { requiredApprovers: input.requiredApprovers } : {}),
        createdBy: input.actorId,
      });

      const proposal = await options.repository.upsertChangeProposal({
        orgId: input.orgId,
        workId: input.workId,
        changeDir: input.changeDir,
        deltaDataRef,
        status: 'draft',
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'spec.layer_drafted',
        {
          workId: input.workId,
          specLayerId: createdLayer.id,
          changeProposalId: proposal.id,
          layer: input.layer,
          contentDataRef,
          deltaDataRef,
        },
      );

      return {
        output: sanitized,
        strippedFields,
        specLayer: createdLayer,
        changeProposal: proposal,
      };
    },

    async openSpecPr(input) {
      const existingLayer = await options.repository.findSpecLayerById(input.orgId, input.specLayerId);
      if (!existingLayer) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Spec layer "${input.specLayerId}" not found`);
      }

      // Mandatory self-check via @fasrun/plugin-spec-common validateSpecs (blocks PR if open questions remain, TC-SPEC-017).
      const validation = validateSpecDraft({
        changeDir: input.changeDir,
        files: input.files,
        ...(input.currentSpecs ? { currentSpecs: input.currentSpecs } : {}),
        ...(input.configYaml ? { configYaml: input.configYaml } : {}),
      });

      if (!validation.ok) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'spec.open_pr_blocked_validation_failed',
          {
            workId: input.workId,
            specLayerId: input.specLayerId,
            errorCount: validation.errors.length,
            errors: validation.errors.map((e) => `${e.code}: ${e.message}`),
          },
        );
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Spec validation failed before opening PR: ${validation.errors.map((e) => `[${e.code}] ${e.message}`).join('; ')}`,
          {
            problemCode: 'spec.validation_failed',
            errors: validation.errors,
          },
        );
      }

      const idempotencyKey = `${input.workId}:front:spec_open_pr:${existingLayer.layer}:v${String(existingLayer.layerVersion)}`;

      if (input.replayMode) {
        return {
          specLayer: existingLayer,
          prNumber: existingLayer.prNumber ?? 0,
          prUrl: existingLayer.prUrl ?? '',
          idempotencyKey,
          validation,
        };
      }

      if (!options.writeback) {
        throw new FasrunError(ErrorCodes.SERVICE_NOT_IMPLEMENTED, 'ConnectWritebackService is not configured');
      }

      // Match work's pinned baseline Fasfile `pre_confirm_domains` and auto-add domain confirmers to PR reviewers & required approvers (R-spec-007.S1).
      const combinedSpecText = Object.values(input.files).join('\n');
      const domainRouting = options.fasfileService
        ? await options.fasfileService.resolvePreConfirmRouting(input.orgId, input.workId, {
            ...(input.changedPaths ? { changedPaths: input.changedPaths } : {}),
            ...(input.domainTags ? { tags: input.domainTags } : {}),
            specText: combinedSpecText,
          })
        : { matchedDomains: [], requiredReviewers: [], requiredRoles: [] };

      const reviewers = [...new Set([...(input.reviewers ?? []), ...domainRouting.requiredReviewers])];

      const prReceipt = await options.writeback.executeWriteback({
        orgId: input.orgId,
        integrationId: input.integrationId,
        idempotencyKey,
        actorId: input.actorId,
        payload: {
          actionKind: 'pull_request_create',
          repo: input.repo,
          title: input.title,
          body: input.body,
          headBranch: input.headBranch,
          baseBranch: input.baseBranch ?? 'main',
          ...(reviewers.length > 0 ? { requestedReviewers: reviewers } : {}),
        },
      });

      const prNumber = prReceipt.externalNumber ?? Number(prReceipt.externalObjectId);
      const summaryUrl = prReceipt.responseSummary['url'];
      const prUrl =
        typeof summaryUrl === 'string' && summaryUrl.length > 0
          ? summaryUrl
          : `https://github.com/${input.repo}/pull/${String(prNumber)}`;

      if (reviewers.length > 0 && Number.isFinite(prNumber) && prNumber > 0) {
        await options.writeback.executeWriteback({
          orgId: input.orgId,
          integrationId: input.integrationId,
          idempotencyKey: `${idempotencyKey}:reviewers`,
          actorId: input.actorId,
          payload: {
            actionKind: 'pull_request_reviewers',
            repo: input.repo,
            pullNumber: prNumber,
            reviewers,
          },
        });
      }

      const mergedRequiredApprovers = [
        ...new Set([
          ...existingLayer.requiredApprovers,
          ...(input.requiredApprovers ?? []),
          ...domainRouting.requiredReviewers,
        ]),
      ];

      const updatedLayer =
        (await options.repository.updateSpecLayerReviewState({
          orgId: input.orgId,
          specLayerId: existingLayer.id,
          status: 'in_review',
          prNumber,
          prUrl,
          requiredApprovers: mergedRequiredApprovers,
        })) ?? existingLayer;

      await options.repository.upsertChangeProposal({
        orgId: input.orgId,
        workId: input.workId,
        changeDir: input.changeDir,
        deltaDataRef: existingLayer.contentDataRef,
        status: 'in_review',
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'spec.pr_opened',
        {
          workId: input.workId,
          specLayerId: updatedLayer.id,
          prNumber,
          prUrl,
          reviewers,
          requiredApprovers: mergedRequiredApprovers,
          idempotencyKey,
        },
      );

      return {
        specLayer: updatedLayer,
        prNumber,
        prUrl,
        idempotencyKey,
        validation,
      };
    },

    async syncSpecPrReviewEvent(input) {
      if (!input.verifiedExternalPrEvent) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Spec layer status can ONLY be updated by verified external PR review events (R-spec-006)',
          { problemCode: 'spec.unverified_approval_rejected' },
        );
      }

      const layerRecord = await options.repository.findSpecLayerByPrNumber(input.orgId, input.prNumber);
      if (!layerRecord) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `No spec layer associated with PR #${String(input.prNumber)}`);
      }

      if (input.reviewState === 'CHANGES_REQUESTED') {
        const updated =
          (await options.repository.updateSpecLayerReviewState({
            orgId: input.orgId,
            specLayerId: layerRecord.id,
            status: 'changes_requested',
          })) ?? layerRecord;
        await options.audit.record(
          { orgId: input.orgId, actorId: input.reviewerMemberId, requestId: input.requestId },
          'spec.pr_changes_requested',
          { workId: layerRecord.workId, specLayerId: layerRecord.id, prNumber: input.prNumber },
        );
        return {
          specLayer: updated,
          approvedNow: false,
          remainingApprovers: updated.requiredApprovers.filter((a) => !updated.approvedBy.includes(a)),
        };
      }

      if (input.reviewState !== 'APPROVED') {
        return {
          specLayer: layerRecord,
          approvedNow: false,
          remainingApprovers: layerRecord.requiredApprovers.filter((a) => !layerRecord.approvedBy.includes(a)),
        };
      }

      // Enforce RBAC + separation of duties for spec approval!
      if (options.authz) {
        const permission = APPROVAL_PERMISSION_BY_LAYER[layerRecord.layer];
        const decision = await options.authz.check({
          orgId: input.orgId,
          principalId: input.reviewerMemberId,
          permission,
          scope: { orgId: input.orgId, projectId: input.projectId },
          resource: {
            ...(input.triggerMemberId ? { triggerMemberId: input.triggerMemberId } : {}),
            authorMemberId: layerRecord.createdBy,
          },
          requestId: input.requestId,
        });
        if (!decision.allowed) {
          await options.audit.record(
            { orgId: input.orgId, actorId: input.reviewerMemberId, requestId: input.requestId },
            'spec.pr_approval_denied',
            {
              workId: layerRecord.workId,
              specLayerId: layerRecord.id,
              prNumber: input.prNumber,
              permission,
              reason: decision.reason ?? 'Forbidden',
            },
          );
          throw new FasrunError(ErrorCodes.FORBIDDEN, decision.reason ?? `Reviewer lacks "${permission}" permission`, {
            problemCode: 'spec.approval_forbidden',
            permission,
          });
        }
      }

      const nextApprovedBy = [...new Set([...layerRecord.approvedBy, input.reviewerMemberId, input.reviewerLogin])];
      const remainingApprovers = layerRecord.requiredApprovers.filter(
        (reqApprover) => !nextApprovedBy.includes(reqApprover),
      );
      const allRequiredMet = remainingApprovers.length === 0;

      const updated =
        (await options.repository.updateSpecLayerReviewState({
          orgId: input.orgId,
          specLayerId: layerRecord.id,
          approvedBy: nextApprovedBy,
          ...(allRequiredMet ? { status: 'approved', approvedAt: new Date() } : { status: 'in_review' }),
        })) ?? layerRecord;

      if (allRequiredMet) {
        const proposals = await options.repository.listChangeProposalsByWork(input.orgId, layerRecord.workId);
        for (const p of proposals) {
          await options.repository.upsertChangeProposal({
            orgId: input.orgId,
            workId: p.workId,
            changeDir: p.changeDir,
            deltaDataRef: p.deltaDataRef,
            status: 'approved',
            createdBy: input.reviewerMemberId,
          });
        }
      }

      await options.audit.record(
        { orgId: input.orgId, actorId: input.reviewerMemberId, requestId: input.requestId },
        allRequiredMet ? 'spec.layer_approved_via_pr' : 'spec.layer_partial_approval_recorded',
        {
          workId: layerRecord.workId,
          specLayerId: updated.id,
          prNumber: input.prNumber,
          approvedBy: updated.approvedBy,
          remainingApprovers,
        },
      );

      if (allRequiredMet && options.onSpecLayerApproved) {
        await options.onSpecLayerApproved({
          orgId: input.orgId,
          workId: layerRecord.workId,
          specLayer: updated,
          reviewerMemberId: input.reviewerMemberId,
        });
      }

      return {
        specLayer: updated,
        approvedNow: allRequiredMet,
        remainingApprovers,
      };
    },

    async rejectDirectStatusMutation(input) {
      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'spec.direct_status_mutation_rejected',
        {
          specLayerId: input.specLayerId,
          attemptedStatus: input.attemptedStatus,
        },
      );
      throw new FasrunError(
        ErrorCodes.FORBIDDEN,
        'Direct mutation of spec_layer approval status is forbidden; spec approval must come from a verified PR review (R-spec-006)',
        { problemCode: 'spec.direct_approval_forbidden' },
      );
    },
  };
}

function orgIdOrThrow(orgId: string): string {
  if (!orgId) throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'orgId is required');
  return orgId;
}

function strInput(inputs: Readonly<Record<string, unknown>>, key: string, fallback = ''): string {
  const val = inputs[key];
  return typeof val === 'string' ? val : fallback;
}

/**
 * Registers `spec.validate@1.0.0`, `spec.open_pr@1.0.0`, and `spec.check_execution_scope@1.0.0`
 * deterministic system steps into orchestration's `stepCatalogExtensionPoint` (D-14, D-9, R-spec-006, R-spec-008).
 */
export function registerSpecCatalogSteps(
  stepCatalog: StepCatalogExtensionPoint,
  getSpecWorkflowService?: () => SpecWorkflowService | undefined,
  getFasfileService?: () => FasfileBaselineService | undefined,
): void {
  if (!stepCatalog.getStep('spec.validate', '1.0.0')) {
    stepCatalog.registerStep({
      key: 'spec.validate',
      version: '1.0.0',
      kind: 'system',
      description:
        'Validates drafted spec files via @fasrun/plugin-spec-common validateSpecs (blocks non-empty open questions).',
      supportsDryRun: true,
      deterministic: true,
      requiredPermissions: ['spec.write'],
      execute(ctx) {
        const changeDir = typeof ctx.inputs['changeDir'] === 'string' ? ctx.inputs['changeDir'] : ctx.workId;
        const files = (ctx.inputs['files'] ?? {}) as Record<string, string>;
        const currentSpecs = ctx.inputs['currentSpecs'] as Record<string, string> | undefined;
        const configYaml = typeof ctx.inputs['configYaml'] === 'string' ? ctx.inputs['configYaml'] : undefined;

        const result = validateSpecs(
          buildValidationFileMap({
            changeDir,
            files,
            ...(currentSpecs ? { currentSpecs } : {}),
            ...(configYaml ? { configYaml } : {}),
          }),
        );
        if (!result.ok) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            `spec.validate failed: ${result.errors.map((e) => `[${e.code}] ${e.message}`).join('; ')}`,
            { problemCode: 'spec.validation_failed', errors: result.errors },
          );
        }
        return Promise.resolve({
          outputs: {
            ok: true,
            checkedFiles: result.checkedFiles,
          },
          metadata: { errorCount: 0 },
        });
      },
    });
  }

  if (!stepCatalog.getStep('spec.open_pr', '1.0.0')) {
    stepCatalog.registerStep({
      key: 'spec.open_pr',
      version: '1.0.0',
      kind: 'system',
      description:
        'Validates drafted spec and opens an idempotent spec PR via connect, moving spec_layer to in_review.',
      deterministic: true,
      requiredPermissions: ['spec.write', 'pr.open'],
      async execute(ctx) {
        const svc = getSpecWorkflowService?.();
        if (!svc) {
          throw new FasrunError(
            ErrorCodes.SERVICE_NOT_IMPLEMENTED,
            'SpecWorkflowService is not wired for spec.open_pr',
          );
        }
        const opened = await svc.openSpecPr({
          orgId: ctx.orgId,
          integrationId: strInput(ctx.inputs, 'integrationId'),
          repo: strInput(ctx.inputs, 'repo'),
          baseBranch: strInput(ctx.inputs, 'baseBranch', 'main'),
          headBranch: strInput(ctx.inputs, 'headBranch', `spec/${ctx.workId}`),
          workId: ctx.workId,
          specLayerId: strInput(ctx.inputs, 'specLayerId'),
          changeDir: strInput(ctx.inputs, 'changeDir', ctx.workId),
          files: (ctx.inputs['files'] ?? {}) as Record<string, string>,
          ...(ctx.inputs['currentSpecs'] ? { currentSpecs: ctx.inputs['currentSpecs'] as Record<string, string> } : {}),
          ...(typeof ctx.inputs['configYaml'] === 'string' ? { configYaml: ctx.inputs['configYaml'] } : {}),
          title: strInput(ctx.inputs, 'title', `Spec PR for ${ctx.workId}`),
          body: strInput(ctx.inputs, 'body', 'Drafted spec layer ready for review.'),
          ...(Array.isArray(ctx.inputs['reviewers']) ? { reviewers: ctx.inputs['reviewers'] as string[] } : {}),
          ...(Array.isArray(ctx.inputs['requiredApprovers'])
            ? { requiredApprovers: ctx.inputs['requiredApprovers'] as string[] }
            : {}),
          actorId: ctx.actorId,
          requestId: ctx.requestId,
          ...(ctx.replayMode !== undefined ? { replayMode: ctx.replayMode } : {}),
        });
        return {
          outputs: {
            specLayerId: opened.specLayer.id,
            status: opened.specLayer.status,
            idempotencyKey: opened.idempotencyKey,
          },
          metadata: {
            prNumber: opened.prNumber,
            prUrl: opened.prUrl,
            replayMode: Boolean(ctx.replayMode),
          },
        };
      },
    });
  }

  if (!stepCatalog.getStep('spec.check_execution_scope', '1.0.0')) {
    stepCatalog.registerStep(createCheckExecutionScopeStepEntry(getFasfileService));
  }

  if (!stepCatalog.getStep('spec.archive', '1.0.0')) {
    stepCatalog.registerStep(createSpecArchiveStepEntry());
  }
}
