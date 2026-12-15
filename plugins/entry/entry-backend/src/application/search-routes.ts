// HTTP routes for unified metadata search and personal search/visit history (SF-7 T005, D-5, R-entry-005).
import { SEARCH_ENTITY_TYPES, type SearchEntityType } from '@fasrun/plugin-entry-common';
import type { UnifiedSearchService } from '@fasrun/plugin-entry-node';
import type { FastifyInstance } from 'fastify';

const VALID_TYPE_SET: ReadonlySet<string> = new Set(SEARCH_ENTITY_TYPES);

export interface RegisterEntrySearchRoutesOptions {
  readonly prefix?: string;
  readonly searchService: UnifiedSearchService;
}

export function registerEntrySearchRoutes(server: FastifyInstance, options: RegisterEntrySearchRoutesOptions): void {
  const prefix = (options.prefix ?? '').replace(/\/+$/, '');

  server.get(
    `${prefix}/search`,
    {
      config: {
        fasrunAuth: {
          permission: 'work.view',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary:
            'Search metadata across work, execution, spec, repo, and member providers with permission & RLS isolation',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { q?: string; types?: string; teamId?: string; limit?: string };
      const rawTypes = query.types
        ? query.types
            .split(',')
            .map((s) => s.trim())
            .filter((s): s is SearchEntityType => VALID_TYPE_SET.has(s))
        : undefined;
      const limit = query.limit ? Number(query.limit) : undefined;
      const result = await options.searchService.search({
        orgId: principal.orgId,
        principalId: principal.memberId ?? principal.principalId,
        query: query.q ?? '',
        ...(rawTypes && rawTypes.length > 0 ? { entityTypes: rawTypes } : {}),
        ...(query.teamId ? { teamId: query.teamId } : {}),
        ...(limit && Number.isFinite(limit) ? { limit } : {}),
      });
      return reply.status(200).send(result);
    },
  );

  server.get(
    `${prefix}/search/recent`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: true, destructive: false, idempotent: true },
          summary: 'List recent searches and recent visited entities isolated to the authenticated member',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const query = request.query as { limit?: string };
      const limit = query.limit && Number.isFinite(Number(query.limit)) ? Number(query.limit) : 20;
      const recent = await options.searchService.getRecent(
        principal.orgId,
        principal.memberId ?? principal.principalId,
        limit,
      );
      return reply.status(200).send(recent);
    },
  );

  server.post(
    `${prefix}/search/recent`,
    {
      config: {
        fasrunAuth: {
          permission: 'authenticated',
          risk: { readOnly: false, destructive: false, idempotent: false },
          summary: 'Record a recent entity visit isolated to the authenticated member',
        },
      },
    },
    async (request, reply) => {
      const principal = request.fasrunPrincipal;
      if (!principal) return reply.status(401).send({ status: 401, code: 'identity.unauthorized' });
      const body = (request.body ?? {}) as {
        entityType?: SearchEntityType;
        entityId?: string;
        entityTitle?: string;
      };
      const entityType =
        body.entityType && VALID_TYPE_SET.has(body.entityType) ? body.entityType : ('work' as SearchEntityType);
      const recorded = await options.searchService.recordVisit({
        orgId: principal.orgId,
        memberId: principal.memberId ?? principal.principalId,
        entityType,
        entityId: body.entityId ?? '',
        entityTitle: body.entityTitle ?? '',
      });
      return reply.status(201).send(recorded);
    },
  );
}
