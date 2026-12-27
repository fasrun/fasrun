// Proactive work rules, three-tier reception mode (off/observe/auto), org ceiling enforcement,
// org-admin auto-mode confirmation + audit, pending-decision limit pause, and observation triage closure
// (SF-9 T003, D-3, R-orchestration-011, TC-ORCHESTRATION-011).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { TeamPendingCapacityResult, WorkTriggerSource } from '@fasrun/plugin-entry-common';
import { PERMISSION_MATRIX_VERSION } from '@fasrun/plugin-identity-common';
import type { AuthorizationService } from '@fasrun/plugin-identity-node';
import {
  computeStructureSignature,
  PROACTIVE_MODE_RANK,
  type EvaluateProactiveEventPayload,
  type WorkRecord,
  type ProactiveMode,
  type ProactiveRuleRecord,
} from '@fasrun/plugin-orchestration-common';
import { buildDefaultFrontPhasePlan } from './intake-service.js';
import type { ProactiveWorkService } from '@fasrun/plugin-orchestration-node';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import type { ProactiveWorkRepository } from '../infrastructure/proactive-work-repository.js';

/** Matches a repository name against a glob-style wildcard pattern (e.g. `*`, `xinghe/*`, `xinghe/payment`). */
export function matchesRepoPattern(pattern: string, repo: string): boolean {
  if (pattern === '*') return true;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*');
  return new RegExp(`^${escaped}$`, 'i').test(repo);
}

/** Evaluates whether an incoming external event satisfies a proactive rule's source, repo, label, and field predicates. */
export function matchesProactiveRule(rule: ProactiveRuleRecord, event: EvaluateProactiveEventPayload): boolean {
  if (!rule.enabled) return false;
  if (rule.sourceSystem.toLowerCase() !== event.sourceSystem.toLowerCase()) return false;
  if (!matchesRepoPattern(rule.repoPattern, event.repo)) return false;
  const eventLabels = new Set(event.labels.map((l) => l.toLowerCase()));
  for (const requiredLabel of rule.matchLabels) {
    if (!eventLabels.has(requiredLabel.toLowerCase())) return false;
  }
  for (const [k, expectedVal] of Object.entries(rule.matchFields)) {
    if (event.fields[k] !== expectedVal) return false;
  }
  return true;
}

/** Computes the effective reception mode as the stricter of org ceiling and team mode (default: observe). */
export function resolveEffectiveProactiveMode(
  orgMode: ProactiveMode | undefined,
  teamMode: ProactiveMode | undefined,
): ProactiveMode {
  const effectiveOrg = orgMode ?? 'observe';
  const effectiveTeam = teamMode ?? effectiveOrg;
  return PROACTIVE_MODE_RANK[effectiveTeam] <= PROACTIVE_MODE_RANK[effectiveOrg] ? effectiveTeam : effectiveOrg;
}

export interface CreateProactiveWorkServiceOptions {
  readonly resolveWorkflow?: (orgId: string, payload: EvaluateProactiveEventPayload) => Promise<string | undefined>;
  readonly onWorkCreated?: (work: WorkRecord, teamId: string, requestId: string) => Promise<void>;
  readonly proactiveRepository: ProactiveWorkRepository;
  readonly orchestrationRepository: OrchestrationRepository;
  readonly authorizationService: AuthorizationService;
  readonly audit: AuditService;
  readonly resolveIsOrgAdmin?: (orgId: string, actorId: string) => Promise<boolean>;
  readonly checkTeamPendingCapacity?: (
    orgId: string,
    teamId: string,
    triggerSource: WorkTriggerSource,
  ) => Promise<TeamPendingCapacityResult>;
  readonly clock?: () => Date;
}

export function createProactiveWorkService(options: CreateProactiveWorkServiceOptions): ProactiveWorkService {
  const clock = options.clock ?? (() => new Date());
  async function admit(work: WorkRecord, ruleId: string, teamId: string, requestId: string) {
    const { processTemplateId, orgId } = work;
    if (options.onWorkCreated) {
      const planDocument = buildDefaultFrontPhasePlan(processTemplateId ?? 'wf-front-1.0.0');
      const cfv = await options.orchestrationRepository.appendControlFlowVersion({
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
      work =
        (await options.orchestrationRepository.updateWork({
          orgId,
          workId: work.id,
          status: 'waiting_human_gate',
          currentCfvId: cfv.id,
        })) ?? work;
      await options.onWorkCreated(work, teamId, requestId);
    }

    return work;
  }

  return {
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
      const switchingToAuto = payload.mode === 'auto' && previousMode !== 'auto';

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

      const now = clock();
      const saved = await options.proactiveRepository.upsertPolicy({
        orgId,
        scopeType: payload.scopeType,
        scopeRefId: payload.scopeRefId,
        mode: payload.mode,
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
        orgAdminConfirmed: switchingToAuto,
        confirmReason: payload.confirmReason ?? null,
      });

      return saved;
    },

    listRules: (orgId, filter) => options.proactiveRepository.listRules(orgId, filter),

    async createRule({ orgId, payload, actorId, requestId }) {
      const auth = await options.authorizationService.createRecord({
        orgId,
        policyVersion: PERMISSION_MATRIX_VERSION,
        scopeType: 'team',
        scopeRefId: payload.teamId,
        requestStrength: 'explicit',
        matchedRule: 'builtin.automation.manage',
        principalId: actorId,
        source: 'proactive_rule_pre_authorization',
        grantedPermissions: ['work.create', 'work.view'],
        receiveScope: [payload.teamId, payload.projectId],
        actorId,
        requestId,
      });

      const created = await options.proactiveRepository.insertRule({
        orgId,
        teamId: payload.teamId,
        projectId: payload.projectId,
        name: payload.name,
        sourceSystem: payload.sourceSystem,
        repoPattern: payload.repoPattern,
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

    async updateRule({ orgId, ruleId, payload, actorId, requestId }) {
      const updated = await options.proactiveRepository.updateRule({
        orgId,
        ruleId,
        ...(payload.name !== undefined ? { name: payload.name } : {}),
        ...(payload.repoPattern !== undefined ? { repoPattern: payload.repoPattern } : {}),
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

    async evaluateIncomingEvent({ orgId, payload, requestId }) {
      // Explicit human request (mention/assignment) ALWAYS bypasses proactive mode & team pending-decision limit!
      if (payload.explicitRequesterId) {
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
          receiveScope: [payload.teamId, payload.projectId ?? `prj_${payload.teamId}`],
          actorId: payload.explicitRequesterId,
          requestId,
        });
        const work = await options.orchestrationRepository.insertWork({
          orgId,
          projectId: payload.projectId ?? `prj_${payload.teamId}`,
          sourceEventKey: `explicit:${payload.sourceSystem}:${payload.externalEventId}`,
          title: payload.title,
          workType: 'feature',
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
        return { decision: 'explicit_request_accepted', work, authorizationRecordId: auth.id };
      }

      const rules = await options.proactiveRepository.listRules(orgId, { teamId: payload.teamId });
      const matched = rules.find(
        (r) => (!payload.projectId || payload.projectId === r.projectId) && matchesProactiveRule(r, payload),
      );
      if (!matched) {
        return { decision: 'unmatched', reason: 'No enabled proactive rule matched the incoming event' };
      }

      const orgPolicy = await options.proactiveRepository.getPolicy(orgId, 'organization', orgId);
      const teamPolicy = await options.proactiveRepository.getPolicy(orgId, 'team', payload.teamId);
      const effectiveMode = resolveEffectiveProactiveMode(orgPolicy?.mode, teamPolicy?.mode);

      if (effectiveMode === 'off') {
        return { decision: 'ignored_mode_off', matchedRuleId: matched.id, effectiveMode: 'off' };
      }

      const sourceEventKey = 'proactive:' + payload.sourceSystem + ':' + payload.externalEventId;
      if (effectiveMode === 'auto') {
        const previous = await options.orchestrationRepository.findWorkBySourceEventKey(orgId, sourceEventKey);
        if (previous) {
          if (
            previous.teamId !== matched.teamId ||
            previous.repo !== payload.repo ||
            previous.projectId !== matched.projectId ||
            previous.authorizationRecordId !== matched.preAuthorizationRecordId
          )
            throw new FasrunError(ErrorCodes.CONFLICT, '事件标识已被其他来源使用');
          return {
            decision: 'auto_work_created',
            matchedRuleId: matched.id,
            effectiveMode: 'auto',
            work: previous,
            authorizationRecordId: previous.authorizationRecordId,
          };
        }
      }
      const processTemplateId = matched.processTemplateId ?? (await options.resolveWorkflow?.(orgId, payload)) ?? null;
      if (effectiveMode === 'observe') {
        const existingObs = await options.proactiveRepository.getObservationByEvent(
          orgId,
          payload.sourceSystem,
          payload.externalEventId,
        );
        if (
          existingObs &&
          (existingObs.teamId !== payload.teamId ||
            existingObs.repo !== payload.repo ||
            existingObs.ruleId !== matched.id)
        )
          throw new FasrunError(ErrorCodes.CONFLICT, '事件标识已被其他来源使用');
        const observation =
          existingObs ??
          (await options.proactiveRepository.insertObservation({
            orgId,
            teamId: payload.teamId,
            ruleId: matched.id,
            ruleName: matched.name,
            sourceSystem: payload.sourceSystem,
            externalEventId: payload.externalEventId,
            repo: payload.repo,
            title: payload.title,
            predictedProcessTemplateId: processTemplateId,
            confidence: payload.confidence,
            payload: { labels: payload.labels, fields: payload.fields, projectId: matched.projectId },
            createdBy: 'system:proactive',
          }));
        return { decision: 'observed', matchedRuleId: matched.id, effectiveMode: 'observe', observation };
      }

      // Auto mode: check team pending-decision capacity limit first
      if (options.checkTeamPendingCapacity) {
        const cap = await options.checkTeamPendingCapacity(orgId, payload.teamId, 'proactive');
        if (!cap.allowed) {
          await options.audit.record(
            { orgId, actorId: matched.preAuthorizedBy, requestId },
            'orchestration.proactive.paused_by_pending_limit',
            {
              teamId: payload.teamId,
              ruleId: matched.id,
              pendingCount: cap.pendingCount,
              maxPendingDecisions: cap.maxPendingDecisions,
              externalEventId: payload.externalEventId,
            },
          );
          return {
            decision: 'paused_by_pending_limit',
            matchedRuleId: matched.id,
            effectiveMode: 'auto',
            pendingCount: cap.pendingCount,
            maxPendingDecisions: cap.maxPendingDecisions,
            reason: cap.reason,
          };
        }
      }

      let work = await options.orchestrationRepository.insertWork({
        orgId,
        projectId: matched.projectId,
        sourceEventKey,
        title: payload.title,
        workType: 'feature',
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

      work = await admit(work, matched.id, matched.teamId, requestId);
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
        receiveScope: [obs.teamId],
        actorId,
        requestId,
      });

      const projectId =
        typeof obs.payload['projectId'] === 'string' && obs.payload['projectId'].length > 0
          ? obs.payload['projectId']
          : `prj_${obs.teamId}`;

      let work = await options.orchestrationRepository.insertWork({
        orgId,
        projectId,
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

      work = await admit(work, obs.ruleId, obs.teamId, requestId);
      const updated = (await options.proactiveRepository.updateObservationDecision({
        orgId,
        observationId: obs.id,
        status: 'converted',
        decidedBy: actorId,
        decidedAt: clock(),
        decisionReason: payload.note ?? null,
        convertedWorkId: work.id,
      }))!;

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

      const updated = (await options.proactiveRepository.updateObservationDecision({
        orgId,
        observationId: obs.id,
        status: 'ignored',
        decidedBy: actorId,
        decidedAt: clock(),
        decisionReason: payload.reason,
        convertedWorkId: null,
      }))!;

      await options.audit.record({ orgId, actorId, requestId }, 'orchestration.proactive_observation.ignored', {
        observationId: obs.id,
        reason: payload.reason,
      });

      return updated;
    },
  };
}
