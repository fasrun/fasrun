import type { FastifyRequest } from 'fastify';
// Permission-annotated HTTP routes for governance budgets, dual-control security policies, and audit query/verify/export (SF-8 T001, D-1).
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  AuditExportInputSchema,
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
  canManageBudget?: (request: FastifyRequest, scopeType: string, scopeRefId: string) => Promise<boolean>;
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
    return reply
      .status(status)
      .type('application/problem+json')
      .send({
        type: `https://fasrun.dev/errors/${problemCode}`,
        title: error.message,
        status,
        code: problemCode,
        detail: error.message,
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
    return { includes, forbidden: !!requested && !includes(requested), orgWide: !teams && !selected && !requested };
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
          summary: 'List hierarchical budget policies and reconciled team API spend summaries',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const access = await budgetScope(request);
      if (access.forbidden) return denied(reply);
      const items = (await options.budgetService.listBudgetUsageSummaries(principal.orgId)).filter(
        ({ policy }) => access.orgWide || (policy.scopeType === 'team' && access.includes(policy.scopeRefId)),
      );
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.post(
    `${prefix}/budgets`,
    {
      config: {
        fasrunAuth: {
          permission: 'budget.manage',
          risk: { readOnly: false, destructive: false, idempotent: true },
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
          (payload.scopeType === 'team' ? !access.includes(payload.scopeRefId) : !access.orgWide) ||
          (options.canManageBudget && !(await options.canManageBudget(request, payload.scopeType, payload.scopeRefId)))
        )
          return denied(reply);
        const policy = await options.budgetService.upsertBudgetPolicy({
          orgId: principal.orgId,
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
  server.get(
    `${prefix}/security-policies`,
    {
      config: {
        fasrunAuth: {
          permission: 'policy.propose',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List active confirmed security policies',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const items = await options.securityPolicyService.listActivePolicies(principal.orgId);
      return reply.status(200).send({ items, count: items.length });
    },
  );

  server.get(
    `${prefix}/security-policies/proposals`,
    {
      config: {
        fasrunAuth: {
          permission: 'policy.propose',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List security policy proposals awaiting or completed dual-control confirmation',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const proposals = await options.securityPolicyService.listProposals(principal.orgId);
      const names = await options.memberNames?.(principal.orgId, [...new Set(proposals.map((p) => p.proposedBy))]);
      const items = proposals.map((p) => ({ ...p, proposedByName: names?.get(p.proposedBy) }));
      return reply.status(200).send({ items, count: items.length });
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

  // --- Audit Query, Hash-Chain Verify & Compliance Export (R-governance-003) ---
  server.get(
    `${prefix}/audit`,
    {
      config: {
        fasrunAuth: {
          permission: 'audit.view',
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
        const isPlatformAuditor = await checkPlatformAuditor({
          orgId: principal.orgId,
          principalId: principal.memberId ?? principal.principalId,
        });
        const res = await options.auditQueryService.queryEvents({
          callerOrgId: principal.orgId,
          isPlatformAuditor,
          filter,
        });
        if (options.businessCodes && res.chainOrgId === principal.orgId) {
          const refs = res.items.map((row) =>
            Object.values(row.details).filter(
              (v): v is string => typeof v === 'string' && /^[a-z]+_[A-Z0-9]{26}$/i.test(v),
            ),
          );
          const codes = await options.businessCodes(res.chainOrgId, [...new Set(refs.flat())], request);
          return reply.status(200).send({
            ...res,
            items: res.items.map((row, n) => ({
              ...row,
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

  server.post(
    `${prefix}/audit/export`,
    {
      config: {
        fasrunAuth: {
          permission: 'audit.view',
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

  if (options.pluginGovernanceService) {
    registerPluginGovernanceRoutes(server, {
      prefix,
      pluginGovernanceService: options.pluginGovernanceService,
      teamScope: options.teamScope,
      canReadPlugins: options.canReadPlugins,
      activePluginTeam: options.activePluginTeam,
      memberNames: options.memberNames,
    });
  }
}
