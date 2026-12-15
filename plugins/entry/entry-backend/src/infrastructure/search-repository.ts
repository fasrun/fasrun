// PostgreSQL pg_trgm metadata search & personal history repository (SF-7 T005, D-5, R-entry-005).
// Strictly operates via `database.withOrg(orgId, ...)`, filters `content_excluded = false`, and never stores raw ticket body or source code.
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import {
  assertMetadataOnlySearchPayload,
  type SearchDocumentInput,
  type SearchDocumentRecord,
  type SearchEntityType,
  type SearchHistoryKind,
  type SearchResultItem,
  type UserSearchHistoryItem,
} from '@fasrun/plugin-entry-common';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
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

export interface EntrySearchRepository {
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
    readonly kind: SearchHistoryKind;
    readonly queryText?: string | null;
    readonly entityType?: SearchEntityType | null;
    readonly entityId?: string | null;
    readonly entityTitle?: string | null;
  }): Promise<UserSearchHistoryItem>;
  listHistory(orgId: string, memberId: string, limit: number): Promise<readonly UserSearchHistoryItem[]>;
}

export function createEntrySearchRepository(database: OrgScopedDatabaseService): EntrySearchRepository {
  return {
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
      const q = input.query.trim();
      if (!q) return [];
      const escaped = escapeLikePattern(q);
      const prefixPattern = `${escaped}%`;
      const containsPattern = `%${escaped}%`;

      return database.withOrg(input.orgId, async (tx) => {
        const conditions = [
          eq(searchDocument.orgId, input.orgId),
          // Content-excluded objects MUST NEVER be returned by search (R-entry-005.S2).
          eq(searchDocument.contentExcluded, false),
          or(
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
          conditions.push(eq(searchDocument.teamId, input.teamId));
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

        return rows.map(({ row, score }) => ({
          entityType: row.entityType as SearchEntityType,
          entityId: row.entityId,
          code: row.code,
          title: row.title,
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

    async listHistory(orgId, memberId, limit) {
      return database.withOrg(orgId, async (tx) => {
        const rows = await tx
          .select()
          .from(userSearchHistory)
          .where(and(eq(userSearchHistory.orgId, orgId), eq(userSearchHistory.memberId, memberId)))
          .orderBy(desc(userSearchHistory.createdAt))
          .limit(limit);
        return rows.map(toHistoryItem);
      });
    },
  };
}
