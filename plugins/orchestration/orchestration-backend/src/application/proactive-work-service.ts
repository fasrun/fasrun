// Proactive work rules, three-tier reception mode (off/observe/auto), org ceiling enforcement,
// org-admin auto-mode confirmation + audit, pending-decision limit pause, and observation triage closure
// (SF-9 T003, D-3, R-orchestration-011, TC-ORCHESTRATION-011).
import { createHash } from 'node:crypto';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { TeamPendingCapacityResult, WorkTriggerSource } from '@fasrun/plugin-entry-common';
import { PERMISSION_MATRIX_VERSION } from '@fasrun/plugin-identity-common';
import type { AuthorizationService } from '@fasrun/plugin-identity-node';
import {
  proactiveMetrics,
  TEAM_ALL_PROJECTS_ID,
  type ProactiveRuleRecord,
  PROACTIVE_DEGRADED_REASONS as reasons,
  ConditionGroupSchema,
  EvaluateProactiveEventInputSchema,
  type ProactiveEventEvaluationResult,
  type ProactiveTriageDiagnosis,
  type ProactiveDryRun,
  computeStructureSignature,
  PROACTIVE_MODE_RANK,
  type EvaluateProactiveEventPayload,
  type WorkRecord,
  type ProactiveMode,
} from '@fasrun/plugin-orchestration-common';
import { buildDefaultFrontPhasePlan } from './intake-service.js';
import type { ProactiveWorkService } from '@fasrun/plugin-orchestration-node';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import type { ProactiveWorkRepository } from '../infrastructure/proactive-work-repository.js';

import { authorizeRule, ensureObservePolicy, seedProactiveTeamPresets } from './proactive-presets.js';
import { calibrate } from './proactive-calibration.js';
import { matchesProactiveRule, proactiveContext, guardReason } from './proactive-evaluation.js';
export { matchesRepoPattern, matchesProactiveRule } from './proactive-evaluation.js';

/** Computes the effective reception mode as the stricter of org ceiling and team mode (default: observe). */
export function resolveEffectiveProactiveMode(
  orgMode: ProactiveMode | undefined,
  teamMode: ProactiveMode | undefined,
): ProactiveMode {
  const effectiveOrg = orgMode ?? 'observe';
  const effectiveTeam = teamMode ?? effectiveOrg;
  return PROACTIVE_MODE_RANK[effectiveTeam] <= PROACTIVE_MODE_RANK[effectiveOrg] ? effectiveTeam : effectiveOrg;
}

type EventStore = Pick<
  CreateProactiveWorkServiceOptions,
  'proactiveRepository' | 'orchestrationRepository' | 'onWorkCreated'
>;
type IncomingEvent = Parameters<ProactiveWorkService['evaluateIncomingEvent']>[0];

export interface CreateProactiveWorkServiceOptions {
  readonly withEventLock?: (
    orgId: string,
    key: string,
    run: (store: EventStore) => Promise<ProactiveEventEvaluationResult>,
  ) => Promise<ProactiveEventEvaluationResult>;
  readonly diagnose?: (input: {
    orgId: string;
    teamId: string;
    repo: string;
    title: string;
    bodyText?: string;
    sourceSystem: string;
    fields?: Record<string, unknown>;
    requestId: string;
    fingerprint: string;
    confidence: EvaluateProactiveEventPayload['confidence'];
    processTemplateId: string | null;
    signal: AbortSignal;
  }) => Promise<ProactiveTriageDiagnosis>;
  readonly diagnosisTimeoutMs?: number;
  readonly budgetBlocked?: (orgId: string, teamId: string, projectId: string) => Promise<boolean>;
  readonly history?: (orgId: string, teamId: string, since: Date) => Promise<{ event: unknown; at: string }[]>;
  readonly ownsProject: (orgId: string, teamId: string, projectId: string) => Promise<boolean>;
  readonly projectFor: (orgId: string, teamId: string, repo: string) => Promise<string | undefined>;
  readonly authorized: (
    orgId: string,
    teamId: string,
    actorId: string,
    requestId: string,
    recordId?: string,
  ) => Promise<boolean>;
  readonly teams: (orgId: string) => Promise<readonly { id: string; name: string }[]>;
  readonly memberName?: (orgId: string, id: string) => Promise<string | undefined>;
  readonly teamSources?: ProactiveWorkService['teamSources'];
  readonly resolveWorkflow?: (orgId: string, payload: EvaluateProactiveEventPayload) => Promise<string | undefined>;
  readonly onWorkCreated?: (work: WorkRecord, teamId: string, requestId: string) => Promise<void>;
  readonly proactiveRepository: ProactiveWorkRepository;
  readonly orchestrationRepository: OrchestrationRepository;
  readonly authorizationService: AuthorizationService;
  readonly audit: AuditService;
  readonly resolveIsOrgAdmin?: (orgId: string, actorId: string) => Promise<boolean>;
  readonly checkTeamPendingCapacity: (
    orgId: string,
    teamId: string,
    triggerSource: WorkTriggerSource,
  ) => Promise<TeamPendingCapacityResult>;
  readonly clock?: () => Date;
}

export function createProactiveWorkService(options: CreateProactiveWorkServiceOptions): ProactiveWorkService {
  const clock = options.clock ?? (() => new Date());
  async function admit(
    store: EventStore,
    work: WorkRecord,
    ruleId: string,
    teamId: string,
    requestId: string,
    automatic = false,
  ) {
    const { processTemplateId, orgId } = work;

    const planDocument = buildDefaultFrontPhasePlan(processTemplateId ?? 'wf-front-1.0.0');
    const cfv = await store.orchestrationRepository.appendControlFlowVersion({
      orgId,
      workId: work.id,
      phase: 'front',
      source: 'workflow',
      planDocument,
      validationOk: true,
      validationIssues: [],
      structureSignature: computeStructureSignature(planDocument),
      changeReason: 'proactive:' + ruleId,
      createdBy: work.triggerMemberId,
    });
    const updated = await store.orchestrationRepository.updateWork({
      orgId,
      workId: work.id,
      status: automatic ? 'front_running' : 'waiting_human_gate',
      currentCfvId: cfv.id,
    });
    if (!updated) throw new FasrunError(ErrorCodes.CONFLICT, '工作状态已变更，请重试');
    if (!automatic) await store.onWorkCreated?.(updated, teamId, requestId);
    return updated;
  }

  async function diagnose(
    orgId: string,
    requestId: string,
    event: EvaluateProactiveEventPayload,
    fingerprint: string,
    processTemplateId: string | null,
  ) {
    if (!options.diagnose) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('triage timeout'));
        }, options.diagnosisTimeoutMs ?? 3000);
      });
      const diagnosis = await Promise.race([
        timeout,
        options.diagnose({
          orgId,
          requestId,
          teamId: event.teamId,
          repo: event.repo,
          title: event.title,
          sourceSystem: event.sourceSystem,
          fields: event.fields,
          confidence: event.confidence,
          fingerprint,
          processTemplateId,
          signal: controller.signal,
          ...(event.bodyText ? { bodyText: event.bodyText } : {}),
        }),
      ]);
      const active = diagnosis.duplicateCandidates.some(
        (c) => !['completed', 'cancelled', 'failed'].includes(c.status),
      );
      return {
        ...diagnosis,
        confidence: active ? ('low' as const) : diagnosis.confidence,
        duplicateCandidates: diagnosis.duplicateCandidates.slice(0, 3),
      };
    } catch {
      return {
        confidence: 'low' as const,
        summary: '只读分诊暂不可用，请人工核实后处理',
        evidence: [],
        duplicateCandidates: [],
        estimatedCostUsd: 0,
      };
    } finally {
      clearTimeout(timer);
    }
  }
  // Both passes use the same eligibility checks. Only the final pass may take a rule row lock.
  async function inspectEvent(
    store: EventStore,
    { orgId, payload }: IncomingEvent,
    observeOnly: boolean,
    lock: boolean,
  ) {
    const rulesRepo = store.proactiveRepository;
    const rules = await rulesRepo.listRules(orgId, { teamId: payload.teamId });
    let matched = rules.find(
      (r) =>
        (r.projectId === TEAM_ALL_PROJECTS_ID || !payload.projectId || payload.projectId === r.projectId) &&
        matchesProactiveRule(r, payload),
    );
    if (!matched) {
      return {
        result: { decision: 'unmatched', reason: 'No enabled proactive rule matched the incoming event' },
      } as const;
    }

    // Held by the host's event transaction through the quota check and conversion.
    if (lock && !payload.simulate && rulesRepo.lockRule) {
      matched = await rulesRepo.lockRule(orgId, matched.id);
      if (
        !matched ||
        matched.teamId !== payload.teamId ||
        (matched.projectId !== TEAM_ALL_PROJECTS_ID && payload.projectId && matched.projectId !== payload.projectId) ||
        !matchesProactiveRule(matched, payload)
      )
        return { result: { decision: 'unmatched', reason: '规则已更新' } } as const;
    }
    const orgPolicy = await rulesRepo.getPolicy(orgId, 'organization', orgId);
    const teamPolicy = await rulesRepo.getPolicy(orgId, 'team', payload.teamId);
    const mode = resolveEffectiveProactiveMode(orgPolicy?.mode, teamPolicy?.mode);
    const effectiveMode = observeOnly && mode === 'auto' ? 'observe' : mode;
    if (payload.simulate)
      return {
        result: { decision: 'simulated', matchedRuleId: matched.id, ruleName: matched.name, effectiveMode },
      } as const;

    if (effectiveMode === 'off') {
      return { result: { decision: 'ignored_mode_off', matchedRuleId: matched.id, effectiveMode: 'off' } } as const;
    }

    const boundProject = await options.projectFor(orgId, payload.teamId, payload.repo);
    const resolvedProjectId = matched.projectId === TEAM_ALL_PROJECTS_ID ? boundProject : matched.projectId;
    const sourceEventKey = 'proactive:' + payload.sourceSystem + ':' + payload.externalEventId;
    const previous = await store.orchestrationRepository.findWorkBySourceEventKey(orgId, sourceEventKey);
    // The database key is unique across the organization. Scope it per team,
    // keeping the provider's event id intact for callers and dry-run deduplication.
    const observationKey =
      payload.sourceSystem === 'feishu_group' && payload.fields.eventType === 'feishu_group_message'
        ? 'feishu:' +
          createHash('sha256')
            .update(JSON.stringify([payload.teamId, payload.externalEventId]))
            .digest('hex')
        : payload.externalEventId;
    const existing = await rulesRepo.getObservationByEvent(orgId, payload.sourceSystem, observationKey);
    if (
      (existing &&
        (existing.teamId !== payload.teamId ||
          existing.repo !== payload.repo ||
          existing.payload['projectId'] !== resolvedProjectId)) ||
      (previous &&
        (previous.teamId !== matched.teamId ||
          previous.repo !== payload.repo ||
          previous.projectId !== resolvedProjectId))
    )
      throw new FasrunError(ErrorCodes.CONFLICT, '事件标识已被其他来源使用');
    if (previous && effectiveMode === 'auto')
      return {
        result: {
          decision: 'auto_work_created',
          matchedRuleId: matched.id,
          effectiveMode,
          work: previous,
          authorizationRecordId: previous.authorizationRecordId,
        },
      } as const;

    const fingerprint = payload.fingerprint?.trim() || payload.externalEventId;
    const now = clock().getTime();
    const minutes = matched.cooldownMinutes ?? 1440;
    const usage = (!lock && minutes === 0
      ? undefined
      : await rulesRepo.guardUsage?.(
          orgId,
          matched.id,
          fingerprint,
          existing?.id ?? '',
          new Date(now - 86400000),
          new Date(now - minutes * 60000),
        )) ?? { count: 0, duplicate: false };
    const duplicate = minutes > 0 && usage.duplicate;
    const validRepo =
      !duplicate &&
      (!existing || existing.status === 'pending') &&
      !!resolvedProjectId &&
      resolvedProjectId !== TEAM_ALL_PROJECTS_ID &&
      boundProject === resolvedProjectId &&
      (!payload.projectId || payload.projectId === resolvedProjectId);

    const processTemplateId = matched.processTemplateId ?? (await options.resolveWorkflow?.(orgId, payload)) ?? null;
    return {
      matched,
      teamPolicy,
      effectiveMode,
      sourceEventKey,
      observationKey,
      existing,
      processTemplateId,
      fingerprint,
      usage,
      duplicate,
      resolvedProjectId,
      validRepo,
    };
  }
  const repo = options.proactiveRepository;
  async function refreshedAuthorization(
    rule: ProactiveRuleRecord,
    actorId: string,
    requestId: string,
    projectId = rule.projectId,
  ) {
    if (actorId.startsWith('system:') || (!rule.preAuthorizedBy.startsWith('system:') && projectId === rule.projectId))
      return {};
    const auth = await authorizeRule(options.authorizationService, {
      orgId: rule.orgId,
      teamId: rule.teamId,
      projectId,
      actorId,
      requestId,
    });
    return { preAuthorizedBy: actorId, preAuthorizationRecordId: auth.id };
  }
  async function requireAdmin(orgId: string, actorId: string) {
    if (!(await options.resolveIsOrgAdmin?.(orgId, actorId)))
      throw new FasrunError(ErrorCodes.FORBIDDEN, '仅组织管理员可管理主动工作治理');
  }
  return {
    seedTeamPresets: (input) => seedProactiveTeamPresets(options, input),
    teamSources: options.teamSources ?? (() => Promise.resolve({ github: false, jira: false })),
    async calibration(orgId, teamId) {
      const [org, team, items] = await Promise.all([
        repo.getPolicy(orgId, 'organization', orgId),
        repo.getPolicy(orgId, 'team', teamId),
        repo.listObservations(orgId, { teamId }),
      ]);
      return calibrate(
        items,
        team,
        org?.mode ?? 'observe',
        resolveEffectiveProactiveMode(org?.mode, team?.mode),
        clock().getTime(),
        org,
      );
    },
    async organizationSummary(orgId, actorId) {
      await requireAdmin(orgId, actorId);
      const [policies, teams, rules, observations] = await Promise.all([
        repo.listPolicies(orgId),
        options.teams(orgId),
        repo.listRules(orgId),
        repo.listObservations(orgId),
      ]);
      const org = policies.find((p) => p.scopeType === 'organization' && p.scopeRefId === orgId);
      const ceiling = org?.mode ?? 'observe';
      const confirmedBy = org?.orgAdminConfirmedBy ? await options.memberName?.(orgId, org.orgAdminConfirmedBy) : null;
      return {
        ceiling,
        confirmedBy: confirmedBy ?? null,
        confirmedAt: org?.orgAdminConfirmedAt ?? null,
        teams: await Promise.all(
          teams.map(async ({ id: teamId, name }) => {
            const team = policies.find((p) => p.scopeType === 'team' && p.scopeRefId === teamId);
            const mode = team?.mode ?? ceiling;
            const effectiveMode = resolveEffectiveProactiveMode(ceiling, mode);
            const items = observations.filter((o) => o.teamId === teamId);
            const now = clock().getTime();
            const { pendingCount, maxPendingDecisions } = await options.checkTeamPendingCapacity(
              orgId,
              teamId,
              'proactive',
            );
            return {
              teamId,
              name,
              mode,
              effectiveMode,
              calibration: calibrate(items, team, ceiling, effectiveMode, now, org),
              enabledRules: rules.filter((r) => r.teamId === teamId && r.enabled).length,
              pendingCount,
              maxPendingDecisions,
              ...proactiveMetrics(items, now),
            };
          }),
        ),
      };
    },
    async emergencyStop(orgId, actorId, requestId) {
      await requireAdmin(orgId, actorId);
      const previous = await repo.getPolicy(orgId, 'organization', orgId);
      const mode = previous?.mode === 'off' ? 'off' : 'observe';
      const policy = await repo.upsertPolicy({
        orgId,
        scopeType: 'organization',
        scopeRefId: orgId,
        mode,
        orgAdminConfirmedAt: previous?.orgAdminConfirmedAt ? new Date(previous.orgAdminConfirmedAt) : null,
        orgAdminConfirmedBy: previous?.orgAdminConfirmedBy ?? null,
        auditRequestId: requestId,
        actorId,
      });
      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.proactive.emergency_stop', {
        previousMode: previous?.mode ?? 'observe',
        newMode: mode,
      });
      return policy;
    },
    listPolicies: (orgId) => options.proactiveRepository.listPolicies(orgId),

    async upsertPolicy({ orgId, payload, actorId, actorRoles, requestId }) {
      const orgPolicy = await options.proactiveRepository.getPolicy(orgId, 'organization', orgId);
      const orgCeilingMode: ProactiveMode = orgPolicy?.mode ?? 'observe';
      const isOrgAdmin = options.resolveIsOrgAdmin
        ? await options.resolveIsOrgAdmin(orgId, actorId)
        : actorRoles.includes('org_admin');

      if (payload.scopeType === 'organization' && !isOrgAdmin) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Only organization administrators may update the organization-level proactive reception mode',
          { problemCode: 'orchestration.proactive_org_admin_required' },
        );
      }

      if (payload.scopeType === 'team' && PROACTIVE_MODE_RANK[payload.mode] > PROACTIVE_MODE_RANK[orgCeilingMode]) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Team proactive mode "${payload.mode}" cannot be looser than organization ceiling "${orgCeilingMode}"`,
          {
            teamMode: payload.mode,
            orgMode: orgCeilingMode,
            problemCode: 'orchestration.proactive_mode_exceeds_org',
          },
        );
      }

      const existing = await options.proactiveRepository.getPolicy(orgId, payload.scopeType, payload.scopeRefId);
      const previousMode: ProactiveMode = existing?.mode ?? 'observe';
      const highConfidenceOnly =
        payload.scopeType === 'team' &&
        payload.mode === 'auto' &&
        (payload.highConfidenceOnly ?? existing?.highConfidenceOnly ?? false);
      const switchingToAuto =
        payload.mode === 'auto' &&
        (previousMode !== 'auto' || highConfidenceOnly !== (existing?.highConfidenceOnly ?? false));

      if (switchingToAuto && (!isOrgAdmin || payload.orgAdminConfirmed !== true)) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Switching proactive reception mode to "auto" requires explicit confirmation by an organization administrator',
          {
            previousMode,
            requestedMode: payload.mode,
            problemCode: 'orchestration.proactive_auto_confirmation_required',
          },
        );
      }

      if (switchingToAuto && !payload.confirmReason?.trim())
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '请输入自动接收的确认原因');
      const now = clock();
      if (payload.scopeType === 'organization' && switchingToAuto) {
        // Older installations seeded rules without a team policy. Raising the ceiling is not a team opt-in.
        const configured = new Set(
          (await repo.listPolicies(orgId)).filter((p) => p.scopeType === 'team').map((p) => p.scopeRefId),
        );
        for (const rule of await repo.listRules(orgId)) {
          if (configured.has(rule.teamId) || !rule.preAuthorizedBy.startsWith('system:')) continue;
          await ensureObservePolicy(repo, orgId, actorId, requestId, rule.teamId);
          configured.add(rule.teamId);
        }
      }
      if (payload.scopeType === 'team' && switchingToAuto) {
        for (const rule of await repo.listRules(orgId, { teamId: payload.scopeRefId })) {
          if (rule.preAuthorizedBy.startsWith('system:')) {
            const grant = await refreshedAuthorization(rule, actorId, requestId);
            await repo.updateRule({ orgId, ruleId: rule.id, ...grant });
          }
        }
      }
      const saved = await options.proactiveRepository.upsertPolicy({
        orgId,
        scopeType: payload.scopeType,
        scopeRefId: payload.scopeRefId,
        mode: payload.mode,
        highConfidenceOnly,
        orgAdminConfirmedBy: switchingToAuto ? actorId : (existing?.orgAdminConfirmedBy ?? null),
        orgAdminConfirmedAt: switchingToAuto
          ? now
          : existing?.orgAdminConfirmedAt
            ? new Date(existing.orgAdminConfirmedAt)
            : null,
        auditRequestId: requestId,
        actorId,
      });

      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.proactive_mode.changed', {
        scopeType: payload.scopeType,
        scopeRefId: payload.scopeRefId,
        previousMode,
        newMode: payload.mode,
        highConfidenceOnly,
        orgAdminConfirmed: switchingToAuto,
        confirmReason: payload.confirmReason ?? null,
      });

      return saved;
    },

    listRules: (orgId, filter) => options.proactiveRepository.listRules(orgId, filter),

    async dryRun(orgId, draft) {
      const all = draft.projectId === TEAM_ALL_PROJECTS_ID;
      if (!all && !(await options.ownsProject(orgId, draft.teamId, draft.projectId)))
        throw new FasrunError(ErrorCodes.FORBIDDEN, '试跑项目不属于当前团队');
      const now = clock().getTime(),
        since = new Date(now - 7 * 86400000);
      const [obs, incoming, policy] = await Promise.all([
        repo.listObservations(orgId, { teamId: draft.teamId, since, limit: 200 }),
        options.history?.(orgId, draft.teamId, since) ?? [],
        repo.getPolicy(orgId, 'team', draft.teamId),
      ]);
      const samples = new Map<string, { at: string; event: EvaluateProactiveEventPayload }>();
      for (const item of [
        ...incoming,
        ...obs.map((o) => ({
          at: o.createdAt,
          event: {
            fields: o.payload.fields,
            labels: o.payload.labels,
            projectId: o.payload.projectId,
            teamId: o.teamId,
            repo: o.repo,
            sourceSystem: o.sourceSystem,
            externalEventId: o.externalEventId,
            title: o.title,
            confidence: o.confidence,
            fingerprint: o.fingerprint ?? o.externalEventId,
          },
        })),
      ]) {
        const e = EvaluateProactiveEventInputSchema.safeParse(item.event);
        if (!e.success || e.data.teamId !== draft.teamId || Date.parse(item.at) < since.getTime()) continue;
        samples.set(e.data.sourceSystem + ':' + e.data.externalEventId, { at: item.at, event: e.data });
      }
      const rows = [...samples.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-200);
      const result: ProactiveDryRun = {
        sampleCount: rows.length,
        matchCount: 0,
        autoCount: 0,
        observationCount: 0,
        dedupedCount: 0,
        details: [],
      };
      const seen = new Map<string, number>(),
        created: number[] = [];
      const projects = new Map<string, string | undefined>();
      const budgets = new Map<string, boolean>();
      for (const { event, at } of rows) {
        if (!projects.has(event.repo))
          projects.set(event.repo, await options.projectFor(orgId, draft.teamId, event.repo));
        const project = projects.get(event.repo);
        if (
          !project ||
          (!all && draft.projectId !== project) ||
          (event.projectId && event.projectId !== project) ||
          !matchesProactiveRule({ ...draft, enabled: true }, event)
        )
          continue;
        if (!budgets.has(project))
          budgets.set(project, (await options.budgetBlocked?.(orgId, draft.teamId, project)) ?? false);
        result.matchCount++;
        const time = Date.parse(at),
          key = event.fingerprint ?? event.externalEventId;
        const reason = guardReason(
          policy?.highConfidenceOnly ? { ...draft, autoMinConfidence: 'high' } : draft,
          event,
          {
            count: created.filter((t) => time - t < 86400000).length,
            duplicate: time - (seen.get(key) ?? -Infinity) < (draft.cooldownMinutes ?? 1440) * 60000,
          },
          budgets.get(project) ?? false,
        );
        const decision = !reason ? 'auto' : reason === 'cooldown_deduped' ? 'deduped' : 'observe';
        if (!reason) {
          created.push(time);
          result.autoCount++;
        } else if (decision === 'deduped') result.dedupedCount++;
        else result.observationCount++;
        if (decision !== 'deduped') seen.set(key, time);
        result.details.unshift({
          repo: event.repo,
          title: event.title,
          at,
          decision,
          reason: reason ? reasons[reason] : null,
        });
      }
      result.details = result.details.slice(0, 20);
      return result;
    },
    async createRule({ orgId, payload, actorId, requestId }) {
      if (
        payload.projectId !== TEAM_ALL_PROJECTS_ID &&
        !(await options.ownsProject(orgId, payload.teamId, payload.projectId))
      )
        throw new FasrunError(ErrorCodes.FORBIDDEN, '项目不属于当前团队');
      const auth = await authorizeRule(options.authorizationService, { orgId, actorId, requestId, ...payload });
      const created = await options.proactiveRepository.insertRule({
        orgId,
        teamId: payload.teamId,
        projectId: payload.projectId,
        name: payload.name,
        sourceSystem: payload.sourceSystem,
        repoPattern: payload.repoPattern,
        conditionGroup: payload.conditionGroup,
        autoMinConfidence: payload.autoMinConfidence,
        cooldownMinutes: payload.cooldownMinutes,
        dailyLimit: payload.dailyLimit,
        matchLabels: payload.matchLabels,
        matchFields: payload.matchFields,
        processTemplateId: payload.processTemplateId ?? null,
        priority: payload.priority,
        enabled: payload.enabled,
        preAuthorizedBy: actorId,
        preAuthorizationRecordId: auth.id,
        createdBy: actorId,
      });

      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.proactive_rule.created', {
        ruleId: created.id,
        teamId: created.teamId,
        name: created.name,
        preAuthorizationRecordId: auth.id,
      });

      return created;
    },

    async deleteRule({ orgId, ruleId, actorId, requestId }) {
      if (!(await options.proactiveRepository.deleteRule(orgId, ruleId)))
        throw new FasrunError(ErrorCodes.NOT_FOUND, '规则不存在');
      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.proactive_rule.deleted', { ruleId });
    },
    async updateRule({ orgId, ruleId, payload, actorId, requestId }) {
      const current = await repo.getRuleById(orgId, ruleId);
      if (!current)
        throw new FasrunError(ErrorCodes.NOT_FOUND, 'Proactive rule not found', {
          ruleId,
          problemCode: 'orchestration.proactive_rule_not_found',
        });
      if (
        payload.projectId &&
        payload.projectId !== TEAM_ALL_PROJECTS_ID &&
        !(await options.ownsProject(orgId, current.teamId, payload.projectId))
      )
        throw new FasrunError(ErrorCodes.FORBIDDEN, '项目不属于当前团队');
      const updated = await options.proactiveRepository.updateRule({
        ...(payload.projectId ? { projectId: payload.projectId } : {}),
        ...(Object.keys(payload).some((key) => key !== 'enabled' || payload.enabled)
          ? await refreshedAuthorization(current, actorId, requestId, payload.projectId)
          : {}),
        orgId,
        ruleId,
        ...(payload.name !== undefined ? { name: payload.name } : {}),
        ...(payload.repoPattern !== undefined ? { repoPattern: payload.repoPattern } : {}),
        ...(payload.conditionGroup !== undefined ? { conditionGroup: payload.conditionGroup } : {}),
        ...(payload.autoMinConfidence !== undefined ? { autoMinConfidence: payload.autoMinConfidence } : {}),
        ...(payload.cooldownMinutes !== undefined ? { cooldownMinutes: payload.cooldownMinutes } : {}),
        ...(payload.dailyLimit !== undefined ? { dailyLimit: payload.dailyLimit } : {}),
        ...(payload.matchLabels !== undefined ? { matchLabels: payload.matchLabels } : {}),
        ...(payload.matchFields !== undefined ? { matchFields: payload.matchFields } : {}),
        ...(payload.processTemplateId !== undefined ? { processTemplateId: payload.processTemplateId } : {}),
        ...(payload.priority !== undefined ? { priority: payload.priority } : {}),
        ...(payload.enabled !== undefined ? { enabled: payload.enabled } : {}),
      });
      if (!updated) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Proactive rule "${ruleId}" not found`, {
          ruleId,
          problemCode: 'orchestration.proactive_rule_not_found',
        });
      }
      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.proactive_rule.updated', {
        ruleId: updated.id,
        enabled: updated.enabled,
        priority: updated.priority,
      });
      return updated;
    },

    async evaluateIncomingEvent(input) {
      const { orgId, payload, requestId } = input;
      const observeOnly = ['feishu', 'feishu_bitable', 'feishu_group'].includes(
        payload.sourceSystem.trim().toLowerCase(),
      );
      let prepared:
        | { ruleId: string; version: number; processTemplateId: string | null; diagnosis: ProactiveTriageDiagnosis }
        | undefined;
      if (options.diagnose && !payload.simulate && (!payload.explicitRequesterId || observeOnly)) {
        const preview = await inspectEvent(options, input, observeOnly, false);
        if (!preview.result && preview.validRepo) {
          const diagnosis = await diagnose(orgId, requestId, payload, preview.fingerprint, preview.processTemplateId);
          if (diagnosis)
            prepared = {
              ruleId: preview.matched.id,
              version: preview.matched.version,
              processTemplateId: preview.processTemplateId,
              diagnosis,
            };
        }
      }
      const commit = async (store: EventStore): Promise<ProactiveEventEvaluationResult> => {
        if (payload.explicitRequesterId && !observeOnly && !payload.simulate) {
          const actor = payload.explicitRequesterId;
          const projectId = await options.projectFor(orgId, payload.teamId, payload.repo);
          if (
            !projectId ||
            (payload.projectId && payload.projectId !== projectId) ||
            !(await options.authorized(orgId, payload.teamId, actor, requestId))
          )
            throw new FasrunError(ErrorCodes.FORBIDDEN, '发起人无权在目标团队和仓库创建工作');
          const sourceEventKey = 'explicit:' + payload.sourceSystem + ':' + payload.externalEventId;
          const previous = await store.orchestrationRepository.findWorkBySourceEventKey(orgId, sourceEventKey);
          if (previous) {
            if (
              previous.triggerMemberId !== actor ||
              previous.teamId !== payload.teamId ||
              previous.repo !== payload.repo ||
              previous.projectId !== projectId
            )
              throw new FasrunError(ErrorCodes.CONFLICT, '事件标识已被其他来源使用');
            return {
              decision: 'explicit_request_accepted',
              work: previous,
              authorizationRecordId: previous.authorizationRecordId,
            };
          }
          const auth = await options.authorizationService.createRecord({
            orgId,
            policyVersion: PERMISSION_MATRIX_VERSION,
            scopeType: 'team',
            scopeRefId: payload.teamId,
            requestStrength: 'explicit',
            matchedRule: 'builtin.work.create',
            principalId: payload.explicitRequesterId,
            source: `explicit_request:${payload.sourceSystem}`,
            grantedPermissions: ['work.create', 'work.view'],
            receiveScope: [payload.teamId, projectId],
            actorId: payload.explicitRequesterId,
            requestId,
          });
          const work = await store.orchestrationRepository.insertWork({
            orgId,
            projectId: projectId,
            sourceEventKey,
            title: payload.title,
            workType: proactiveContext(payload).workType,
            processTemplateId: (await options.resolveWorkflow?.(orgId, payload)) ?? null,
            source: 'external_ticket',
            callMode: 'team_api',
            teamId: payload.teamId,
            repo: payload.repo,
            status: 'pending',
            phase: 'front',
            triggerMemberId: payload.explicitRequesterId,
            authorizationRecordId: auth.id,
            createdBy: payload.explicitRequesterId,
          });
          return {
            decision: 'explicit_request_accepted',
            work: await admit(store, work, 'explicit', payload.teamId, requestId),
            authorizationRecordId: auth.id,
          };
        }

        const state = await inspectEvent(store, input, observeOnly, true);
        if (state.result) return state.result;
        const {
          matched,
          teamPolicy,
          effectiveMode,
          sourceEventKey,
          observationKey,
          existing,
          processTemplateId,
          fingerprint,
          usage,
          duplicate,
          resolvedProjectId,
          validRepo,
        } = state;
        // A new match or workflow must never inherit another rule's diagnosis or bypass the confidence guard.
        const diagnosis =
          validRepo && options.diagnose
            ? prepared?.ruleId === matched.id &&
              prepared.version === matched.version &&
              prepared.processTemplateId === processTemplateId
              ? prepared.diagnosis
              : {
                  confidence: 'low' as const,
                  summary: '规则或接收条件已变化，请人工核实后处理',
                  evidence: [],
                  duplicateCandidates: [],
                  estimatedCostUsd: 0,
                }
            : undefined;
        const triage = diagnosis
          ? { ...diagnosis, evidence: ['命中规则「' + matched.name + '」', ...diagnosis.evidence] }
          : undefined;
        const confidence = triage?.confidence ?? payload.confidence;
        const snapshot = {
          ...(observationKey !== payload.externalEventId ? { providerEventId: payload.externalEventId } : {}),
          labels: payload.labels,
          fields: payload.fields,
          projectId: resolvedProjectId,
          ...(triage ? { triage } : {}),
        };
        async function observe(degradedReason: keyof typeof reasons | null = null) {
          const reason = degradedReason ? reasons[degradedReason] : undefined;
          const observation = existing
            ? existing.status === 'pending'
              ? await store.proactiveRepository.recordFallback(
                  orgId,
                  existing.id,
                  { ...snapshot, ...(reason ? { reason } : {}) },
                  degradedReason,
                  fingerprint,
                  confidence,
                )
              : existing
            : await store.proactiveRepository.insertObservation({
                orgId,
                teamId: payload.teamId,
                ruleId: matched.id,
                fingerprint,
                degradedReason,
                ruleName: matched.name,
                sourceSystem: payload.sourceSystem,
                externalEventId: observationKey,
                repo: payload.repo,
                title: payload.title,
                predictedProcessTemplateId: processTemplateId,
                confidence,
                payload: { ...snapshot, ...(reason ? { reason } : {}) },
                createdBy: 'system:proactive',
              });
          return { decision: 'observed', matchedRuleId: matched.id, effectiveMode: 'observe', observation } as const;
        }
        if (effectiveMode === 'observe' || (existing && existing.status !== 'pending'))
          return observe(duplicate ? 'cooldown_deduped' : observeOnly ? 'feishu_observe_only' : undefined);
        const auditContext = { orgId, actorId: matched.preAuthorizedBy, requestId };
        const details = { teamId: payload.teamId, ruleId: matched.id, externalEventId: payload.externalEventId };
        if (duplicate) {
          await options.audit.record(auditContext, 'orchestration.proactive.cooldown_deduped', {
            ...details,
            autoCount: usage.count,
          });
          return observe('cooldown_deduped');
        }
        const cap = await options.checkTeamPendingCapacity(orgId, payload.teamId, 'proactive');
        if (!cap.allowed) {
          await observe('pending_limit_reached');
          await options.audit.record(auditContext, 'orchestration.proactive.paused_by_pending_limit', {
            ...details,
            pendingCount: cap.pendingCount,
            maxPendingDecisions: cap.maxPendingDecisions,
          });
          return {
            decision: 'paused_by_pending_limit',
            matchedRuleId: matched.id,
            effectiveMode: 'auto',
            pendingCount: cap.pendingCount,
            maxPendingDecisions: cap.maxPendingDecisions,
            reason: cap.reason,
          };
        }
        if (!validRepo || !resolvedProjectId) {
          await options.audit.record(auditContext, 'orchestration.proactive.repository_mismatch', details);
          return observe('repository_mismatch');
        }
        if (
          matched.preAuthorizedBy.startsWith('system:') ||
          !matched.preAuthorizationRecordId ||
          !(await options.authorized(
            orgId,
            matched.teamId,
            matched.preAuthorizedBy,
            requestId,
            matched.preAuthorizationRecordId,
          ))
        ) {
          await options.audit.record(auditContext, 'orchestration.proactive.authorization_invalid', details);
          return observe('pre_auth_invalid');
        }
        const reason =
          (triage?.duplicateCandidates.some((c) => !['completed', 'cancelled', 'failed'].includes(c.status))
            ? 'active_duplicate'
            : undefined) ??
          guardReason(
            teamPolicy?.highConfidenceOnly ? { ...matched, autoMinConfidence: 'high' } : matched,
            { ...payload, confidence },
            { ...usage, duplicate: false },
            false,
          ) ??
          ((await options.budgetBlocked?.(orgId, payload.teamId, resolvedProjectId)) ? 'budget_blocked' : undefined);
        if (reason) {
          await options.audit.record(auditContext, 'orchestration.proactive.' + reason, {
            ...details,
            reason,
            autoCount: usage.count,
          });
          return observe(reason);
        }
        const { observation } = await observe();
        let work = await store.orchestrationRepository.insertWork({
          orgId,
          triageConfidence: confidence,
          triageConfidenceReason: triage?.summary ?? '命中主动工作规则',
          projectId: resolvedProjectId,
          sourceEventKey,
          title: payload.title,
          workType: proactiveContext(payload).workType,
          source: 'proactive',
          callMode: 'team_api',
          teamId: payload.teamId,
          repo: payload.repo,
          processTemplateId,
          status: 'pending',
          phase: 'front',
          triggerMemberId: matched.preAuthorizedBy,
          authorizationRecordId: matched.preAuthorizationRecordId,
          createdBy: matched.preAuthorizedBy,
        });

        work = await admit(store, work, matched.id, matched.teamId, requestId, true);
        if (
          !(await store.proactiveRepository.updateObservationDecision({
            orgId,
            observationId: observation.id,
            status: 'converted',
            decidedBy: 'system:proactive',
            decidedAt: clock(),
            decisionReason: '规则自动接收',
            convertedWorkId: work.id,
          }))
        )
          throw new FasrunError(ErrorCodes.CONFLICT, '观察记录已处理');
        await options.audit.record(
          { orgId, actorId: matched.preAuthorizedBy, requestId },
          'orchestration.proactive.work_created',
          {
            workId: work.id,
            ruleId: matched.id,
            teamId: payload.teamId,
            externalEventId: payload.externalEventId,
          },
        );

        return {
          decision: 'auto_work_created',
          matchedRuleId: matched.id,
          effectiveMode: 'auto',
          work,
          authorizationRecordId: matched.preAuthorizationRecordId,
        };
      };
      return options.withEventLock && !payload.simulate
        ? options.withEventLock(orgId, 'proactive:' + payload.sourceSystem + ':' + payload.externalEventId, commit)
        : commit(options);
    },

    getObservation: (orgId, id) => options.proactiveRepository.getObservationById(orgId, id),
    getRule: (orgId, id) => options.proactiveRepository.getRuleById(orgId, id),
    async listObservations(orgId, filter) {
      const items = await options.proactiveRepository.listObservations(orgId, filter);
      const ids = items.flatMap((item) => (item.convertedWorkId ? [item.convertedWorkId] : []));
      if (!ids.length) return items;
      const keys = await options.orchestrationRepository.workLabels(orgId, ids);
      return items.map((item) => {
        const work = item.convertedWorkId && keys.get(item.convertedWorkId);
        return work && work.teamId === item.teamId ? { ...item, convertedWorkKey: work.workKey } : item;
      });
    },

    async convertObservation({ orgId, observationId, payload, actorId, requestId }) {
      const obs = await options.proactiveRepository.getObservationById(orgId, observationId);
      if (!obs) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Proactive observation "${observationId}" not found`, {
          observationId,
          problemCode: 'orchestration.proactive_observation_not_found',
        });
      }
      if (obs.status !== 'pending') {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Proactive observation "${observationId}" has already been decided (${obs.status})`,
          { observationId, status: obs.status, problemCode: 'orchestration.proactive_observation_already_decided' },
        );
      }

      const projectId = await options.projectFor(orgId, obs.teamId, obs.repo);
      if (!projectId || obs.payload['projectId'] !== projectId)
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, '仓库与团队或项目不匹配');
      const auth = await options.authorizationService.createRecord({
        orgId,
        policyVersion: PERMISSION_MATRIX_VERSION,
        scopeType: 'team',
        scopeRefId: obs.teamId,
        requestStrength: 'explicit',
        matchedRule: 'builtin.automation.manage',
        principalId: actorId,
        source: `proactive_observation_convert:${obs.id}`,
        grantedPermissions: ['work.create', 'work.view'],
        receiveScope: [obs.teamId, projectId],
        actorId,
        requestId,
      });

      let work = await options.orchestrationRepository.insertWork({
        orgId,
        projectId,
        triageConfidence: obs.confidence,
        triageConfidenceReason: obs.payload.triage?.summary ?? '人工确认转为工作',
        sourceEventKey: `proactive-obs:${obs.id}`,
        title: obs.title,
        workType: payload.workType,
        source: 'proactive',
        callMode: 'team_api',
        teamId: obs.teamId,
        repo: obs.repo,
        processTemplateId: payload.processTemplateId ?? obs.predictedProcessTemplateId,
        status: 'pending',
        phase: 'front',
        triggerMemberId: actorId,
        authorizationRecordId: auth.id,
        createdBy: actorId,
      });

      work = await admit(options, work, obs.ruleId, obs.teamId, requestId);
      const updated = await options.proactiveRepository.updateObservationDecision({
        orgId,
        observationId: obs.id,
        status: 'converted',
        decidedBy: actorId,
        decidedAt: clock(),
        decisionReason: payload.note?.trim() || null,
        convertedWorkId: work.id,
      });
      if (!updated) throw new FasrunError(ErrorCodes.CONFLICT, '观察记录已处理');
      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.proactive_observation.converted', {
        observationId: obs.id,
        workId: work.id,
        authorizationRecordId: auth.id,
      });

      return { observation: updated, work, authorizationRecordId: auth.id };
    },

    async ignoreObservation({ orgId, observationId, payload, actorId, requestId }) {
      const obs = await options.proactiveRepository.getObservationById(orgId, observationId);
      if (!obs) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Proactive observation "${observationId}" not found`, {
          observationId,
          problemCode: 'orchestration.proactive_observation_not_found',
        });
      }
      if (obs.status !== 'pending') {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Proactive observation "${observationId}" has already been decided (${obs.status})`,
          { observationId, status: obs.status, problemCode: 'orchestration.proactive_observation_already_decided' },
        );
      }

      const clause = payload.appendExclusion;
      if (clause) {
        const rule = await (repo.lockRule ?? repo.getRuleById)(orgId, obs.ruleId);
        if (!rule || rule.teamId !== obs.teamId) throw new FasrunError(ErrorCodes.NOT_FOUND, '命中规则不存在');
        const group = rule.conditionGroup ?? {
          must: [
            ...rule.matchLabels.map((value) => ({ field: 'labels', operator: 'contains', value })),
            ...Object.entries(rule.matchFields).map(([field, value]) => ({ field, operator: 'eq', value })),
          ],
          should: [],
          mustNot: [],
        };
        if (
          !group.mustNot.some(
            (c) => c.field === clause.field && c.operator === clause.operator && c.value === clause.value,
          )
        ) {
          const conditionGroup = ConditionGroupSchema.parse({ ...group, mustNot: [...group.mustNot, clause] });
          if (!(await repo.updateRule({ orgId, ruleId: rule.id, conditionGroup })))
            throw new FasrunError(ErrorCodes.CONFLICT, '规则已变更');
          await options.audit.record({ orgId, actorId, requestId }, 'orchestration.proactive_rule.exclusion_appended', {
            ruleId: rule.id,
            observationId,
            field: clause.field,
            operator: clause.operator,
          });
        }
      }
      const updated = await options.proactiveRepository.updateObservationDecision({
        orgId,
        observationId: obs.id,
        status: 'ignored',
        decidedBy: actorId,
        decidedAt: clock(),
        decisionReason: payload.reason,
        convertedWorkId: null,
      });
      if (!updated) throw new FasrunError(ErrorCodes.CONFLICT, '观察记录已处理');
      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.proactive_observation.ignored', {
        observationId: obs.id,
        reason: payload.reason,
      });

      return updated;
    },
  };
}
