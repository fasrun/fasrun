// Canonical M1 resourceful HTTP contracts across identity, connect, orchestration, spec, and entry (SF-5 T016, D-15, R-entry-001).
import {
  createCursorPageSchema,
  CursorPaginationQuerySchema,
  type HttpContractDefinition,
} from '@fasrun/plugin-entry-common';
import { z } from 'zod';

const MemberItemSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  email: z.string(),
  status: z.string(),
});

const IntegrationItemSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  provider: z.string(),
  name: z.string(),
  status: z.string(),
});

const WorkItemSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  projectId: z.string(),
  title: z.string(),
  status: z.string(),
  phase: z.string(),
  version: z.number().int(),
});

const SpecLayerItemSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  workId: z.string(),
  layer: z.string(),
  status: z.string(),
  contentDataRef: z.string(),
});

export const M1_RESOURCE_HTTP_CONTRACTS: readonly HttpContractDefinition[] = [
  // identity
  {
    id: 'identity.list_members',
    plugin: 'identity',
    method: 'GET',
    path: '/api/identity/v1/members',
    summary: 'List organization members with cursor pagination',
    permission: 'member.manage',
    risk: { readOnly: true, destructive: false, idempotent: true },
    querySchema: CursorPaginationQuerySchema,
    responseSchema: createCursorPageSchema(MemberItemSchema),
    paginated: true,
  },
  {
    id: 'identity.create_member',
    plugin: 'identity',
    method: 'POST',
    path: '/api/identity/v1/members',
    summary: 'Create a member in the caller organization',
    permission: 'member.manage',
    risk: { readOnly: false, destructive: false, idempotent: false },
    requestSchema: z.object({ name: z.string().min(1), email: z.string().email() }),
    responseSchema: MemberItemSchema,
    successStatus: 201,
    supportsIdempotency: true,
  },
  {
    id: 'identity.revoke_authorization',
    plugin: 'identity',
    method: 'POST',
    path: '/api/identity/v1/authorizations/:id/revoke',
    summary: 'Revoke an authorization record immediately',
    permission: 'authorization.revoke',
    risk: { readOnly: false, destructive: true, idempotent: true },
    requestSchema: z.object({ reason: z.string().min(1) }),
    responseSchema: z.object({ id: z.string(), authorizationRecordId: z.string(), revokedAt: z.string() }),
    successStatus: 200,
    supportsIdempotency: true,
  },

  // connect
  {
    id: 'connect.list_integrations',
    plugin: 'connect',
    method: 'GET',
    path: '/api/connect/v1/integrations',
    summary: 'List external system integrations',
    permission: 'integration.manage',
    risk: { readOnly: true, destructive: false, idempotent: true },
    querySchema: CursorPaginationQuerySchema,
    responseSchema: createCursorPageSchema(IntegrationItemSchema),
    paginated: true,
  },
  {
    id: 'connect.reconcile_integration',
    plugin: 'connect',
    method: 'POST',
    path: '/api/connect/v1/integrations/:id/reconcile',
    summary: 'Trigger on-demand reconciliation for a repository',
    permission: 'integration.manage',
    risk: { readOnly: false, destructive: false, idempotent: true },
    requestSchema: z.object({ repo: z.string().min(1) }),
    responseSchema: z.object({ ingested: z.number().int(), deduplicated: z.number().int() }),
    successStatus: 200,
    supportsIdempotency: true,
  },

  // orchestration
  {
    id: 'orchestration.list_works',
    plugin: 'orchestration',
    method: 'GET',
    path: '/api/orchestration/v1/works',
    summary: 'List works with cursor pagination',
    permission: 'work.view',
    risk: { readOnly: true, destructive: false, idempotent: true },
    querySchema: CursorPaginationQuerySchema,
    responseSchema: createCursorPageSchema(WorkItemSchema),
    paginated: true,
  },
  {
    id: 'orchestration.create_work',
    plugin: 'orchestration',
    method: 'POST',
    path: '/api/orchestration/v1/works',
    summary: 'Create a work item via unified entry API',
    permission: 'work.create',
    risk: { readOnly: false, destructive: false, idempotent: false },
    requestSchema: z.object({
      projectId: z.string().min(1),
      title: z.string().min(1).max(500),
      sourceEventKey: z.string().min(1).optional(),
    }),
    responseSchema: WorkItemSchema,
    successStatus: 201,
    supportsIdempotency: true,
  },
  {
    id: 'orchestration.get_work',
    plugin: 'orchestration',
    method: 'GET',
    path: '/api/orchestration/v1/works/:id',
    summary: 'Get a single work by ID with ETag header',
    permission: 'work.view',
    risk: { readOnly: true, destructive: false, idempotent: true },
    responseSchema: WorkItemSchema,
    supportsEtag: true,
  },
  {
    id: 'orchestration.update_work',
    plugin: 'orchestration',
    method: 'PATCH',
    path: '/api/orchestration/v1/works/:id',
    summary: 'Update work metadata with optimistic concurrency (ETag / If-Match)',
    permission: 'work.intervene',
    risk: { readOnly: false, destructive: false, idempotent: true },
    requestSchema: z.object({
      status: z
        .enum([
          'pending',
          'front_running',
          'waiting_human_gate',
          'executing',
          'needs_human',
          'completed',
          'failed',
          'cancelled',
        ])
        .optional(),
    }),
    responseSchema: WorkItemSchema,
    supportsEtag: true,
  },

  // spec
  {
    id: 'spec.list_spec_layers',
    plugin: 'spec',
    method: 'GET',
    path: '/api/spec/v1/spec-layers',
    summary: 'List spec layers for a work',
    permission: 'spec.view',
    risk: { readOnly: true, destructive: false, idempotent: true },
    querySchema: z.object({ workId: z.string().min(1) }),
    responseSchema: z.object({ items: z.array(SpecLayerItemSchema) }),
  },
  {
    id: 'spec.validate_fasfile',
    plugin: 'spec',
    method: 'POST',
    path: '/api/spec/v1/fasfile/validate',
    summary: 'Validate a Fasfile YAML document against organization security policy',
    permission: 'spec.view',
    risk: { readOnly: true, destructive: false, idempotent: true },
    requestSchema: z.object({ yaml: z.string().min(1) }),
    responseSchema: z.object({ ok: z.boolean(), issues: z.array(z.record(z.string(), z.unknown())) }),
    successStatus: 200,
  },

  // entry
  {
    id: 'entry.get_openapi',
    plugin: 'entry',
    method: 'GET',
    path: '/api/entry/v1/openapi.json',
    summary: 'Get aggregated OpenAPI 3.1.0 specification for all Fasrun control-plane APIs',
    permission: 'public',
    risk: { readOnly: true, destructive: false, idempotent: true },
    responseSchema: z.object({
      openapi: z.literal('3.1.0'),
      info: z.record(z.string(), z.unknown()),
      paths: z.record(z.string(), z.unknown()),
      components: z.record(z.string(), z.unknown()),
    }),
  },
];

const WorkInterventionRequestSchema = z.object({
  reason: z.string().min(1).max(1000).optional(),
  runId: z.string().min(1).optional(),
  nodeId: z.string().min(1).optional(),
  branchName: z.string().min(1).optional(),
});

const WorkInterventionResponseSchema = z.object({
  workId: z.string(),
  action: z.enum(['pause', 'resume', 'cancel', 'takeover']),
  status: z.string(),
  branchPreserved: z.boolean().optional(),
  branchName: z.string().optional(),
  autoRetryLocked: z.boolean().optional(),
  actedBy: z.string(),
  actedAt: z.string(),
});

/** M2 runtime human-intervention and question-answer resourceful HTTP contracts (SF-6 T011, D-11, R-orchestration-009.S1). */
export const M2_WORK_INTERVENTION_HTTP_CONTRACTS: readonly HttpContractDefinition[] = [
  {
    id: 'orchestration.pause_work',
    plugin: 'orchestration',
    method: 'POST',
    path: '/api/orchestration/v1/works/:id/pause',
    summary: 'Pause an active work execution pending human intervention',
    permission: 'work.intervene',
    risk: { readOnly: false, destructive: false, idempotent: true },
    requestSchema: WorkInterventionRequestSchema,
    responseSchema: WorkInterventionResponseSchema,
    successStatus: 200,
    supportsIdempotency: true,
  },
  {
    id: 'orchestration.resume_work',
    plugin: 'orchestration',
    method: 'POST',
    path: '/api/orchestration/v1/works/:id/resume',
    summary: 'Resume a paused work execution',
    permission: 'work.intervene',
    risk: { readOnly: false, destructive: false, idempotent: true },
    requestSchema: WorkInterventionRequestSchema,
    responseSchema: WorkInterventionResponseSchema,
    successStatus: 200,
    supportsIdempotency: true,
  },
  {
    id: 'orchestration.cancel_work',
    plugin: 'orchestration',
    method: 'POST',
    path: '/api/orchestration/v1/works/:id/cancel',
    summary: 'Cancel an active execution while preserving agent branches and run logs',
    permission: 'work.intervene',
    risk: { readOnly: false, destructive: true, idempotent: true },
    requestSchema: WorkInterventionRequestSchema,
    responseSchema: WorkInterventionResponseSchema,
    successStatus: 200,
    supportsIdempotency: true,
  },
  {
    id: 'orchestration.takeover_work',
    plugin: 'orchestration',
    method: 'POST',
    path: '/api/orchestration/v1/works/:id/takeover',
    summary: 'Lock automatic retry and hand the execution session over to a human operator',
    permission: 'work.intervene',
    risk: { readOnly: false, destructive: false, idempotent: true },
    requestSchema: WorkInterventionRequestSchema,
    responseSchema: WorkInterventionResponseSchema,
    successStatus: 200,
    supportsIdempotency: true,
  },
  {
    id: 'orchestration.answer_question',
    plugin: 'orchestration',
    method: 'POST',
    path: '/api/orchestration/v1/works/:id/answer-question',
    summary: 'Deliver a clarification answer via independent message_queue and resume node execution',
    permission: 'work.answer',
    risk: { readOnly: false, destructive: false, idempotent: true },
    requestSchema: z.object({
      questionId: z.string().min(1),
      answer: z.string().min(1),
    }),
    responseSchema: z.object({
      workId: z.string(),
      questionId: z.string(),
      resumed: z.boolean(),
      dispatchedViaMessageQueue: z.boolean(),
      nodeFrameSent: z.boolean(),
      answeredBy: z.string(),
      answeredAt: z.string(),
    }),
    successStatus: 200,
    supportsIdempotency: true,
  },
];

export const ALL_RESOURCE_HTTP_CONTRACTS: readonly HttpContractDefinition[] = [
  ...M1_RESOURCE_HTTP_CONTRACTS,
  ...M2_WORK_INTERVENTION_HTTP_CONTRACTS,
];
