import { formatProposalCode } from '@fasrun/contracts-core';
import { nextProposalSequence } from '@fasrun/backend-defaults';
// PostgreSQL RLS repository for M5 knowledge tables: repo_code_map, context_source, context_cache, retrospective, change_proposal (SF-9 T006, D-6).
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type {
  ContextCacheRecord,
  ContextSourceKind,
  ContextSourceRecord,
  KnowledgeChangeProposalRecord,
  KnowledgeChangeProposalStatus,
  KnowledgeChangeProposalTargetKind,
  RepoCodeMapDocument,
  RepoCodeMapRecord,
  RetrospectiveRecord,
} from '@fasrun/plugin-knowledge-common';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { changeProposal, contextCache, contextSource, repoCodeMap, retrospective } from './schema/index.js';

function toCodeMap(row: typeof repoCodeMap.$inferSelect): RepoCodeMapRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    repo: row.repo,
    branch: row.branch,
    commitSha: row.commitSha,
    baseCommitSha: row.baseCommitSha,
    dataRef: row.dataRef,
    mapDocument: row.mapDocument,
    excludedPatterns: [...row.excludedPatterns],
    fileCount: row.fileCount,
    symbolCount: row.symbolCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toContextSource(row: typeof contextSource.$inferSelect): ContextSourceRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    name: row.name,
    sourceKind: row.sourceKind as ContextSourceKind,
    adapterKey: row.adapterKey,
    endpointUrl: row.endpointUrl,
    integrationId: row.integrationId,
    readOnly: row.readOnly,
    cacheTtlSeconds: row.cacheTtlSeconds,
    enabled: row.enabled,
    config: { ...row.config },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toContextCache(row: typeof contextCache.$inferSelect): ContextCacheRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    sourceId: row.sourceId,
    queryKey: row.queryKey,
    dataRef: row.dataRef,
    sourceLabel: row.sourceLabel,
    trust: 'untrusted',
    fetchedAt: row.fetchedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    payloadSummary: { ...row.payloadSummary },
    excludedCount: row.excludedCount,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function toRetrospective(row: typeof retrospective.$inferSelect): RetrospectiveRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    workId: row.workId,
    repo: row.repo,
    workTitle: row.workTitle,
    repairReasons: [...row.repairReasons],
    clarificationQuestions: [...row.clarificationQuestions],
    rejectionReasons: [...row.rejectionReasons],
    stageDurationsMs: { ...row.stageDurationsMs },
    feedbackSummary: { ...row.feedbackSummary },
    summaryMarkdown: row.summaryMarkdown,
    evalCandidate: row.evalCandidate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

function toChangeProposal(row: typeof changeProposal.$inferSelect): KnowledgeChangeProposalRecord {
  return {
    proposalCode: row.proposalCode,
    id: row.id,
    orgId: row.orgId,
    retrospectiveId: row.retrospectiveId,
    workId: row.workId,
    targetKind: row.targetKind as KnowledgeChangeProposalTargetKind,
    targetRef: row.targetRef,
    title: row.title,
    rationale: row.rationale,
    proposedPayload: { ...row.proposedPayload },
    status: row.status as KnowledgeChangeProposalStatus,
    trust: 'untrusted',
    reviewedBy: row.reviewedBy,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewNote: row.reviewNote,
    appliedResult: row.appliedResult ? { ...row.appliedResult } : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    version: row.version,
  };
}

export interface M5KnowledgeRepository {
  // Code maps
  upsertCodeMap(input: {
    readonly orgId: string;
    readonly repo: string;
    readonly branch: string;
    readonly commitSha: string;
    readonly baseCommitSha: string | null;
    readonly dataRef: string;
    readonly mapDocument: RepoCodeMapDocument;
    readonly excludedPatterns: readonly string[];
    readonly fileCount: number;
    readonly symbolCount: number;
    readonly createdBy: string;
  }): Promise<RepoCodeMapRecord>;
  getLatestCodeMap(orgId: string, repo: string, branch?: string): Promise<RepoCodeMapRecord | undefined>;
  listCodeMaps(orgId: string, repo?: string): Promise<readonly RepoCodeMapRecord[]>;

  // Context sources & cache
  insertContextSource(input: {
    readonly orgId: string;
    readonly name: string;
    readonly sourceKind: ContextSourceKind;
    readonly adapterKey: string;
    readonly endpointUrl: string;
    readonly integrationId: string | null;
    readonly readOnly: boolean;
    readonly cacheTtlSeconds: number;
    readonly config: Readonly<Record<string, unknown>>;
    readonly createdBy: string;
  }): Promise<ContextSourceRecord>;
  getContextSourceById(orgId: string, sourceId: string): Promise<ContextSourceRecord | undefined>;
  listContextSources(orgId: string, kind?: ContextSourceKind): Promise<readonly ContextSourceRecord[]>;
  getContextCache(orgId: string, sourceId: string, queryKey: string): Promise<ContextCacheRecord | undefined>;
  upsertContextCache(input: {
    readonly orgId: string;
    readonly sourceId: string;
    readonly queryKey: string;
    readonly dataRef: string;
    readonly sourceLabel: string;
    readonly fetchedAt: Date;
    readonly expiresAt: Date;
    readonly payloadSummary: Readonly<Record<string, unknown>>;
    readonly excludedCount: number;
    readonly createdBy: string;
  }): Promise<ContextCacheRecord>;

  // Retrospectives & change proposals
  upsertRetrospective(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly repo: string;
    readonly workTitle: string;
    readonly repairReasons: readonly string[];
    readonly clarificationQuestions: readonly string[];
    readonly rejectionReasons: readonly string[];
    readonly stageDurationsMs: Readonly<Record<string, number>>;
    readonly feedbackSummary: Readonly<Record<string, unknown>>;
    readonly summaryMarkdown: string;
    readonly evalCandidate: boolean;
    readonly createdBy: string;
  }): Promise<RetrospectiveRecord>;
  getRetrospectiveById(orgId: string, retrospectiveId: string): Promise<RetrospectiveRecord | undefined>;
  listRetrospectives(
    orgId: string,
    filter?: {
      readonly periodStart?: Date | undefined;
      readonly periodEnd?: Date | undefined;
      readonly evalCandidateOnly?: boolean | undefined;
    },
  ): Promise<readonly RetrospectiveRecord[]>;
  setRetrospectiveEvalCandidate(
    orgId: string,
    retrospectiveId: string,
    evalCandidate: boolean,
  ): Promise<RetrospectiveRecord | undefined>;

  insertChangeProposal(input: {
    readonly orgId: string;
    readonly retrospectiveId: string | null;
    readonly workId: string | null;
    readonly targetKind: KnowledgeChangeProposalTargetKind;
    readonly targetRef: string;
    readonly title: string;
    readonly rationale: string;
    readonly proposedPayload: Readonly<Record<string, unknown>>;
    readonly createdBy: string;
  }): Promise<KnowledgeChangeProposalRecord>;
  getChangeProposalById(orgId: string, proposalId: string): Promise<KnowledgeChangeProposalRecord | undefined>;
  listChangeProposals(
    orgId: string,
    status?: KnowledgeChangeProposalStatus,
  ): Promise<readonly KnowledgeChangeProposalRecord[]>;
  updateChangeProposalDecision(input: {
    readonly orgId: string;
    readonly proposalId: string;
    readonly status: 'approved' | 'rejected';
    readonly reviewedBy: string;
    readonly reviewedAt: Date;
    readonly reviewNote: string | null;
    readonly appliedResult: Readonly<Record<string, unknown>> | null;
  }): Promise<KnowledgeChangeProposalRecord | undefined>;
}

export function createM5KnowledgeRepository(db: OrgScopedDatabaseService): M5KnowledgeRepository {
  return {
    upsertCodeMap(input) {
      const id = newId('rcm');
      return db.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .insert(repoCodeMap)
          .values({
            id,
            orgId: input.orgId,
            repo: input.repo,
            branch: input.branch,
            commitSha: input.commitSha,
            baseCommitSha: input.baseCommitSha,
            dataRef: input.dataRef,
            mapDocument: input.mapDocument,
            excludedPatterns: [...input.excludedPatterns],
            fileCount: input.fileCount,
            symbolCount: input.symbolCount,
            createdBy: input.createdBy,
          })
          .onConflictDoUpdate({
            target: [repoCodeMap.orgId, repoCodeMap.repo, repoCodeMap.branch, repoCodeMap.commitSha],
            set: {
              baseCommitSha: input.baseCommitSha,
              dataRef: input.dataRef,
              mapDocument: input.mapDocument,
              excludedPatterns: [...input.excludedPatterns],
              fileCount: input.fileCount,
              symbolCount: input.symbolCount,
              updatedAt: new Date(),
              version: sql`${repoCodeMap.version} + 1`,
            },
          })
          .returning();
        return toCodeMap(rows[0]!);
      });
    },

    getLatestCodeMap(orgId, repo, branch = 'main') {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(repoCodeMap)
          .where(and(eq(repoCodeMap.orgId, orgId), eq(repoCodeMap.repo, repo), eq(repoCodeMap.branch, branch)))
          .orderBy(desc(repoCodeMap.updatedAt), desc(repoCodeMap.id))
          .limit(1);
        return rows[0] ? toCodeMap(rows[0]) : undefined;
      });
    },

    listCodeMaps(orgId, repo) {
      return db.withOrg(orgId, async (tx) => {
        const whereClause = repo
          ? and(eq(repoCodeMap.orgId, orgId), eq(repoCodeMap.repo, repo))
          : eq(repoCodeMap.orgId, orgId);
        const rows = await tx
          .select()
          .from(repoCodeMap)
          .where(whereClause)
          .orderBy(desc(repoCodeMap.createdAt), desc(repoCodeMap.id));
        return rows.map(toCodeMap);
      });
    },

    insertContextSource(input) {
      const id = newId('cxs');
      return db.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .insert(contextSource)
          .values({
            id,
            orgId: input.orgId,
            name: input.name,
            sourceKind: input.sourceKind,
            adapterKey: input.adapterKey,
            endpointUrl: input.endpointUrl,
            integrationId: input.integrationId,
            readOnly: input.readOnly,
            cacheTtlSeconds: input.cacheTtlSeconds,
            enabled: true,
            config: { ...input.config },
            createdBy: input.createdBy,
          })
          .returning();
        return toContextSource(rows[0]!);
      });
    },

    getContextSourceById(orgId, sourceId) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(contextSource)
          .where(and(eq(contextSource.orgId, orgId), eq(contextSource.id, sourceId)));
        return rows[0] ? toContextSource(rows[0]) : undefined;
      });
    },

    listContextSources(orgId, kind) {
      return db.withOrg(orgId, async (tx) => {
        const whereClause = kind
          ? and(eq(contextSource.orgId, orgId), eq(contextSource.sourceKind, kind))
          : eq(contextSource.orgId, orgId);
        const rows = await tx.select().from(contextSource).where(whereClause).orderBy(desc(contextSource.createdAt));
        return rows.map(toContextSource);
      });
    },

    getContextCache(orgId, sourceId, queryKey) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(contextCache)
          .where(
            and(
              eq(contextCache.orgId, orgId),
              eq(contextCache.sourceId, sourceId),
              eq(contextCache.queryKey, queryKey),
            ),
          );
        return rows[0] ? toContextCache(rows[0]) : undefined;
      });
    },

    upsertContextCache(input) {
      const id = newId('cxc');
      return db.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .insert(contextCache)
          .values({
            id,
            orgId: input.orgId,
            sourceId: input.sourceId,
            queryKey: input.queryKey,
            dataRef: input.dataRef,
            sourceLabel: input.sourceLabel,
            trust: 'untrusted',
            fetchedAt: input.fetchedAt,
            expiresAt: input.expiresAt,
            payloadSummary: { ...input.payloadSummary },
            excludedCount: input.excludedCount,
            createdBy: input.createdBy,
          })
          .onConflictDoUpdate({
            target: [contextCache.orgId, contextCache.sourceId, contextCache.queryKey],
            set: {
              dataRef: input.dataRef,
              sourceLabel: input.sourceLabel,
              fetchedAt: input.fetchedAt,
              expiresAt: input.expiresAt,
              payloadSummary: { ...input.payloadSummary },
              excludedCount: input.excludedCount,
              updatedAt: new Date(),
              version: sql`${contextCache.version} + 1`,
            },
          })
          .returning();
        return toContextCache(rows[0]!);
      });
    },

    upsertRetrospective(input) {
      const id = newId('rtr');
      return db.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .insert(retrospective)
          .values({
            id,
            orgId: input.orgId,
            workId: input.workId,
            repo: input.repo,
            workTitle: input.workTitle,
            repairReasons: [...input.repairReasons],
            clarificationQuestions: [...input.clarificationQuestions],
            rejectionReasons: [...input.rejectionReasons],
            stageDurationsMs: { ...input.stageDurationsMs },
            feedbackSummary: { ...input.feedbackSummary },
            summaryMarkdown: input.summaryMarkdown,
            evalCandidate: input.evalCandidate,
            createdBy: input.createdBy,
          })
          .onConflictDoUpdate({
            target: [retrospective.orgId, retrospective.workId],
            set: {
              repo: input.repo,
              workTitle: input.workTitle,
              repairReasons: [...input.repairReasons],
              clarificationQuestions: [...input.clarificationQuestions],
              rejectionReasons: [...input.rejectionReasons],
              stageDurationsMs: { ...input.stageDurationsMs },
              feedbackSummary: { ...input.feedbackSummary },
              summaryMarkdown: input.summaryMarkdown,
              evalCandidate: input.evalCandidate,
              updatedAt: new Date(),
              version: sql`${retrospective.version} + 1`,
            },
          })
          .returning();
        return toRetrospective(rows[0]!);
      });
    },

    getRetrospectiveById(orgId, retrospectiveId) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(retrospective)
          .where(and(eq(retrospective.orgId, orgId), eq(retrospective.id, retrospectiveId)));
        return rows[0] ? toRetrospective(rows[0]) : undefined;
      });
    },

    listRetrospectives(orgId, filter) {
      return db.withOrg(orgId, async (tx) => {
        const conditions = [eq(retrospective.orgId, orgId)];
        if (filter?.periodStart) conditions.push(gte(retrospective.createdAt, filter.periodStart));
        if (filter?.periodEnd) conditions.push(lte(retrospective.createdAt, filter.periodEnd));
        if (filter?.evalCandidateOnly) conditions.push(eq(retrospective.evalCandidate, true));
        const rows = await tx
          .select()
          .from(retrospective)
          .where(and(...conditions))
          .orderBy(desc(retrospective.createdAt));
        return rows.map(toRetrospective);
      });
    },

    setRetrospectiveEvalCandidate(orgId, retrospectiveId, evalCandidate) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .update(retrospective)
          .set({
            evalCandidate,
            updatedAt: new Date(),
            version: sql`${retrospective.version} + 1`,
          })
          .where(and(eq(retrospective.orgId, orgId), eq(retrospective.id, retrospectiveId)))
          .returning();
        return rows[0] ? toRetrospective(rows[0]) : undefined;
      });
    },

    insertChangeProposal(input) {
      const id = newId('kcp');
      return db.withOrg(input.orgId, async (tx) => {
        const proposalSeq = await nextProposalSequence(tx, input.orgId);
        const rows = await tx
          .insert(changeProposal)
          .values({
            proposalSeq,
            proposalCode: formatProposalCode(proposalSeq),
            id,
            orgId: input.orgId,
            retrospectiveId: input.retrospectiveId,
            workId: input.workId,
            targetKind: input.targetKind,
            targetRef: input.targetRef,
            title: input.title,
            rationale: input.rationale,
            proposedPayload: { ...input.proposedPayload },
            status: 'proposed',
            trust: 'untrusted',
            createdBy: input.createdBy,
          })
          .returning();
        return toChangeProposal(rows[0]!);
      });
    },

    getChangeProposalById(orgId, proposalId) {
      return db.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(changeProposal)
          .where(and(eq(changeProposal.orgId, orgId), eq(changeProposal.id, proposalId)));
        return rows[0] ? toChangeProposal(rows[0]) : undefined;
      });
    },

    listChangeProposals(orgId, status) {
      return db.withOrg(orgId, async (tx) => {
        const whereClause = status
          ? and(eq(changeProposal.orgId, orgId), eq(changeProposal.status, status))
          : eq(changeProposal.orgId, orgId);
        const rows = await tx.select().from(changeProposal).where(whereClause).orderBy(desc(changeProposal.createdAt));
        return rows.map(toChangeProposal);
      });
    },

    updateChangeProposalDecision(input) {
      return db.withOrg(input.orgId, async (tx) => {
        const rows = await tx
          .update(changeProposal)
          .set({
            status: input.status,
            reviewedBy: input.reviewedBy,
            reviewedAt: input.reviewedAt,
            reviewNote: input.reviewNote,
            appliedResult: input.appliedResult ? { ...input.appliedResult } : null,
            updatedAt: new Date(),
            version: sql`${changeProposal.version} + 1`,
          })
          .where(and(eq(changeProposal.orgId, input.orgId), eq(changeProposal.id, input.proposalId)))
          .returning();
        return rows[0] ? toChangeProposal(rows[0]) : undefined;
      });
    },
  };
}
