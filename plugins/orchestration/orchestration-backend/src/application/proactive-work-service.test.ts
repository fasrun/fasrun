// Unit & HTTP route tests for ProactiveWorkService (SF-9 T003, D-3, R-orchestration-011, TC-ORCHESTRATION-011).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { calibrate } from './proactive-calibration.js';
import { newId } from '@fasrun/contracts-core';
import type { TeamPendingCapacityResult } from '@fasrun/plugin-entry-common';
import type { AuthorizationService } from '@fasrun/plugin-identity-node';
import type {
  ProactiveRuleRun,
  ProactiveObservationRecord,
  ProactivePolicyRecord,
  ProactiveRuleRecord,
  WorkRecord,
} from '@fasrun/plugin-orchestration-common';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import type { ProactiveWorkRepository } from '../infrastructure/proactive-work-repository.js';
import { registerProactiveWorkRoutes } from './proactive-work-routes.js';
import {
  createProactiveWorkService,
  matchesRepoPattern,
  resolveEffectiveProactiveMode,
} from './proactive-work-service.js';

function createInMemoryProactiveRepo(): ProactiveWorkRepository {
  const policies = new Map<string, ProactivePolicyRecord>();
  const rules = new Map<string, ProactiveRuleRecord>();
  const observations = new Map<string, ProactiveObservationRecord>();

  const runs: ProactiveRuleRun[] = [];
  return {
    insertRuleRun: (run) => {
      runs.unshift({ ...run, id: newId('prr') });
      return Promise.resolve();
    },
    listRuleRuns: (orgId, f) =>
      Promise.resolve(
        runs
          .filter(
            (r) =>
              r.orgId === orgId &&
              (!f.id || r.id === f.id) &&
              (!f.teamId || r.teamId === f.teamId) &&
              (!f.ruleId || r.ruleId === f.ruleId) &&
              (!f.decision || r.decision === f.decision),
          )
          .slice(0, f.limit ?? 50),
      ),
    listPolicies: (orgId) => Promise.resolve([...policies.values()].filter((p) => p.orgId === orgId)),
    getPolicy: (orgId, scopeType, scopeRefId) => Promise.resolve(policies.get(`${orgId}:${scopeType}:${scopeRefId}`)),
    upsertPolicy: (input) => {
      const key = `${input.orgId}:${input.scopeType}:${input.scopeRefId}`;
      const existing = policies.get(key);
      const now = new Date().toISOString();
      const rec: ProactivePolicyRecord = {
        id: existing?.id ?? newId('prp'),
        orgId: input.orgId,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        mode: input.mode,
        highConfidenceOnly: input.highConfidenceOnly ?? false,
        orgAdminConfirmedBy: input.orgAdminConfirmedBy,
        orgAdminConfirmedAt: input.orgAdminConfirmedAt ? input.orgAdminConfirmedAt.toISOString() : null,
        auditRequestId: input.auditRequestId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        createdBy: existing?.createdBy ?? input.actorId,
        version: (existing?.version ?? 0) + 1,
      };
      policies.set(key, rec);
      return Promise.resolve(rec);
    },
    deleteRule: (_, id) => Promise.resolve(rules.delete(id)),
    recordFallback: (_, id, payload, degradedReason, fingerprint, confidence) => {
      const original = observations.get(id)!;
      const updated = {
        ...original,
        payload,
        confidence: confidence ?? original.confidence,
        fingerprint: fingerprint ?? null,
        degradedReason: degradedReason ?? null,
      };
      observations.set(id, updated);
      return Promise.resolve(updated);
    },
    listRules: (orgId, filter) =>
      Promise.resolve(
        [...rules.values()]
          .filter((r) => r.orgId === orgId && (!filter?.teamId || r.teamId === filter.teamId))
          .sort((a, b) => b.priority - a.priority),
      ),
    getRuleById: (orgId, ruleId) => {
      const f = rules.get(ruleId);
      return Promise.resolve(f && f.orgId === orgId ? f : undefined);
    },
    insertRule: (input) => {
      const now = new Date().toISOString();
      const rec: ProactiveRuleRecord = {
        id: newId('prr'),
        orgId: input.orgId,
        teamId: input.teamId,
        projectId: input.projectId,
        name: input.name,
        sourceSystem: input.sourceSystem,
        repoPattern: input.repoPattern,
        matchLabels: [...input.matchLabels],
        matchFields: { ...input.matchFields },
        processTemplateId: input.processTemplateId,
        priority: input.priority,
        enabled: input.enabled,
        preAuthorizedBy: input.preAuthorizedBy,
        preAuthorizationRecordId: input.preAuthorizationRecordId,
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      rules.set(rec.id, rec);
      return Promise.resolve(rec);
    },
    updateRule: (input) => {
      const existing = rules.get(input.ruleId);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: ProactiveRuleRecord = {
        ...existing,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.repoPattern !== undefined ? { repoPattern: input.repoPattern } : {}),
        ...(input.matchLabels !== undefined ? { matchLabels: [...input.matchLabels] } : {}),
        ...(input.matchFields !== undefined ? { matchFields: { ...input.matchFields } } : {}),
        ...(input.processTemplateId !== undefined ? { processTemplateId: input.processTemplateId } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        updatedAt: new Date().toISOString(),
        version: existing.version + 1,
      };
      rules.set(updated.id, updated);
      return Promise.resolve(updated);
    },
    listObservations: (orgId, filter) =>
      Promise.resolve(
        [...observations.values()].filter(
          (o) =>
            o.orgId === orgId &&
            (!filter?.teamId || o.teamId === filter.teamId) &&
            (!filter?.status || o.status === filter.status),
        ),
      ),
    getObservationById: (orgId, id) => {
      const f = observations.get(id);
      return Promise.resolve(f && f.orgId === orgId ? f : undefined);
    },
    getObservationByEvent: (orgId, sourceSystem, externalEventId) =>
      Promise.resolve(
        [...observations.values()].find(
          (o) => o.orgId === orgId && o.sourceSystem === sourceSystem && o.externalEventId === externalEventId,
        ),
      ),
    insertObservation: (input) => {
      const now = new Date().toISOString();
      const rec: ProactiveObservationRecord = {
        id: newId('pro'),
        orgId: input.orgId,
        teamId: input.teamId,
        ruleId: input.ruleId,
        ruleName: input.ruleName,
        sourceSystem: input.sourceSystem,
        externalEventId: input.externalEventId,
        repo: input.repo,
        title: input.title,
        predictedProcessTemplateId: input.predictedProcessTemplateId,
        confidence: input.confidence,
        degradedReason: input.degradedReason ?? null,
        status: 'pending',
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
        convertedWorkId: null,
        payload: { ...input.payload },
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      observations.set(rec.id, rec);
      return Promise.resolve(rec);
    },
    updateObservationDecision: (input) => {
      const existing = observations.get(input.observationId);
      if (!existing || existing.orgId !== input.orgId) return Promise.resolve(undefined);
      const updated: ProactiveObservationRecord = {
        ...existing,
        status: input.status,
        decidedBy: input.decidedBy,
        decidedAt: input.decidedAt.toISOString(),
        decisionReason: input.decisionReason,
        convertedWorkId: input.convertedWorkId,
        updatedAt: new Date().toISOString(),
        version: existing.version + 1,
      };
      observations.set(updated.id, updated);
      return Promise.resolve(updated);
    },
  };
}

function createFakeOrchRepo(): { repo: OrchestrationRepository; works: WorkRecord[] } {
  const works: WorkRecord[] = [];
  const repo = {
    appendControlFlowVersion: () => Promise.resolve({ id: 'front-1' }),
    updateWork: (input: Parameters<OrchestrationRepository['updateWork']>[0]) => {
      const record = works.find((w) => w.id === input.workId);
      return Promise.resolve(record && Object.assign(record, input));
    },
    findWorkBySourceEventKey: (orgId: string, key: string) =>
      Promise.resolve(works.find((w) => w.orgId === orgId && w.sourceEventKey === key)),
    insertWork(input: Parameters<OrchestrationRepository['insertWork']>[0]): Promise<WorkRecord> {
      const now = new Date().toISOString();
      const rec: WorkRecord = {
        workKey: 'WRK-1001',
        workSeq: 1001,
        id: newId('wrk'),
        orgId: input.orgId,
        projectId: input.projectId,
        sourceEventKey: input.sourceEventKey,
        title: input.title,
        workType: input.workType ?? 'feature',
        source: input.source ?? 'proactive',
        callMode: input.callMode ?? 'team_api',
        teamId: input.teamId ?? null,
        repo: input.repo ?? null,
        processTemplateId: input.processTemplateId ?? null,
        scheduleRuleId: input.scheduleRuleId ?? null,
        dispatchPriority: input.dispatchPriority ?? 0,
        status: input.status,
        phase: input.phase,
        triggerMemberId: input.triggerMemberId,
        authorizationRecordId: input.authorizationRecordId,
        currentCfvId: null,
        replanCount: 0,
        maxReplans: input.maxReplans ?? 3,
        pendingHumanItems: [],
        createdAt: now,
        updatedAt: now,
        createdBy: input.createdBy,
        version: 1,
      };
      works.push(rec);
      return Promise.resolve(rec);
    },
  } as unknown as OrchestrationRepository;
  return { repo, works };
}

function createFakeAuthz(): AuthorizationService {
  return {
    createRecord: (input: Parameters<AuthorizationService['createRecord']>[0]) =>
      Promise.resolve({
        id: newId('auth'),
        orgId: input.orgId,
        policyVersion: input.policyVersion,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        requestStrength: input.requestStrength,
        matchedRule: input.matchedRule,
        principalId: input.principalId,
        source: input.source,
        grantedPermissions: [...input.grantedPermissions],
        receiveScope: [...input.receiveScope],
        createdAt: new Date().toISOString(),
        createdBy: input.actorId,
      }),
  } as unknown as AuthorizationService;
}

function createFakeAudit(): { audit: AuditService; actions: string[] } {
  const actions: string[] = [];
  const audit: AuditService = {
    record(_ctx, action) {
      actions.push(action);
      return Promise.resolve();
    },
    verifyChain: () => Promise.resolve({ ok: true, checkedCount: actions.length }),
  };
  return { audit, actions };
}

describe('TC-ORCHESTRATION-011 ProactiveWorkService & HTTP routes (R-orchestration-011)', () => {
  it('enforces observe mode triage (convert/ignore), hierarchy ceiling, org_admin auto confirmation + audit, pending limit pause, and explicit request bypass', async () => {
    expect(matchesRepoPattern('*', 'xinghe/payment')).toBe(true);
    expect(matchesRepoPattern('xinghe/*', 'xinghe/payment')).toBe(true);
    expect(matchesRepoPattern('xinghe/core', 'xinghe/payment')).toBe(false);
    expect(resolveEffectiveProactiveMode('observe', 'auto')).toBe('observe');
    expect(resolveEffectiveProactiveMode('auto', 'off')).toBe('off');
    expect(resolveEffectiveProactiveMode(undefined, undefined)).toBe('observe');

    const orgId = newId('org');
    const teamId = newId('tem');
    const proactiveRepository = createInMemoryProactiveRepo();
    const { repo: orchestrationRepository, works } = createFakeOrchRepo();
    const { audit, actions } = createFakeAudit();
    let blocked = false;
    let teamPendingFull = false;

    const svc = createProactiveWorkService({
      ownsProject: () => Promise.resolve(true),
      projectFor: () => Promise.resolve('prj_pay'),
      teams: () => Promise.resolve([]),
      authorized: (_org, _team, actor) => Promise.resolve(actor !== 'mem_invalid'),
      proactiveRepository,
      orchestrationRepository,
      authorizationService: createFakeAuthz(),
      audit,
      budgetBlocked: () => Promise.resolve(blocked),
      checkTeamPendingCapacity: (_o, tId, source): Promise<TeamPendingCapacityResult> =>
        teamPendingFull && source === 'proactive'
          ? Promise.resolve({
              allowed: false,
              status: 'paused_by_pending_limit',
              teamId: tId,
              pendingCount: 5,
              maxPendingDecisions: 5,
              triggerSource: source,
              reason: 'Team pending decision limit reached',
            })
          : Promise.resolve({
              allowed: true,
              teamId: tId,
              pendingCount: 1,
              maxPendingDecisions: 5,
              triggerSource: source,
            }),
    });

    // Create proactive rule matching jira + xinghe/* + label auto-triage + field severity=P1
    const rule = await svc.createRule({
      orgId,
      actorId: 'mem_lead',
      requestId: newId('req'),
      payload: {
        teamId,
        projectId: 'prj_pay',
        name: 'P1 Bug Auto Rule',
        sourceSystem: 'jira',
        repoPattern: 'xinghe/*',
        matchLabels: ['auto-triage'],
        matchFields: { severity: 'P1' },
        processTemplateId: 'tpl_bugfix',
        priority: 200,
        enabled: true,
      },
    });
    expect(await svc.listRules(orgId, { teamId })).toHaveLength(1);

    // Non-matching events (wrong source / wrong repo / missing label / wrong field) -> unmatched
    expect(
      (
        await svc.evaluateIncomingEvent({
          orgId,
          requestId: newId('req'),
          payload: {
            teamId,
            sourceSystem: 'feishu',
            externalEventId: 'E-0',
            repo: 'xinghe/pay',
            title: 'Ignore me',
            labels: ['auto-triage'],
            fields: { severity: 'P1' },
            confidence: 'low',
          },
        })
      ).decision,
    ).toBe('unmatched');
    expect(
      (
        await svc.evaluateIncomingEvent({
          orgId,
          requestId: newId('req'),
          payload: {
            teamId,
            sourceSystem: 'jira',
            externalEventId: 'E-0b',
            repo: 'other/pay',
            title: 'Wrong repo',
            labels: ['auto-triage'],
            fields: { severity: 'P1' },
            confidence: 'low',
          },
        })
      ).decision,
    ).toBe('unmatched');
    expect(
      (
        await svc.evaluateIncomingEvent({
          orgId,
          requestId: newId('req'),
          payload: {
            teamId,
            sourceSystem: 'jira',
            externalEventId: 'E-0c',
            repo: 'xinghe/pay',
            title: 'Missing label',
            labels: [],
            fields: { severity: 'P1' },
            confidence: 'low',
          },
        })
      ).decision,
    ).toBe('unmatched');
    expect(
      (
        await svc.evaluateIncomingEvent({
          orgId,
          requestId: newId('req'),
          payload: {
            teamId,
            sourceSystem: 'jira',
            externalEventId: 'E-0d',
            repo: 'xinghe/pay',
            title: 'Wrong severity',
            labels: ['auto-triage'],
            fields: { severity: 'P3' },
            confidence: 'low',
          },
        })
      ).decision,
    ).toBe('unmatched');

    // Default mode is 'observe' -> two matching events create 2 observations and 0 works
    const obs1Res = await svc.evaluateIncomingEvent({
      orgId,
      requestId: newId('req'),
      payload: {
        teamId,
        sourceSystem: 'jira',
        externalEventId: 'XH-101',
        repo: 'xinghe/payment',
        title: 'Payment timeout spike',
        labels: ['auto-triage'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(obs1Res.decision).toBe('observed');
    // Duplicate event idempotently returns existing observation
    const obs1Dup = await svc.evaluateIncomingEvent({
      orgId,
      requestId: newId('req'),
      payload: {
        teamId,
        sourceSystem: 'jira',
        externalEventId: 'XH-101',
        repo: 'xinghe/payment',
        title: 'Payment timeout spike',
        labels: ['auto-triage'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(
      obs1Dup.decision === 'observed' &&
        obs1Res.decision === 'observed' &&
        obs1Dup.observation.id === obs1Res.observation.id,
    ).toBe(true);

    const obs2Res = await svc.evaluateIncomingEvent({
      orgId,
      requestId: newId('req'),
      payload: {
        teamId,
        sourceSystem: 'jira',
        externalEventId: 'XH-102',
        repo: 'xinghe/payment',
        title: 'Duplicate alert noise',
        labels: ['auto-triage'],
        fields: { severity: 'P1' },
        confidence: 'low',
      },
    });
    expect(obs2Res.decision).toBe('observed');
    expect(works).toHaveLength(0);

    // Convert obs1 -> creates work with immutable human auth record; Ignore obs2 -> marks ignored
    const obs1Id = obs1Res.decision === 'observed' ? obs1Res.observation.id : '';
    const obs2Id = obs2Res.decision === 'observed' ? obs2Res.observation.id : '';
    const converted = await svc.convertObservation({
      orgId,
      observationId: obs1Id,
      actorId: 'mem_lead',
      requestId: newId('req'),
      payload: { workType: 'bug', note: 'Confirmed real incident' },
    });
    expect(converted.observation.status).toBe('converted');
    expect(converted.work.source).toBe('proactive');
    expect(converted.authorizationRecordId).toMatch(/^auth_/);

    // Re-converting decided observation -> 409 Conflict
    await expect(
      svc.convertObservation({
        orgId,
        observationId: obs1Id,
        actorId: 'mem_lead',
        requestId: newId('req'),
        payload: { workType: 'bug' },
      }),
    ).rejects.toThrow(/already been decided/i);
    await expect(
      svc.convertObservation({
        orgId,
        observationId: 'pro_missing',
        actorId: 'mem_lead',
        requestId: newId('req'),
        payload: { workType: 'bug' },
      }),
    ).rejects.toThrow(/not found/i);

    const ignored = await svc.ignoreObservation({
      orgId,
      observationId: obs2Id,
      actorId: 'mem_lead',
      requestId: newId('req'),
      payload: { reason: 'Duplicate alert' },
    });
    expect(ignored.status).toBe('ignored');
    await expect(
      svc.ignoreObservation({
        orgId,
        observationId: obs2Id,
        actorId: 'mem_lead',
        requestId: newId('req'),
        payload: { reason: 'again' },
      }),
    ).rejects.toThrow(/already been decided/i);
    await expect(
      svc.ignoreObservation({
        orgId,
        observationId: 'pro_missing',
        actorId: 'mem_lead',
        requestId: newId('req'),
        payload: { reason: 'missing' },
      }),
    ).rejects.toThrow(/not found/i);

    // Hierarchy & org_admin confirmation guards
    await expect(
      svc.upsertPolicy({
        orgId,
        actorId: 'mem_lead',
        actorRoles: ['team_lead'],
        requestId: newId('req'),
        payload: {
          scopeType: 'organization',
          scopeRefId: orgId,
          mode: 'auto',
          orgAdminConfirmed: true,
          confirmReason: '确认自动接收',
        },
      }),
    ).rejects.toThrow(/organization administrators/i);

    await expect(
      svc.upsertPolicy({
        orgId,
        actorId: 'mem_lead',
        actorRoles: ['team_lead'],
        requestId: newId('req'),
        payload: {
          scopeType: 'team',
          scopeRefId: teamId,
          mode: 'auto',
          orgAdminConfirmed: true,
          confirmReason: '确认自动接收',
        },
      }),
    ).rejects.toThrow(/cannot be looser than organization ceiling/i);

    // Org admin without explicit confirmation -> 403
    await expect(
      svc.upsertPolicy({
        orgId,
        actorId: 'mem_orgadmin',
        actorRoles: ['org_admin'],
        requestId: newId('req'),
        payload: { scopeType: 'organization', scopeRefId: orgId, mode: 'auto', orgAdminConfirmed: false },
      }),
    ).rejects.toThrow(/explicit confirmation/i);

    // Simulate an installation that seeded system rules before team policies were persisted.
    const legacyTeamId = newId('tem');
    await proactiveRepository.insertRule({ ...rule, teamId: legacyTeamId, preAuthorizedBy: 'system:proactive-preset' });
    expect(await proactiveRepository.getPolicy(orgId, 'team', legacyTeamId)).toBeUndefined();

    // Org admin confirms org=auto & team=auto -> audit recorded
    await svc.upsertPolicy({
      orgId,
      actorId: 'mem_orgadmin',
      actorRoles: ['org_admin'],
      requestId: newId('req'),
      payload: {
        scopeType: 'organization',
        scopeRefId: orgId,
        mode: 'auto',
        orgAdminConfirmed: true,
        confirmReason: 'Pilot approved',
      },
    });
    expect(await proactiveRepository.getPolicy(orgId, 'team', legacyTeamId)).toMatchObject({ mode: 'observe' });
    expect(await proactiveRepository.getPolicy(orgId, 'team', teamId)).toBeUndefined();
    await svc.upsertPolicy({
      orgId,
      actorId: 'mem_orgadmin',
      actorRoles: ['org_admin'],
      requestId: newId('req'),
      payload: {
        scopeType: 'team',
        scopeRefId: teamId,
        mode: 'auto',
        orgAdminConfirmed: true,
        confirmReason: '确认自动接收',
      },
    });
    expect(actions).toContain('orchestration.proactive_mode.changed');

    // Auto mode with capacity -> automatically creates work
    const autoCreated = await svc.evaluateIncomingEvent({
      orgId,
      requestId: newId('req'),
      payload: {
        teamId,
        sourceSystem: 'jira',
        externalEventId: 'XH-103',
        repo: 'xinghe/payment',
        title: 'Auto handled bug',
        labels: ['auto-triage'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(autoCreated.decision).toBe('auto_work_created');
    const [convertedRun] = await svc.listRuleRuns(orgId, { teamId, decision: 'converted' });
    expect(convertedRun?.steps).toHaveLength(8);
    expect(convertedRun?.steps.at(-1)?.outcome).toBe('executed');
    expect(convertedRun?.workId).toBeTruthy();
    expect(await svc.listRuleRuns('other', { teamId })).toEqual([]);

    const runCount = (await svc.listRuleRuns(orgId, {})).length;
    const historicalId = convertedRun!.id;
    await expect(svc.replayRuleRun(orgId, historicalId, () => Promise.resolve(false))).rejects.toThrow(
      '无团队管理权限',
    );
    await expect(svc.replayRuleRun('other', historicalId, () => Promise.resolve(true))).rejects.toThrow(
      '触发记录不存在',
    );
    const replay = await svc.replayRuleRun(orgId, historicalId, (t) => Promise.resolve(t === teamId));
    expect(replay.originalDecision).toBe('converted');
    expect(replay.replayedSteps).toHaveLength(8);
    expect(await svc.listRuleRuns(orgId, {})).toHaveLength(runCount);
    const orgPolicy = await proactiveRepository.getPolicy(orgId, 'organization', orgId);
    const teamPolicy = await proactiveRepository.getPolicy(orgId, 'team', teamId);
    const replayNow = () => svc.replayRuleRun(orgId, historicalId, () => Promise.resolve(true));
    Object.assign(teamPolicy!, { mode: 'observe' });
    expect((await replayNow()).replayedDecision).toBe('observed');
    Object.assign(teamPolicy!, { mode: 'auto' });
    Object.assign(orgPolicy!, { mode: 'off' });
    expect((await replayNow()).replayedDecision).toBe('ignored_disabled');
    const hour = new Date(convertedRun!.createdAt).getUTCHours();
    Object.assign(orgPolicy!, {
      mode: 'auto',
      quietHours: { enabled: true, startHour: hour, endHour: (hour + 1) % 24, timeZone: 'UTC' },
    });
    expect((await replayNow()).replayedDecision).toBe('observed');
    Object.assign(orgPolicy!, { quietHours: undefined });
    proactiveRepository.countOrgAuto = () => Promise.resolve(1);
    Object.assign(orgPolicy!, { maxAutoTriggersPerHour: 1 });
    const limited = await svc.evaluateIncomingEvent({
      orgId,
      requestId: newId('req'),
      payload: {
        teamId,
        sourceSystem: 'jira',
        externalEventId: 'org-limit',
        repo: 'xinghe/payment',
        title: 'limited',
        labels: ['auto-triage'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(limited).toMatchObject({
      decision: 'observed',
      observation: { degradedReason: 'org_hourly_limit_reached' },
    });
    expect((await svc.listRuleRuns(orgId, { teamId }))[0]?.degradedReason).toBe('org_hourly_limit_reached');
    const [observed] = await svc.listRuleRuns(orgId, { teamId, decision: 'observed' });
    const legacy = await proactiveRepository.getObservationById(orgId, observed!.observationId!);
    Object.assign(legacy!.payload, {
      projectId: null,
      labels: ['auto-triage', null],
      fields: { severity: 'P1', nested: {}, flag: true, count: 4 },
    });
    Object.assign(orgPolicy!, { mode: 'observe' });
    expect(await svc.replayRuleRun(orgId, observed!.id, () => Promise.resolve(true))).toMatchObject({
      originalDecision: 'observed',
      replayedDecision: 'observed',
      changed: false,
    });
    Object.assign(orgPolicy!, { mode: 'auto' });
    expect(actions).toContain('orchestration.proactive.hourly_circuit_broken');
    proactiveRepository.countOrgAuto = () => Promise.resolve(0);
    blocked = true;
    expect(
      await svc.evaluateIncomingEvent({
        orgId,
        requestId: newId('req'),
        payload: {
          teamId,
          sourceSystem: 'jira',
          externalEventId: 'hard-block',
          repo: 'xinghe/payment',
          title: '预算不足',
          labels: ['auto-triage'],
          fields: { severity: 'P1' },
          confidence: 'high',
        },
      }),
    ).toMatchObject({ decision: 'observed', observation: { payload: { reason: '团队 API 预算已达硬上限' } } });
    blocked = false;
    // Auto mode when team pending limit is FULL -> paused_by_pending_limit!
    teamPendingFull = true;
    const paused = await svc.evaluateIncomingEvent({
      orgId,
      requestId: newId('req'),
      payload: {
        teamId,
        sourceSystem: 'jira',
        externalEventId: 'XH-104',
        repo: 'xinghe/payment',
        title: 'Paused by pending limit',
        labels: ['auto-triage'],
        fields: { severity: 'P1' },
        confidence: 'high',
      },
    });
    expect(paused.decision).toBe('paused_by_pending_limit');
    const log = await svc.listRuleRuns(orgId, { teamId });
    expect(log[0]).toMatchObject({ decision: 'paused_by_pending_limit', degradedReason: 'pending_limit_reached' });
    expect(log[0]?.steps[3]?.outcome).toBe('blocked');
    expect(log[1]?.steps[6]).toMatchObject({ outcome: 'degraded', summary: '团队 API 预算已达硬上限' });
    expect(log.some((r) => r.decision === 'ignored_unmatched')).toBe(true);
    expect(actions).toContain('orchestration.proactive.paused_by_pending_limit');

    // Explicit human request is NEVER blocked by pending limit or mode='off'!
    const explicitInput = {
      orgId,
      requestId: newId('req'),
      payload: {
        teamId,
        sourceSystem: 'jira',
        externalEventId: 'XH-105',
        repo: 'xinghe/payment',
        title: 'Explicitly assigned by Alice',
        labels: [],
        fields: {},
        confidence: 'high' as const,
        explicitRequesterId: 'mem_alice',
      },
    };
    const explicit = await svc.evaluateIncomingEvent(explicitInput);
    expect(explicit).toMatchObject({
      decision: 'explicit_request_accepted',
      work: { status: 'waiting_human_gate', currentCfvId: 'front-1' },
    });
    expect(await svc.evaluateIncomingEvent(explicitInput)).toEqual(explicit);
    await expect(
      svc.evaluateIncomingEvent({
        ...explicitInput,
        payload: { ...explicitInput.payload, explicitRequesterId: 'mem_invalid' },
      }),
    ).rejects.toThrow('发起人无权');

    // Team switches to 'off' -> matching proactive event ignored_mode_off
    await svc.upsertPolicy({
      orgId,
      actorId: 'mem_lead',
      actorRoles: ['team_lead'],
      requestId: newId('req'),
      payload: { scopeType: 'team', scopeRefId: teamId, mode: 'off' },
    });
    const offRes = await svc.evaluateIncomingEvent({
      orgId,
      requestId: newId('req'),
      payload: {
        teamId,
        sourceSystem: 'jira',
        externalEventId: 'XH-106',
        repo: 'xinghe/payment',
        title: 'Ignored while off',
        labels: ['auto-triage'],
        fields: { severity: 'P1' },
        confidence: 'medium',
      },
    });
    expect(offRes.decision).toBe('ignored_mode_off');

    // Update rule (disable it) -> unmatched; updating missing rule -> 404
    const updatedRule = await svc.updateRule({
      orgId,
      ruleId: rule.id,
      actorId: 'mem_lead',
      requestId: newId('req'),
      payload: {
        enabled: false,
        priority: 50,
        name: 'Disabled Rule',
        repoPattern: '*',
        matchLabels: [],
        matchFields: {},
        processTemplateId: null,
      },
    });
    expect(updatedRule.enabled).toBe(false);
    expect(
      (
        await svc.evaluateIncomingEvent({
          orgId,
          requestId: newId('req'),
          payload: {
            teamId,
            sourceSystem: 'jira',
            externalEventId: 'XH-107',
            repo: 'xinghe/payment',
            title: 'Rule disabled',
            labels: ['auto-triage'],
            fields: { severity: 'P1' },
            confidence: 'low',
          },
        })
      ).decision,
    ).toBe('unmatched');
    await expect(
      svc.updateRule({
        orgId,
        ruleId: 'prr_missing',
        actorId: 'mem_lead',
        requestId: newId('req'),
        payload: { enabled: true },
      }),
    ).rejects.toThrow(/not found/i);
  });

  it('exercises registerProactiveWorkRoutes HTTP endpoints and problem+json error handling', async () => {
    const orgId = newId('org');
    const teamId = newId('tem');
    const svc = createProactiveWorkService({
      ownsProject: () => Promise.resolve(true),
      projectFor: () => Promise.resolve('prj_1'),
      teams: () => Promise.resolve([]),
      checkTeamPendingCapacity: (_o, teamId, triggerSource) =>
        Promise.resolve({
          allowed: true,
          teamId,
          triggerSource,
          pendingCount: 0,
          maxPendingDecisions: 5,
        }),
      authorized: () => Promise.resolve(true),
      proactiveRepository: createInMemoryProactiveRepo(),
      orchestrationRepository: createFakeOrchRepo().repo,
      authorizationService: createFakeAuthz(),
      audit: createFakeAudit().audit,
    });

    const app = Fastify({ logger: false });
    let actor: { orgId: string; memberId: string; roles: string[] } | undefined;
    app.addHook('onRequest', (request, _reply, done) => {
      if (actor) {
        (request as unknown as { fasrunPrincipal?: unknown }).fasrunPrincipal = {
          orgId: actor.orgId,
          principalId: actor.memberId,
          memberId: actor.memberId,
          principalType: 'user',
          roles: actor.roles,
        };
      }
      done();
    });
    let selectedTeam: string | undefined;
    registerProactiveWorkRoutes(app, {
      prefix: '/api/orchestration/v1',
      proactiveWorkService: svc,
      teamScope: () => selectedTeam,
      visibleTeams: () => Promise.resolve([teamId]),
    });
    await app.ready();

    try {
      expect((await app.inject({ method: 'GET', url: '/api/orchestration/v1/proactive/policy' })).statusCode).toBe(401);

      actor = { orgId, memberId: 'mem_lead', roles: ['team_lead'] };
      expect(
        (await app.inject({ method: 'PUT', url: '/api/orchestration/v1/proactive/policy', payload: { bad: true } }))
          .statusCode,
      ).toBe(422);

      selectedTeam = 'not-visible';
      expect(
        (await app.inject({ method: 'GET', url: '/api/orchestration/v1/proactive/policy' })).json(),
      ).not.toHaveProperty('calibration');
      selectedTeam = undefined;
      // Team tries auto under default observe ceiling -> 422
      expect(
        (
          await app.inject({
            method: 'PUT',
            url: '/api/orchestration/v1/proactive/policy',
            payload: { scopeType: 'team', scopeRefId: teamId, mode: 'auto' },
          })
        ).statusCode,
      ).toBe(422);

      const ruleRes = await app.inject({
        method: 'POST',
        url: '/api/orchestration/v1/proactive/rules',
        payload: { teamId, projectId: 'prj_1', name: 'Route Rule', sourceSystem: 'jira', matchLabels: ['triage'] },
      });
      expect(ruleRes.statusCode).toBe(201);
      const ruleId = ruleRes.json<{ rule: { id: string } }>().rule.id;
      const runsUrl = '/api/orchestration/v1/proactive/runs?ruleId=' + ruleId;
      expect((await app.inject({ method: 'GET', url: runsUrl + '&teamId=other' })).statusCode).toBe(403);
      actor.orgId = 'another-org';
      expect((await app.inject({ method: 'GET', url: runsUrl })).statusCode).toBe(403);
      actor.orgId = orgId;
      expect((await app.inject({ method: 'GET', url: runsUrl })).statusCode).toBe(200);

      expect(
        (await app.inject({ method: 'GET', url: `/api/orchestration/v1/proactive/rules?teamId=${teamId}` })).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: `/api/orchestration/v1/proactive/rules/${ruleId}`,
            payload: { priority: 150 },
          })
        ).statusCode,
      ).toBe(200);

      const evalRes = await app.inject({
        method: 'POST',
        url: '/api/orchestration/v1/proactive/events/evaluate',
        payload: {
          teamId,
          sourceSystem: 'jira',
          externalEventId: 'RT-1',
          repo: 'xinghe/app',
          title: 'HTTP Observed Ticket',
          labels: ['triage'],
        },
      });
      expect(evalRes.statusCode).toBe(200);
      const historical = (await app.inject({ method: 'GET', url: runsUrl })).json<{ items: { id: string }[] }>()
        .items[0]!;
      const replayUrl = '/api/orchestration/v1/proactive/rule-runs/' + historical.id + '/replay';
      selectedTeam = 'elsewhere';
      expect((await app.inject({ method: 'POST', url: replayUrl })).statusCode).toBe(403);
      selectedTeam = teamId;
      expect((await app.inject({ method: 'POST', url: replayUrl })).json()).toMatchObject({
        ruleRunId: historical.id,
        ruleId,
      });
      expect((await app.inject({ method: 'POST', url: replayUrl.replace(historical.id, 'missing') })).statusCode).toBe(
        404,
      );
      selectedTeam = undefined;
      const obsId = evalRes.json<{ observation: { id: string } }>().observation.id;

      expect(
        (
          await app.inject({
            method: 'GET',
            url: `/api/orchestration/v1/proactive/observations?teamId=${teamId}&status=pending`,
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: `/api/orchestration/v1/proactive/observations/${obsId}/convert`,
            payload: { workType: 'bug' },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: `/api/orchestration/v1/proactive/observations/${obsId}/ignore`,
            payload: { reason: 'dup' },
          })
        ).statusCode,
      ).toBe(409);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/orchestration/v1/proactive/observations/pro_missing/ignore',
            payload: { reason: 'x' },
          })
        ).statusCode,
      ).toBe(404);
      expect((await app.inject({ method: 'GET', url: '/api/orchestration/v1/proactive/policy' })).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});

it('does not restart the dry-run cooldown when a repeated signal is deduplicated', async () => {
  const now = Date.now();
  const service = createProactiveWorkService({
    ownsProject: () => Promise.resolve(true),
    projectFor: () => Promise.resolve('project'),
    teams: () => Promise.resolve([]),
    authorized: () => Promise.resolve(true),
    checkTeamPendingCapacity: () => Promise.reject(new Error('dry run must not admit work')),
    proactiveRepository: createInMemoryProactiveRepo(),
    orchestrationRepository: createFakeOrchRepo().repo,
    authorizationService: createFakeAuthz(),
    audit: createFakeAudit().audit,
    history: () =>
      Promise.resolve(
        [70, 20, 0].map((minutes) => ({
          at: new Date(now - minutes * 60000).toISOString(),
          event: {
            teamId: 'team',
            projectId: 'project',
            sourceSystem: 'alert',
            repo: 'team/api',
            externalEventId: 'e' + minutes,
            title: 'test',
            fingerprint: 'same',
            confidence: 'high',
          },
        })),
      ),
  });
  const result = await service.dryRun('org', {
    teamId: 'team',
    projectId: 'project',
    name: 'test',
    sourceSystem: 'alert',
    repoPattern: '*',
    enabled: true,
    priority: 100,
    matchLabels: [],
    matchFields: {},
    cooldownMinutes: 60,
  });
  expect(result).toMatchObject({ autoCount: 2, dedupedCount: 1 });
  expect(result.details[1]?.steps[2]?.outcome).toBe('degraded');
  expect(result.details[0]?.predictedDecision).toBe('converted');
  const miss = await service.dryRun('org', {
    teamId: 'team',
    projectId: 'project',
    name: 'test',
    sourceSystem: 'alert',
    repoPattern: 'other/*',
    enabled: true,
    priority: 100,
    matchLabels: [],
    matchFields: { secret: 'hidden' },
  });
  expect(miss.details[0]?.failedClauses).toContain('仓库模式不匹配（other/*）');
  expect(JSON.stringify(miss)).not.toContain('hidden');
  expect(await service.listRuleRuns('org', {})).toEqual([]);
});

it('calibrates only recent human decisions, excludes automatic conversions and honors the ceiling', () => {
  const now = Date.now(),
    day = 86400000;
  const row = (status: ProactiveObservationRecord['status'], age = 1, decidedBy = 'admin') =>
    ({
      status,
      decidedBy,
      createdAt: new Date(now - age * day).toISOString(),
      decisionReason: '重复事件 · 测试',
      payload: { triage: { estimatedCostUsd: 1.25 } },
    }) as ProactiveObservationRecord;
  const items = [
    row('pending', 8),
    row('ignored', 8),
    row('pending'),
    row('converted', 1, 'system:proactive'),
    row('ignored'),
    ...Array.from({ length: 4 }, () => row('converted')),
  ];
  const policy = (age: number, mode: 'auto' | 'observe') =>
    ({ mode, updatedAt: new Date(now - age * day).toISOString() }) as ProactivePolicyRecord;
  const automatic = policy(90, 'auto');
  expect(calibrate(items, automatic, 'observe', 'observe', now, policy(2, 'observe')).observingDays).toBe(2);
  expect(calibrate(items, automatic, 'observe', 'observe', now, policy(14, 'observe')).observingDays).toBe(8);
  const malformed = [null, '1.50', Number.NaN, Infinity].map(
    (estimatedCostUsd) =>
      ({ ...row('pending'), payload: { triage: { estimatedCostUsd } } }) as unknown as ProactiveObservationRecord,
  );
  expect(calibrate([...malformed, row('pending')], undefined, 'observe', 'observe', now).estimatedWeeklyCostUsd).toBe(
    1.25,
  );
  expect(calibrate(items, undefined, 'auto', 'observe', now)).toMatchObject({
    observingDays: 8,
    windowDays: 7,
    totalMatched: 7,
    pendingCount: 1,
    convertedCount: 4,
    ignoredCount: 1,
    adoptionRate: 0.8,
    ignoreReasonBreakdown: { 重复事件: 1 },
    estimatedWeeklyCostUsd: 8.75,
    readyForAuto: true,
  });
  expect(calibrate(items, undefined, 'observe', 'observe', now).readyForAuto).toBe(false);
  expect(calibrate(items, undefined, 'auto', 'auto', now).readyForAuto).toBe(false);
  expect(calibrate(items.slice(0, -1), undefined, 'auto', 'observe', now).readyForAuto).toBe(false);
  expect(calibrate([...items, row('ignored')], undefined, 'auto', 'observe', now).readyForAuto).toBe(false);
  expect(calibrate(items.slice(2), undefined, 'auto', 'observe', now).readyForAuto).toBe(false);
  expect(calibrate([], undefined, 'auto', 'observe', now).adoptionRate).toBeNull();
});
it('skips diagnosis on misses, simulations and cooldown, and safely observes errors or timeouts', async () => {
  const repository = createInMemoryProactiveRepo();
  let duplicate = false;
  repository.guardUsage = () => Promise.resolve({ duplicate, count: 0 });
  let calls = 0;
  const svc = createProactiveWorkService({
    proactiveRepository: repository,
    orchestrationRepository: createFakeOrchRepo().repo,
    audit: createFakeAudit().audit,
    authorizationService: createFakeAuthz(),
    teams: () => Promise.resolve([]),
    projectFor: () => Promise.resolve('project'),
    ownsProject: () => Promise.resolve(true),
    authorized: () => Promise.resolve(true),
    checkTeamPendingCapacity: (_o, teamId, triggerSource) =>
      Promise.resolve({ allowed: true, teamId, triggerSource, pendingCount: 0, maxPendingDecisions: 5 }),
    diagnosisTimeoutMs: 15,
    diagnose: ({ title }) => {
      calls++;
      return title === 'exception' ? Promise.reject(new Error('private diagnostics')) : new Promise(() => {});
    },
  });
  const orgId = 'org',
    teamId = 'team',
    requestId = 'req',
    actorId = 'admin';
  const evaluate = (title: string, simulate = false) =>
    svc.evaluateIncomingEvent({
      orgId,
      requestId,
      payload: {
        teamId,
        sourceSystem: 'alert',
        title,
        externalEventId: title,
        repo: 'org/api',
        labels: [],
        fields: {},
        confidence: 'high',
        simulate,
      },
    });
  const rule = await svc.createRule({
    orgId,
    requestId,
    actorId,
    payload: {
      name: 'test',
      projectId: 'project',
      teamId,
      repoPattern: '*',
      matchFields: {},
      matchLabels: [],
      priority: 1,
      sourceSystem: 'alert',
      enabled: false,
    },
  });
  expect((await evaluate('miss')).decision).toBe('unmatched');
  await svc.updateRule({ orgId, requestId, actorId, ruleId: rule.id, payload: { enabled: true } });
  await evaluate('simulation', true);
  duplicate = true;
  expect(await evaluate('repeat')).toMatchObject({
    observation: { degradedReason: 'cooldown_deduped', payload: { traceSteps: expect.any(Array) as unknown } },
  });
  const runs = await svc.listRuleRuns(orgId, { teamId });
  expect(runs).toHaveLength(2);
  expect(runs[0]?.steps[2]?.outcome).toBe('degraded');
  expect(calls).toBe(0);
  duplicate = false;
  for (const title of ['timeout', 'exception']) {
    expect(await evaluate(title)).toMatchObject({
      decision: 'observed',
      observation: { confidence: 'low', payload: { triage: { summary: '只读分诊暂不可用，请人工核实后处理' } } },
    });
  }
  expect(calls).toBe(2);
});

it.each(['cooldown', 'disabled', 'quota', 'off'])(
  'rechecks %s after diagnosis under the event and rule locks',
  async (change) => {
    const orgId = 'org',
      teamId = 'team',
      requestId = 'request',
      actorId = 'admin';
    const repository = createInMemoryProactiveRepo(),
      works = createFakeOrchRepo().repo;
    const calls: string[] = [];
    let locked = false;
    repository.lockRule = (org, id) => {
      calls.push('row');
      return repository.getRuleById(org, id);
    };
    repository.guardUsage = () =>
      Promise.resolve({ duplicate: locked && change === 'cooldown', count: locked && change === 'quota' ? 500 : 0 });
    const svc = createProactiveWorkService({
      proactiveRepository: repository,
      orchestrationRepository: works,
      audit: createFakeAudit().audit,
      authorizationService: createFakeAuthz(),
      teams: () => Promise.resolve([]),
      projectFor: () => Promise.resolve('project'),
      ownsProject: () => Promise.resolve(true),
      authorized: () => Promise.resolve(true),
      checkTeamPendingCapacity: (_o, teamId, triggerSource) =>
        Promise.resolve({ allowed: true, teamId, triggerSource, pendingCount: 0, maxPendingDecisions: 5 }),
      diagnose: () => {
        calls.push('diagnose');
        return Promise.resolve({
          confidence: 'high',
          summary: '已研判',
          duplicateCandidates: [],
          evidence: [],
          estimatedCostUsd: 1,
        });
      },
      withEventLock: async (_, key, run) => {
        expect(key).toBe('proactive:alert:incoming');
        if (change === 'disabled') await repository.deleteRule(orgId, rule.id);
        if (change === 'off')
          await svc.upsertPolicy({
            orgId,
            actorId,
            requestId,
            actorRoles: ['org_admin'],
            payload: { mode: 'off', scopeType: 'organization', scopeRefId: orgId },
          });
        locked = true;
        calls.push('event');
        return run({ proactiveRepository: repository, orchestrationRepository: works });
      },
    });
    await svc.upsertPolicy({
      orgId,
      actorId,
      requestId,
      actorRoles: ['org_admin'],
      payload: {
        mode: 'auto',
        scopeType: 'organization',
        scopeRefId: orgId,
        orgAdminConfirmed: true,
        confirmReason: '测试',
      },
    });
    const rule = await svc.createRule({
      orgId,
      requestId,
      actorId,
      payload: {
        name: 'test',
        projectId: 'project',
        teamId,
        repoPattern: '*',
        matchFields: {},
        matchLabels: [],
        priority: 1,
        sourceSystem: 'alert',
        enabled: true,
      },
    });
    const result = await svc.evaluateIncomingEvent({
      orgId,
      requestId,
      payload: {
        teamId,
        sourceSystem: 'alert',
        title: '事件',
        externalEventId: 'incoming',
        repo: 'org/api',
        labels: [],
        fields: {},
        confidence: 'high',
        simulate: false,
      },
    });
    expect(calls).toEqual(change === 'disabled' ? ['diagnose', 'event'] : ['diagnose', 'event', 'row']);
    if (change === 'disabled') expect(result.decision).toBe('unmatched');
    else if (change === 'off') expect(result.decision).toBe('ignored_mode_off');
    else
      expect(result).toMatchObject({
        decision: 'observed',
        observation: { degradedReason: change === 'cooldown' ? 'cooldown_deduped' : 'daily_limit_reached' },
      });
  },
);
