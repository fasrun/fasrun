// Deterministic system-step conformance harness and full work replay engine (SF-5 T013, D-13, R-orchestration-007, TC-CF-018, TC-CF-019).
import { canonicalJson, ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { StepRunRecord } from '@fasrun/plugin-orchestration-common';
import type { StepCatalogEntry, StepExecutionContext } from '@fasrun/plugin-orchestration-node';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import type { StepCatalogRegistry } from './catalog-registry.js';
import { resolveStepInputs, resolveInputLabels } from './step-inputs.js';
import { computePlanTopologicalWaves } from './step-idempotency.js';

export interface SystemStepDeterminismCheckResult {
  readonly key: string;
  readonly version: string;
  readonly deterministic: boolean;
  readonly firstCanonicalOutput: string;
  readonly secondCanonicalOutput: string;
  readonly reason?: string;
}

/**
 * Conformance check asserting a system step produces byte-identical canonical JSON outputs
 * when invoked twice with identical inputs (timestamps/external IDs must live ONLY in `metadata`, TC-CF-019).
 */
export async function verifySystemStepDeterminism(
  entry: StepCatalogEntry,
  sampleInputs: Readonly<Record<string, unknown>>,
  options: {
    readonly orgId?: string;
    readonly workId?: string;
    readonly actorId?: string;
    readonly replayMode?: boolean;
    readonly inputLabels?: StepExecutionContext['inputLabels'];
  } = {},
): Promise<SystemStepDeterminismCheckResult> {
  const orgId = options.orgId ?? newId('org');
  const workId = options.workId ?? newId('wrk');
  const actorId = options.actorId ?? 'system:conformance';

  const makeCtx = (requestId: string): StepExecutionContext => ({
    orgId,
    workId,
    stepId: 'conformance_step',
    inputs: sampleInputs,
    inputLabels: options.inputLabels ?? {},
    replayMode: options.replayMode ?? true,
    actorId,
    requestId,
  });

  const run1 = await entry.execute(makeCtx(newId('req')));
  const run2 = await entry.execute(makeCtx(newId('req')));

  const firstCanonicalOutput = canonicalJson(run1.outputs);
  const secondCanonicalOutput = canonicalJson(run2.outputs);
  const firstBytes = new TextEncoder().encode(firstCanonicalOutput);
  const secondBytes = new TextEncoder().encode(secondCanonicalOutput);

  const byteIdentical =
    firstBytes.byteLength === secondBytes.byteLength && firstBytes.every((b, idx) => b === secondBytes[idx]);

  return {
    key: entry.key,
    version: entry.version,
    deterministic: byteIdentical,
    firstCanonicalOutput,
    secondCanonicalOutput,
    ...(byteIdentical
      ? {}
      : {
          reason: `System step "${entry.key}@${entry.version}" produced non-deterministic outputs across repeated runs (timestamps and external IDs must go in metadata only)`,
        }),
  };
}

/**
 * Verifies every registered deterministic `system` step in `catalog` against its sample inputs (TC-CF-019).
 */
export async function verifyCatalogSystemStepDeterminism(
  catalog: StepCatalogRegistry,
  sampleInputsByKey: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
): Promise<{
  readonly ok: boolean;
  readonly results: readonly SystemStepDeterminismCheckResult[];
}> {
  const systemSteps = catalog.listSteps().filter((s) => s.kind === 'system' && s.deterministic !== false);
  const results: SystemStepDeterminismCheckResult[] = [];

  for (const step of systemSteps) {
    const inputs = sampleInputsByKey[`${step.key}@${step.version}`] ?? sampleInputsByKey[step.key] ?? {};
    const res = await verifySystemStepDeterminism(step, inputs);
    results.push(res);
  }

  return {
    ok: results.every((r) => r.deterministic),
    results,
  };
}

export interface ReplayMismatch {
  readonly stepId: string;
  readonly expectedCanonicalOutput: string;
  readonly actualCanonicalOutput: string;
}

export interface WorkReplayResult {
  readonly workId: string;
  readonly cfvId: string;
  readonly matched: boolean;
  readonly replayedSystemStepIds: readonly string[];
  readonly reusedAgentStepIds: readonly string[];
  readonly reusedGateStepIds: readonly string[];
  readonly mismatches: readonly ReplayMismatch[];
  readonly outputsByStep: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

export interface ReplayEngine {
  replayWork(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly cfvId: string;
    readonly initialInputs?: Readonly<Record<string, unknown>>;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<WorkReplayResult>;
}

function getRecordedOutputs(run: StepRunRecord): Readonly<Record<string, unknown>> {
  const raw = run.metadata['outputs'];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Readonly<Record<string, unknown>>;
  }
  return { ...run.outputRefs };
}

/**
 * Full deterministic replay engine (TC-CF-018, R-orchestration-007.S2):
 * - Re-executes every `system` step with `replayMode: true` (zero external side effects)
 *   and verifies byte-identical output match against the recorded `step_run`.
 * - Reuses recorded outputs/refs for every `agent` step WITHOUT calling the agent.
 * - Reuses recorded gate decisions for `human_gate` steps.
 */
export function createReplayEngine(options: {
  readonly repository: OrchestrationRepository;
  readonly stepCatalog: StepCatalogRegistry;
}): ReplayEngine {
  return {
    async replayWork(input) {
      const cfv = await options.repository.findControlFlowVersionById(input.orgId, input.cfvId);
      if (!cfv) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Control flow version "${input.cfvId}" not found`);
      }

      const recordedRuns = await options.repository.listStepRunsByCfv(input.orgId, input.cfvId);
      const runByStepId = new Map(recordedRuns.map((r) => [r.stepId, r]));
      const refsByStep = Object.fromEntries(recordedRuns.map((r) => [r.stepId, r.outputRefs]));
      const { waves } = computePlanTopologicalWaves(cfv.planDocument);
      const initialInputs = input.initialInputs ?? {};

      const outputsByStep: Record<string, Readonly<Record<string, unknown>>> = {};
      const replayedSystemStepIds: string[] = [];
      const reusedAgentStepIds: string[] = [];
      const reusedGateStepIds: string[] = [];
      const mismatches: ReplayMismatch[] = [];

      for (const wave of waves) {
        for (const step of wave) {
          const recorded = runByStepId.get(step.id);
          if (!recorded) {
            throw new FasrunError(
              ErrorCodes.NOT_FOUND,
              `Recorded step_run missing for step "${step.id}" in CFV "${input.cfvId}"`,
            );
          }

          if (step.kind === 'agent') {
            // Agent steps NEVER re-execute during replay: reuse recorded output refs/outputs directly!
            outputsByStep[step.id] = getRecordedOutputs(recorded);
            reusedAgentStepIds.push(step.id);
            continue;
          }

          if (step.kind === 'human_gate') {
            const decision = recorded.metadata['decision'];
            outputsByStep[step.id] =
              decision && typeof decision === 'object' && !Array.isArray(decision)
                ? (decision as Readonly<Record<string, unknown>>)
                : {};
            reusedGateStepIds.push(step.id);
            continue;
          }

          // System step: look up the EXACT pinned (catalogKey, catalogVersion) and run with replayMode: true!
          const catalogEntry = options.stepCatalog.getStep(step.catalogKey, step.catalogVersion);
          if (!catalogEntry) {
            throw new FasrunError(
              ErrorCodes.NOT_FOUND,
              `Pinned step implementation "${step.catalogKey}@${step.catalogVersion}" not found in catalog`,
            );
          }

          const { resolvedInputs, inputRefs } = resolveStepInputs(step, initialInputs, outputsByStep, refsByStep);
          const replayed = await catalogEntry.execute({
            orgId: input.orgId,
            workId: input.workId,
            stepId: step.id,
            inputs: resolvedInputs,
            inputLabels: await resolveInputLabels(options.repository, input.orgId, resolvedInputs, {
              ...inputRefs,
              ...recorded.inputRefs,
            }),
            replayMode: true,
            actorId: input.actorId,
            requestId: input.requestId,
          });

          const expectedCanonical = canonicalJson(getRecordedOutputs(recorded));
          const actualCanonical = canonicalJson(replayed.outputs);
          if (expectedCanonical !== actualCanonical) {
            mismatches.push({
              stepId: step.id,
              expectedCanonicalOutput: expectedCanonical,
              actualCanonicalOutput: actualCanonical,
            });
          }

          outputsByStep[step.id] = replayed.outputs;
          replayedSystemStepIds.push(step.id);
        }
      }

      return {
        workId: input.workId,
        cfvId: input.cfvId,
        matched: mismatches.length === 0,
        replayedSystemStepIds,
        reusedAgentStepIds,
        reusedGateStepIds,
        mismatches,
        outputsByStep,
      };
    },
  };
}
