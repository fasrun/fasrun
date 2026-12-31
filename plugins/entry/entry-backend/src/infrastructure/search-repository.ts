// PostgreSQL pg_trgm metadata search & personal history repository (SF-7 T005, D-5, R-entry-005).
// Strictly operates via `database.withOrg(orgId, ...)`, filters `content_excluded = false`, and never stores raw ticket body or source code.
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { parseDisplayCode, externalTicketFields, newId } from '@fasrun/contracts-core';
import {
  assertMetadataOnlySearchPayload,
  type SearchDocumentInput,
  type SearchDocumentRecord,
  type SearchEntityType,
  type SearchHistoryKind,
  type SearchResultItem,
  type UserSearchHistoryItem,
} from '@fasrun/plugin-entry-common';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { searchDocument, userSearchHistory } from './schema/index.js';

function toSearchDocument(row: typeof searchDocument.$inferSelect): SearchDocumentRecord {
  return {
    id: row.id,
    orgId: row.orgId,
    entityType: row.entityType as SearchEntityType,
    entityId: row.entityId,
    code: row.code,
    title: row.title,
    status: row.status,
    teamId: row.teamId,
    requiredPermission: row.requiredPermission,
    contentExcluded: row.contentExcluded,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}

function toHistoryItem(row: typeof userSearchHistory.$inferSelect): UserSearchHistoryItem {
  return {
    id: row.id,
    orgId: row.orgId,
    memberId: row.memberId,
    kind: row.kind as SearchHistoryKind,
    queryText: row.queryText,
    entityType: row.entityType as SearchEntityType | null,
    entityId: row.entityId,
    entityTitle: row.entityTitle,
    createdAt: row.createdAt.toISOString(),
  };
}

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (m) => `\\${m}`);
}

function ticketFields(links: Record<string, unknown>) {
  const ticket = links['ticket'] as Parameters<typeof externalTicketFields>[0];
  if (ticket) return externalTicketFields(ticket);
  const key = links['source'];
  if (typeof key !== 'string') return externalTicketFields();
  const provider = String(links['provider']);
  return externalTicketFields({
    provider,
    kind: key.includes('!') ? 'pull_request' : 'issue',
    repo: key.split(/[#!]/)[0]!,
    externalId: key,
    externalNumber: Number(key.split(/[#!-]/).at(-1)),
  });
}
export interface EntrySearchRepository {
  auditBusinessIds?: (orgId: string, keyword: string) => Promise<string[]>;
  businessCodes?: (orgId: string, ids: string[], teamId?: string | null) => Promise<Map<string, string>>;
  matchingTicketWorkIds?: (orgId: string, q: string, teams?: readonly string[]) => Promise<string[]>;
  ticketLabels?: (
    orgId: string,
    ids: readonly string[],
  ) => Promise<Map<string, ReturnType<typeof externalTicketFields>>>;
  upsertDocument(input: SearchDocumentInput): Promise<SearchDocumentRecord>;
  deleteDocument(orgId: string, entityType: SearchEntityType, entityId: string): Promise<void>;
  searchDocuments(input: {
    readonly orgId: string;
    readonly query: string;
    readonly entityTypes?: readonly SearchEntityType[];
    readonly teamId?: string;
    readonly limit: number;
  }): Promise<readonly SearchResultItem[]>;
  recordHistory(input: {
    readonly orgId: string;
    readonly memberId: string;
    readonly teamId?: string | null | undefined;
    readonly kind: SearchHistoryKind;
    readonly queryText?: string | null;
    readonly entityType?: SearchEntityType | null;
    readonly entityId?: string | null;
    readonly entityTitle?: string | null;
  }): Promise<UserSearchHistoryItem>;
  listHistory(
    orgId: string,
    memberId: string,
    limit: number,
    teamId?: string | null,
  ): Promise<readonly UserSearchHistoryItem[]>;
}

export function createEntrySearchRepository(database: OrgScopedDatabaseService): EntrySearchRepository {
  return {
    async auditBusinessIds(orgId, keyword) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ id: searchDocument.entityId })
          .from(searchDocument)
          .where(
            and(
              eq(searchDocument.orgId, orgId),
              eq(searchDocument.contentExcluded, false),
              sql`strpos(lower(${searchDocument.code}),lower(${keyword}))>0`,
            ),
          );
        return rows.map((r) => r.id);
      });
    },
    async businessCodes(orgId, ids, teamId) {
      if (!ids.length) return new Map();
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ id: searchDocument.entityId, code: searchDocument.code })
          .from(searchDocument)
          .where(
            and(
              eq(searchDocument.orgId, orgId),
              eq(searchDocument.contentExcluded, false),
              teamId ? eq(searchDocument.teamId, teamId) : undefined,
              inArray(searchDocument.entityId, ids),
            ),
          );
        return new Map(rows.map((r) => [r.id, r.code]));
      });
    },
    async matchingTicketWorkIds(orgId, q, teams) {
      return database.withOrg(orgId, async (tx) => {
        const links = searchDocument.links;
        const ticket = sql`${links}->'ticket'`;
        const pattern = '%' + escapeLikePattern(q) + '%';
        const rows = await tx
          .select({ id: searchDocument.entityId, links })
          .from(searchDocument)
          .where(
            and(
              eq(searchDocument.orgId, orgId),
              eq(searchDocument.entityType, 'work'),
              eq(searchDocument.contentExcluded, false),
              teams ? or(isNull(searchDocument.teamId), inArray(searchDocument.teamId, [...teams])) : undefined,
              or(
                sql`${links}->>'source' ilike ${pattern}`,
                sql`${ticket}->>'externalId' ilike ${pattern}`,
                sql`concat(${ticket}->>'repo', case when ${ticket}->>'kind'='pull_request' and ${ticket}->>'provider'='gitlab' then '!' else '#' end, ${ticket}->>'externalNumber') ilike ${pattern}`,
              ),
            ),
          );
        return rows
          .filter((row) => ticketFields(row.links).externalTicketKey?.toLowerCase().includes(q))
          .map((row) => row.id);
      });
    },
    async ticketLabels(orgId, ids) {
      if (!ids.length) return new Map();
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select({ id: searchDocument.entityId, links: searchDocument.links })
          .from(searchDocument)
          .where(
            and(
              eq(searchDocument.orgId, orgId),
              eq(searchDocument.entityType, 'work'),
              inArray(searchDocument.entityId, [...ids]),
            ),
          );
        return new Map(rows.map((r) => [r.id, ticketFields(r.links)]));
      });
    },
    async upsertDocument(input) {
      assertMetadataOnlySearchPayload(input);
      return database.withOrg(input.orgId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(searchDocument)
          .where(
            and(
              eq(searchDocument.orgId, input.orgId),
              eq(searchDocument.entityType, input.entityType),
              eq(searchDocument.entityId, input.entityId),
            ),
          );
        if (existing) {
          const [updated] = await tx
            .update(searchDocument)
            .set({
              code: input.code,
              title: input.title,
              status: input.status,
              teamId: input.teamId ?? null,
              requiredPermission: input.requiredPermission,
              contentExcluded: Boolean(input.contentExcluded),
              updatedAt: new Date(),
              version: existing.version + 1,
            })
            .where(eq(searchDocument.id, existing.id))
            .returning();
          return toSearchDocument(updated!);
        }

        const [inserted] = await tx
          .insert(searchDocument)
          .values({
            id: newId('srd'),
            orgId: input.orgId,
            entityType: input.entityType,
            entityId: input.entityId,
            code: input.code,
            title: input.title,
            status: input.status,
            teamId: input.teamId ?? null,
            requiredPermission: input.requiredPermission,
            contentExcluded: Boolean(input.contentExcluded),
            createdBy: input.actorId,
          })
          .returning();
        return toSearchDocument(inserted!);
      });
    },

    async deleteDocument(orgId, entityType, entityId) {
      await database.withOrg(orgId, async (tx) => {
        await tx
          .delete(searchDocument)
          .where(
            and(
              eq(searchDocument.orgId, orgId),
              eq(searchDocument.entityType, entityType),
              eq(searchDocument.entityId, entityId),
            ),
          );
      });
    },

    async searchDocuments(input) {
      const parsed = parseDisplayCode(input.query);
      const q = parsed?.code ?? input.query.trim();
      if (!q) return [];
      const escaped = escapeLikePattern(q);
      const prefixPattern = `${escaped}%`;
      const containsPattern = `%${escaped}%`;

      return database.withOrg(input.orgId, async (tx) => {
        const conditions = [
          eq(searchDocument.orgId, input.orgId),
          // Content-excluded objects MUST NEVER be returned by search (R-entry-005.S2).
          eq(searchDocument.contentExcluded, false),
          parsed
            ? or(
                parsed.kind === 'externalTicket' && /^SF-\d+$/i.test(q)
                  ? sql`${searchDocument.code} ILIKE ${prefixPattern}`
                  : undefined,
                eq(searchDocument.entityId, q),
                sql`lower(${searchDocument.code})=lower(${q})`,
                sql`EXISTS (SELECT 1 FROM jsonb_array_elements_text(${searchDocument.links}->'codes') entry_code WHERE lower(entry_code)=lower(${q}))`,
                parsed.kind === 'externalTicket'
                  ? sql`${searchDocument.entityType}='work' AND (
           lower(${searchDocument.links}->>'source')=lower(${q}) OR
           lower(${searchDocument.links}->'ticket'->>'externalId')=lower(${q}) OR
           (${searchDocument.links}->'ticket'->>'externalNumber')=${q.split(/[#!]/).at(-1)!} OR
           right(${searchDocument.links}->>'source',length(${q}::text))=${q})`
                  : undefined,
              )
            : or(
                sql`${searchDocument.code} ILIKE ${prefixPattern}`,
                sql`${searchDocument.code} ILIKE ${containsPattern}`,
                sql`${searchDocument.title} ILIKE ${containsPattern}`,
                sql`similarity(${searchDocument.title}, ${q}) >= 0.1`,
                sql`word_similarity(${q}, ${searchDocument.title}) >= 0.25`,
              ),
        ];

        if (input.entityTypes && input.entityTypes.length > 0) {
          conditions.push(inArray(searchDocument.entityType, [...input.entityTypes]));
        }
        if (input.teamId) {
          conditions.push(
            or(
              eq(searchDocument.teamId, input.teamId),
              and(
                sql`${searchDocument.teamId} is null`,
                inArray(searchDocument.entityType, [
                  'spec',
                  'drift',
                  'node',
                  'connector',
                  'template',
                  'review',
                  'proposal',
                ]),
              ),
            ),
          );
        }

        const scoreExpr = sql<number>`greatest(
          case when lower(${searchDocument.code}) = lower(${q}) then 1.0
               when ${searchDocument.code} ILIKE ${prefixPattern} then 0.92
               when ${searchDocument.title} ILIKE ${containsPattern} then 0.80
               else 0.0 end,
          coalesce(similarity(${searchDocument.title}, ${q}), 0.0),
          coalesce(word_similarity(${q}, ${searchDocument.title}), 0.0)
        )::double precision`;

        const rows = await tx
          .select({
            row: searchDocument,
            score: scoreExpr,
          })
          .from(searchDocument)
          .where(and(...conditions))
          .orderBy(desc(scoreExpr), desc(searchDocument.updatedAt))
          .limit(input.limit);

        return rows
          .filter(({ row }) => {
            if (
              parsed?.kind !== 'externalTicket' ||
              row.entityType !== 'work' ||
              row.code.toLowerCase() === q.toLowerCase() ||
              (/^SF-\d+$/i.test(q) && row.code.toLowerCase().startsWith(q.toLowerCase()))
            )
              return true;
            const t = ticketFields(row.links);
            return [t.externalTicketKey, t.externalTicketLabel].some((k) => k?.toLowerCase() === q.toLowerCase());
          })
          .map(({ row, score }) => ({
            ...(typeof row.links['workId'] === 'string' ? { workId: row.links['workId'] } : {}),
            ...(typeof row.links['repo'] === 'string' ? { repo: row.links['repo'] } : {}),
            ...(typeof row.links['capability'] === 'string' ? { capability: row.links['capability'] } : {}),
            entityType: row.entityType as SearchEntityType,
            entityId: row.entityId,
            code:
              row.entityType === 'spec' && (parsed?.kind === 'requirement' || parsed?.kind === 'testCase')
                ? q
                : row.code,
            title:
              row.entityType === 'work'
                ? [row.title, ticketFields(row.links).externalTicketKey].filter(Boolean).join(' · ')
                : row.title,
            status: row.status,
            teamId: row.teamId,
            requiredPermission: row.requiredPermission,
            contentExcluded: row.contentExcluded,
            score: Number(score),
            providerId: 'entry.pg_trgm',
          }));
      });
    },

    async recordHistory(input) {
      return database.withOrg(input.orgId, async (tx) => {
        const [inserted] = await tx
          .insert(userSearchHistory)
          .values({
            id: newId('ush'),
            orgId: input.orgId,
            memberId: input.memberId,
            teamId: input.teamId ?? null,
            kind: input.kind,
            queryText: input.queryText ?? null,
            entityType: input.entityType ?? null,
            entityId: input.entityId ?? null,
            entityTitle: input.entityTitle ?? null,
            createdBy: input.memberId,
          })
          .returning();
        return toHistoryItem(inserted!);
      });
    },

    async listHistory(orgId, memberId, limit, teamId) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(userSearchHistory)
          .where(
            and(
              eq(userSearchHistory.orgId, orgId),
              eq(userSearchHistory.memberId, memberId),
              teamId ? eq(userSearchHistory.teamId, teamId) : sql`${userSearchHistory.teamId} is null`,
            ),
          )
          .orderBy(desc(userSearchHistory.createdAt))
          .limit(limit);
        return rows.map(toHistoryItem);
      });
    },
  };
}
