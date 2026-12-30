// Pre-authorized DBOS scheduled task rule service: cron validation, service-account + team_api trigger, skip-if-active, and team pending-limit pause (SF-8 T004, D-4, R-orchestration-010.S1, TC-ID-003).
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type { TeamPendingCapacityResult, WorkTriggerSource } from '@fasrun/plugin-entry-common';
import { PERMISSION_MATRIX_VERSION } from '@fasrun/plugin-identity-common';
import type { AuthorizationService } from '@fasrun/plugin-identity-node';
import {
  computeStructureSignature,
  CreateScheduleRuleInputSchema,
  UpdateScheduleRuleInputSchema,
  type WorkRecord,
  type ScheduleRuleRecord,
  type ScheduleTriggerOutcome,
} from '@fasrun/plugin-orchestration-common';
import type { ScheduleRuleService } from '@fasrun/plugin-orchestration-node';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import { buildDefaultFrontPhasePlan } from './intake-service.js';

const TERMINAL_WORK_STATUSES = new Set(['completed', 'failed', 'cancelled']);

function parseCron(expr: string) {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return;
  const sets: Set<number>[] = [];
  const bounds = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 7],
  ] as const;
  for (const [index, [min, max]] of bounds.entries()) {
    const values = new Set<number>();
    for (const part of fields[index]!.split(',')) {
      const match = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(part);
      if (!match || (match[1] === '*' && match[2])) return;
      const start = match[1] === '*' ? min : Number(match[1]);
      const end = Number(match[2] ?? (match[1] === '*' || match[3] ? max : start));
      const step = Number(match[3] ?? 1);
      if (start < min || start > end || end > max || step < 1 || !Number.isSafeInteger(step)) return;
      for (let v = start; v <= end; v += step) values.add(index === 4 && v === 7 ? 0 : v);
    }
    sets.push(values);
  }
  return { sets, fields };
}
export function isValidCronExpression(expr: string) {
  return !!parseCron(expr);
}
function formatter(timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  });
}
export function matchesCronAt(expr: string, date: Date, timezone: string) {
  const parsed = parseCron(expr);
  if (!parsed || !Number.isFinite(date.getTime())) return false;
  try {
    const parts = Object.fromEntries(
      formatter(timezone)
        .formatToParts(date)
        .map((p) => [p.type, Number(p.value)]),
    );
    const dow = new Date(Date.UTC(parts['year']!, parts['month']! - 1, parts['day'])).getUTCDay();
    const { sets, fields } = parsed;
    const domOk = sets[2]!.has(parts['day']!),
      dowOk = sets[4]!.has(dow);
    // Cron uses OR when both day fields are restricted.
    return (
      sets[0]!.has(parts['minute']!) &&
      sets[1]!.has(parts['hour']!) &&
      sets[3]!.has(parts['month']!) &&
      (fields[2]!.startsWith('*') || fields[4]!.startsWith('*') ? domOk && dowOk : domOk || dowOk)
    );
  } catch {
    return false;
  }
}
export function scheduleDue(
  rule: Pick<ScheduleRuleRecord, 'enabled' | 'lastTriggeredAt' | 'cronExpr' | 'timezone'>,
  now: Date,
) {
  return (
    rule.enabled &&
    (!rule.lastTriggeredAt ||
      Math.floor(Date.parse(rule.lastTriggeredAt) / 60000) !== Math.floor(now.getTime() / 60000)) &&
    matchesCronAt(rule.cronExpr, now, rule.timezone)
  );
}

export interface CreateScheduleRuleServiceOptions {
  readonly getOrganizationTimezone?: (orgId: string) => Promise<string | undefined>;
  readonly onWorkCreated?: (work: WorkRecord, rule: ScheduleRuleRecord) => Promise<void>;
  readonly resolveWorkflow?: (rule: ScheduleRuleRecord) => Promise<string | undefined>;
  readonly repository: OrchestrationRepository;
  readonly authorizationService: AuthorizationService;
  readonly audit: AuditService;
  /** Verifies that `serviceAccountId` exists and is active in `orgId`. */
  readonly verifyActiveServiceAccount?: (orgId: string, serviceAccountId: string, teamId: string) => Promise<boolean>;
  /** Checks whether `teamId` still has pending-decision capacity for scheduled works. */
  readonly checkTeamPendingCapacity?: (
    orgId: string,
    teamId: string,
    triggerSource: WorkTriggerSource,
  ) => Promise<TeamPendingCapacityResult>;
  readonly clock?: () => Date;
}

export function createScheduleRuleService(options: CreateScheduleRuleServiceOptions): ScheduleRuleService {
  const clock = options.clock ?? (() => new Date());
  const verifyActiveServiceAccount = options.verifyActiveServiceAccount ?? (() => Promise.resolve(true));

  const assertCronAndServiceAccount = async (
    orgId: string,
    cronExpr: string,
    serviceAccountId: string,
    teamId: string,
    timezone: string,
  ) => {
    try {
      formatter(timezone);
    } catch {
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '无效时区');
    }
    if (!isValidCronExpression(cronExpr)) {
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Invalid 5-field cron expression "${cronExpr}"`, {
        cronExpr,
        problemCode: 'orchestration.invalid_cron_expr',
      });
    }
    const saActive = await verifyActiveServiceAccount(orgId, serviceAccountId, teamId);
    if (!saActive) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Service account "${serviceAccountId}" does not exist or is deactivated`,
        {
          serviceAccountId,
          problemCode: 'orchestration.invalid_service_account',
        },
      );
    }
  };

  return {
    async createRule(input): Promise<ScheduleRuleRecord> {
      const parsed = CreateScheduleRuleInputSchema.parse(input.payload);
      const timezone = parsed.timezone ?? (await options.getOrganizationTimezone?.(input.orgId)) ?? 'Asia/Shanghai';
      await assertCronAndServiceAccount(input.orgId, parsed.cronExpr, parsed.serviceAccountId, parsed.teamId, timezone);

      // Creating a schedule rule by a team lead serves as explicit pre-authorization (R-orchestration-010.S1).
      const preAuth = await options.authorizationService.createRecord({
        orgId: input.orgId,
        policyVersion: PERMISSION_MATRIX_VERSION,
        scopeType: 'team',
        scopeRefId: parsed.teamId,
        requestStrength: 'explicit',
        matchedRule: 'builtin.automation.manage',
        principalId: input.actorId,
        source: 'schedule_pre_authorization',
        grantedPermissions: ['work.create', 'work.view'],
        receiveScope: [parsed.teamId, parsed.projectId],
        actorId: input.actorId,
        requestId: input.requestId,
      });

      const created = await options.repository.insertScheduleRule({
        orgId: input.orgId,
        teamId: parsed.teamId,
        projectId: parsed.projectId,
        repo: parsed.repo,
        name: parsed.name,
        cronExpr: parsed.cronExpr,
        timezone,
        processTemplateId: parsed.processTemplateId ?? null,
        serviceAccountId: parsed.serviceAccountId,
        enabled: parsed.enabled,
        preAuthorizedBy: input.actorId,
        preAuthorizationRecordId: preAuth.id,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.schedule_rule_created',
        {
          ruleId: created.id,
          teamId: created.teamId,
          projectId: created.projectId,
          repo: created.repo,
          cronExpr: created.cronExpr,
          serviceAccountId: created.serviceAccountId,
          preAuthorizedBy: created.preAuthorizedBy,
          preAuthorizationRecordId: created.preAuthorizationRecordId,
        },
      );

      return created;
    },

    getRule(orgId, ruleId): Promise<ScheduleRuleRecord | undefined> {
      return options.repository.getScheduleRuleById(orgId, ruleId);
    },

    listRules(orgId, filter): Promise<readonly ScheduleRuleRecord[]> {
      return options.repository.listScheduleRules(orgId, filter);
    },

    async deleteRule({ orgId, ruleId, actorId, requestId }) {
      if (!(await options.repository.deleteScheduleRule(orgId, ruleId)))
        throw new FasrunError(ErrorCodes.NOT_FOUND, '规则不存在');
      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.schedule_rule.deleted', { ruleId });
    },
    async updateRule(input): Promise<ScheduleRuleRecord> {
      const existing = await options.repository.getScheduleRuleById(input.orgId, input.ruleId);
      if (!existing) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Schedule rule "${input.ruleId}" not found`, {
          ruleId: input.ruleId,
          problemCode: 'orchestration.schedule_rule_not_found',
        });
      }

      const parsed = UpdateScheduleRuleInputSchema.parse(input.payload);
      const nextCron = parsed.cronExpr ?? existing.cronExpr;
      const nextSa = parsed.serviceAccountId ?? existing.serviceAccountId;
      if (parsed.timezone !== undefined || parsed.cronExpr !== undefined || parsed.serviceAccountId !== undefined) {
        await assertCronAndServiceAccount(
          input.orgId,
          nextCron,
          nextSa,
          existing.teamId,
          parsed.timezone ?? existing.timezone,
        );
      }

      const updated = (await options.repository.updateScheduleRule({
        orgId: input.orgId,
        ruleId: existing.id,
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(parsed.cronExpr !== undefined ? { cronExpr: parsed.cronExpr } : {}),
        ...(parsed.timezone !== undefined ? { timezone: parsed.timezone } : {}),
        ...(parsed.processTemplateId !== undefined ? { processTemplateId: parsed.processTemplateId } : {}),
        ...(parsed.serviceAccountId !== undefined ? { serviceAccountId: parsed.serviceAccountId } : {}),
        ...(parsed.enabled !== undefined ? { enabled: parsed.enabled } : {}),
      }))!;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'orchestration.schedule_rule_updated',
        {
          ruleId: updated.id,
          enabled: updated.enabled,
          cronExpr: updated.cronExpr,
          serviceAccountId: updated.serviceAccountId,
        },
      );

      return updated;
    },

    async triggerScheduledRule(input): Promise<ScheduleTriggerOutcome> {
      const rule = await options.repository.getScheduleRuleById(input.orgId, input.ruleId);
      if (!rule) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Schedule rule "${input.ruleId}" not found`, {
          ruleId: input.ruleId,
          problemCode: 'orchestration.schedule_rule_not_found',
        });
      }
      const actorId = input.triggeredBy ?? rule.serviceAccountId;

      if (!rule.enabled) {
        const updatedRule =
          (await options.repository.recordScheduleRuleOutcome({
            orgId: input.orgId,
            ruleId: rule.id,
            lastSkipReason: 'rule_disabled',
          })) ?? rule;
        await options.audit.record(
          { orgId: input.orgId, actorId, requestId: input.requestId },
          'orchestration.schedule_rule_skipped_disabled',
          { ruleId: rule.id },
        );
        return {
          status: 'skipped_disabled',
          rule: updatedRule,
          reason: `Schedule rule "${rule.name}" is disabled`,
        };
      }

      // 1) Check team pending-decision cap -> pause scheduled trigger when limit reached (R-orchestration-010).
      if (options.checkTeamPendingCapacity) {
        const capacity = await options.checkTeamPendingCapacity(input.orgId, rule.teamId, 'scheduled');
        if (!capacity.allowed) {
          const updatedRule =
            (await options.repository.recordScheduleRuleOutcome({
              orgId: input.orgId,
              ruleId: rule.id,
              lastSkipReason: 'paused_by_pending_limit',
            })) ?? rule;
          await options.audit.record(
            { orgId: input.orgId, actorId, requestId: input.requestId },
            'orchestration.schedule_rule_paused_pending_limit',
            {
              ruleId: rule.id,
              teamId: rule.teamId,
              pendingCount: capacity.pendingCount,
              maxPendingDecisions: capacity.maxPendingDecisions,
            },
          );
          return {
            status: 'paused_by_pending_limit',
            rule: updatedRule,
            reason: capacity.reason,
          };
        }
      }

      // 2) Skip when the previous work created by this rule is still active (R-orchestration-010.S1, TC-ID-003).
      if (rule.lastWorkId) {
        const prevWork = await options.repository.findWorkById(input.orgId, rule.lastWorkId);
        if (prevWork && !TERMINAL_WORK_STATUSES.has(prevWork.status)) {
          const updatedRule =
            (await options.repository.recordScheduleRuleOutcome({
              orgId: input.orgId,
              ruleId: rule.id,
              lastSkipReason: 'previous_work_still_active',
            })) ?? rule;
          await options.audit.record(
            { orgId: input.orgId, actorId, requestId: input.requestId },
            'orchestration.schedule_rule_skipped_active_work',
            {
              ruleId: rule.id,
              activeWorkId: prevWork.id,
              activeWorkStatus: prevWork.status,
            },
          );
          return {
            status: 'skipped_previous_active',
            rule: updatedRule,
            activeWorkId: prevWork.id,
            reason: `Previous scheduled work "${prevWork.id}" is still active (status=${prevWork.status})`,
          };
        }
      }

      // 3) Verify service account is still active before triggering.
      const saActive = await verifyActiveServiceAccount(input.orgId, rule.serviceAccountId, rule.teamId);
      if (!saActive) {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Service account "${rule.serviceAccountId}" is deactivated and cannot trigger scheduled work`,
          {
            ruleId: rule.id,
            serviceAccountId: rule.serviceAccountId,
            problemCode: 'orchestration.service_account_deactivated',
          },
        );
      }

      // 4) Create scheduled work triggered by service account, strictly using team_api, citing pre-authorization record.
      const now = clock();
      const processTemplateId = rule.processTemplateId ?? (await options.resolveWorkflow?.(rule)) ?? null;
      const createdWork = await options.repository.insertWork({
        orgId: input.orgId,
        projectId: rule.projectId,
        sourceEventKey: `schedule:${rule.id}:${newId('evt')}`,
        title: `[定时] ${rule.name}`,
        workType: 'maintenance',
        source: 'scheduled',
        callMode: 'team_api',
        teamId: rule.teamId,
        repo: rule.repo,
        processTemplateId,
        scheduleRuleId: rule.id,
        status: options.onWorkCreated ? 'waiting_human_gate' : 'front_running',
        phase: 'front',
        triggerMemberId: rule.serviceAccountId,
        authorizationRecordId: rule.preAuthorizationRecordId,
        createdBy: rule.serviceAccountId,
      });

      const frontPlan = buildDefaultFrontPhasePlan(processTemplateId ?? 'wf-front-1.0.0');
      const frontCfv = await options.repository.appendControlFlowVersion({
        orgId: input.orgId,
        workId: createdWork.id,
        phase: 'front',
        source: 'workflow',
        planDocument: frontPlan,
        validationOk: true,
        validationIssues: [],
        structureSignature: computeStructureSignature(frontPlan),
        changeReason: `scheduled_rule_triggered:${rule.id}`,
        createdBy: rule.serviceAccountId,
      });
      const updatedWork =
        (await options.repository.updateWork({
          orgId: input.orgId,
          workId: createdWork.id,
          currentCfvId: frontCfv.id,
        })) ?? createdWork;

      const updatedRule =
        (await options.repository.recordScheduleRuleOutcome({
          orgId: input.orgId,
          ruleId: rule.id,
          lastTriggeredAt: now,
          lastWorkId: updatedWork.id,
          lastSkipReason: null,
        })) ?? rule;

      await options.audit.record(
        { orgId: input.orgId, actorId: rule.serviceAccountId, requestId: input.requestId },
        'orchestration.schedule_rule_triggered',
        {
          ruleId: rule.id,
          workId: updatedWork.id,
          serviceAccountId: rule.serviceAccountId,
          callMode: 'team_api',
          preAuthorizationRecordId: rule.preAuthorizationRecordId,
          cfvId: frontCfv.id,
        },
      );

      await options.onWorkCreated?.(updatedWork, updatedRule);
      return {
        status: 'triggered',
        rule: updatedRule,
        work: updatedWork,
        frontControlFlow: frontCfv,
        callMode: 'team_api',
      };
    },
  };
}

/**
 * Registers a DBOS durable workflow wrapper around `scheduleRuleService.triggerScheduledRule` so scheduled cron triggers
 * execute inside DBOS durable execution with deterministic step durability (SF-8 T004, D-4, R-orchestration-010.S1).
 */
export function registerDbosScheduledRuleTrigger(
  scheduleRuleService: ScheduleRuleService,
  workflowName = 'fasrun_trigger_scheduled_rule',
): (input: {
  readonly orgId: string;
  readonly ruleId: string;
  readonly requestId: string;
}) => Promise<ScheduleTriggerOutcome> {
  const wrapped = DBOS.registerWorkflow(
    async (orgId: string, ruleId: string, requestId: string): Promise<ScheduleTriggerOutcome> => {
      return DBOS.runStep(
        () => scheduleRuleService.triggerScheduledRule({ orgId, ruleId, requestId, triggeredBy: 'dbos:scheduler' }),
        { name: `${workflowName}_step` },
      );
    },
    { name: workflowName },
  );
  return (input) => wrapped(input.orgId, input.ruleId, input.requestId);
}
