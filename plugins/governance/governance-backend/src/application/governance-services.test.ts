// Unit tests for governance hierarchical budgets, dual-control security policies, audit query/export, and Fastify routes (SF-8 T001, D-1, TC-SEC-012, TC-SEC-013, TC-SEC-014).
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import {
  PLATFORM_AUDIT_ORG_ID,
  sanitizeAuditExportDetails,
  classifyAuditEvent,
  type AuditEventView,
  type BudgetPolicyRecord,
  type BudgetReleaseRecord,
  type GovernanceCostSample,
  type SecurityPolicyProposalRecord,
  type SecurityPolicyRecord,
} from '@fasrun/plugin-governance-common';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { GovernanceRepository } from '../infrastructure/governance-repository.js';
import { createGovernanceAuditQueryService } from './audit-query-service.js';
import { createGovernanceBudgetService } from './budget-service.js';
import { registerGovernanceRoutes } from './governance-routes.js';
import { createSecurityPolicyService } from './security-policy-service.js';

function createInMemoryGovernanceRepo(auditEvents: AuditEventView[] = []): GovernanceRepository {
  const budgets: BudgetPolicyRecord[] = [];
  const releases: BudgetReleaseRecord[] = [];
  const policies: SecurityPolicyRecord[] = [];
  const proposals: SecurityPolicyProposalRecord[] = [];

  return {
    listBudgetPolicies: (orgId) => Promise.resolve(budgets.filter((b) => b.orgId === orgId)),
    findBudgetPolicyById: (orgId, id) => Promise.resolve(budgets.find((b) => b.orgId === orgId && b.id === id)),
    upsertBudgetPolicy: (input) => {
      const now = new Date().toISOString();
      const idx = budgets.findIndex(
        (b) => b.orgId === input.orgId && b.scopeType === input.scopeType && b.scopeRefId === input.scopeRefId,
      );
      if (idx >= 0) {
        const prev = budgets[idx]!;
        const next: BudgetPolicyRecord = {
          ...prev,
          parentPolicyId: input.parentPolicyId,
          currency: input.currency,
          monthlyLimit: input.monthlyLimit,
          mode: input.mode,
          warnThresholdPct: input.warnThresholdPct,
          hardThresholdPct: input.hardThresholdPct,
          downgradeModelProfile: input.downgradeModelProfile,
          updatedAt: now,
          version: prev.version + 1,
        };
        budgets[idx] = next;
        return Promise.resolve(next);
      }
      const created: BudgetPolicyRecord = {
        id: newId('bdg'),
        orgId: input.orgId,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        parentPolicyId: input.parentPolicyId,
        currency: input.currency,
        monthlyLimit: input.monthlyLimit,
        mode: input.mode,
        warnThresholdPct: input.warnThresholdPct,
        hardThresholdPct: input.hardThresholdPct,
        downgradeModelProfile: input.downgradeModelProfile,
        createdAt: now,
        updatedAt: now,
        createdBy: input.actorId,
        version: 1,
      };
      budgets.push(created);
      return Promise.resolve(created);
    },
    async insertBudgetRelease(input) {
      const existing = releases.find(
        (r) =>
          r.orgId === input.orgId &&
          r.workId === input.workId &&
          r.executionId === input.executionId &&
          r.status === 'pending',
      );
      if (existing) return { release: existing, created: false };
      return { release: await this.createBudgetRelease(input), created: true };
    },
    createBudgetRelease: (input) => {
      const now = new Date().toISOString();
      const created: BudgetReleaseRecord = {
        id: newId('brl'),
        orgId: input.orgId,
        workId: input.workId,
        executionId: input.executionId,
        budgetPolicyId: input.budgetPolicyId,
        requestedBy: input.requestedBy,
        approvedBy: null,
        status: 'pending',
        reason: input.reason,
        createdAt: now,
        updatedAt: now,
        createdBy: input.actorId,
        version: 1,
      };
      releases.push(created);
      return Promise.resolve(created);
    },
    findBudgetReleaseById: (orgId, id) => Promise.resolve(releases.find((r) => r.orgId === orgId && r.id === id)),
    listBudgetReleases: (orgId, status) =>
      Promise.resolve(releases.filter((r) => r.orgId === orgId && (!status || r.status === status))),
    updateBudgetReleaseDecision: (input) => {
      const idx = releases.findIndex((r) => r.orgId === input.orgId && r.id === input.releaseId);
      if (idx < 0) return Promise.resolve(undefined);
      const prev = releases[idx]!;
      const next: BudgetReleaseRecord = {
        ...prev,
        status: input.status,
        approvedBy: input.approvedBy,
        reason: input.reason,
        updatedAt: new Date().toISOString(),
        version: prev.version + 1,
      };
      releases[idx] = next;
      return Promise.resolve(next);
    },
    createSecurityPolicyProposal: (input) => {
      const now = new Date().toISOString();
      const created: SecurityPolicyProposalRecord = {
        id: newId('prp'),
        orgId: input.orgId,
        targetPolicyId: input.targetPolicyId,
        category: input.category,
        scopeType: input.scopeType,
        scopeRefId: input.scopeRefId,
        name: input.name,
        rulePayload: { ...input.rulePayload },
        status: 'proposed',
        proposedBy: input.proposedBy,
        confirmedBy: null,
        confirmedAt: null,
        decisionReason: null,
        createdAt: now,
        updatedAt: now,
        createdBy: input.proposedBy,
        version: 1,
      };
      proposals.push(created);
      return Promise.resolve(created);
    },
    findSecurityPolicyProposalById: (orgId, id) =>
      Promise.resolve(proposals.find((p) => p.orgId === orgId && p.id === id)),
    listSecurityPolicyProposals: (orgId) => Promise.resolve(proposals.filter((p) => p.orgId === orgId)),
    confirmSecurityPolicyProposal: (input) => {
      const idx = proposals.findIndex(
        (p) => p.orgId === input.orgId && p.id === input.proposalId && p.status === 'proposed',
      );
      if (idx < 0) return Promise.resolve(undefined);
      const prev = proposals[idx]!;
      if (prev.targetPolicyId) {
        const pIdx = policies.findIndex((pol) => pol.id === prev.targetPolicyId);
        if (pIdx >= 0) {
          policies[pIdx] = { ...policies[pIdx]!, status: 'superseded' };
        }
      }
      const now = input.now.toISOString();
      const createdPolicy: SecurityPolicyRecord = {
        id: newId('pol'),
        orgId: prev.orgId,
        category: prev.category,
        scopeType: prev.scopeType,
        scopeRefId: prev.scopeRefId,
        name: prev.name,
        rulePayload: { ...prev.rulePayload },
        status: 'active',
        proposedBy: prev.proposedBy,
        confirmedBy: input.confirmedBy,
        confirmedAt: now,
        createdAt: now,
        updatedAt: now,
        createdBy: input.confirmedBy,
        version: 1,
      };
      policies.push(createdPolicy);
      const updatedProposal: SecurityPolicyProposalRecord = {
        ...prev,
        status: 'confirmed',
        confirmedBy: input.confirmedBy,
        confirmedAt: now,
        decisionReason: input.reason,
        updatedAt: now,
        version: prev.version + 1,
      };
      proposals[idx] = updatedProposal;
      return Promise.resolve({ proposal: updatedProposal, policy: createdPolicy });
    },
    rejectSecurityPolicyProposal: (input) => {
      const idx = proposals.findIndex(
        (p) => p.orgId === input.orgId && p.id === input.proposalId && p.status === 'proposed',
      );
      if (idx < 0) return Promise.resolve(undefined);
      const prev = proposals[idx]!;
      const now = input.now.toISOString();
      const next: SecurityPolicyProposalRecord = {
        ...prev,
        status: 'rejected',
        confirmedBy: input.rejectedBy,
        confirmedAt: now,
        decisionReason: input.reason,
        updatedAt: now,
        version: prev.version + 1,
      };
      proposals[idx] = next;
      return Promise.resolve(next);
    },
    listActiveSecurityPolicies: (orgId) =>
      Promise.resolve(policies.filter((p) => p.orgId === orgId && p.status === 'active')),
    findSecurityPolicyById: (orgId, id) => Promise.resolve(policies.find((p) => p.orgId === orgId && p.id === id)),
    queryAuditEvents: (chainOrgId, filter) => {
      let filtered = auditEvents.filter((e) => e.orgId === chainOrgId);
      if (filter.teamId) filtered = filtered.filter((e) => e.details.teamId === filter.teamId);
      if (filter.category) filtered = filtered.filter((e) => classifyAuditEvent(e.action).category === filter.category);
      if (filter.resource) filtered = filtered.filter((e) => classifyAuditEvent(e.action).resource === filter.resource);
      if (filter.q) filtered = filtered.filter((e) => filter.actorNames?.get(e.actorId)?.includes(filter.q!));
      if (filter.action) filtered = filtered.filter((e) => e.action === filter.action);
      if (filter.actorId) filtered = filtered.filter((e) => e.actorId === filter.actorId);
      if (filter.actorDisplayContains) {
        filtered = filtered.filter((e) => (e.actorDisplay ?? '').includes(filter.actorDisplayContains!));
      }
      const cursor = filter.cursorSeq;
      if (filter.order === 'desc') filtered.reverse();
      if (cursor !== undefined)
        filtered = filtered.filter((e) => (filter.order === 'desc' ? e.seq < cursor : e.seq > cursor));
      return Promise.resolve(filtered.slice(0, filter.limit + 1));
    },
    summarizeAuditEvents: (orgId, filter) =>
      Promise.resolve(
        auditEvents
          .filter((e) => e.orgId === orgId && (!filter.teamId || e.details.teamId === filter.teamId))
          .map((e) => ({ action: e.action, count: 1 })),
      ),
    listAllAuditEventsOrdered: (chainOrgId) =>
      Promise.resolve(auditEvents.filter((e) => e.orgId === chainOrgId).sort((a, b) => a.seq - b.seq)),
  };
}

describe('Governance application services & HTTP routes (TC-SEC-012, TC-SEC-013, TC-SEC-014)', () => {
  it('TC-SEC-012 enforces hierarchical budget caps, warn/downgrade/release flows, and excludes personal subscriptions from USD spend', async () => {
    const orgId = newId('org');
    const teamId = newId('tem');
    const projectId = newId('prj');
    const memberId = newId('mem');
    const audit = createInMemoryAuditService();
    const repo = createInMemoryGovernanceRepo();
    let samples: GovernanceCostSample[] = [];
    const warnings: string[] = [];
    const releaseEvents: string[] = [];

    const budgetService = createGovernanceBudgetService({
      repository: repo,
      audit,
      costSource: () => Promise.resolve(samples),
      onBudgetWarning: (e) => {
        warnings.push(e.policy.id);
      },
      onBudgetReleaseRequested: (e) => {
        releaseEvents.push(e.release.id);
      },
    });

    // Org budget: 1000 USD
    const orgBudget = await budgetService.upsertBudgetPolicy({
      orgId,
      payload: {
        scopeType: 'organization',
        scopeRefId: orgId,
        currency: 'USD',
        monthlyLimit: 1000,
        mode: 'warn_only',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
      },
      actorId: 'admin_1',
      requestId: 'req_1',
    });

    // Team budget: 300 USD hard_limit with downgrade profile
    const teamBudget = await budgetService.upsertBudgetPolicy({
      orgId,
      payload: {
        scopeType: 'team',
        scopeRefId: teamId,
        parentPolicyId: orgBudget.id,
        currency: 'USD',
        monthlyLimit: 300,
        mode: 'hard_limit',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
        downgradeModelProfile: 'openrouter/deepseek-v3-lite',
      },
      actorId: 'admin_1',
      requestId: 'req_2',
    });

    // Child project > team parent (400 > 300) MUST fail
    await expect(
      budgetService.upsertBudgetPolicy({
        orgId,
        payload: {
          scopeType: 'project',
          scopeRefId: projectId,
          parentPolicyId: teamBudget.id,
          currency: 'USD',
          monthlyLimit: 400,
          mode: 'warn_only',
          warnThresholdPct: 80,
          hardThresholdPct: 100,
        },
        actorId: 'admin_1',
        requestId: 'req_3',
      }),
    ).rejects.toThrow(/exceeds parent/);

    // Invalid parent id & inverted hierarchy rejected
    await expect(
      budgetService.upsertBudgetPolicy({
        orgId,
        payload: {
          scopeType: 'project',
          scopeRefId: projectId,
          parentPolicyId: 'bdg_missing',
          currency: 'USD',
          monthlyLimit: 100,
          mode: 'warn_only',
          warnThresholdPct: 80,
          hardThresholdPct: 100,
        },
        actorId: 'admin_1',
        requestId: 'req_3b',
      }),
    ).rejects.toThrow(/not found/);
    await expect(
      budgetService.upsertBudgetPolicy({
        orgId,
        payload: {
          scopeType: 'team',
          scopeRefId: newId('tem'),
          parentPolicyId: teamBudget.id,
          currency: 'USD',
          monthlyLimit: 100,
          mode: 'warn_only',
          warnThresholdPct: 80,
          hardThresholdPct: 100,
        },
        actorId: 'admin_1',
        requestId: 'req_3c',
      }),
    ).rejects.toThrow(/must be broader/);

    // Valid project (200) & member (100) budgets; reducing team below project child fails
    await budgetService.upsertBudgetPolicy({
      orgId,
      payload: {
        scopeType: 'project',
        scopeRefId: projectId,
        parentPolicyId: teamBudget.id,
        currency: 'USD',
        monthlyLimit: 200,
        mode: 'warn_only',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
      },
      actorId: 'admin_1',
      requestId: 'req_4',
    });
    await budgetService.upsertBudgetPolicy({
      orgId,
      payload: {
        scopeType: 'member',
        scopeRefId: memberId,
        currency: 'USD',
        monthlyLimit: 100,
        mode: 'warn_only',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
      },
      actorId: 'admin_1',
      requestId: 'req_4b',
    });
    await expect(
      budgetService.upsertBudgetPolicy({
        orgId,
        payload: {
          scopeType: 'team',
          scopeRefId: teamId,
          parentPolicyId: orgBudget.id,
          currency: 'USD',
          monthlyLimit: 150,
          mode: 'hard_limit',
          warnThresholdPct: 80,
          hardThresholdPct: 100,
        },
        actorId: 'admin_1',
        requestId: 'req_4c',
      }),
    ).rejects.toThrow(/smaller than child/);

    // Personal subscription calls are excluded from USD budget spend and never trigger monetary alarms
    samples = [
      {
        workId: 'wrk_1',
        executionId: 'exe_1',
        teamId,
        projectId,
        memberId,
        callMode: 'personal_subscription',
        costUsd: 999,
        tokens: 150000,
      },
      {
        workId: 'wrk_2',
        executionId: 'exe_2',
        teamId,
        projectId,
        memberId,
        callMode: 'team_api',
        costUsd: 50,
        tokens: 12000,
      },
    ];

    const summaries = await budgetService.listBudgetUsageSummaries(orgId);
    const teamSummary = summaries.find((s) => s.policy.id === teamBudget.id)!;
    expect(teamSummary.teamApiSpendUsd).toBe(50);
    expect(teamSummary.personalSubscriptionCallCount).toBe(1);
    expect(teamSummary.personalSubscriptionTokens).toBe(150000);

    // Personal subscription evaluation always allowed with zero USD
    const subEval = await budgetService.evaluateExecutionBudget({
      orgId,
      teamId,
      workId: 'wrk_3',
      executionId: 'exe_3',
      callMode: 'personal_subscription',
      estimatedCostUsd: 500,
      allowDowngrade: false,
      actorId: memberId,
      requestId: 'req_5',
    });
    expect(subEval.allowed).toBe(true);
    expect(subEval.personalSubscriptionExcluded).toBe(true);

    // Team API under warn threshold -> allow
    const allowEval = await budgetService.evaluateExecutionBudget({
      orgId,
      teamId,
      projectId,
      memberId,
      workId: 'wrk_3',
      executionId: 'exe_3',
      callMode: 'team_api',
      estimatedCostUsd: 10,
      allowDowngrade: true,
      actorId: memberId,
      requestId: 'req_6',
    });
    expect(allowEval.action).toBe('allow');

    // Team API crossing 80% warning on member budget (50 + 35 = 85 / 100) -> warn
    const warnEval = await budgetService.evaluateExecutionBudget({
      orgId,
      teamId,
      projectId,
      memberId,
      workId: 'wrk_4',
      executionId: 'exe_4',
      callMode: 'team_api',
      estimatedCostUsd: 35,
      allowDowngrade: true,
      actorId: memberId,
      requestId: 'req_7',
    });
    expect(warnEval.action).toBe('warn');
    expect(warnings.length).toBe(1);

    // Team API crossing 100% hard_limit on team (50 + 260 = 310 / 300) with allowDowngrade -> downgrade
    const downgradeEval = await budgetService.evaluateExecutionBudget({
      orgId,
      teamId,
      workId: 'wrk_5',
      executionId: 'exe_5',
      callMode: 'team_api',
      estimatedCostUsd: 260,
      allowDowngrade: true,
      actorId: memberId,
      requestId: 'req_8',
    });
    expect(downgradeEval.allowed).toBe(true);
    expect(downgradeEval.action).toBe('downgrade');
    expect(downgradeEval.downgradeModelProfile).toBe('openrouter/deepseek-v3-lite');

    // Same overrun with allowDowngrade: false -> require_release + reject one, approve another + conflict on second decide
    const releaseEvalReject = await budgetService.evaluateExecutionBudget({
      orgId,
      teamId,
      workId: 'wrk_6a',
      executionId: 'exe_6a',
      callMode: 'team_api',
      estimatedCostUsd: 260,
      allowDowngrade: false,
      actorId: memberId,
      requestId: 'req_9a',
    });
    const rejectedRel = await budgetService.decideBudgetRelease({
      orgId,
      releaseId: releaseEvalReject.releaseId!,
      payload: { decision: 'rejected', reason: 'Wait for next billing cycle' },
      actorId: 'lead_1',
      requestId: 'req_9b',
    });
    expect(rejectedRel.status).toBe('rejected');

    const releaseEval = await budgetService.evaluateExecutionBudget({
      orgId,
      teamId,
      workId: 'wrk_6',
      executionId: 'exe_6',
      callMode: 'team_api',
      estimatedCostUsd: 260,
      allowDowngrade: false,
      actorId: memberId,
      requestId: 'req_9',
    });
    expect(releaseEval.allowed).toBe(false);
    expect(releaseEval.action).toBe('require_release');
    expect(releaseEvents).toContain(releaseEval.releaseId!);

    expect(await budgetService.listBudgetReleases(orgId, 'pending')).toHaveLength(1);
    const approved = await budgetService.decideBudgetRelease({
      orgId,
      releaseId: releaseEval.releaseId!,
      payload: { decision: 'approved', reason: 'Urgent P0 release' },
      actorId: 'lead_1',
      requestId: 'req_10',
    });
    expect(approved.status).toBe('approved');
    await expect(
      budgetService.decideBudgetRelease({
        orgId,
        releaseId: releaseEval.releaseId!,
        payload: { decision: 'rejected' },
        actorId: 'lead_1',
        requestId: 'req_11',
      }),
    ).rejects.toThrow(/already approved/);
    await expect(
      budgetService.decideBudgetRelease({
        orgId,
        releaseId: 'brl_missing',
        payload: { decision: 'approved' },
        actorId: 'lead_1',
        requestId: 'req_12',
      }),
    ).rejects.toThrow(/not found/);
  });

  it('TC-SEC-013 enforces dual-control security policy propose/confirm SoD and blocks violations across all 4 categories', async () => {
    const orgId = newId('org');
    const teamId = newId('tem');
    const projectId = newId('prj');
    const audit = createInMemoryAuditService();
    const repo = createInMemoryGovernanceRepo();
    const policySvc = createSecurityPolicyService({ repository: repo, audit });

    const prop1 = await policySvc.proposeChange({
      orgId,
      payload: {
        category: 'content_exclusion',
        scopeType: 'organization',
        scopeRefId: orgId,
        name: 'Exclude secrets & HR repo',
        rulePayload: {
          excludedPaths: ['secrets/**', 'hr/*.csv', '.env'],
          excludedRepos: ['xinghe/hr-private'],
          excludedEntityIds: ['wrk_secret'],
        },
      },
      proposedBy: 'sec_alice',
      requestId: 'req_1',
    });

    // Self-confirmation MUST be rejected (SoD) and keep policy inactive
    await expect(
      policySvc.confirmProposal({
        orgId,
        proposalId: prop1.id,
        confirmedBy: 'sec_alice',
        requestId: 'req_2',
      }),
    ).rejects.toThrow(/separation of duties/i);
    expect(await policySvc.listActivePolicies(orgId)).toHaveLength(0);

    // Distinct security admin confirms -> becomes active
    const confirmed1 = await policySvc.confirmProposal({
      orgId,
      proposalId: prop1.id,
      confirmedBy: 'sec_bob',
      reason: 'Reviewed exclusion scope',
      requestId: 'req_3',
    });
    expect(confirmed1.policy.proposedBy).toBe('sec_alice');
    expect(confirmed1.policy.confirmedBy).toBe('sec_bob');

    // Duplicate confirm or missing proposal errors
    await expect(
      policySvc.confirmProposal({ orgId, proposalId: prop1.id, confirmedBy: 'sec_bob', requestId: 'req_3b' }),
    ).rejects.toThrow(/already confirmed/);
    await expect(
      policySvc.confirmProposal({ orgId, proposalId: 'prp_missing', confirmedBy: 'sec_bob', requestId: 'req_3c' }),
    ).rejects.toThrow(/not found/);

    // Supersede existing policy + reject another proposal
    const propUpdate = await policySvc.proposeChange({
      orgId,
      payload: {
        targetPolicyId: confirmed1.policy.id,
        category: 'content_exclusion',
        scopeType: 'organization',
        scopeRefId: orgId,
        name: 'Exclude secrets v2',
        rulePayload: {
          excludedPaths: ['secrets/**', 'hr/*', '.env'],
          excludedRepos: ['xinghe/hr-private'],
          excludedEntityIds: ['wrk_secret'],
        },
      },
      proposedBy: 'sec_alice',
      requestId: 'req_4',
    });
    await policySvc.confirmProposal({ orgId, proposalId: propUpdate.id, confirmedBy: 'sec_bob', requestId: 'req_4b' });

    const propReject = await policySvc.proposeChange({
      orgId,
      payload: {
        category: 'mcp_tool',
        scopeType: 'team',
        scopeRefId: teamId,
        name: 'Temporary block',
        rulePayload: { deniedTools: ['entry.dangerous'], deniedGroups: ['admin'] },
      },
      proposedBy: 'sec_alice',
      requestId: 'req_5',
    });
    const rejected = await policySvc.rejectProposal({
      orgId,
      proposalId: propReject.id,
      rejectedBy: 'sec_bob',
      reason: 'Not needed',
      requestId: 'req_5b',
    });
    expect(rejected.status).toBe('rejected');
    await expect(
      policySvc.rejectProposal({ orgId, proposalId: propReject.id, rejectedBy: 'sec_bob', requestId: 'req_5c' }),
    ).rejects.toThrow(/already rejected/);
    await expect(
      policySvc.rejectProposal({ orgId, proposalId: 'prp_missing', rejectedBy: 'sec_bob', requestId: 'req_5d' }),
    ).rejects.toThrow(/not found/);
    await expect(
      policySvc.proposeChange({
        orgId,
        payload: {
          targetPolicyId: 'pol_missing',
          category: 'mcp_tool',
          scopeType: 'organization',
          scopeRefId: orgId,
          name: 'Bad target',
          rulePayload: { deniedTools: [] },
        },
        proposedBy: 'sec_alice',
        requestId: 'req_5e',
      }),
    ).rejects.toThrow(/not found/);

    // Confirm model_provider, mcp_tool, network_egress policies
    for (const spec of [
      {
        category: 'model_provider' as const,
        scopeType: 'organization' as const,
        scopeRefId: orgId,
        name: 'Allow Anthropic & OpenRouter',
        rulePayload: {
          allowedProviders: ['anthropic', 'openrouter'],
          deniedProviders: ['untrusted-llm'],
          allowedModels: ['claude-sonnet-4-5'],
        },
      },
      {
        category: 'mcp_tool' as const,
        scopeType: 'team' as const,
        scopeRefId: teamId,
        name: 'Restrict admin MCP',
        rulePayload: { deniedTools: ['admin.wipe'], deniedGroups: ['admin'] },
      },
      {
        category: 'network_egress' as const,
        scopeType: 'project' as const,
        scopeRefId: projectId,
        name: 'Allow GitHub & registry',
        rulePayload: { allowedHosts: ['github.com', '*.npmjs.org'], deniedHosts: ['evil.example'] },
      },
    ]) {
      const p = await policySvc.proposeChange({ orgId, payload: spec, proposedBy: 'sec_alice', requestId: 'req_p' });
      await policySvc.confirmProposal({ orgId, proposalId: p.id, confirmedBy: 'sec_bob', requestId: 'req_c' });
    }

    expect(await policySvc.listProposals(orgId)).toHaveLength(6);

    // Content exclusion checks
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'content_exclusion',
          targetPath: 'secrets/key.pem',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'content_exclusion',
          targetPath: 'hr/payroll.csv',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'content_exclusion',
          targetPath: '.env',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'content_exclusion',
          targetRepo: 'xinghe/hr-private',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'content_exclusion',
          targetEntityId: 'wrk_secret',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'content_exclusion',
          targetPath: 'src/index.ts',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(true);

    // Model provider checks
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'model_provider',
          provider: 'untrusted-llm',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'model_provider',
          provider: 'other-vendor',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'model_provider',
          provider: 'anthropic',
          model: 'unknown-model',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          category: 'model_provider',
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(true);

    // MCP tool checks
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          teamId,
          category: 'mcp_tool',
          mcpToolName: 'admin.wipe',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          teamId,
          category: 'mcp_tool',
          mcpToolGroup: 'admin',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          teamId,
          category: 'mcp_tool',
          mcpToolName: 'entry.search',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(true);

    // Network egress checks
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          projectId,
          category: 'network_egress',
          egressHost: 'evil.example',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          projectId,
          category: 'network_egress',
          egressHost: 'random.invalid',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(false);
    expect(
      (
        await policySvc.evaluateCheck({
          orgId,
          projectId,
          category: 'network_egress',
          egressHost: 'registry.npmjs.org',
          actorId: 'u',
          requestId: 'r',
        })
      ).allowed,
    ).toBe(true);
    expect(
      (await policySvc.evaluateCheck({ orgId, projectId, category: 'network_egress', actorId: 'u', requestId: 'r' }))
        .allowed,
    ).toBe(true);
  });

  it('TC-SEC-014 isolates org/platform audit queries, verifies hash chain, exports sanitized CSV/JSON, and exercises Fastify routes', async () => {
    const orgA = newId('org');
    const orgB = newId('org');
    const audit = createInMemoryAuditService();
    await audit.record(
      { orgId: orgA, actorId: 'mem_1', actorDisplay: '周景行 经助手', requestId: 'req_a1' },
      'governance.budget.upserted',
      {
        teamId: 'team-one',
        ticketBody: 'RAW SECRET BODY MUST BE STRIPPED',
        apiKey: 'sk-secret-value-123456',
        safe: 'ok,with"comma',
      },
    );
    await audit.record(
      { orgId: PLATFORM_AUDIT_ORG_ID, actorId: 'plat_1', requestId: 'req_p1' },
      'platform.org.created',
      {
        orgSlug: 'xinghe',
      },
    );

    const orgARecords = await audit.list!(orgA);
    const platRecords = await audit.list!(PLATFORM_AUDIT_ORG_ID);
    const allViews: AuditEventView[] = [...orgARecords, ...platRecords].map((r) => ({
      ...r,
      actorDisplay: r.actorDisplay ?? null,
    }));

    const repo = createInMemoryGovernanceRepo(allViews);
    const budgetService = createGovernanceBudgetService({ repository: repo, audit });
    const securityPolicyService = createSecurityPolicyService({ repository: repo, audit });
    const auditQueryService = createGovernanceAuditQueryService({ repository: repo, audit });

    // Non-platform auditor cannot query platform chain or cross-org
    await expect(
      auditQueryService.queryEvents({
        callerOrgId: orgA,
        isPlatformAuditor: false,
        filter: { chain: 'platform', limit: 20 },
      }),
    ).rejects.toThrow(/platform_auditor/);
    await expect(
      auditQueryService.queryEvents({
        callerOrgId: orgA,
        isPlatformAuditor: false,
        filter: { chain: 'organization', targetOrgId: orgB, limit: 20 },
      }),
    ).rejects.toThrow(/Cross-organization/);

    // Platform auditor can query platform chain and verify hash chain
    const platRes = await auditQueryService.queryEvents({
      callerOrgId: orgA,
      isPlatformAuditor: true,
      filter: { chain: 'platform', limit: 20 },
    });
    expect(platRes.items).toHaveLength(1);
    const scan = vi.spyOn(repo, 'queryAuditEvents').mockImplementation((_org, filter) =>
      Promise.resolve(
        Array.from({ length: 201 }, (_, index) => ({
          ...platRes.items[0]!,
          seq: (filter.cursorSeq ?? 3001) - index - 1,
          details: { teamId: 'other' },
        })),
      ),
    );
    const truncated = await auditQueryService.queryEvents({
      callerOrgId: orgA,
      isPlatformAuditor: false,
      filter: {
        chain: 'organization',
        teamId: 'target',
        filterAst: JSON.stringify({ field: 'action', op: 'eq', value: 'none' }),
        limit: 10,
      },
    });
    expect(truncated).toMatchObject({ items: [], hasMore: true, nextCursorSeq: 1001 });
    expect(scan).toHaveBeenCalledTimes(10);
    const boundedExport = await auditQueryService.exportEvents({
      callerOrgId: orgA,
      isPlatformAuditor: false,
      actorId: 'admin_a',
      requestId: 'req_bounded',
      payload: {
        chain: 'organization',
        format: 'json',
        limit: 100,
        filterAst: JSON.stringify({ field: 'action', op: 'eq', value: 'none' }),
      },
    });
    expect(boundedExport).toMatchObject({ recordCount: 0, hasMore: true, nextCursorSeq: 1001 });
    scan.mockRestore();
    const verifyRes = await auditQueryService.verifyChain({
      callerOrgId: orgA,
      isPlatformAuditor: true,
      chain: 'organization',
      targetOrgId: orgA,
    });
    expect(verifyRes.ok).toBe(true);
    expect(verifyRes.checkedCount).toBe(1);

    // Export CSV & JSON strips ticketBody and records export audit event
    const csvExport = await auditQueryService.exportEvents({
      callerOrgId: orgA,
      isPlatformAuditor: false,
      actorId: 'admin_a',
      requestId: 'req_exp_1',
      payload: { chain: 'organization', format: 'csv', limit: 100 },
    });
    expect(csvExport.contentType).toContain('text/csv');
    expect(csvExport.content).not.toContain('RAW SECRET BODY');
    expect(csvExport.content).not.toContain('sk-secret-value');
    expect(sanitizeAuditExportDetails({ nested: { sourceCode: 'hidden', ok: 1 } })).toEqual({ nested: { ok: 1 } });

    const jsonExport = await auditQueryService.exportEvents({
      callerOrgId: orgA,
      isPlatformAuditor: true,
      actorId: 'auditor_1',
      requestId: 'req_exp_2',
      payload: { chain: 'platform', format: 'json', limit: 100 },
    });
    expect(jsonExport.contentType).toContain('application/json');
    expect((await audit.list!(orgA)).some((e) => e.action === 'governance.audit.exported')).toBe(true);

    // Exercise Fastify routes (401 unauthenticated, 200/201/403/422 authenticated)
    const app = Fastify();
    app.addHook('onRequest', (req, _rep, done) => {
      const authHeader = req.headers['x-test-actor'];
      if (typeof authHeader === 'string') {
        req.fasrunPrincipal = {
          orgId: orgA,
          principalId: authHeader,
          memberId: authHeader,
          kind: 'member',
        };
      }
      done();
    });
    registerGovernanceRoutes(app, {
      prefix: '/api/governance/v1',
      budgetService,
      securityPolicyService,
      auditQueryService,
      canReadTeamAudit: (_, team) => Promise.resolve(team === 'team-one'),
      isPlatformAuditor: ({ principalId }) => principalId === 'auditor_1',
    });

    const teamPath = '/api/governance/v1/teams/team-one/audit/';
    const headers = { 'x-test-actor': 'team-lead' };
    const queryTeam = (field: string, value: string) =>
      app.inject({
        headers,
        url: teamPath + 'events',
        query: { teamId: 'other', filterAst: JSON.stringify({ field, op: 'eq', value }) },
      });
    expect((await queryTeam('action', 'governance.budget.upserted')).json<{ items: unknown[] }>().items).toHaveLength(
      1,
    );
    expect((await queryTeam('teamId', 'other')).json<{ items: unknown[] }>().items).toEqual([]);
    expect((await queryTeam('details.secret', 'x')).statusCode).toBe(422);
    expect((await app.inject({ url: teamPath + 'events?chain=platform', headers })).statusCode).toBe(403);
    expect((await app.inject({ url: teamPath.replace('team-one', 'other') + 'events', headers })).statusCode).toBe(403);
    const exportedTeam = await app.inject({
      method: 'POST',
      url: teamPath + 'export',
      headers,
      payload: { format: 'json', teamId: 'other' },
    });
    expect(exportedTeam.statusCode).toBe(200);
    expect(exportedTeam.body).not.toContain('RAW SECRET');
    expect((await audit.list!(orgA)).at(-1)?.details.teamId).toBe('team-one');
    expect((await app.inject({ method: 'GET', url: '/api/governance/v1/budgets' })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/governance/v1/budgets',
          headers: { 'x-test-actor': 'admin_a' },
          payload: { scopeType: 'organization', scopeRefId: orgA, monthlyLimit: 500, mode: 'hard_limit' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/governance/v1/budgets',
          headers: { 'x-test-actor': 'admin_a' },
          payload: { scopeType: 'team', scopeRefId: 'tem_1', monthlyLimit: 900 },
        })
      ).statusCode,
    ).toBe(422);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/governance/v1/audit?chain=platform',
          headers: { 'x-test-actor': 'admin_a' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/governance/v1/audit?chain=platform',
          headers: { 'x-test-actor': 'auditor_1' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/governance/v1/budgets',
          headers: { 'x-test-actor': 'admin_a' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/governance/v1/budgets/evaluate',
          headers: { 'x-test-actor': 'admin_a' },
          payload: {
            workId: 'wrk_r1',
            executionId: 'exe_r1',
            callMode: 'team_api',
            estimatedCostUsd: 600,
            allowDowngrade: false,
          },
        })
      ).statusCode,
    ).toBe(200);
    const relListRes = await app.inject({
      method: 'GET',
      url: '/api/governance/v1/budget-releases?status=pending',
      headers: { 'x-test-actor': 'admin_a' },
    });
    expect(relListRes.statusCode).toBe(200);
    const pendingRelId = relListRes.json<{ items: BudgetReleaseRecord[] }>().items[0]!.id;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/governance/v1/budget-releases/${pendingRelId}/decide`,
          headers: { 'x-test-actor': 'admin_a' },
          payload: { decision: 'approved', reason: 'OK' },
        })
      ).statusCode,
    ).toBe(200);
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/governance/v1/security-policies/proposals',
      headers: { 'x-test-actor': 'sec_1' },
      payload: {
        category: 'mcp_tool',
        scopeType: 'organization',
        scopeRefId: orgA,
        name: 'No admin wipe',
        rulePayload: { deniedTools: ['admin.wipe'] },
      },
    });
    expect(propRes.statusCode).toBe(201);
    const propId = propRes.json<{ proposal: SecurityPolicyProposalRecord }>().proposal.id;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/governance/v1/security-policies/proposals/${propId}/confirm`,
          headers: { 'x-test-actor': 'sec_1' },
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/governance/v1/security-policies/proposals/${propId}/confirm`,
          headers: { 'x-test-actor': 'sec_2' },
          payload: { reason: 'OK' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/governance/v1/security-policies',
          headers: { 'x-test-actor': 'sec_1' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/governance/v1/security-policies/proposals',
          headers: { 'x-test-actor': 'sec_1' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/governance/v1/security-policies/check',
          headers: { 'x-test-actor': 'sec_1' },
          payload: { category: 'mcp_tool', mcpToolName: 'admin.wipe' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/governance/v1/audit/verify',
          headers: { 'x-test-actor': 'auditor_1' },
          payload: { chain: 'platform' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/governance/v1/audit/export',
          headers: { 'x-test-actor': 'auditor_1' },
          payload: { chain: 'platform', format: 'json' },
        })
      ).statusCode,
    ).toBe(200);
    const propRes2 = await app.inject({
      method: 'POST',
      url: '/api/governance/v1/security-policies/proposals',
      headers: { 'x-test-actor': 'sec_1' },
      payload: {
        category: 'network_egress',
        scopeType: 'organization',
        scopeRefId: orgA,
        name: 'Temp egress',
        rulePayload: { deniedHosts: ['bad.example'] },
      },
    });
    const propId2 = propRes2.json<{ proposal: SecurityPolicyProposalRecord }>().proposal.id;
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/api/governance/v1/security-policies/proposals/${propId2}/reject`,
          headers: { 'x-test-actor': 'sec_2' },
          payload: { reason: 'Duplicate' },
        })
      ).statusCode,
    ).toBe(200);
    await app.close();
  });
});

it('queries a targeted organization with its own directory, totals and identical export scope', async () => {
  const org = newId('org'),
    teamId = newId('tem'),
    actorId = newId('mem');
  const audit = createInMemoryAuditService();
  for (const action of [
    'orchestration.execution.dispatched',
    'identity.role_assigned',
    'orchestration.execution.dispatched',
  ]) {
    await audit.record({ orgId: org, requestId: newId('req'), actorId }, action, {
      teamId,
      ticketBody: 'private content',
    });
  }
  const repository = createInMemoryGovernanceRepo((await audit.list!(org)).map((e) => ({ ...e, actorDisplay: null })));
  const service = createGovernanceAuditQueryService({
    repository,
    audit,
    memberNames: (id) => Promise.resolve(new Map(id === org ? [[actorId, '林夏']] : [])),
    teamNames: (id) => Promise.resolve(new Map(id === org ? [[teamId, '研发组']] : [])),
  });
  const caller = { callerOrgId: PLATFORM_AUDIT_ORG_ID, isPlatformAuditor: true };
  const filter = {
    chain: 'organization',
    targetOrgId: org,
    teamId,
    category: 'execution',
    resource: 'execution',
    q: '林夏',
    limit: 1,
  } as const;
  const res = await service.queryEvents({ ...caller, filter: { ...filter, includeSummary: true } });
  expect(res.summary).toMatchObject({ total: 3, execution: 2, identity_permission: 1 });
  expect(res.hasMore).toBe(true);
  expect(res.items[0]).toMatchObject({ teamName: '研发组', actorName: '林夏' });
  const exported = await service.exportEvents({
    ...caller,
    actorId,
    requestId: newId('req'),
    payload: { ...filter, format: 'json' },
  });
  expect(exported.content).toContain(res.items[0]!.id);
  expect(exported.content).not.toContain('private content');
  expect((await audit.list!(org)).some((r) => r.action === 'governance.audit.exported')).toBe(true);
  await expect(
    service.queryEvents({ ...caller, isPlatformAuditor: false, filter: { chain: 'organization', limit: 10 } }),
  ).rejects.toThrow(/platform_auditor/);
});
