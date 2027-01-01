// Version-pinned DurableRuntimeStepExecutor ensuring draining step-version isolation (SF-5 T013, D-13, R-orchestration-007, TC-CF-020).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { DurableRuntimeStepExecutor } from '../infrastructure/runtime/durable-runtime.js';
import type { StepCatalogRegistry } from './catalog-registry.js';

/**
 * Resolves the latest registered semver version for `catalogKey` when authoring a NEW plan.
 * Existing in-flight plans keep their own pinned `catalogVersion` in `control_flow_version`
 * and drain on that version until completion (TC-CF-020).
 */
export function resolveLatestCatalogVersion(stepCatalog: StepCatalogRegistry, catalogKey: string): string {
  const entry = stepCatalog.getStep(catalogKey);
  if (!entry) {
    throw new FasrunError(ErrorCodes.NOT_FOUND, `No step registered in catalog for key "${catalogKey}"`);
  }
  return entry.version;
}

/**
 * Dispatches each step strictly to the EXACT `(step.catalogKey, step.catalogVersion)` recorded
 * on its `PlanStep`, guaranteeing in-flight works drain on old versions even after newer versions
 * are registered in the same process (TC-CF-020).
 */
export function createVersionedStepExecutor(
  stepCatalog: StepCatalogRegistry,
  options: { readonly actorId?: string } = {},
): DurableRuntimeStepExecutor {
  return {
    async executeStep(ctx) {
      const entry = stepCatalog.getStep(ctx.step.catalogKey, ctx.step.catalogVersion);
      if (!entry) {
        throw new FasrunError(
          ErrorCodes.NOT_FOUND,
          `Step implementation "${ctx.step.catalogKey}@${ctx.step.catalogVersion}" is not registered`,
          { catalogKey: ctx.step.catalogKey, catalogVersion: ctx.step.catalogVersion },
        );
      }

      const result = await entry.execute({
        orgId: ctx.orgId,
        workId: ctx.workId,
        stepId: ctx.step.id,
        inputs: ctx.resolvedInputs,
        inputLabels: ctx.inputLabels ?? {},
        replayMode: ctx.replayMode,
        actorId: options.actorId ?? 'system:orchestration',
        requestId: newId('req'),
      });

      return {
        outputs: result.outputs,
        metadata: {
          ...(result.metadata ?? {}),
          executedCatalogKey: entry.key,
          executedCatalogVersion: entry.version,
        },
      };
    },
  };
}
