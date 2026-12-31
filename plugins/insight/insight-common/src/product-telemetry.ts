// Product event whitelist schema & 3-level self-hosted product telemetry contracts (SF-8 T007, D-7, R-insight-004, TC-INS-002).
// Strictly separated from OpenTelemetry operational observability (telemetry.ts).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { z } from 'zod';
import { USAGE_WORK_SCALES, USAGE_WORK_TYPES } from './usage.js';

export const PRODUCT_TELEMETRY_ENDPOINT = 'https://telemetry.fasrun.dev' as const;
export const PRODUCT_TELEMETRY_LEVELS = [0, 1, 2] as const;
export type ProductTelemetryLevel = (typeof PRODUCT_TELEMETRY_LEVELS)[number];

export const PRODUCT_EVENT_RETENTION_DEFAULT_DAYS = 90 as const;
export const LEVEL1_MIN_GROUP_MEMBERS = 5 as const;

export const TELEMETRY_DEPLOYMENT_MODES = ['self_hosted', 'fasrun_team'] as const;
export type TelemetryDeploymentMode = (typeof TELEMETRY_DEPLOYMENT_MODES)[number];

export const TELEMETRY_REPORT_STATUSES = ['preview', 'sent', 'dropped_unreachable', 'skipped_disabled'] as const;
export type TelemetryReportStatus = (typeof TELEMETRY_REPORT_STATUSES)[number];

export const PRODUCT_EVENT_NAMES = [
  'work.created',
  'work.completed',
  'work.taken_over',
  'work.needs_human',
  'spec.confirmed',
  'spec.modified_after_confirm',
  'gate.responded',
  'todo.answered',
  'usage.viewed',
  'usage.exported',
  'assistant.queried',
  'mcp.tool_called',
  'cli.command_executed',
  'schedule.triggered',
  'drift.scanned',
  'work_feedback_submitted',
] as const;
export type ProductEventName = (typeof PRODUCT_EVENT_NAMES)[number];

export const PRODUCT_EVENT_FEEDBACK_RATINGS = ['satisfied', 'unsatisfied'] as const;
export type ProductEventFeedbackRating = (typeof PRODUCT_EVENT_FEEDBACK_RATINGS)[number];

export const PRODUCT_EVENT_CHANNELS = [
  'workbench',
  'jira',
  'github',
  'feishu',
  'cli',
  'mcp',
  'schedule',
  'api',
] as const;
export type ProductEventChannel = (typeof PRODUCT_EVENT_CHANNELS)[number];

export const PRODUCT_EVENT_RESULT_CODES = ['ok', 'needs_human', 'rejected', 'failed', 'cancelled'] as const;
export type ProductEventResultCode = (typeof PRODUCT_EVENT_RESULT_CODES)[number];

export const PRODUCT_EVENT_ROLE_CODES = [
  'org_admin',
  'team_lead',
  'member',
  'viewer',
  'platform_admin',
  'platform_auditor',
  'operator',
  'service_account',
] as const;
export type ProductEventRoleCode = (typeof PRODUCT_EVENT_ROLE_CODES)[number];

const PREFIXED_ID_REGEX = /^[a-z]{2,4}_[0-9A-HJKMNP-TV-Z]{26}$/;
const ORG_ID_REGEX = /^org_[0-9A-HJKMNP-TV-Z]{26}$/;
const TEAM_ID_REGEX = /^tem_[0-9A-HJKMNP-TV-Z]{26}$/;
const WORK_ID_REGEX = /^wrk_[0-9A-HJKMNP-TV-Z]{26}$/;
const ISO_TIMESTAMP_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Strict whitelist schema for insight.product_event.
 * ONLY permits typed prefixed IDs, closed enums, finite numbers, and ISO-8601 timestamps.
 * ANY free-text field (ticket body, code, spec text, prompt, title, message, arbitrary metadata) is REJECTED.
 */
export const ProductEventInputSchema = z
  .object({
    orgId: z.string().regex(ORG_ID_REGEX, 'orgId must be a valid org_ ULID'),
    eventName: z.enum(PRODUCT_EVENT_NAMES),
    actorId: z.string().regex(PREFIXED_ID_REGEX, 'actorId must be a valid prefixed ULID').nullable().optional(),
    teamId: z.string().regex(TEAM_ID_REGEX, 'teamId must be a valid tem_ ULID').nullable().optional(),
    workId: z.string().regex(WORK_ID_REGEX, 'workId must be a valid wrk_ ULID').nullable().optional(),
    channel: z.enum(PRODUCT_EVENT_CHANNELS),
    workType: z.enum(USAGE_WORK_TYPES).nullable().optional(),
    workScale: z.enum(USAGE_WORK_SCALES).nullable().optional(),
    roleCode: z.enum(PRODUCT_EVENT_ROLE_CODES).nullable().optional(),
    resultCode: z.enum(PRODUCT_EVENT_RESULT_CODES).default('ok'),
    feedbackRating: z.enum(PRODUCT_EVENT_FEEDBACK_RATINGS).nullable().optional(),
    durationMs: z.number().int().min(0).max(86_400_000).nullable().optional(),
    tokenCount: z.number().int().min(0).max(100_000_000).nullable().optional(),
    numericValue: z.number().finite().min(0).max(1_000_000_000).nullable().optional(),
    occurredAt: z.string().regex(ISO_TIMESTAMP_REGEX, 'occurredAt must be an ISO-8601 UTC timestamp').optional(),
  })
  .strict();

export type ProductEventInput = z.infer<typeof ProductEventInputSchema>;

export interface ProductEventRecord {
  readonly id: string;
  readonly orgId: string;
  readonly eventName: ProductEventName;
  readonly actorId: string | null;
  readonly teamId: string | null;
  readonly workId: string | null;
  readonly channel: ProductEventChannel;
  readonly workType: (typeof USAGE_WORK_TYPES)[number] | null;
  readonly workScale: (typeof USAGE_WORK_SCALES)[number] | null;
  readonly roleCode: ProductEventRoleCode | null;
  readonly resultCode: ProductEventResultCode;
  readonly feedbackRating?: ProductEventFeedbackRating | null;
  readonly durationMs: number | null;
  readonly tokenCount: number | null;
  readonly numericValue: number | null;
  readonly occurredAt: string;
  readonly createdAt: string;
  readonly createdBy: string;
}

/** Validates a product event against the strict whitelist; rejects any free text or unknown field with 422 insight.product_event_text_forbidden. */
export function validateProductEventInput(raw: unknown): ProductEventInput {
  const parsed = ProductEventInputSchema.safeParse(raw);
  if (!parsed.success) {
    const issueSummary = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `Product event rejected by strict whitelist schema (free text and unknown fields are forbidden): ${issueSummary}`,
      {
        errorCode: 'insight.product_event_text_forbidden',
        issues: parsed.error.issues,
      },
    );
  }
  return parsed.data;
}

export const TelemetryLevelSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);

export const UpdateTelemetryConfigInputSchema = z
  .object({
    level: TelemetryLevelSchema,
    endpoint: z.string().min(1).max(255).optional(),
    dataAgreementRef: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/, 'dataAgreementRef must be a valid agreement reference code')
      .nullable()
      .optional(),
    dataAgreementSignedAt: z.string().regex(ISO_TIMESTAMP_REGEX).nullable().optional(),
    hmacKeyRef: z
      .string()
      .regex(/^[a-z0-9][a-z0-9._/-]{1,127}$/, 'hmacKeyRef must be a valid key reference')
      .optional(),
  })
  .strict();
export type UpdateTelemetryConfigInput = z.infer<typeof UpdateTelemetryConfigInputSchema>;

export interface TelemetryConfigRecord {
  readonly id: string;
  readonly level: ProductTelemetryLevel;
  readonly endpoint: typeof PRODUCT_TELEMETRY_ENDPOINT;
  readonly endpointReadOnly: true;
  readonly dataAgreementRef: string | null;
  readonly dataAgreementSignedAt: string | null;
  readonly hmacKeyRef: string;
  readonly deploymentMode: TelemetryDeploymentMode;
  readonly updatedAt: string;
  readonly updatedBy: string;
  readonly version: number;
}

export interface TelemetryGroupSnapshot {
  /** Member count in the group (team/org). Groups with memberCount < 5 are strictly suppressed at Level 1. */
  readonly memberCount: number;
  readonly completedWorkCount: number;
  readonly systemCompletionRate: number;
  readonly humanTakeoverRate: number;
  readonly activeMemberCount: number;
}

export const TelemetryGroupSnapshotSchema = z
  .object({
    memberCount: z.number().int().min(0),
    completedWorkCount: z.number().int().min(0),
    systemCompletionRate: z.number().min(0).max(1),
    humanTakeoverRate: z.number().min(0).max(1),
    activeMemberCount: z.number().int().min(0),
  })
  .strict();

// Only the local preview endpoint may select Level 1 independently of the saved policy.
export const Level1PreviewSchema = z.object({ level: z.literal(1) }).strict();
export const TelemetryReportRequestSchema = z
  .object({
    periodStart: z.string().regex(ISO_TIMESTAMP_REGEX).optional(),
    periodEnd: z.string().regex(ISO_TIMESTAMP_REGEX).optional(),
    productVersion: z
      .string()
      .regex(/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$/)
      .optional(),
    enabledFeatures: z
      .array(z.string().regex(/^[a-z][a-z0-9._-]{1,47}$/))
      .max(64)
      .optional(),
    groupSnapshots: z.array(TelemetryGroupSnapshotSchema).max(500).optional(),
  })
  .strict();
export type TelemetryReportRequest = z.infer<typeof TelemetryReportRequestSchema>;

export type DeploymentSizeBucket = '1-10' | '11-50' | '51-200' | '201+';

export interface TelemetryLevel1GroupAggregate {
  readonly sizeBucket: '5-10' | '11-25' | '26-50' | '51+';
  readonly memberCount: number;
  readonly completedWorkCount: number;
  readonly systemCompletionRate: number;
  readonly humanTakeoverRate: number;
  readonly activeMemberRatio: number;
}

export interface TelemetryLevel1Payload {
  readonly schemaVersion: 1;
  readonly level: 1;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly productVersion: string;
  readonly deploymentSizeBucket: DeploymentSizeBucket;
  readonly enabledFeatures: readonly string[];
  readonly minGroupMemberThreshold: typeof LEVEL1_MIN_GROUP_MEMBERS;
  readonly suppressedGroupCount: number;
  readonly includedGroupCount: number;
  readonly groups: readonly TelemetryLevel1GroupAggregate[];
  readonly totals: {
    readonly totalIncludedMembers: number;
    readonly completedWorkCount: number;
  };
}

export interface PseudonymizedProductEvent {
  readonly eventId: string;
  readonly pseudonymOrgId: string;
  readonly pseudonymActorId: string | null;
  readonly pseudonymTeamId: string | null;
  readonly eventName: ProductEventName;
  readonly channel: ProductEventChannel;
  readonly workType: (typeof USAGE_WORK_TYPES)[number] | null;
  readonly workScale: (typeof USAGE_WORK_SCALES)[number] | null;
  readonly roleCode: ProductEventRoleCode | null;
  readonly resultCode: ProductEventResultCode;
  readonly feedbackRating?: ProductEventFeedbackRating | null;
  readonly durationMs: number | null;
  readonly tokenCount: number | null;
  readonly numericValue: number | null;
  readonly occurredAt: string;
}

export interface TelemetryLevel2Payload {
  readonly schemaVersion: 1;
  readonly level: 2;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly productVersion: string;
  readonly dataAgreementRef: string;
  readonly pseudonymizationAlgorithm: 'HMAC-SHA256';
  readonly eventCount: number;
  readonly events: readonly PseudonymizedProductEvent[];
}

export type TelemetryReportPayload = TelemetryLevel1Payload | TelemetryLevel2Payload | null;

export interface TelemetryReportRecord {
  readonly id: string;
  readonly level: ProductTelemetryLevel;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly status: TelemetryReportStatus;
  readonly endpoint: typeof PRODUCT_TELEMETRY_ENDPOINT;
  readonly payload: TelemetryReportPayload;
  readonly suppressedGroupCount: number;
  readonly eventCount: number;
  readonly sentAt: string | null;
  readonly errorCode: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export function classifyDeploymentSizeBucket(totalMembers: number): DeploymentSizeBucket {
  if (totalMembers <= 10) return '1-10';
  if (totalMembers <= 50) return '11-50';
  if (totalMembers <= 200) return '51-200';
  return '201+';
}

export function classifyGroupSizeBucket(memberCount: number): '5-10' | '11-25' | '26-50' | '51+' {
  if (memberCount <= 10) return '5-10';
  if (memberCount <= 25) return '11-25';
  if (memberCount <= 50) return '26-50';
  return '51+';
}

/** Builds a Level 1 weekly summary payload, strictly suppressing every group with memberCount < 5 and excluding all text fields. */
export function buildLevel1TelemetryPayload(input: {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly productVersion: string;
  readonly enabledFeatures: readonly string[];
  readonly groupSnapshots: readonly TelemetryGroupSnapshot[];
}): TelemetryLevel1Payload {
  let suppressedGroupCount = 0;
  const included: TelemetryLevel1GroupAggregate[] = [];
  let totalAllMembers = 0;
  let totalIncludedMembers = 0;
  let completedWorkCount = 0;

  for (const group of input.groupSnapshots) {
    totalAllMembers += group.memberCount;
    if (group.memberCount < LEVEL1_MIN_GROUP_MEMBERS) {
      suppressedGroupCount += 1;
      continue;
    }
    const activeRatio =
      group.memberCount > 0
        ? Math.min(1, Math.round((group.activeMemberCount / group.memberCount) * 10000) / 10000)
        : 0;
    included.push({
      sizeBucket: classifyGroupSizeBucket(group.memberCount),
      memberCount: group.memberCount,
      completedWorkCount: group.completedWorkCount,
      systemCompletionRate: Math.round(group.systemCompletionRate * 10000) / 10000,
      humanTakeoverRate: Math.round(group.humanTakeoverRate * 10000) / 10000,
      activeMemberRatio: activeRatio,
    });
    totalIncludedMembers += group.memberCount;
    completedWorkCount += group.completedWorkCount;
  }

  return {
    schemaVersion: 1,
    level: 1,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    productVersion: input.productVersion,
    deploymentSizeBucket: classifyDeploymentSizeBucket(totalAllMembers),
    enabledFeatures: [...new Set(input.enabledFeatures)].sort(),
    minGroupMemberThreshold: LEVEL1_MIN_GROUP_MEMBERS,
    suppressedGroupCount,
    includedGroupCount: included.length,
    groups: included,
    totals: {
      totalIncludedMembers,
      completedWorkCount,
    },
  };
}
