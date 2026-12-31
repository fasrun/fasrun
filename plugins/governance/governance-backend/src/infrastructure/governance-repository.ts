import { ErrorCodes, FasrunError, formatProposalCode } from '@fasrun/contracts-core';
import { nextProposalSequence } from '@fasrun/backend-defaults';
// RLS-scoped PostgreSQL repository for governance budgets, releases, dual-control security policies, and audit queries (SF-8 T001, D-1).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  AuditEventView,
  AuditQueryFilter,
  BudgetMode,
  BudgetPolicyRecord,
  BudgetReleaseRecord,
  BudgetReleaseStatus,
  BudgetScopeType,
  SecurityPolicyCategory,
  SecurityPolicyProposalRecord,
  SecurityPolicyProposalStatus,
  SecurityPolicyRecord,
  SecurityPolicyScopeType,
  SecurityPolicyStatus,
} from '@fasrun/plugin-governance-common';
import { AUDIT_ACTION_LABELS, AUDIT_RULES, AUDIT_DEFAULT } from '@fasrun/plugin-governance-common';
import { and, asc, desc, eq, gt, gte, ilike, lt, lte, sql } from 'drizzle-orm';
import { auditEvent, budgetPolicy, budgetRelease, securityPolicy, securityPolicyProposal } from './schema/index.js';

function toBudgetPolicy(row: typeof budgetPolicy.$inferSelect): BudgetPolicyRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    scopeType: row.scopeType as BudgetScopeType,
    scopeRefId: row.scopeRefId,
    parentPolicyId: row.parentPolicyId,
    currency: row.currency,
    monthlyLimit: Number(row.monthlyLimit),
    mode: row.mode as BudgetMode,
    warnThresholdPct: row.warnThresholdPct,
    hardThresholdPct: row.hardThresholdPct,
    downgradeModelProfile: row.downgradeModelProfile,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toBudgetRelease(row: typeof budgetRelease.$inferSelect): BudgetReleaseRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    executionId: row.executionId,
    budgetPolicyId: row.budgetPolicyId,
    requestedBy: row.requestedBy,
    approvedBy: row.approvedBy,
    status: row.status as BudgetReleaseStatus,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toSecurityPolicy(row: typeof securityPolicy.$inferSelect): SecurityPolicyRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    category: row.category as SecurityPolicyCategory,
    scopeType: row.scopeType as SecurityPolicyScopeType,
    scopeRefId: row.scopeRefId,
    name: row.name,
    rulePayload: { ...row.rulePayload },
    status: row.status as SecurityPolicyStatus,
    proposedBy: row.proposedBy,
    confirmedBy: row.confirmedBy,
    confirmedAt: row.confirmedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toSecurityPolicyProposal(row: typeof securityPolicyProposal.$inferSelect): SecurityPolicyProposalRecord {
  return {
    proposalCode: row.proposalCode,
    id: row.id,
    orgId: row.orgId,
    targetPolicyId: row.targetPolicyId,
    category: row.category as SecurityPolicyCategory,
    scopeType: row.scopeType as SecurityPolicyScopeType,
    scopeRefId: row.scopeRefId,
    name: row.name,
    rulePayload: { ...row.rulePayload },
    status: row.status as SecurityPolicyProposalStatus,
    proposedBy: row.proposedBy,
    confirmedBy: row.confirmedBy,
    confirmedAt: row.confirmedAt ? row.confirmedAt.toISOString() : null,
    decisionReason: row.decisionReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toAuditEventView(row: typeof auditEvent.$inferSelect): AuditEventView {
  return {
    id: row.id,
    orgId: row.orgId,
    seq: Number(row.seq),
    action: row.action,
    actorId: row.actorId,
    actorDisplay: row.actorDisplay,
    requestId: row.requestId,
    details: { ...row.details },
    prevHash: row.prevHash,
    eventHash: row.eventHash,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

export interface GovernanceRepository {
  // Budgets
  listBudgetPolicies(orgId: string): Promise<readonly BudgetPolicyRecord[]>;
  findBudgetPolicyById(orgId: string, policyId: string): Promise<BudgetPolicyRecord | undefined>;
  upsertBudgetPolicy(input: {
    readonly insertOnly?: boolean;
    readonly orgId: string;
    readonly scopeType: BudgetScopeType;
    readonly scopeRefId: string;
    readonly parentPolicyId: string | null;
    readonly currency: string;
    readonly monthlyLimit: number;
    readonly mode: BudgetMode;
    readonly warnThresholdPct: number;
    readonly hardThresholdPct: number;
    readonly downgradeModelProfile: string | null;
    readonly actorId: string;
  }): Promise<BudgetPolicyRecord>;
  createBudgetRelease(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly executionId: string;
    readonly budgetPolicyId: string;
    readonly requestedBy: string;
    readonly reason: string | null;
    readonly actorId: string;
  }): Promise<BudgetReleaseRecord>;
  insertBudgetRelease(
    input: Parameters<GovernanceRepository['createBudgetRelease']>[0],
  ): Promise<{ release: BudgetReleaseRecord; created: boolean }>;
  findBudgetReleaseById(orgId: string, releaseId: string): Promise<BudgetReleaseRecord | undefined>;
  listBudgetReleases(orgId: string, status?: BudgetReleaseStatus): Promise<readonly BudgetReleaseRecord[]>;
  updateBudgetReleaseDecision(input: {
    readonly orgId: string;
    readonly releaseId: string;
    readonly status: 'approved' | 'rejected';
    readonly approvedBy: string;
    readonly reason: string | null;
  }): Promise<BudgetReleaseRecord | undefined>;

  // Security Policies
  createSecurityPolicyProposal(input: {
    readonly orgId: string;
    readonly targetPolicyId: string | null;
    readonly category: SecurityPolicyCategory;
    readonly scopeType: SecurityPolicyScopeType;
    readonly scopeRefId: string;
    readonly name: string;
    readonly rulePayload: Record<string, unknown>;
    readonly proposedBy: string;
  }): Promise<SecurityPolicyProposalRecord>;
  findSecurityPolicyProposalById(orgId: string, proposalId: string): Promise<SecurityPolicyProposalRecord | undefined>;
  listSecurityPolicyProposals(orgId: string): Promise<readonly SecurityPolicyProposalRecord[]>;
  confirmSecurityPolicyProposal(input: {
    readonly orgId: string;
    readonly proposalId: string;
    readonly confirmedBy: string;
    readonly reason: string | null;
    readonly now: Date;
  }): Promise<{ readonly proposal: SecurityPolicyProposalRecord; readonly policy: SecurityPolicyRecord } | undefined>;
  rejectSecurityPolicyProposal(input: {
    readonly orgId: string;
    readonly proposalId: string;
    readonly rejectedBy: string;
    readonly reason: string | null;
    readonly now: Date;
  }): Promise<SecurityPolicyProposalRecord | undefined>;
  listActiveSecurityPolicies(orgId: string): Promise<readonly SecurityPolicyRecord[]>;
  findSecurityPolicyById(orgId: string, policyId: string): Promise<SecurityPolicyRecord | undefined>;

  // Audit Events (read-only query over append-only governance.audit_event)
  queryAuditEvents(
    chainOrgId: string,
    filter: Pick<
      AuditQueryFilter,
      | 'action'
      | 'actorId'
      | 'actorDisplayContains'
      | 'conditions'
      | 'from'
      | 'to'
      | 'order'
      | 'cursorSeq'
      | 'limit'
      | 'teamId'
      | 'q'
      | 'category'
      | 'resource'
    > & {
      actorNames?: ReadonlyMap<string, string>;
      teamNames?: ReadonlyMap<string, string>;
      businessIds?: readonly string[];
    },
  ): Promise<readonly AuditEventView[]>;
  summarizeAuditEvents(chainOrgId: string, filter: AuditWindow): Promise<readonly { action: string; count: number }[]>;
  listAllAuditEventsOrdered(chainOrgId: string): Promise<readonly AuditEventView[]>;
}

type AuditWindow = Pick<AuditQueryFilter, 'from' | 'to' | 'teamId'>;
const teamRef = sql`case when ${auditEvent.details}->>'scopeType'='team' then ${auditEvent.details}->>'scopeRefId' end`;
function auditWindow(orgId: string, filter: AuditWindow) {
  const conditions = [eq(auditEvent.orgId, orgId)];
  if (filter.from) conditions.push(gte(auditEvent.createdAt, new Date(filter.from)));
  if (filter.to) conditions.push(lte(auditEvent.createdAt, new Date(filter.to)));
  if (filter.teamId)
    conditions.push(sql`(${auditEvent.details}->>'teamId'=${filter.teamId} or ${teamRef}=${filter.teamId})`);
  return conditions;
}
function dimension(key: 'category' | 'resource') {
  const cases = AUDIT_RULES.map(([prefixes, category, resource]) => {
    const any = sql.join(
      prefixes.map((p) => sql`starts_with(${auditEvent.action},${p})`),
      sql` or `,
    );
    return sql`when ${any} then ${key === 'category' ? category : resource}`;
  });
  return sql`(case ${sql.join(cases, sql` `)} else ${AUDIT_DEFAULT[key]} end)`;
}
const searchable = [
  'workCode',
  'businessCode',
  'name',
  'workName',
  'policyName',
  'pluginName',
  'pluginDisplayName',
  'teamName',
  'organizationName',
  'orgName',
  'version',
  'pullNumber',
  'prNumber',
  'workId',
  'executionId',
  'proposalId',
  'pluginId',
  'teamId',
  'scopeRefId',
  'specId',
  'reviewId',
  'runId',
  'machineId',
];
function literal(column: ReturnType<typeof sql>, value: string) {
  return sql`strpos(lower(coalesce(${column},'')),lower(${value}))>0`;
}
function matchingIds(labels: Iterable<readonly [string, string]> | undefined, keyword: string, exact = false) {
  const needle = keyword.toLowerCase();
  const ids = Array.from(labels ?? [])
    .filter(([, label]) => (exact ? label.toLowerCase() === needle : label.toLowerCase().includes(needle)))
    .map(([id]) => id);
  return sql`(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`;
}

export function createGovernanceRepository(database: OrgScopedDatabaseService): GovernanceRepository {
  const insertBudgetRelease: GovernanceRepository['insertBudgetRelease'] = async (input) => {
    return database.withOrg(input.orgId, async (tx) => {
      const now = new Date();
      const [created] = await tx
        .insert(budgetRelease)
        .values({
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
        })
        .onConflictDoNothing()
        .returning();
      if (created) return { release: toBudgetRelease(created), created: true };
      // A decision may have committed between the conflict and this fresh READ COMMITTED snapshot.
      const [existing] = await tx
        .select()
        .from(budgetRelease)
        .where(
          and(
            eq(budgetRelease.orgId, input.orgId),
            eq(budgetRelease.workId, input.workId),
            eq(budgetRelease.executionId, input.executionId),
          ),
        )
        .orderBy(desc(eq(budgetRelease.status, 'pending')), desc(budgetRelease.createdAt), desc(budgetRelease.id))
        .limit(1);
      if (!existing) throw new Error('Missing budget release after conflict');
      return { release: toBudgetRelease(existing), created: false };
    });
  };
  return {
    async listBudgetPolicies(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(budgetPolicy)
          .where(eq(budgetPolicy.orgId, orgId))
          .orderBy(asc(budgetPolicy.createdAt), asc(budgetPolicy.id));
        return rows.map(toBudgetPolicy);
      });
    },

    async findBudgetPolicyById(orgId, policyId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(budgetPolicy)
          .where(and(eq(budgetPolicy.orgId, orgId), eq(budgetPolicy.id, policyId)));
        return row ? toBudgetPolicy(row) : undefined;
      });
    },

    async upsertBudgetPolicy(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(budgetPolicy)
          .where(
            and(
              eq(budgetPolicy.orgId, input.orgId),
              eq(budgetPolicy.scopeType, input.scopeType),
              eq(budgetPolicy.scopeRefId, input.scopeRefId),
            ),
          );
        const now = new Date();
        if (existing) {
          if (input.insertOnly) return toBudgetPolicy(existing);
          const [updated] = await tx
            .update(budgetPolicy)
            .set({
              parentPolicyId: input.parentPolicyId,
              currency: input.currency,
              monthlyLimit: input.monthlyLimit.toFixed(6),
              mode: input.mode,
              warnThresholdPct: input.warnThresholdPct,
              hardThresholdPct: input.hardThresholdPct,
              downgradeModelProfile: input.downgradeModelProfile,
              updatedAt: now,
              version: existing.version + 1,
            })
            .where(and(eq(budgetPolicy.orgId, input.orgId), eq(budgetPolicy.id, existing.id)))
            .returning();
          return toBudgetPolicy(updated!);
        }

        const insert = tx.insert(budgetPolicy).values({
          id: newId('bdg'),
          orgId: input.orgId,
          scopeType: input.scopeType,
          scopeRefId: input.scopeRefId,
          parentPolicyId: input.parentPolicyId,
          currency: input.currency,
          monthlyLimit: input.monthlyLimit.toFixed(6),
          mode: input.mode,
          warnThresholdPct: input.warnThresholdPct,
          hardThresholdPct: input.hardThresholdPct,
          downgradeModelProfile: input.downgradeModelProfile,
          createdAt: now,
          updatedAt: now,
          createdBy: input.actorId,
        });
        const [created] = await (input.insertOnly ? insert.onConflictDoNothing() : insert).returning();
        if (created) return toBudgetPolicy(created);
        const [saved] = await tx
          .select()
          .from(budgetPolicy)
          .where(
            and(
              eq(budgetPolicy.orgId, input.orgId),
              eq(budgetPolicy.scopeType, input.scopeType),
              eq(budgetPolicy.scopeRefId, input.scopeRefId),
            ),
          );
        if (!saved) throw new Error('Missing organization baseline after conflict');
        return toBudgetPolicy(saved);
      });
    },

    insertBudgetRelease,
    async createBudgetRelease(input) {
      return (await insertBudgetRelease(input)).release;
    },

    async findBudgetReleaseById(orgId, releaseId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(budgetRelease)
          .where(and(eq(budgetRelease.orgId, orgId), eq(budgetRelease.id, releaseId)));
        return row ? toBudgetRelease(row) : undefined;
      });
    },

    async listBudgetReleases(orgId, status) {
      return database.withOrg(orgId, async (tx) => {
        const conditions = [eq(budgetRelease.orgId, orgId)];
        if (status) conditions.push(eq(budgetRelease.status, status));
        const rows = await tx
          .select({ release: budgetRelease, details: auditEvent.details })
          .from(budgetRelease)
          .leftJoin(
            auditEvent,
            and(
              eq(auditEvent.orgId, budgetRelease.orgId),
              eq(auditEvent.action, 'governance.budget.release_requested'),
              sql`${auditEvent.details}->>'releaseId' = ${budgetRelease.id}`,
            ),
          )
          .where(and(...conditions))
          .orderBy(desc(budgetRelease.createdAt), desc(budgetRelease.id));
        return rows.map(({ release, details }) => ({
          ...toBudgetRelease(release),
          ...(typeof details?.estimatedCostUsd === 'number' ? { estimatedCostUsd: details.estimatedCostUsd } : {}),
          ...(typeof details?.projectedSpendUsd === 'number' ? { projectedSpendUsd: details.projectedSpendUsd } : {}),
          ...(typeof details?.monthlyLimit === 'number' ? { monthlyLimitUsd: details.monthlyLimit } : {}),
        }));
      });
    },

    async updateBudgetReleaseDecision(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(budgetRelease)
          .where(and(eq(budgetRelease.orgId, input.orgId), eq(budgetRelease.id, input.releaseId)));
        if (!existing) return undefined;
        const [updated] = await tx
          .update(budgetRelease)
          .set({
            status: input.status,
            approvedBy: input.approvedBy,
            reason: input.reason,
            updatedAt: new Date(),
            version: existing.version + 1,
          })
          .where(
            and(
              eq(budgetRelease.orgId, input.orgId),
              eq(budgetRelease.id, input.releaseId),
              eq(budgetRelease.status, 'pending'),
            ),
          )
          .returning();
        return updated ? toBudgetRelease(updated) : undefined;
      });
    },

    async createSecurityPolicyProposal(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const now = new Date();
        const proposalSeq = await nextProposalSequence(tx, input.orgId);
        // nextProposalSequence holds the organization's transaction lock until this insert commits.
        const p = securityPolicyProposal;
        const [pending] = await tx
          .select({ id: p.id })
          .from(p)
          .where(
            and(
              eq(p.orgId, input.orgId),
              eq(p.status, 'proposed'),
              input.targetPolicyId
                ? eq(p.targetPolicyId, input.targetPolicyId)
                : and(
                    eq(p.category, input.category),
                    eq(p.scopeType, input.scopeType),
                    eq(p.scopeRefId, input.scopeRefId),
                    eq(p.name, input.name),
                  ),
            ),
          )
          .limit(1);
        if (pending)
          throw new FasrunError(ErrorCodes.CONFLICT, '该策略已有待确认提议，请先在收件箱处理。', {
            problemCode: 'governance.policy_proposal_pending',
          });
        const [created] = await tx
          .insert(securityPolicyProposal)
          .values({
            proposalSeq,
            proposalCode: formatProposalCode(proposalSeq),
            id: newId('prp'),
            orgId: input.orgId,
            targetPolicyId: input.targetPolicyId,
            category: input.category,
            scopeType: input.scopeType,
            scopeRefId: input.scopeRefId,
            name: input.name,
            rulePayload: input.rulePayload,
            status: 'proposed',
            proposedBy: input.proposedBy,
            confirmedBy: null,
            confirmedAt: null,
            decisionReason: null,
            createdAt: now,
            updatedAt: now,
            createdBy: input.proposedBy,
          })
          .returning();
        return toSecurityPolicyProposal(created!);
      });
    },

    async findSecurityPolicyProposalById(orgId, proposalId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(securityPolicyProposal)
          .where(and(eq(securityPolicyProposal.orgId, orgId), eq(securityPolicyProposal.id, proposalId)));
        return row ? toSecurityPolicyProposal(row) : undefined;
      });
    },

    async listSecurityPolicyProposals(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(securityPolicyProposal)
          .where(eq(securityPolicyProposal.orgId, orgId))
          .orderBy(desc(securityPolicyProposal.createdAt), desc(securityPolicyProposal.id));
        return rows.map(toSecurityPolicyProposal);
      });
    },

    async confirmSecurityPolicyProposal(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(securityPolicyProposal)
          .where(
            and(
              eq(securityPolicyProposal.orgId, input.orgId),
              eq(securityPolicyProposal.id, input.proposalId),
              eq(securityPolicyProposal.status, 'proposed'),
            ),
          )
          .for('update');
        if (!existing) return undefined;

        if (existing.targetPolicyId) {
          const [previous] = await tx
            .update(securityPolicy)
            .set({ status: 'superseded', updatedAt: input.now })
            .where(
              and(
                eq(securityPolicy.orgId, input.orgId),
                eq(securityPolicy.id, existing.targetPolicyId),
                eq(securityPolicy.status, 'active'),
              ),
            )
            .returning({ id: securityPolicy.id });
          if (!previous) return undefined;
        }

        const [createdPolicy] = await tx
          .insert(securityPolicy)
          .values({
            id: newId('pol'),
            orgId: input.orgId,
            category: existing.category,
            scopeType: existing.scopeType,
            scopeRefId: existing.scopeRefId,
            name: existing.name,
            rulePayload: existing.rulePayload,
            status: 'active',
            proposedBy: existing.proposedBy,
            confirmedBy: input.confirmedBy,
            confirmedAt: input.now,
            createdAt: input.now,
            updatedAt: input.now,
            createdBy: input.confirmedBy,
          })
          .returning();

        const [updatedProposal] = await tx
          .update(securityPolicyProposal)
          .set({
            status: 'confirmed',
            confirmedBy: input.confirmedBy,
            confirmedAt: input.now,
            decisionReason: input.reason,
            updatedAt: input.now,
            version: existing.version + 1,
          })
          .where(and(eq(securityPolicyProposal.orgId, input.orgId), eq(securityPolicyProposal.id, existing.id)))
          .returning();

        return {
          proposal: toSecurityPolicyProposal(updatedProposal!),
          policy: toSecurityPolicy(createdPolicy!),
        };
      });
    },

    async rejectSecurityPolicyProposal(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(securityPolicyProposal)
          .where(
            and(
              eq(securityPolicyProposal.orgId, input.orgId),
              eq(securityPolicyProposal.id, input.proposalId),
              eq(securityPolicyProposal.status, 'proposed'),
            ),
          )
          .for('update');
        if (!existing) return undefined;

        const [updated] = await tx
          .update(securityPolicyProposal)
          .set({
            status: 'rejected',
            confirmedBy: input.rejectedBy,
            confirmedAt: input.now,
            decisionReason: input.reason,
            updatedAt: input.now,
            version: existing.version + 1,
          })
          .where(and(eq(securityPolicyProposal.orgId, input.orgId), eq(securityPolicyProposal.id, existing.id)))
          .returning();
        return updated ? toSecurityPolicyProposal(updated) : undefined;
      });
    },

    async listActiveSecurityPolicies(orgId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(securityPolicy)
          .where(and(eq(securityPolicy.orgId, orgId), eq(securityPolicy.status, 'active')))
          .orderBy(asc(securityPolicy.createdAt), asc(securityPolicy.id));
        return rows.map(toSecurityPolicy);
      });
    },

    async findSecurityPolicyById(orgId, policyId) {
      return database.withOrg(orgId, async (tx) => {
        const [row] = await tx
          .select()
          .from(securityPolicy)
          .where(and(eq(securityPolicy.orgId, orgId), eq(securityPolicy.id, policyId)));
        return row ? toSecurityPolicy(row) : undefined;
      });
    },

    async summarizeAuditEvents(chainOrgId, filter) {
      return database.withOrg(chainOrgId, (tx) =>
        tx
          .select({ action: auditEvent.action, count: sql<number>`count(*)`.mapWith(Number) })
          .from(auditEvent)
          .where(and(...auditWindow(chainOrgId, filter)))
          .groupBy(auditEvent.action),
      );
    },
    async queryAuditEvents(chainOrgId, filter) {
      return database.withOrg(chainOrgId, async (tx) => {
        const conditions = auditWindow(chainOrgId, filter);
        if (filter.category) conditions.push(sql`${dimension('category')}=${filter.category}`);
        if (filter.resource) conditions.push(sql`${dimension('resource')}=${filter.resource}`);
        if (filter.q) {
          const q = filter.q;
          const matches = [
            auditEvent.id,
            auditEvent.requestId,
            auditEvent.action,
            auditEvent.actorDisplay,
            auditEvent.actorId,
          ].map((c) => literal(sql`${c}`, q));
          for (const k of searchable)
            matches.push(
              literal(
                sql`case when jsonb_typeof(${auditEvent.details}->${k}::text) in ('string','number') then ${auditEvent.details}->>${k}::text end`,
                q,
              ),
            );
          matches.push(sql`${auditEvent.action} in ${matchingIds(Object.entries(AUDIT_ACTION_LABELS), q)}`);
          if (filter.actorNames) matches.push(sql`${auditEvent.actorId} in ${matchingIds(filter.actorNames, q)}`);
          if (filter.teamNames)
            matches.push(
              sql`coalesce(${auditEvent.details}->>'teamId',${teamRef}) in ${matchingIds(filter.teamNames, q)}`,
            );
          if (filter.businessIds?.length)
            matches.push(
              sql`exists (select 1 from jsonb_each_text(${auditEvent.details}) ref where ref.key in ('workId','executionId','specId','reviewId','runId','proposalId') and ref.value in (select jsonb_array_elements_text(${JSON.stringify(filter.businessIds)}::jsonb)))`,
            );
          conditions.push(sql`(${sql.join(matches, sql` OR `)})`);
        }
        if (filter.action) conditions.push(eq(auditEvent.action, filter.action));
        if (filter.actorId) conditions.push(eq(auditEvent.actorId, filter.actorId));
        if (filter.actorDisplayContains) {
          conditions.push(ilike(auditEvent.actorDisplay, `%${filter.actorDisplayContains}%`));
        }
        for (const { field, operator, value } of filter.conditions ?? []) {
          const columns = {
            actor: [sql`${auditEvent.actorDisplay}`, sql`${auditEvent.actorId}`],
            action: [sql`${auditEvent.action}`],
            team: [sql`${auditEvent.details}->>'teamName'`, sql`${auditEvent.details}->>'teamId'`, teamRef],
            requestId: [sql`${auditEvent.requestId}`],
          }[field];
          // Literal matching keeps underscores in event names and team IDs meaningful.
          const matches = columns.map((column) =>
            operator === 'equals'
              ? sql`lower(coalesce(${column}, '')) = lower(${value})`
              : sql`strpos(lower(coalesce(${column}, '')), lower(${value})) > 0`,
          );
          // Resolve friendly filters before pagination, including for exports. Keep literal ID/code searches.
          const labels =
            field === 'actor'
              ? filter.actorNames
              : field === 'action'
                ? Object.entries(AUDIT_ACTION_LABELS)
                : field === 'team'
                  ? filter.teamNames
                  : undefined;
          if (labels) {
            const column =
              field === 'actor'
                ? auditEvent.actorId
                : field === 'team'
                  ? sql`coalesce(${auditEvent.details}->>'teamId',${teamRef})`
                  : auditEvent.action;
            matches.push(sql`coalesce(${column} in ${matchingIds(labels, value, operator === 'equals')},false)`);
          }
          const any = sql.join(matches, sql` OR `);
          conditions.push(operator === 'excludes' ? sql`NOT (${any})` : sql`(${any})`);
        }

        const descending = filter.order === 'desc';
        if (filter.cursorSeq !== undefined)
          conditions.push(descending ? lt(auditEvent.seq, filter.cursorSeq) : gt(auditEvent.seq, filter.cursorSeq));

        const rows = await tx
          .select()
          .from(auditEvent)
          .where(and(...conditions))
          .orderBy(descending ? desc(auditEvent.seq) : asc(auditEvent.seq))
          .limit(filter.limit + 1);
        return rows.map(toAuditEventView);
      });
    },

    async listAllAuditEventsOrdered(chainOrgId) {
      return database.withOrg(chainOrgId, async (tx) => {
        const rows = await tx
          .select()
          .from(auditEvent)
          .where(eq(auditEvent.orgId, chainOrgId))
          .orderBy(asc(auditEvent.seq));
        return rows.map(toAuditEventView);
      });
    },
  };
}
