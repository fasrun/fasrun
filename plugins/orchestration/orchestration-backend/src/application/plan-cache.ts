// Plan cache service keyed by (workflowVersion, specStructureHash, envTemplateVersion, policyVersion) (SF-5 T013, D-13, R-orchestration-007, TC-CF-008).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { canonicalJson, ErrorCodes, FasrunError, sha256Hex } from '@fasrun/contracts-core';
import {
  computeStructureSignature,
  type ControlFlowVersion,
  type PlanDocument,
  type TrustedPlannerContext,
} from '@fasrun/plugin-orchestration-common';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import type { PlannerAdapter } from './two-phase-controller.js';
import { validatePlan, type PlanValidationContext } from './validator/validate-plan.js';

export interface SpecTaskStructureNode {
  readonly id: string;
  readonly kind?: string;
  readonly dependsOn?: readonly string[];
  readonly requiredRoles?: readonly string[];
  readonly capability?: string;
}

/**
 * Computes a deterministic SHA-256 hash of a spec's task graph structure.
 * Invariant to cosmetic task IDs or declaration order, while strictly changing whenever
 * task count, dependency topology, capabilities, or gate roles change (TC-CF-008).
 */
export function computeSpecStructureHash(tasks: readonly SpecTaskStructureNode[]): string {
  let labels = new Map<string, string>();
  for (const task of tasks) {
    const base = {
      kind: task.kind ?? 'task',
      capability: task.capability ?? '',
      requiredRoles: [...(task.requiredRoles ?? [])].sort(),
    };
    labels.set(task.id, sha256Hex(new TextEncoder().encode(canonicalJson(base))));
  }

  const rounds = Math.min(tasks.length + 1, 12);
  for (let round = 0; round < rounds; round++) {
    const next = new Map<string, string>();
    for (const task of tasks) {
      const depHashes = (task.dependsOn ?? []).map((depId) => labels.get(depId) ?? 'MISSING').sort();
      next.set(
        task.id,
        sha256Hex(new TextEncoder().encode(canonicalJson({ self: labels.get(task.id), deps: depHashes }))),
      );
    }
    labels = next;
  }

  return sha256Hex(
    new TextEncoder().encode(
      canonicalJson({
        taskCount: tasks.length,
        fingerprints: [...labels.values()].sort(),
      }),
    ),
  );
}

export interface PlanWithCacheInput {
  readonly orgId: string;
  readonly workId: string;
  readonly workflowVersion: string;
  readonly specTasks: readonly SpecTaskStructureNode[];
  readonly envTemplateVersion: string;
  readonly policyVersion: string;
  readonly trustedContext: TrustedPlannerContext;
  readonly validationContext: PlanValidationContext;
  readonly parameterBinding?: Readonly<Record<string, unknown>>;
  readonly actorId: string;
  readonly requestId: string;
}

export interface PlanWithCacheResult {
  readonly cacheHit: boolean;
  readonly cacheEntryId: string;
  readonly specStructureHash: string;
  readonly structureSignature: string;
  readonly cfv: ControlFlowVersion;
}

export interface PlanCacheService {
  planWithCache(input: PlanWithCacheInput): Promise<PlanWithCacheResult>;
}

function bindPlanParameters(
  template: PlanDocument,
  workId: string,
  parameterBinding?: Readonly<Record<string, unknown>>,
): PlanDocument {
  return {
    ...template,
    metadata: {
      ...(template.metadata ?? {}),
      boundWorkId: workId,
      ...(parameterBinding ? { boundParameters: parameterBinding } : {}),
    },
  };
}

export function createPlanCacheService(options: {
  readonly repository: OrchestrationRepository;
  readonly planner: PlannerAdapter;
  readonly audit?: AuditService;
}): PlanCacheService {
  return {
    async planWithCache(input) {
      const specStructureHash = computeSpecStructureHash(input.specTasks);
      const cached = await options.repository.findPlanCache({
        orgId: input.orgId,
        workflowVersion: input.workflowVersion,
        specStructureHash,
        envTemplateVersion: input.envTemplateVersion,
        policyVersion: input.policyVersion,
      });

      if (cached) {
        const boundPlan = bindPlanParameters(cached.planTemplate, input.workId, input.parameterBinding);
        const validation = validatePlan(boundPlan, input.validationContext);
        if (validation.valid) {
          await options.repository.recordPlanCacheHit(input.orgId, cached.id);
          const signature = computeStructureSignature(boundPlan);
          const cfv = await options.repository.appendControlFlowVersion({
            orgId: input.orgId,
            workId: input.workId,
            phase: boundPlan.phase,
            source: 'cache',
            planDocument: boundPlan,
            validationOk: true,
            validationIssues: [],
            structureSignature: signature,
            changeReason: `Plan cache hit (${cached.id})`,
            createdBy: input.actorId,
          });
          await options.repository.updateWork({
            orgId: input.orgId,
            workId: input.workId,
            phase: boundPlan.phase,
            currentCfvId: cfv.id,
          });
          if (options.audit) {
            await options.audit.record(
              { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
              'orchestration.plan_cache_hit',
              {
                workId: input.workId,
                cacheEntryId: cached.id,
                cfvId: cfv.id,
                structureSignature: signature,
              },
            );
          }
          return {
            cacheHit: true,
            cacheEntryId: cached.id,
            specStructureHash,
            structureSignature: signature,
            cfv,
          };
        }
      }

      // Cache miss (or cached template no longer passes current validation context) -> invoke planner.
      const generated = await options.planner.plan(input.trustedContext);
      const boundPlan = bindPlanParameters(generated, input.workId, input.parameterBinding);
      const validation = validatePlan(boundPlan, input.validationContext);
      if (!validation.valid) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Planner produced an invalid plan: ${validation.issues.map((i) => i.message).join('; ')}`,
          { problemCode: 'orchestration.plan_validation_failed', issues: validation.issues },
        );
      }

      const structureSignature = computeStructureSignature(boundPlan);
      const cacheEntry = await options.repository.upsertPlanCache({
        orgId: input.orgId,
        workflowVersion: input.workflowVersion,
        specStructureHash,
        envTemplateVersion: input.envTemplateVersion,
        policyVersion: input.policyVersion,
        structureSignature,
        planTemplate: generated,
        createdBy: input.actorId,
      });

      const cfv = await options.repository.appendControlFlowVersion({
        orgId: input.orgId,
        workId: input.workId,
        phase: boundPlan.phase,
        source: 'planner',
        planDocument: boundPlan,
        validationOk: true,
        validationIssues: [],
        structureSignature,
        changeReason: 'Plan cache miss; generated by planner and stored in cache',
        createdBy: input.actorId,
      });
      await options.repository.updateWork({
        orgId: input.orgId,
        workId: input.workId,
        phase: boundPlan.phase,
        currentCfvId: cfv.id,
      });

      if (options.audit) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'orchestration.plan_cache_miss',
          {
            workId: input.workId,
            cacheEntryId: cacheEntry.id,
            cfvId: cfv.id,
            structureSignature,
          },
        );
      }

      return {
        cacheHit: false,
        cacheEntryId: cacheEntry.id,
        specStructureHash,
        structureSignature,
        cfv,
      };
    },
  };
}
