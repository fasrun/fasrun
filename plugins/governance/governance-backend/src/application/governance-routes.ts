import { parseViewFilter } from '@fasrun/contracts-core';
import type { FastifyRequest } from 'fastify';
// Permission-annotated HTTP routes for governance budgets, dual-control security policies, and audit query/verify/export (SF-8 T001, D-1).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  AuditExportInputSchema,
  PLATFORM_AUDIT_ORG_ID,
  type AuditEventView,
  AuditQueryFilterSchema,
  DecideBudgetReleaseInputSchema,
  EvaluateExecutionBudgetInputSchema,
  ProposeSecurityPolicyInputSchema,
  SecurityPolicyCheckInputSchema,
  SecurityPolicyDecisionInputSchema,
  UpsertBudgetPolicyInputSchema,
  type BudgetReleaseStatus,
} from '@fasrun/plugin-governance-common';
import type {
  BudgetEvaluator,
  GovernanceAuditQueryService,
  PluginGovernanceService,
  SecurityPolicyEvaluator,
} from '@fasrun/plugin-governance-node';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { ZodError } from 'zod';
import { type PluginReadOptions, registerPluginGovernanceRoutes } from './plugin-governance-routes.js';

export interface RegisterGovernanceRoutesOptions extends PluginReadOptions {
  teamScope?: (request: FastifyRequest) => string | null | undefined;
  visibleTeams?: (request: FastifyRequest) => Promise<readonly string[] | undefined>;
  securityTeams?: (orgId: string) => Promise<readonly { teamId: string; name: string }[]>;
  canReadSecurity?: (request: FastifyRequest, teamId?: string | null) => Promise<boolean>;
  scopeProjects?: (orgId: string) => Promise<readonly { id: string; repo: string; teamId?: string | null }[]>;
  canManageBudget?: (
    request: FastifyRequest,
    scopeType: string,
    scopeRefId: string,
    parentTeamId?: string | null,
  ) => Promise<boolean>;
  canDecideRelease?: (request: FastifyRequest, teamId: string | null) => Promise<boolean>;
  releaseTeams?: (
    orgId: string,
    releases: readonly { id: string; workId: string }[],
  ) => Promise<Map<string, string | null>>;
  canEvaluate?: (request: FastifyRequest, workId: string, teamId?: string) => Promise<boolean>;

  readonly prefix?: string;
  readonly budgetService: BudgetEvaluator;
  readonly memberNames?: (orgId: string, ids: readonly string[]) => Promise<Map<string, string>>;
  readonly securityPolicyService: SecurityPolicyEvaluator;
  readonly businessCodes?: (orgId: string, ids: string[], request: FastifyRequest) => Promise<Map<string, string>>;
  canReadTeamAudit?: (request: FastifyRequest, teamId: string) => Promise<boolean>;
  readonly auditQueryService: GovernanceAuditQueryService;
  readonly pluginGovernanceService?: PluginGovernanceService;
  /** Resolves whether the authenticated principal holds the `platform_auditor` role. */
  readonly isPlatformAuditor?: (input: {
    readonly orgId: string;
    readonly principalId: string;
  }) => Promise<boolean> | boolean;
}

function sendGovernanceError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ZodError) {
    return reply
      .status(422)
      .type('application/problem+json')
      .send({
        type: 'https://fasrun.dev/errors/governance.validation_failed',
        title: 'Validation failed',
        status: 422,
        code: 'governance.validation_failed',
        detail: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
  }
  if (error instanceof FasrunError) {
    const status =
      error.code === ErrorCodes.FORBIDDEN
        ? 403
        : error.code === ErrorCodes.NOT_FOUND
          ? 404
          : error.code === ErrorCodes.CONFLICT
            ? 409
            : error.code === ErrorCodes.VALIDATION_FAILED
              ? 422
              : 500;
    const problemCode = typeof error.details?.['problemCode'] === 'string' ? error.details['problemCode'] : error.code;
    const budgetErrors: Record<string, string> = {
      'governance.budget_parent_not_found': '未找到上级预算策略，请刷新后重试。',
      'governance.budget_invalid_hierarchy': '上级预算的范围必须大于当前预算范围。',
      'governance.budget_exceeds_parent': '月度预算不得超过上级预算上限。',
      'governance.budget_below_child': '月度预算不得低于已设置的下级预算上限。',
    };
    const detail = budgetErrors[problemCode] ?? error.message;
    return reply
      .status(status)
      .type('application/problem+json')
      .send({
        type: `https://fasrun.dev/errors/${problemCode}`,
        title: detail,
        status,
        code: problemCode,
        detail,
      });
  }
  throw error;
}

export function registerGovernanceRoutes(server: FastifyInstance, options: RegisterGovernanceRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');
  const checkPlatformAuditor = options.isPlatformAuditor ?? (() => false);

  async function budgetScope(request: FastifyRequest) {
    const selected = options.teamScope?.(request),
      requested = (request.query as { teamId?: string }).teamId;
    const teams = await options.visibleTeams?.(request);
    const includes = (id: string) =>
      !!id && (!selected || id === selected) && (!requested || requested === id) && (!teams || teams.includes(id));
    const teamId = selected || requested;
    return {
      includes,
      teamId,
      forbidden: !!teamId && (!includes(teamId) || (!!requested && !includes(requested))),
      orgWide: !teams && !teamId,
    };
  }
  const denied = (reply: FastifyReply) => reply.status(403).send({ status: 403, code: 'identity.forbidden' });
  // --- Budgets (R-governance-001) ---
  server.get(
    `${prefix}/budgets`,
    {
      config: {
        fasrunAuth: {
          permission: 'cost.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
          summary: 'List hierarchical budget policies and reconciled team API spend summaries',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const access = await budgetScope(request);
      if (access.forbidden) return denied(reply);
      const summaries = await options.budgetService.listBudgetUsageSummaries(principal.orgId);
      const visible = new Set(
        summaries
          .filter(({ policy }) => policy.scopeType === 'team' && access.includes(policy.scopeRefId))
          .map(({ policy }) => policy.id),
      );
      const visibleItems = summaries.filter(
        ({ policy }) =>
          access.orgWide ||
          visible.has(policy.id) ||
          (policy.scopeType === 'project' && policy.parentPolicyId && visible.has(policy.parentPolicyId)),
      );
      const projects = visibleItems.some(({ policy }) => policy.scopeType === 'project')
        ? await options.scopeProjects?.(principal.orgId)
        : undefined;
      const items = visibleItems.map((row) => {
        const label = row.policy.scopeType === 'project' && projects?.find((p) => p.id === row.policy.scopeRefId)?.repo;
        return label ? { ...row, scopeLabel: label } : row;
      });
      const org = summaries.find(
        ({ policy }) => policy.scopeType === 'organization' && policy.scopeRefId === principal.orgId,
      )?.policy;
      return reply.status(200).send({
        items,
        count: items.length,
        ...(access.teamId && org
          ? { organizationCap: { id: org.id, monthlyLimit: org.monthlyLimit, currency: org.currency } }
          : {}),
      });
    },
  );

  server.post(
    `${prefix}/budgets`,
    {
      config: {
        fasrunAuth: {
          permission: 'budget.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
          redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
          summary: 'Create or update a hierarchical budget policy enforcing parent cap bounds',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = UpsertBudgetPolicyInputSchema.parse(request.body);
        const access = await budgetScope(request);
        if (
          access.forbidden ||
          (payload.scopeType === 'organization' && payload.scopeRefId !== principal.orgId) ||
          (payload.scopeType === 'team'
            ? !access.includes(payload.scopeRefId)
            : payload.scopeType !== 'project' && !access.orgWide) ||
          (payload.scopeType !== 'project' &&
            options.canManageBudget &&
            !(await options.canManageBudget(request, payload.scopeType, payload.scopeRefId)))
        )
          return denied(reply);
        // Runtime cost attribution uses the bound project ID even when the form accepts owner/repo.
        payload.scopeRefId = payload.scopeRefId.trim();
        if (!payload.scopeRefId) return reply.code(422).send({ detail: '请填写配额对象。' });
        const project =
          payload.scopeType === 'project'
            ? (await options.scopeProjects?.(principal.orgId))?.find(
                (p) => p.id === payload.scopeRefId || p.repo === payload.scopeRefId,
              )
            : undefined;
        if (project) payload.scopeRefId = project.id;
        const policy = await options.budgetService.upsertBudgetPolicy({
          orgId: principal.orgId,
          canManageProject: async (parentTeamId) => {
            if (project?.teamId && parentTeamId && project.teamId !== parentTeamId) return false;
            if (!access.orgWide && (!parentTeamId || !access.includes(parentTeamId))) return false;
            return options.canManageBudget
              ? options.canManageBudget(request, 'project', payload.scopeRefId, parentTeamId)
              : true;
          },
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ policy });
      } catch (error) {
        return sendGovernanceError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/budgets/evaluate`,
    {
      config: {
        fasrunAuth: {
          permission: 'cost.view',
          risk: { readOnly: false, destructive: false, idempotent: false },
          redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
          summary: 'Evaluate execution budget before dispatch (warn, auto-downgrade, or require release)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const raw = (request.body ?? {}) as Record<string, unknown>;
        const payload = EvaluateExecutionBudgetInputSchema.parse({
          ...raw,
          orgId: principal.orgId,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        const access = await budgetScope(request);
        if (
          access.forbidden ||
          (payload.teamId ? !access.includes(payload.teamId) : !access.orgWide) ||
          (options.canEvaluate && !(await options.canEvaluate(request, payload.workId, payload.teamId)))
        )
          return denied(reply);
        const result = await options.budgetService.evaluateExecutionBudget(payload);
        return reply.status(200).send(result);
      } catch (error) {
        return sendGovernanceError(reply, error);
      }
    },
  );

  server.get(
    `${prefix}/budget-releases`,
    {
      config: {
        fasrunAuth: {
          permission: 'cost.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
          summary: 'List budget release requests for hard-limit overruns',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { status?: string };
      const status: BudgetReleaseStatus | undefined =
        query.status === 'pending' || query.status === 'approved' || query.status === 'rejected'
          ? query.status
          : undefined;
      const access = await budgetScope(request);
      if (access.forbidden) return denied(reply);
      const rows = await options.budgetService.listBudgetReleases(principal.orgId, status);
      const teams = access.orgWide ? undefined : await options.releaseTeams?.(principal.orgId, rows);
      const items = rows.filter((row) => access.orgWide || access.includes(teams?.get(row.id) ?? ''));
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/budget-releases/:id/decide`,
    {
      config: {
        fasrunAuth: {
          permission: 'budget.release',
          risk: { readOnly: false, destructive: false, idempotent: false },
          redactPolicies: [{ policy: 'cost_money', skipIfPermission: 'cost.view' }],
          summary: 'Approve or reject a pending budget release request',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const payload = DecideBudgetReleaseInputSchema.parse(request.body);
        const access = await budgetScope(request);
        const current = (await options.budgetService.listBudgetReleases(principal.orgId)).find(
          (row) => row.id === params.id,
        );
        if (!current || access.forbidden) return denied(reply);
        const teamId = (await options.releaseTeams?.(principal.orgId, [current]))?.get(params.id) ?? null;
        if (
          (teamId ? !access.includes(teamId) : !access.orgWide) ||
          (options.canDecideRelease && !(await options.canDecideRelease(request, teamId)))
        )
          return denied(reply);
        const release = await options.budgetService.decideBudgetRelease({
          orgId: principal.orgId,
          releaseId: params.id,
          payload,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ release });
      } catch (error) {
        return sendGovernanceError(reply, error);
      }
    },
  );

  // --- Security Policies (R-governance-002) ---
  async function displayPolicies<
    T extends { scopeType: string; scopeRefId: string; proposedBy: string; confirmedBy: string | null },
  >(orgId: string, rows: readonly T[], teamId?: string | null) {
    const projects = rows.some((p) => p.scopeType === 'project') ? await options.scopeProjects?.(orgId) : undefined;
    const projectById = new Map(projects?.map((p) => [p.id, p]));
    const visible = rows.filter((p) =>
      p.scopeType === 'organization'
        ? p.scopeRefId === orgId
        : !teamId ||
          (p.scopeType === 'team' ? p.scopeRefId === teamId : projectById.get(p.scopeRefId)?.teamId === teamId),
    );
    const names = await options.memberNames?.(orgId, [
      ...new Set(visible.flatMap((p) => (p.confirmedBy ? [p.proposedBy, p.confirmedBy] : [p.proposedBy]))),
    ]);
    return visible.map((p) => ({
      ...p,
      proposedByName: names?.get(p.proposedBy),
      confirmedByName: p.confirmedBy ? names?.get(p.confirmedBy) : null,
      ...(p.scopeType === 'project' ? { scopeLabel: projectById.get(p.scopeRefId)?.repo ?? p.scopeRefId } : {}),
    }));
  }
  server.get(
    `${prefix}/security-policies`,
    {
      config: {
        fasrunAuth: {
          permission: options.canReadSecurity ? 'authenticated' : 'policy.propose',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List active confirmed security policies',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const teamId = options.teamScope?.(request);
      if (options.canReadSecurity && !(await options.canReadSecurity(request, teamId))) return denied(reply);
      const items = await displayPolicies(
        principal.orgId,
        await options.securityPolicyService.listActivePolicies(principal.orgId),
        teamId,
      );
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.get(
    `${prefix}/security-policies/proposals`,
    {
      config: {
        fasrunAuth: {
          permission: options.canReadSecurity ? 'authenticated' : 'policy.propose',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List security policy proposals awaiting or completed dual-control confirmation',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      if (options.canReadSecurity && !(await options.canReadSecurity(request))) return denied(reply);
      const teams = await options.securityTeams?.(principal.orgId);
      const byTeam = new Map(teams?.map((t) => [t.teamId, t.name]));
      const rows = await displayPolicies(
        principal.orgId,
        await options.securityPolicyService.listProposals(principal.orgId),
      );
      const items = rows.map((row) =>
        row.scopeType === 'team' ? { ...row, scopeLabel: byTeam.get(row.scopeRefId) } : row,
      );
      return reply.status(200).send({ items, count: items.length, teams });
    },
  );

  server.post(
    `${prefix}/security-policies/proposals`,
    {
      config: {
        fasrunAuth: {
          permission: 'policy.propose',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Propose a security policy change (takes effect only after confirmation by another security admin)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const payload = ProposeSecurityPolicyInputSchema.parse(request.body);
        payload.scopeRefId = payload.scopeRefId.trim();
        if (
          payload.scopeType === 'team' &&
          (!options.activePluginTeam || !(await options.activePluginTeam(principal.orgId, payload.scopeRefId)))
        )
          return reply.code(422).send({ detail: '请选择当前组织的活跃团队。' });
        if (payload.scopeType === 'project') {
          const repos = await options.scopeProjects?.(principal.orgId);
          const project = repos?.find((p) => p.id === payload.scopeRefId || p.repo === payload.scopeRefId);
          if (project) payload.scopeRefId = project.id;
        }
        const proposal = await options.securityPolicyService.proposeChange({
          orgId: principal.orgId,
          payload,
          proposedBy: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(201).send({ proposal });
      } catch (error) {
        return sendGovernanceError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/security-policies/proposals/:id/confirm`,
    {
      config: {
        fasrunAuth: {
          permission: 'policy.confirm',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Confirm a pending security policy proposal (strictly forbidden for the proposer)',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const body = request.body ? SecurityPolicyDecisionInputSchema.parse(request.body) : {};
        const confirmed = await options.securityPolicyService.confirmProposal({
          orgId: principal.orgId,
          proposalId: params.id,
          confirmedBy: principal.memberId ?? principal.principalId,
          ...(body.reason ? { reason: body.reason } : {}),
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send(confirmed);
      } catch (error) {
        return sendGovernanceError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/security-policies/proposals/:id/reject`,
    {
      config: {
        fasrunAuth: {
          permission: 'policy.confirm',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Reject a pending security policy proposal',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const params = request.params as { id: string };
        const body = request.body ? SecurityPolicyDecisionInputSchema.parse(request.body) : {};
        const proposal = await options.securityPolicyService.rejectProposal({
          orgId: principal.orgId,
          proposalId: params.id,
          rejectedBy: principal.memberId ?? principal.principalId,
          ...(body.reason ? { reason: body.reason } : {}),
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        return reply.status(200).send({ proposal });
      } catch (error) {
        return sendGovernanceError(reply, error);
      }
    },
  );

  server.post(
    `${prefix}/security-policies/check`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Evaluate active security policies against a content, model provider, MCP tool, or egress target',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const raw = (request.body ?? {}) as Record<string, unknown>;
        const payload = SecurityPolicyCheckInputSchema.parse({
          ...raw,
          orgId: principal.orgId,
          actorId: principal.memberId ?? principal.principalId,
          requestId: String(request.headers['x-request-id'] ?? newId('req')),
        });
        const result = await options.securityPolicyService.evaluateCheck(payload);
        return reply.status(200).send(result);
      } catch (error) {
        return sendGovernanceError(reply, error);
      }
    },
  );

  function targetLink({ details: d, action, resource }: AuditEventView) {
    function id(value: unknown) {
      return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value) ? encodeURIComponent(value) : '';
    }
    const work = id(d.workId),
      execution = id(d.executionId) || id(d.runId);
    if (work || execution)
      return {
        label: work ? '打开工作详情' : '查看执行记录',
        path:
          '/works?' +
          (execution || resource === 'execution' ? 'tab=traces&' : '') +
          (work ? 'work=' + work : 'execution=' + execution),
      };
    const path = action.startsWith('governance.budget')
      ? '/admin/budgets'
      : action.startsWith('governance.plugin') || d.pluginId
        ? '/admin/plugins'
        : action.startsWith('governance.security_policy') || d.policyId || d.proposalId
          ? '/admin/security-policies'
          : null;
    return path ? { label: '查看关联配置', path } : null;
  }

  // --- Audit Query, Hash-Chain Verify & Compliance Export (R-governance-003) ---
  for (const path of ['/audit', '/audit/events', '/teams/:teamId/audit/events']) {
    const teamRoute = path.startsWith('/teams/');
    server.get(
      `${prefix}${path}`,
      {
        config: {
          fasrunAuth: {
            permission: teamRoute ? 'authenticated' : 'audit.view',
            risk: { readOnly: true, destructive: false, idempotent: true },
            summary: 'Query append-only organization or platform audit events with cursor pagination',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const filter = AuditQueryFilterSchema.parse(request.query ?? {});
          if (teamRoute) {
            const teamId = (request.params as { teamId: string }).teamId;
            if (
              principal.orgId === PLATFORM_AUDIT_ORG_ID ||
              filter.chain === 'platform' ||
              filter.targetOrgId ||
              !(await options.canReadTeamAudit?.(request, teamId))
            )
              return reply.status(403).send({ status: 403 });
            filter.teamId = teamId;
            filter.chain = 'organization';
          }
          if (filter.filterAst !== undefined)
            try {
              parseViewFilter(filter.filterAst, 'audit');
            } catch {
              return reply.status(422).send({ status: 422, code: 'audit.invalid_filter' });
            }
          const isPlatformAuditor = await checkPlatformAuditor({
            orgId: principal.orgId,
            principalId: principal.memberId ?? principal.principalId,
          });
          const res = await options.auditQueryService.queryEvents({
            callerOrgId: principal.orgId,
            isPlatformAuditor,
            filter,
          });
          if (res.chainOrgId !== PLATFORM_AUDIT_ORG_ID && res.chainOrgId === principal.orgId) {
            const refs = res.items.map((row) =>
              Object.values(row.details).filter(
                (v): v is string => typeof v === 'string' && /^[a-z]+_[A-Z0-9]{26}$/i.test(v),
              ),
            );
            const codes =
              (await options.businessCodes?.(res.chainOrgId, [...new Set(refs.flat())], request)) ??
              new Map<string, string>();
            return reply.status(200).send({
              ...res,
              ...(teamRoute ? { teams: res.teams?.filter((t) => t.teamId === filter.teamId) } : {}),
              items: res.items.map((row, n) => ({
                ...row,
                targetLink: targetLink(row),
                businessCodes: [...new Set(refs[n]!.map((id) => codes.get(id)).filter(Boolean))],
              })),
            });
          }
          return reply.status(200).send(res);
        } catch (error) {
          return sendGovernanceError(reply, error);
        }
      },
    );
  }
  server.post(
    `${prefix}/audit/verify`,
    {
      config: {
        fasrunAuth: {
          permission: 'audit.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'Verify SHA-256 hash chain integrity of organization or platform audit events',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      try {
        const raw = (request.body ?? {}) as { chain?: 'organization' | 'platform'; targetOrgId?: string };
        const isPlatformAuditor = await checkPlatformAuditor({
          orgId: principal.orgId,
          principalId: principal.memberId ?? principal.principalId,
        });
        const summary = await options.auditQueryService.verifyChain({
          callerOrgId: principal.orgId,
          isPlatformAuditor,
          chain: raw.chain ?? 'organization',
          ...(raw.targetOrgId ? { targetOrgId: raw.targetOrgId } : {}),
        });
        return reply.status(200).send(summary);
      } catch (error) {
        return sendGovernanceError(reply, error);
      }
    },
  );

  for (const path of ['/audit/export', '/teams/:teamId/audit/export']) {
    const teamRoute = path.startsWith('/teams/');
    server.post(
      `${prefix}${path}`,
      {
        config: {
          fasrunAuth: {
            permission: teamRoute ? 'authenticated' : 'audit.view',
            risk: { readOnly: false, destructive: false, idempotent: false },
            summary: 'Export sanitized CSV/JSON audit records and append an audit export event',
          },
        },
      },
      async (request, reply) => {
        const principal = request.fasrunPrincipal;
        if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
        try {
          const payload = AuditExportInputSchema.parse(request.body ?? {});
          if (teamRoute) {
            const teamId = (request.params as { teamId: string }).teamId;
            if (
              principal.orgId === PLATFORM_AUDIT_ORG_ID ||
              payload.chain === 'platform' ||
              payload.targetOrgId ||
              !(await options.canReadTeamAudit?.(request, teamId))
            )
              return reply.status(403).send({ status: 403 });
            payload.teamId = teamId;
            payload.chain = 'organization';
          }
          if (payload.filterAst !== undefined)
            try {
              parseViewFilter(payload.filterAst, 'audit');
            } catch {
              return reply.status(422).send({ status: 422, code: 'audit.invalid_filter' });
            }
          const isPlatformAuditor = await checkPlatformAuditor({
            orgId: principal.orgId,
            principalId: principal.memberId ?? principal.principalId,
          });
          const exported = await options.auditQueryService.exportEvents({
            callerOrgId: principal.orgId,
            isPlatformAuditor,
            actorId: principal.memberId ?? principal.principalId,
            ...(principal.actorDisplay ? { actorDisplay: principal.actorDisplay } : {}),
            requestId: String(request.headers['x-request-id'] ?? newId('req')),
            payload,
          });
          return reply.status(200).send(exported);
        } catch (error) {
          return sendGovernanceError(reply, error);
        }
      },
    );
  }
  if (options.pluginGovernanceService) {
    registerPluginGovernanceRoutes(server, {
      prefix,
      pluginGovernanceService: options.pluginGovernanceService,
      teamScope: options.teamScope,
      canReadPlugins: options.canReadPlugins,
      pluginAccess: options.pluginAccess,
      cardDeclarations: options.cardDeclarations,
      activePluginTeam: options.activePluginTeam,
      memberNames: options.memberNames,
    });
  }
}
