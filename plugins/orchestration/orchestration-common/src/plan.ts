// Declarative control-flow PlanDocument schema and ID-invariant structure signature (SF-5 T004, D-10, R-orchestration-002).
import { canonicalJson, sha256Hex } from '@fasrun/contracts-core';
import { z } from 'zod';
import { ConditionExpressionSchema } from './condition.js';

export const DataTypeNameSchema = z.enum([
  'string',
  'number',
  'boolean',
  'json',
  'data_ref',
  'spec_layer',
  'pull_request',
  'review_decision',
]);

export type DataTypeName = z.infer<typeof DataTypeNameSchema>;

export const PlanInputSourceSchema = z.discriminatedUnion('from', [
  z
    .object({
      from: z.literal('initial'),
      key: z.string().min(1),
      type: DataTypeNameSchema,
    })
    .strict(),
  z
    .object({
      from: z.literal('step'),
      stepId: z.string().min(1),
      outputKey: z.string().min(1),
      type: DataTypeNameSchema,
    })
    .strict(),
]);

export type PlanInputSource = z.infer<typeof PlanInputSourceSchema>;

export const PlanStepRetrySchema = z
  .object({
    maxRetries: z.number().int().min(0).max(10),
    backoffSeconds: z.number().int().min(1).max(3600).optional(),
  })
  .strict();

export type PlanStepRetry = z.infer<typeof PlanStepRetrySchema>;

export const PlanGateConfigSchema = z
  .object({
    requiredRoles: z.array(z.string().min(1)).min(1),
    requiredApprovers: z.array(z.string().min(1)).optional(),
    timeoutSeconds: z.number().int().positive(),
    escalationRoles: z.array(z.string().min(1)).optional(),
  })
  .strict();

export type PlanGateConfig = z.infer<typeof PlanGateConfigSchema>;

export const PlanStepDataScopeSchema = z
  .object({
    paths: z.array(z.string().min(1)).optional(),
    allowExcluded: z.boolean().optional(),
    outboundChannels: z.array(z.string().min(1)).optional(),
  })
  .strict();

export type PlanStepDataScope = z.infer<typeof PlanStepDataScopeSchema>;

export const PlanStepKindSchema = z.enum(['system', 'agent', 'human_gate']);
export type PlanStepKind = z.infer<typeof PlanStepKindSchema>;

export const PlanStepSchema = z
  .object({
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/, 'Step id must match /^[a-zA-Z0-9_-]{1,80}$/'),
    kind: PlanStepKindSchema,
    catalogKey: z.string().regex(/^[a-z][a-z0-9_.-]*$/, 'Catalog key must match /^[a-z][a-z0-9_.-]*$/'),
    catalogVersion: z.string().regex(/^\d+\.\d+\.\d+$/, 'Catalog version must be semver x.y.z'),
    dependsOn: z.array(z.string().min(1)).default([]),
    inputs: z.record(z.string(), PlanInputSourceSchema).default({}),
    outputs: z.record(z.string(), DataTypeNameSchema).default({}),
    requiredPermissions: z.array(z.string().min(1)).default([]),
    retry: PlanStepRetrySchema.optional(),
    gate: PlanGateConfigSchema.optional(),
    taskRef: z.string().min(1).optional(),
    taskRefs: z.array(z.string().min(1)).min(1).optional(),
    dataScope: PlanStepDataScopeSchema.optional(),
    estimatedCostCents: z.number().int().min(0).optional(),
    usesPersonalSubscription: z.boolean().optional(),
    condition: ConditionExpressionSchema.optional(),
  })
  .strict();

export type PlanStep = z.infer<typeof PlanStepSchema>;

export const PlanPhaseSchema = z.enum(['front', 'execution']);
export type PlanPhase = z.infer<typeof PlanPhaseSchema>;

export const PlanDocumentSchema = z
  .object({
    schemaVersion: z.literal(1),
    phase: PlanPhaseSchema,
    workflowVersion: z.string().min(1),
    initialInputs: z.record(z.string(), DataTypeNameSchema).default({}),
    steps: z.array(PlanStepSchema).min(1),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type PlanDocument = z.infer<typeof PlanDocumentSchema>;

/**
 * Computes a deterministic SHA-256 structure signature for `plan` that is completely invariant to step IDs
 * and array ordering, while sensitive to step kinds, catalog keys/versions, task references, gate roles,
 * input/output typing, conditions, and topological dependency structure (SF-5 D-10, TC-CF-008).
 */
export function computeStructureSignature(plan: PlanDocument): string {
  const stepById = new Map(plan.steps.map((s) => [s.id, s]));

  // Base intrinsic fingerprint per step (strictly excluding step.id and raw dependency step IDs).
  let labels = new Map<string, string>();
  for (const step of plan.steps) {
    const intrinsic = {
      kind: step.kind,
      catalogKey: step.catalogKey,
      catalogVersion: step.catalogVersion,
      taskRef: step.taskRef ?? null,
      ...(step.taskRefs ? { taskRefs: [...step.taskRefs].sort() } : {}),
      gateRoles: step.gate ? [...step.gate.requiredRoles].sort() : null,
      gateApprovers: step.gate?.requiredApprovers ? [...step.gate.requiredApprovers].sort() : null,
      requiredPermissions: [...step.requiredPermissions].sort(),
      outputs: Object.entries(step.outputs)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, t]) => `${k}:${t}`),
      initialInputs: Object.entries(step.inputs)
        .filter(([, src]) => src.from === 'initial')
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, src]) => `${k}:${src.from === 'initial' ? `${src.key}:${src.type}` : ''}`),
      stepInputKeys: Object.entries(step.inputs)
        .filter(([, src]) => src.from === 'step')
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, src]) => `${k}:${src.from === 'step' ? `${src.outputKey}:${src.type}` : ''}`),
      condition: step.condition ?? null,
    };
    labels.set(step.id, sha256Hex(new TextEncoder().encode(canonicalJson(intrinsic))));
  }

  // Iterative neighborhood refinement (Weisfeiler-Lehman on DAG dependencies) so topology is encoded without step IDs.
  const rounds = Math.min(plan.steps.length + 1, 16);
  for (let round = 0; round < rounds; round++) {
    const next = new Map<string, string>();
    for (const step of plan.steps) {
      const depFingerprints = step.dependsOn.map((depId) => labels.get(depId) ?? 'MISSING').sort();
      const inputEdgeFingerprints = Object.entries(step.inputs)
        .filter(([, src]) => src.from === 'step')
        .map(([inputKey, src]) => {
          if (src.from !== 'step') return '';
          return `${inputKey}->${labels.get(src.stepId) ?? 'MISSING'}.${src.outputKey}:${src.type}`;
        })
        .sort();
      const combined = canonicalJson({
        self: labels.get(step.id),
        deps: depFingerprints,
        edges: inputEdgeFingerprints,
      });
      next.set(step.id, sha256Hex(new TextEncoder().encode(combined)));
    }
    labels = next;
  }

  // Also include phase, workflowVersion, initialInputs, and sorted canonical step fingerprints.
  const canonicalGraph = canonicalJson({
    schemaVersion: plan.schemaVersion,
    phase: plan.phase,
    workflowVersion: plan.workflowVersion,
    initialInputs: plan.initialInputs,
    stepCount: stepById.size,
    nodeFingerprints: [...labels.values()].sort(),
  });
  return sha256Hex(new TextEncoder().encode(canonicalGraph));
}
