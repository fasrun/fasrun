// Default M1 MCP tool suite: query, operation, human-confirmation boundary, data, and admin tools (SF-5 T017, D-15, R-entry-002, R-entry-003).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  HumanConfirmationRequiredSchema,
  mapWorkStatusToMcpTaskStatus,
  McpTaskHandleSchema,
  tagUntrustedField,
  UntrustedTaggedValueSchema,
  type McpToolDefinition,
  type McpToolExecutionContext,
} from '@fasrun/plugin-entry-common';
import { z } from 'zod';

export interface McpWorkSummary {
  readonly id: string;
  readonly orgId: string;
  readonly projectId: string;
  readonly teamId?: string | null;
  readonly repo?: string | null;
  readonly title: string;
  readonly workType?: string;
  readonly status: string;
  readonly phase: string;
  readonly ticketTitle?: string;
  readonly ticketBody?: string;
  readonly externalFields?: Readonly<Record<string, unknown>>;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface McpSpecLayerSummary {
  readonly id: string;
  readonly workId: string;
  readonly layer: 'requirements' | 'design' | 'tasks';
  readonly version: number;
  readonly status: 'draft' | 'in_review' | 'changes_requested' | 'approved';
  readonly content: string;
  readonly prUrl?: string | null;
}

export interface McpDataRefContent {
  readonly dataRef: string;
  readonly trust: 'untrusted' | 'confirmed' | 'system';
  readonly source: string;
  readonly content: unknown;
}

export interface M1McpToolDependencies {
  readonly workbenchBaseUrl?: string;
  readonly startWork: (
    input: {
      readonly projectId: string;
      readonly title: string;
      readonly teamId?: string;
      readonly repo?: string;
      readonly workType?: 'feature' | 'bug' | 'maintenance' | 'exploration';
      readonly goal?: string;
      readonly callMode?: 'personal_subscription' | 'team_api';
      readonly ticketBody?: string;
    },
    ctx: McpToolExecutionContext,
  ) => Promise<McpWorkSummary>;
  readonly getWork: (workId: string, ctx: McpToolExecutionContext) => Promise<McpWorkSummary | null>;
  readonly listWorks: (
    options: { readonly cursor?: string; readonly limit: number },
    ctx: McpToolExecutionContext,
  ) => Promise<{
    readonly items: readonly McpWorkSummary[];
    readonly nextCursor: string | null;
    readonly hasMore: boolean;
  }>;
  readonly answerQuestion: (
    input: { readonly workId: string; readonly questionId: string; readonly answer: string },
    ctx: McpToolExecutionContext,
  ) => Promise<{
    readonly workId: string;
    readonly questionId: string;
    readonly recorded: boolean;
    readonly actorDisplay: string;
  }>;
  readonly getSpecLayer: (specLayerId: string, ctx: McpToolExecutionContext) => Promise<McpSpecLayerSummary | null>;
  readonly readDataRef: (dataRef: string, ctx: McpToolExecutionContext) => Promise<McpDataRefContent | null>;
  readonly revokeAuthorization: (
    input: { readonly authorizationRecordId: string; readonly reason: string },
    ctx: McpToolExecutionContext,
  ) => Promise<{ readonly authorizationRecordId: string; readonly revoked: boolean; readonly actorDisplay: string }>;
}

function toTaskHandle(work: McpWorkSummary, workbenchBaseUrl: string) {
  const status = mapWorkStatusToMcpTaskStatus(work.status);
  return {
    taskId: work.id,
    status,
    workStatus: work.status,
    pollIntervalMs: status === 'working' ? 2000 : 5000,
    ...(status === 'input_required'
      ? { workbenchUrl: `${workbenchBaseUrl.replace(/\/$/, '')}/workbench/works/${encodeURIComponent(work.id)}` }
      : {}),
    createdAt: work.createdAt,
    updatedAt: work.updatedAt,
  };
}

/**
 * Creates the full M1 MCP tool suite across `work`, `spec`, `data`, and `admin` groups:
 * - Query tools: `orchestration.get_work`, `orchestration.list_works`, `orchestration.get_task_status`, `spec.get_spec_layer`
 * - Operation tools: `orchestration.start_work`, `orchestration.answer_question`
 * - Human confirmation boundary tools: `spec.approve_spec_layer`, `orchestration.approve_gate` (NEVER approve directly!)
 * - Data tools: `orchestration.read_data_ref` (tags untrusted data explicitly)
 * - Admin tools: `identity.revoke_authorization` (ONLY exposed on `/api/entry/v1/mcp/admin`, NEVER on default endpoint!)
 */
export function createM1McpTools(deps: M1McpToolDependencies): readonly McpToolDefinition[] {
  const workbenchBaseUrl = deps.workbenchBaseUrl ?? 'https://workbench.fasrun.local';

  return [
    {
      name: 'orchestration.get_work',
      group: 'work',
      title: 'Get Work Details',
      description:
        'Fetch work details and live MCP task status; ticket body and external fields carry untrusted labels.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z.object({ workId: z.string().min(1) }).strict(),
      outputSchema: z.object({
        id: z.string(),
        projectId: z.string(),
        teamId: z.string().nullable().optional(),
        repo: z.string().nullable().optional(),
        title: z.string(),
        workType: z.string().optional(),
        status: z.string(),
        phase: z.string(),
        task: McpTaskHandleSchema,
        ticketTitle: UntrustedTaggedValueSchema.optional(),
        ticketBody: UntrustedTaggedValueSchema.optional(),
        externalFields: UntrustedTaggedValueSchema.optional(),
      }),
      async execute(input, ctx) {
        const workId = String(input['workId']);
        const work = await deps.getWork(workId, ctx);
        if (!work) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Work "${workId}" not found`);
        }
        return {
          id: work.id,
          projectId: work.projectId,
          ...(work.teamId !== undefined ? { teamId: work.teamId } : {}),
          ...(work.repo !== undefined ? { repo: work.repo } : {}),
          title: work.title,
          ...(work.workType !== undefined ? { workType: work.workType } : {}),
          status: work.status,
          phase: work.phase,
          task: toTaskHandle(work, workbenchBaseUrl),
          ...(work.ticketTitle !== undefined
            ? { ticketTitle: tagUntrustedField(work.ticketTitle, 'external_ticket') }
            : {}),
          ...(work.ticketBody !== undefined
            ? { ticketBody: tagUntrustedField(work.ticketBody, 'external_ticket') }
            : {}),
          ...(work.externalFields !== undefined
            ? { externalFields: tagUntrustedField(work.externalFields, 'external_system') }
            : {}),
        };
      },
    },
    {
      name: 'orchestration.list_works',
      group: 'work',
      title: 'List Works',
      description: 'List works in the current organization with cursor pagination and live MCP task status.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z
        .object({
          cursor: z.string().min(1).optional(),
          limit: z.number().int().min(1).max(100).default(20),
        })
        .strict(),
      outputSchema: z.object({
        items: z.array(
          z.object({
            id: z.string(),
            projectId: z.string(),
            title: z.string(),
            status: z.string(),
            taskStatus: z.string(),
          }),
        ),
        nextCursor: z.string().nullable(),
        hasMore: z.boolean(),
      }),
      async execute(input, ctx) {
        const cursor = typeof input['cursor'] === 'string' ? input['cursor'] : undefined;
        const limit = typeof input['limit'] === 'number' ? input['limit'] : 20;
        const page = await deps.listWorks({ ...(cursor ? { cursor } : {}), limit }, ctx);
        return {
          items: page.items.map((w) => ({
            id: w.id,
            projectId: w.projectId,
            title: w.title,
            status: w.status,
            taskStatus: mapWorkStatusToMcpTaskStatus(w.status),
          })),
          nextCursor: page.nextCursor,
          hasMore: page.hasMore,
        };
      },
    },
    {
      name: 'orchestration.get_task_status',
      group: 'work',
      title: 'Poll Long-Running Task Handle',
      description: 'Poll an MCP long-running task handle by taskId (wrk_...) without keeping a persistent connection.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z.object({ taskId: z.string().min(1) }).strict(),
      outputSchema: McpTaskHandleSchema,
      async execute(input, ctx) {
        const taskId = String(input['taskId']);
        const work = await deps.getWork(taskId, ctx);
        if (!work) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Task/Work "${taskId}" not found`);
        }
        return toTaskHandle(work, workbenchBaseUrl);
      },
    },
    {
      name: 'orchestration.start_work',
      group: 'work',
      title: 'Start Work (Long-Running Task)',
      description: 'Start a new work and return an MCP long-running task handle synced to work status.',
      permission: 'work.create',
      risk: { readOnly: false, destructive: false, idempotent: false },
      inputSchema: z
        .object({
          projectId: z.string().min(1),
          title: z.string().min(1),
          teamId: z.string().min(1).optional(),
          repo: z.string().min(1).optional(),
          workType: z.enum(['feature', 'bug', 'maintenance', 'exploration']).optional(),
          goal: z.string().min(1).optional(),
          callMode: z.enum(['personal_subscription', 'team_api']).optional(),
          ticketBody: z.string().optional(),
        })
        .strict(),
      outputSchema: z.object({
        task: McpTaskHandleSchema,
        work: z.object({
          id: z.string(),
          projectId: z.string(),
          teamId: z.string().nullable().optional(),
          repo: z.string().nullable().optional(),
          title: z.string(),
          workType: z.string().optional(),
          status: z.string(),
          phase: z.string(),
        }),
        actorDisplay: z.string(),
      }),
      async execute(input, ctx) {
        const projectId = String(input['projectId']);
        const title = String(input['title']);
        const teamId = typeof input['teamId'] === 'string' ? input['teamId'] : undefined;
        const repo = typeof input['repo'] === 'string' ? input['repo'] : undefined;
        const workType =
          input['workType'] === 'feature' ||
          input['workType'] === 'bug' ||
          input['workType'] === 'maintenance' ||
          input['workType'] === 'exploration'
            ? input['workType']
            : undefined;
        const goal = typeof input['goal'] === 'string' ? input['goal'] : undefined;
        const callMode =
          input['callMode'] === 'personal_subscription' || input['callMode'] === 'team_api'
            ? input['callMode']
            : undefined;
        const ticketBody = typeof input['ticketBody'] === 'string' ? input['ticketBody'] : undefined;
        const work = await deps.startWork(
          {
            projectId,
            title,
            ...(teamId !== undefined ? { teamId } : {}),
            ...(repo !== undefined ? { repo } : {}),
            ...(workType !== undefined ? { workType } : {}),
            ...(goal !== undefined ? { goal } : {}),
            ...(callMode !== undefined ? { callMode } : {}),
            ...(ticketBody !== undefined ? { ticketBody } : {}),
          },
          ctx,
        );
        return {
          task: toTaskHandle(work, workbenchBaseUrl),
          work: {
            id: work.id,
            projectId: work.projectId,
            ...(work.teamId !== undefined ? { teamId: work.teamId } : {}),
            ...(work.repo !== undefined ? { repo: work.repo } : {}),
            title: work.title,
            ...(work.workType !== undefined ? { workType: work.workType } : {}),
            status: work.status,
            phase: work.phase,
          },
          actorDisplay: ctx.actorDisplay,
        };
      },
    },
    {
      name: 'orchestration.answer_question',
      group: 'work',
      title: 'Answer Clarification Question',
      description: 'Submit an answer to a pending clarification question on a work.',
      permission: 'work.answer',
      risk: { readOnly: false, destructive: false, idempotent: false },
      inputSchema: z
        .object({
          workId: z.string().min(1),
          questionId: z.string().min(1),
          answer: z.string().min(1),
        })
        .strict(),
      outputSchema: z.object({
        workId: z.string(),
        questionId: z.string(),
        recorded: z.boolean(),
        actorDisplay: z.string(),
      }),
      async execute(input, ctx) {
        return deps.answerQuestion(
          {
            workId: String(input['workId']),
            questionId: String(input['questionId']),
            answer: String(input['answer']),
          },
          ctx,
        );
      },
    },
    {
      name: 'orchestration.approve_gate',
      group: 'work',
      title: 'Request Human Gate Approval (Workbench Only)',
      description: 'Never approves directly; returns input_required with a workbench URL for human confirmation.',
      permission: 'work.intervene',
      risk: { readOnly: false, destructive: false, idempotent: true },
      requiresHumanConfirmation: true,
      inputSchema: z.object({ workId: z.string().min(1), stepId: z.string().min(1) }).strict(),
      outputSchema: HumanConfirmationRequiredSchema,
      execute(input) {
        const workId = String(input['workId']);
        return Promise.resolve({
          status: 'input_required' as const,
          requiresHumanConfirmation: true as const,
          action: 'orchestration.approve_gate',
          resourceId: workId,
          workbenchUrl: `${workbenchBaseUrl.replace(/\/$/, '')}/workbench/works/${encodeURIComponent(workId)}/gates`,
          message: 'Human confirmation required in workbench.',
        });
      },
    },
    {
      name: 'spec.get_spec_layer',
      group: 'spec',
      title: 'Get Spec Layer',
      description: 'Read a specification layer; unconfirmed drafts are explicitly tagged as untrusted.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z.object({ specLayerId: z.string().min(1) }).strict(),
      outputSchema: z.object({
        id: z.string(),
        workId: z.string(),
        layer: z.enum(['requirements', 'design', 'tasks']),
        version: z.number().int(),
        status: z.string(),
        content: z.object({
          value: z.string(),
          trust: z.enum(['untrusted', 'confirmed']),
          source: z.string(),
        }),
        prUrl: z.string().nullable().optional(),
      }),
      async execute(input, ctx) {
        const specLayerId = String(input['specLayerId']);
        const spec = await deps.getSpecLayer(specLayerId, ctx);
        if (!spec) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Spec layer "${specLayerId}" not found`);
        }
        const confirmed = spec.status === 'approved';
        return {
          id: spec.id,
          workId: spec.workId,
          layer: spec.layer,
          version: spec.version,
          status: spec.status,
          content: confirmed
            ? { value: spec.content, trust: 'confirmed' as const, source: 'spec_layer' }
            : tagUntrustedField(spec.content, 'spec_draft'),
          ...(spec.prUrl !== undefined ? { prUrl: spec.prUrl } : {}),
        };
      },
    },
    {
      name: 'spec.approve_spec_layer',
      group: 'spec',
      title: 'Request Spec Approval (Workbench Only)',
      description:
        'Never approves a spec layer directly; returns input_required with a workbench URL for human review.',
      permission: 'spec.approve_requirements',
      risk: { readOnly: false, destructive: false, idempotent: true },
      requiresHumanConfirmation: true,
      inputSchema: z.object({ specLayerId: z.string().min(1) }).strict(),
      outputSchema: HumanConfirmationRequiredSchema,
      execute(input) {
        const specLayerId = String(input['specLayerId']);
        return Promise.resolve({
          status: 'input_required' as const,
          requiresHumanConfirmation: true as const,
          action: 'spec.approve_spec_layer',
          resourceId: specLayerId,
          workbenchUrl: `${workbenchBaseUrl.replace(/\/$/, '')}/workbench/specs/${encodeURIComponent(specLayerId)}/review`,
          message: 'Spec approval must be completed by a human reviewer in the workbench or PR.',
        });
      },
    },
    {
      name: 'orchestration.read_data_ref',
      group: 'data',
      title: 'Read Data Object Reference',
      description:
        'Read a data_ref payload with explicit trust metadata; external/ticket data always carries untrusted labels.',
      permission: 'work.view',
      risk: { readOnly: true, destructive: false, idempotent: true },
      inputSchema: z.object({ dataRef: z.string().min(1) }).strict(),
      outputSchema: z.object({
        dataRef: z.string(),
        data: z.object({
          value: z.unknown(),
          trust: z.enum(['untrusted', 'confirmed', 'system']),
          source: z.string(),
        }),
      }),
      async execute(input, ctx) {
        const dataRef = String(input['dataRef']);
        const obj = await deps.readDataRef(dataRef, ctx);
        if (!obj) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Data reference "${dataRef}" not found`);
        }
        return {
          dataRef: obj.dataRef,
          data:
            obj.trust === 'untrusted'
              ? tagUntrustedField(obj.content, obj.source)
              : { value: obj.content, trust: obj.trust, source: obj.source },
        };
      },
    },
    {
      name: 'identity.revoke_authorization',
      group: 'admin',
      title: 'Revoke Authorization Record (Admin)',
      description: 'Admin-only tool to revoke an authorization record; exposed strictly under /api/entry/v1/mcp/admin.',
      permission: 'member.manage',
      risk: { readOnly: false, destructive: true, idempotent: true },
      inputSchema: z
        .object({
          authorizationRecordId: z.string().min(1),
          reason: z.string().min(1),
        })
        .strict(),
      outputSchema: z.object({
        authorizationRecordId: z.string(),
        revoked: z.boolean(),
        actorDisplay: z.string(),
      }),
      async execute(input, ctx) {
        return deps.revokeAuthorization(
          {
            authorizationRecordId: String(input['authorizationRecordId']),
            reason: String(input['reason']),
          },
          ctx,
        );
      },
    },
  ];
}
