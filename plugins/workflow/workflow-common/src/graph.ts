// Declarative control-flow PlanDocument schema and ID-invariant structure signature (SF-5 T004, D-10, R-orchestration-002).
import { isValidCronExpression } from './cron.js';
import { SafeFilterASTSchema, canonicalJson, ErrorCodes, sha256Hex } from '@fasrun/contracts-core';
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

export const WorkflowNodeErrorStrategySchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('abort') }),
  z.strictObject({ mode: z.literal('default_value'), defaultOutputs: z.record(z.string(), z.unknown()) }),
  z.strictObject({ mode: z.literal('fail_branch'), targetStepId: z.string().min(1) }),
]);
export type WorkflowNodeErrorStrategy = z.infer<typeof WorkflowNodeErrorStrategySchema>;

export const WorkflowWaitKindSchema = z.enum(['human', 'webhook', 'timer', 'external_check']);
export type WorkflowWaitKind = z.infer<typeof WorkflowWaitKindSchema>;
export const WorkflowDefinitionStatusSchema = z.enum(['draft', 'published', 'archived']);
export type WorkflowDefinitionStatus = z.infer<typeof WorkflowDefinitionStatusSchema>;

export const WorkflowCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('pause') }),
  z.strictObject({
    type: z.literal('resume'),
    waitToken: z.string().trim().min(1).optional(),
    payload: z.unknown().optional(),
  }),
  z.strictObject({ type: z.literal('abort'), reason: z.string().optional() }),
]);
export type WorkflowCommand = z.infer<typeof WorkflowCommandSchema>;

// Only identifiers and allowlisted classifications cross the event boundary.
const identifier = z.string().regex(/^[A-Za-z0-9_.:-]{1,160}$/);
const run = { orgId: identifier, runId: identifier, at: z.iso.datetime() };
const node = { ...run, stepId: identifier };
const failure = {
  errorCode: z.union([z.enum(ErrorCodes), z.literal('WORKFLOW_STEP_FAILED')]),
  errorKind: z.enum(['transient', 'permanent']),
};
export const WorkflowGraphEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...run, type: z.literal('run_started') }),
  z.strictObject({ ...node, type: z.literal('node_started') }),
  z.strictObject({ ...node, type: z.literal('node_waiting'), waitKind: WorkflowWaitKindSchema }),
  z.strictObject({ ...node, type: z.literal('node_resumed') }),
  z.strictObject({ ...node, type: z.literal('node_succeeded') }),
  z.strictObject({
    ...node,
    type: z.literal('node_failed'),
    ...failure,
  }),
  z.strictObject({ ...run, type: z.literal('run_finished'), status: z.enum(['resolved', 'failed', 'aborted']) }),
]);
export type WorkflowGraphEvent = z.infer<typeof WorkflowGraphEventSchema>;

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
    errorStrategy: WorkflowNodeErrorStrategySchema.optional(),
    waitKind: WorkflowWaitKindSchema.optional(),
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
export const WorkflowGraphSchema = PlanDocumentSchema;
export type WorkflowGraph = PlanDocument;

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
      ...(step.waitKind && { waitKind: step.waitKind }),
      ...(step.errorStrategy && {
        errorStrategy:
          step.errorStrategy.mode === 'fail_branch' ? { mode: step.errorStrategy.mode } : step.errorStrategy,
      }),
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
        ...(step.errorStrategy?.mode === 'fail_branch' && {
          failureEdge: labels.get(step.errorStrategy.targetStepId) ?? 'MISSING',
        }),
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

// Executable graphs use explicit references. The v1 plan schema above remains unchanged.
const nodeId = PlanStepSchema.shape.id;
const slot = z
  .string()
  .min(1)
  .max(128)
  .refine((s) => !['__proto__', 'prototype', 'constructor'].includes(s));
export const VariableSelectorSchema = z
  .strictObject({ scope: z.enum(['sys', 'env', 'input', 'node', 'loop']), nodeId: nodeId.optional(), key: slot })
  .refine((v) => (v.scope === 'node') === !!v.nodeId);
export type VariableSelector = z.infer<typeof VariableSelectorSchema>;
export const WorkflowGraphLimitsSchema = z.strictObject({
  maxSteps: z.int().min(1).max(500).default(100),
  maxLoopIterations: z.int().min(1).max(50).default(10),
  maxParallelBranches: z.int().min(1).max(20).default(8),
  timeoutSec: z.int().min(1).max(3600).default(300),
});
export type WorkflowGraphLimits = z.infer<typeof WorkflowGraphLimitsSchema>;
export const WorkflowRunTriggerKindSchema = z.enum(['manual', 'cron', 'webhook', 'event', 'sub_workflow']);
export type WorkflowRunTriggerKind = z.infer<typeof WorkflowRunTriggerKindSchema>;
export const ApprovalFormSchema = z
  .array(
    z
      .strictObject({
        key: slot,
        label: z.string().trim().min(1).max(120),
        type: z.enum(['string', 'number', 'boolean', 'select']),
        required: z.boolean().default(false),
        options: z.array(z.string().min(1).max(256)).min(1).max(100).optional(),
      })
      .refine((f) => f.type !== 'select' || !!f.options),
  )
  .max(16)
  .refine((fs) => new Set(fs.map((f) => f.key)).size === fs.length);
export type ApprovalForm = z.infer<typeof ApprovalFormSchema>;
const definitionId = z.string().regex(/^wfd_[0-9A-HJKMNP-TV-Z]{26}$/);
const trigger = { definitionId, teamId: slot, enabled: z.boolean().default(true) };
const configs = [
  z.strictObject({
    ...trigger,
    kind: z.literal('cron'),
    config: z.strictObject({
      cronExpr: z.string().max(120).refine(isValidCronExpression),
      timezone: z
        .string()
        .min(1)
        .max(80)
        .refine((timeZone) => {
          try {
            new Intl.DateTimeFormat('en', { timeZone });
            return true;
          } catch {
            return false;
          }
        }),
    }),
  }),
  z.strictObject({
    ...trigger,
    kind: z.literal('event'),
    config: z.strictObject({ topic: z.string().regex(/^[\w.-]{1,160}$/), filterAst: SafeFilterASTSchema.optional() }),
  }),
  z.strictObject({
    ...trigger,
    kind: z.literal('webhook'),
    config: z.strictObject({ mode: z.enum(['async_ack', 'sync_wait']), secretFingerprint: z.string().optional() }),
  }),
] as const;
export const CreateWorkflowTriggerSchema = z.discriminatedUnion('kind', configs);
const triggerId = { id: z.string().regex(/^wft_[0-9A-HJKMNP-TV-Z]{26}$/) };
export const WorkflowTriggerSchema = z.discriminatedUnion('kind', [
  configs[0].extend(triggerId),
  configs[1].extend(triggerId),
  configs[2].extend(triggerId),
]);
export const PatchWorkflowTriggerSchema = z
  .strictObject({ enabled: z.boolean().optional(), config: z.record(z.string(), z.json()).optional() })
  .refine((v) => Object.keys(v).length > 0);
export type WorkflowTrigger = z.infer<typeof WorkflowTriggerSchema>;
const selectors = z.record(slot, VariableSelectorSchema);
const base = { id: nodeId, dependsOn: z.array(nodeId).max(500).default([]), inputs: selectors.default({}) };
const body = z.array(nodeId).min(1).max(500);
export const WorkflowNodeSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...base,
    kind: z.literal('sub_workflow'),
    definitionId,
    onError: z.enum(['abort', 'default_value']).optional(),
    defaultValue: z.record(slot, z.json()).optional(),
    next: nodeId.optional(),
  }),
  z
    .strictObject({
      ...base,
      kind: z.literal('step'),
      approvalFormSchema: ApprovalFormSchema.optional(),
      resumeAt: z.iso.datetime({ offset: true }).optional(),
      delaySec: z.int().min(1).max(604800).optional(),
      catalogKey: PlanStepSchema.shape.catalogKey,
      catalogVersion: PlanStepSchema.shape.catalogVersion,
      retry: PlanStepRetrySchema.optional(),
      waitKind: WorkflowWaitKindSchema.optional(),
      errorStrategy: WorkflowNodeErrorStrategySchema.optional(),
    })
    .refine(
      (n) =>
        (!n.approvalFormSchema || n.waitKind === 'human') &&
        (!(n.resumeAt || n.delaySec) || n.waitKind === 'timer') &&
        !(n.resumeAt && n.delaySec),
    ),
  z.strictObject({
    ...base,
    kind: z.literal('branch'),
    condition: ConditionExpressionSchema,
    trueTarget: nodeId,
    falseTarget: nodeId,
  }),
  z.strictObject({
    ...base,
    kind: z.literal('parallel'),
    branches: z.array(body).min(1).max(20),
    aggregator: selectors.default({}),
  }),
  z.strictObject({
    ...base,
    kind: z.literal('iteration'),
    source: VariableSelectorSchema,
    body,
    output: VariableSelectorSchema,
    errorMode: z.enum(['terminated', 'continue_on_error', 'remove_abnormal_output']).default('terminated'),
  }),
  z.strictObject({
    ...base,
    kind: z.literal('bounded_loop'),
    loopVariables: selectors,
    body,
    updates: selectors.default({}),
    exitCondition: ConditionExpressionSchema,
    maxIterations: z.int().min(1).max(50),
  }),
]);
export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;
export const ExecutableGraphSchema = z.strictObject({ nodes: z.array(WorkflowNodeSchema).min(1).max(500) });
export type ExecutableGraph = z.infer<typeof ExecutableGraphSchema>;
export const WorkflowDefinitionSchema = z.strictObject({
  id: z.string().regex(/^wfd_[0-9A-HJKMNP-TV-Z]{26}$/),
  teamId: slot,
  name: z.string().trim().min(1).max(128),
  version: z.int().nonnegative(),
  status: WorkflowDefinitionStatusSchema,
  graph: ExecutableGraphSchema,
  limits: WorkflowGraphLimitsSchema.prefault({}),
  webhookMode: z.enum(['async_ack', 'sync_wait']).optional(),
});
export type WorkflowDefinition = z.infer<typeof WorkflowDefinitionSchema>;
export const CreateDefinitionSchema = WorkflowDefinitionSchema.omit({ id: true, version: true, status: true });
export const DraftPatchSchema = z.strictObject({ graph: ExecutableGraphSchema });
export const StartRunSchema = z.strictObject({
  definitionId: WorkflowDefinitionSchema.shape.id,
  inputs: z.record(slot, z.json()).default({}),
});
const labels = z.strictObject({
  source: z.string(),
  trust: z.enum(['confirmed', 'untrusted']),
  excluded: z.boolean().optional(),
  readScope: z.array(z.string()).optional(),
  tags: z.record(z.string(), z.string()).optional(),
});
export const SingleNodeDebugInputSchema = z.strictObject({
  nodeId,
  mockVariables: z.record(slot, z.json()).default({}),
  mockLabels: z.record(slot, labels).default({}),
  dryRun: z.literal(true),
});
export type SingleNodeDebugInput = z.infer<typeof SingleNodeDebugInputSchema>;

export const SingleNodeDebugResultSchema = z.strictObject({
  nodeId,
  status: z.enum(['resolved', 'failed', 'waiting']),
  dryRun: z.literal(true),
  tainted: z.boolean(),
  outputsSummary: z.string(),
  errorCode: failure.errorCode.optional(),
  errorKind: failure.errorKind.optional(),
});
export type SingleNodeDebugResult = z.infer<typeof SingleNodeDebugResultSchema>;
export interface WorkflowNodeExecution {
  nodeId: string;
  nodeKind: WorkflowNode['kind'];
  status: 'resolved' | 'failed' | 'waiting';
  durationMs: number;
  inputsSummary: string;
  outputsSummary: string;
  tainted: boolean;
  errorCode?: string;
  errorKind?: 'transient' | 'permanent';
}
export const ResumeInputSchema = z.strictObject({ payload: z.json().optional() });
