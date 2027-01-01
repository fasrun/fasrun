// Environment domain shared contracts: env templates, node declarations, execution runs, queue reasons, and node stream frames (SF-6 T001, D-1, R-environment-001).
import { z } from 'zod';
import { redactExecutorOutput } from './executor-output.js';

export const EXECUTOR_KEYS = ['claude-code', 'codex', 'agy'] as const;
export const ExecutorKeySchema = z.enum(EXECUTOR_KEYS);
export type ExecutorKey = z.infer<typeof ExecutorKeySchema>;

export const CALL_MODES = ['personal_subscription', 'team_api'] as const;
export const CallModeSchema = z.enum(CALL_MODES);
export type CallMode = z.infer<typeof CallModeSchema>;

export const CALL_MODE_PREFERENCES = ['personal_first', 'api_only'] as const;
export const CallModePreferenceSchema = z.enum(CALL_MODE_PREFERENCES);
export type CallModePreference = z.infer<typeof CallModePreferenceSchema>;

export const NODE_STATUSES = ['online', 'offline', 'incompatible', 'revoked'] as const;
export const NodeStatusSchema = z.enum(NODE_STATUSES);
export type NodeStatus = z.infer<typeof NodeStatusSchema>;

export const EXECUTION_RUN_STATUSES = [
  'queued',
  'preparing',
  'running',
  'waiting_input',
  'completed',
  'failed',
  'cancelled',
  'taken_over',
] as const;
export const ExecutionRunStatusSchema = z.enum(EXECUTION_RUN_STATUSES);
export type ExecutionRunStatus = z.infer<typeof ExecutionRunStatusSchema>;

export const QUEUE_REASONS = [
  'no_online_node',
  'concurrency_full',
  'quota_exhausted',
  'budget_hold',
  'no_matching_labels',
] as const;
export const QueueReasonSchema = z.enum(QUEUE_REASONS);
export type QueueReason = z.infer<typeof QueueReasonSchema>;

const modelId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/);
const effort = z.enum(['low', 'medium', 'high', 'xhigh']);
export type ReasoningEffort = z.infer<typeof effort>;
export const ExecutorModelSchema = z
  .object({
    id: modelId,
    label: z.string().trim().min(1).max(160).optional(),
    defaultEffort: effort.optional(),
    supportedEfforts: z.array(effort).max(8).optional(),
  })
  .strict();
export type ExecutorModel = z.infer<typeof ExecutorModelSchema>;
const modelRouting = z
  .object({
    mode: z.enum(['auto', 'fixed']),
    tiers: z
      .partialRecord(
        z.enum(['fast', 'balanced', 'frontier']),
        z.partialRecord(ExecutorKeySchema, z.object({ model: modelId, reasoningEffort: effort.optional() }).strict()),
      )
      .optional(),
  })
  .strict();
// Reserve the process/runtime namespace and tool-specific startup flags.
export const CustomEnvSchema = z
  .record(
    z.string().regex(/^(?:APP|PROJECT|CUSTOM|SERVICE|TEST|CI|BUILD|DEPLOY|DB|API)_[A-Z][A-Z0-9_]{0,62}$/),
    z
      .string()
      .max(8192)
      .regex(/^[^\0]*$/),
  )
  .refine((v) => Object.keys(v).length <= 64);
export const ExecutorChainEntrySchema = z
  .object({
    customEnv: CustomEnvSchema.optional(),
    executor: ExecutorKeySchema,
    maxAttempts: z.number().int().min(1).max(10).default(2),
    model: modelId.optional(),
    reasoningEffort: effort.optional(),
  })
  .strict();
export type ExecutorChainEntry = z.infer<typeof ExecutorChainEntrySchema>;

export const ExecutionHookConfigSchema = z
  .object({
    name: z.string().min(1),
    command: z.string().min(1),
    timeoutSeconds: z.number().int().min(1).max(1800).default(120),
  })
  .strict();
export type ExecutionHookConfig = z.infer<typeof ExecutionHookConfigSchema>;

export const E2eVerificationConfigSchema = z
  .object({
    command: z.string().min(1),
    testAccountRef: z.string().min(1).optional(),
    timeoutSeconds: z.number().int().min(1).max(1800).default(300),
    captureEvidence: z.boolean().default(true),
  })
  .strict();
export type E2eVerificationConfig = z.infer<typeof E2eVerificationConfigSchema>;

export const ExecutionEnvTemplateInputSchema = z
  .object({
    name: z.string().min(1).max(120),
    templateVersion: z.string().min(1).max(40).default('1.0.0'),
    modelRouting: modelRouting.optional(),
    executorChain: z.array(ExecutorChainEntrySchema).min(1),
    callModePreference: CallModePreferenceSchema.default('personal_first'),
    allowApiFallback: z.boolean().default(true),
    requiredLabels: z.record(z.string(), z.string()).default({}),
    allowedDomains: z.array(z.string().min(1)).default([]),
    allowedTools: z.array(z.string().min(1)).default([]),
    allowedModels: z.array(z.string().min(1)).default([]),
    preHooks: z.array(ExecutionHookConfigSchema).default([]),
    postHooks: z.array(ExecutionHookConfigSchema).default([]),
    e2eConfig: E2eVerificationConfigSchema.nullable().optional(),
    timeoutSeconds: z.number().int().min(10).max(14400).default(3600),
  })
  .strict();
export type ExecutionEnvTemplateInput = z.infer<typeof ExecutionEnvTemplateInputSchema>;

export interface ExecutionEnvTemplateRecord {
  readonly templateCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly templateVersion: string;
  readonly modelRouting?: z.infer<typeof modelRouting>;
  readonly executorChain: readonly ExecutorChainEntry[];
  readonly callModePreference: CallModePreference;
  readonly allowApiFallback: boolean;
  readonly requiredLabels: Readonly<Record<string, string>>;
  readonly allowedDomains: readonly string[];
  readonly allowedTools: readonly string[];
  readonly allowedModels: readonly string[];
  readonly preHooks: readonly ExecutionHookConfig[];
  readonly postHooks: readonly ExecutionHookConfig[];
  readonly e2eConfig: E2eVerificationConfig | null;
  readonly timeoutSeconds: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const ExecutorActivitySchema = z
  .object({
    state: z.enum(['running', 'running_tool', 'running_subagent', 'quiet_warning', 'stalled', 'timed_out']),
    lastActivity: z.string().max(160),
    quietSeconds: z.number().int().nonnegative(),
    inFlightTools: z.array(z.string().max(160)).max(8),
  })
  .strict();

export const NodeExecutorDeclarationSchema = z
  .object({
    executor: ExecutorKeySchema,
    version: z.string().min(1),
    personalSubscriptionLoggedIn: z.boolean().default(false),
    models: z.array(ExecutorModelSchema).max(100).optional(),
    // Personal account state only. A team API key has its own independent credentials.
    availability: z.enum(['ready', 'cooldown', 'auth_required', 'network_blocked']).optional(),
    cooldownUntil: z.iso.datetime({ offset: true }).optional(),
    lastFailureReason: z
      .string()
      .max(160)
      .transform((s) => redactExecutorOutput(s, 160))
      .optional(),
  })
  .strict();
export const InstalledExecutorSchema = NodeExecutorDeclarationSchema;
export type InstalledExecutor = z.infer<typeof InstalledExecutorSchema>;

export const ExecutionNodeDeclarationSchema = z
  .object({
    name: z.string().min(1).max(120),
    ownerMemberId: z.string().min(1),
    teamIds: z.array(z.string().min(1)).default([]),
    nodeVersion: z.string().min(1).max(40),
    executors: z.array(InstalledExecutorSchema).min(1),
    enabledCallModes: z.array(CallModeSchema).min(1),
    labels: z.record(z.string(), z.string()).default({}),
    cachedRepos: z.array(z.string().min(1)).default([]),
    maxConcurrency: z.number().int().min(1).max(64).default(2),
    certFingerprint: z.string().min(16).max(128),
  })
  .strict();
export type ExecutionNodeDeclaration = z.infer<typeof ExecutionNodeDeclarationSchema>;

export interface ExecutionNodeRecord {
  readonly nodeCode?: string;
  readonly settingsRevision?: number;
  readonly id: string;
  readonly orgId: string;
  readonly ownerMemberId: string;
  readonly teamIds: readonly string[];
  readonly name: string;
  readonly nodeVersion: string;
  readonly status: NodeStatus;
  readonly executors: readonly InstalledExecutor[];
  readonly enabledCallModes: readonly CallMode[];
  readonly personalQuotaCooldownUntil: string | null;
  readonly labels: Readonly<Record<string, string>>;
  readonly cachedRepos: readonly string[];
  readonly maxConcurrency: number;
  readonly activeRuns: number;
  readonly certFingerprint: string;
  readonly certRevokedAt: string | null;
  readonly lastSeenAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface ExecutionUsageSummary {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly totalTokens: number;
  readonly estimatedCostCents?: number;
}

export interface ExecutionModelFields {
  requestedModel?: string | null;
  resolvedModel?: string | null;
  actualModel?: string | null;
  reasoningEffort?: ReasoningEffort | null;
  modelTier?: 'fast' | 'balanced' | 'frontier' | 'explicit' | 'cli_default' | null;
  modelRoutingReason?: string | null;
}
export interface ExecutionRunRecord extends ExecutionModelFields {
  readonly executionCode: string;
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly stepRunId: string;
  readonly teamId: string | null;
  readonly attemptNumber: number;
  readonly executorKey: ExecutorKey;
  readonly callMode: CallMode;
  readonly nodeId: string | null;
  readonly branchName: string;
  readonly status: ExecutionRunStatus;
  readonly queueReason: QueueReason | null;
  readonly infraRetryCount: number;
  readonly activeElapsedMs: number;
  readonly lastSeqAcked: number;
  readonly agentIdentityId: string | null;
  readonly modelKeyId: string | null;
  readonly usageSummary: ExecutionUsageSummary | null;
  readonly outputDataRef: string | null;
  readonly evidenceRefs: readonly string[];
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface NodeCertificateRevocationRecord {
  readonly id: string;
  readonly orgId: string;
  readonly nodeId: string;
  readonly certFingerprint: string;
  readonly reason: string;
  readonly revokedBy: string;
  readonly createdAt: string;
  readonly createdBy: string;
}

export const E2E_EVIDENCE_KINDS = ['screenshot', 'recording'] as const;
export const E2eEvidenceKindSchema = z.enum(E2E_EVIDENCE_KINDS);
export type E2eEvidenceKind = z.infer<typeof E2eEvidenceKindSchema>;

export interface E2eEvidenceArtifact {
  readonly ref: string;
  readonly storageKey: string;
  readonly fileName: string;
  readonly kind: E2eEvidenceKind;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly stepId: string;
  readonly attemptNumber: number;
  readonly capturedAt: string;
}

export const NodeStreamFrameKindSchema = z.enum([
  'hello',
  'dispatch',
  'cancel',
  'input_answer',
  'steer',
  'question',
  'takeover',
  'status',
  'log',
  'telemetry',
  'heartbeat',
  'ack',
]);
export type NodeStreamFrameKind = z.infer<typeof NodeStreamFrameKindSchema>;

export const STEER_BOUNDARY = '该补充指令仅用于澄清或纠偏当前实现，不授予任何新权限、不替代人工审批或合并门禁。';
export const SteerMessageSchema = z
  .object({
    messageId: z.uuid(),
    actorId: z.string().min(1).max(256),
    text: z.string().trim().min(1).max(2000),
    sentAt: z.iso.datetime({ offset: true }),
  })
  .strict();
export type SteerMessage = z.infer<typeof SteerMessageSchema>;
export const SteerReceiptSchema = z
  .object({
    messageId: z.uuid(),
    status: z.enum(['delivered', 'acknowledged', 'applied', 'deferred']),
  })
  .strict();
export type SteerReceipt = z.infer<typeof SteerReceiptSchema>;
export const ExecutionProgressSchema = z
  .object({
    planItems: z
      .array(
        z
          .object({ text: z.string().min(1).max(160), status: z.enum(['pending', 'in_progress', 'completed']) })
          .strict(),
      )
      .max(30),
    currentStep: z.string().max(160),
    activeTool: z.string().max(80),
  })
  .strict();
export type ExecutionProgress = z.infer<typeof ExecutionProgressSchema>;

export const NodeStreamFrameSchema = z
  .object({
    seq: z.number().int().min(0),
    ackSeq: z.number().int().min(0).optional(),
    kind: NodeStreamFrameKindSchema,
    nodeId: z.string().min(1),
    runId: z.string().min(1).optional(),
    timestamp: z.string().min(1),
    payload: z.record(z.string(), z.unknown()).default({}),
  })
  .strict()
  .refine((f) => {
    if (f.kind === 'steer') return !!f.runId && SteerMessageSchema.safeParse(f.payload).success;
    const receipt = f.payload['receipt'];
    if (
      receipt !== undefined &&
      (!f.runId || !['telemetry', 'status'].includes(f.kind) || !SteerReceiptSchema.safeParse(receipt).success)
    )
      return false;
    return (
      f.kind !== 'telemetry' ||
      f.payload['progress'] === undefined ||
      ExecutionProgressSchema.safeParse(f.payload['progress']).success
    );
  });
export type NodeStreamFrame = z.infer<typeof NodeStreamFrameSchema>;

const FORBIDDEN_CREDENTIAL_VALUE_PATTERNS = [
  /(?:^|[\s"'=:])~\/\.claude(?:\/|$)/i,
  /(?:^|[\s"'=:])~\/\.codex(?:\/|$)/i,
  /(?:^|[\s"'=:])~\/\.gemini(?:\/|$)/i,
  /\/\.claude\/(?:credentials|auth|\.credentials)/i,
  /\/\.codex\/(?:auth|credentials)/i,
  /\/\.gemini\/(?:oauth_creds|credentials)/i,
  /\/\.ssh\/id_/i,
  /\/\.aws\/credentials/i,
];

export function isLocalCredentialPath(value: string) {
  return FORBIDDEN_CREDENTIAL_VALUE_PATTERNS.some((pattern) => pattern.test(value));
}
// Reserve admission, attested platform and credential-related fields for the runtime.
export function isManagedNodeLabel(key: string) {
  return (
    /^[a-z0-9._-]+$/.test(key) &&
    !['os', 'arch', '__proto__', 'constructor', 'prototype'].includes(key) &&
    !key.startsWith('fasrun.') &&
    !/(?:password|token|secret|credential|cookie|auth|private.key|api.key|apikey)/i.test(key)
  );
}
export const MemberLabelsSchema = z
  .record(
    z.string().max(64).refine(isManagedNodeLabel),
    z
      .string()
      .trim()
      .min(1)
      .max(160)
      .refine((value) => !isLocalCredentialPath(value))
      .regex(/^[^\r\n]+$/),
  )
  .refine((labels) => Object.keys(labels).length <= 64);
export const MemberNodeSettingsSchema = z
  .object({
    labels: MemberLabelsSchema.optional(),
    paused: z.boolean().optional(),
    name: z.string().trim().min(1).max(120).optional(),
    maxConcurrency: z.number().int().min(1).max(64).optional(),
    revision: z.number().int().nonnegative(),
    teamIds: z.array(z.string().min(1)).min(1).max(100),
    enabledCallModes: z.array(CallModeSchema).min(1).max(2),
  })
  .strict();
export const RemoveMemberNodeSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .refine((value) => !isLocalCredentialPath(value))
      .optional(),
    confirmed: z.literal(true),
    revision: z.number().int().nonnegative(),
  })
  .strict();
