// Deterministic step definition hashing, idempotency key derivation, and replan reuse helpers (SF-5 T012, D-13, R-orchestration-006, TC-CF-002, TC-CF-003).
import { canonicalJson, sha256Hex } from '@fasrun/contracts-core';
import type { PlanDocument, PlanPhase, PlanStep, StepRunRecord } from '@fasrun/plugin-orchestration-common';

/**
 * Computes a deterministic SHA-256 hash of a step's definition combined with its direct
 * upstream dependencies' definition hashes. Any edit to the step itself OR to any transitive
 * upstream dependency changes this hash, causing replans to recalculate the idempotency key
 * and rerun the affected branch while reusing unaffected branches verbatim (TC-CF-003).
 */
export function computeStepDefinitionHash(
  step: PlanStep,
  upstreamDefinitionHashes: Readonly<Record<string, string>>,
): string {
  const sortedDeps = [...step.dependsOn].sort();
  const upstreamMap: Record<string, string> = {};
  for (const depId of sortedDeps) {
    upstreamMap[depId] = upstreamDefinitionHashes[depId] ?? 'MISSING';
  }

  const canonicalStep = {
    id: step.id,
    kind: step.kind,
    catalogKey: step.catalogKey,
    catalogVersion: step.catalogVersion,
    dependsOn: sortedDeps,
    inputs: step.inputs,
    outputs: step.outputs,
    requiredPermissions: [...step.requiredPermissions].sort(),
    retry: step.retry ?? null,
    gate: step.gate
      ? {
          requiredRoles: [...step.gate.requiredRoles].sort(),
          requiredApprovers: step.gate.requiredApprovers ? [...step.gate.requiredApprovers].sort() : null,
          timeoutSeconds: step.gate.timeoutSeconds,
          escalationRoles: step.gate.escalationRoles ? [...step.gate.escalationRoles].sort() : null,
        }
      : null,
    taskRef: step.taskRef ?? null,
    dataScope: step.dataScope ?? null,
    condition: step.condition ?? null,
    upstreamDefinitionHashes: upstreamMap,
  };

  return sha256Hex(new TextEncoder().encode(canonicalJson(canonicalStep)));
}

/**
 * Computes deterministic topological waves (each wave sorted by `step.id`) and per-step definition
 * hashes for a validated acyclic `PlanDocument`.
 */
export function computePlanTopologicalWaves(plan: PlanDocument): {
  readonly waves: readonly (readonly PlanStep[])[];
  readonly definitionHashes: Readonly<Record<string, string>>;
} {
  const stepById = new Map(plan.steps.map((s) => [s.id, s]));
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const step of plan.steps) {
    inDegree.set(step.id, step.dependsOn.length);
    for (const depId of step.dependsOn) {
      const list = dependents.get(depId) ?? [];
      list.push(step.id);
      dependents.set(depId, list);
    }
  }

  const waves: PlanStep[][] = [];
  const definitionHashes: Record<string, string> = {};
  let ready = plan.steps.filter((s) => (inDegree.get(s.id) ?? 0) === 0).sort((a, b) => a.id.localeCompare(b.id));

  let visited = 0;
  while (ready.length > 0) {
    waves.push(ready);
    const nextReady: PlanStep[] = [];
    for (const step of ready) {
      visited += 1;
      definitionHashes[step.id] = computeStepDefinitionHash(step, definitionHashes);
      for (const childId of dependents.get(step.id) ?? []) {
        const remaining = (inDegree.get(childId) ?? 0) - 1;
        inDegree.set(childId, remaining);
        if (remaining === 0) {
          const child = stepById.get(childId);
          if (child) nextReady.push(child);
        }
      }
    }
    ready = nextReady.sort((a, b) => a.id.localeCompare(b.id));
  }

  if (visited !== plan.steps.length) {
    throw new Error('Plan contains a dependency cycle and cannot be scheduled topologically');
  }

  return { waves, definitionHashes };
}

/**
 * Derives the deterministic outbound idempotency key `<work>:<phase>:<step>:<stepDefHash>` (D-13).
 * Uses the first 16 hex characters of `definitionHash` (64 bits) to stay compact and well under 256 chars.
 */
export function buildStepIdempotencyKey(
  workId: string,
  phase: PlanPhase,
  stepId: string,
  definitionHash: string,
): string {
  return `${workId}:${phase}:${stepId}:${definitionHash.slice(0, 16)}`;
}

/**
 * Finds a completed `step_run` from a previous control-flow version whose `stepId` and
 * `definitionHash` match verbatim, allowing replans to reuse its outputs & idempotency key
 * without re-executing the step (TC-CF-003).
 */
export function findReusableStepRun(
  priorStepRuns: readonly StepRunRecord[],
  stepId: string,
  definitionHash: string,
): StepRunRecord | undefined {
  for (let i = priorStepRuns.length - 1; i >= 0; i -= 1) {
    const candidate = priorStepRuns[i];
    if (
      candidate &&
      candidate.stepId === stepId &&
      candidate.definitionHash === definitionHash &&
      candidate.status === 'completed'
    ) {
      return candidate;
    }
  }
  return undefined;
}
