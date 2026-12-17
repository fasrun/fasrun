// Archived design.md capability-domain indexing service (SF-9 T006, D-6, R-spec-010, TC-KNW-003).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { formatDataRef, sha256Hex } from '@fasrun/contracts-core';
import {
  IndexArchivedDesignInputSchema,
  parseArchivedDesignDecisions,
  type ArchivedDesignIndexRecord,
} from '@fasrun/plugin-spec-common';
import type { ArchivedDesignIndexService } from '@fasrun/plugin-spec-node';
import type { ArchivedDesignIndexRepository } from '../infrastructure/archived-design-repository.js';

export interface CreateArchivedDesignIndexServiceOptions {
  readonly repository: ArchivedDesignIndexRepository;
  readonly audit: AuditService;
}

function extractChangeId(changeName: string): string {
  const m = /^([A-Z]+-\d+)/.exec(changeName);
  return m ? m[1]! : changeName;
}

export function createArchivedDesignIndexService(
  options: CreateArchivedDesignIndexServiceOptions,
): ArchivedDesignIndexService {
  return {
    async indexArchivedDesign(input): Promise<ArchivedDesignIndexRecord> {
      const parsed = IndexArchivedDesignInputSchema.parse(input.payload);
      const designPath = `${parsed.archivePath.replace(/\/+$/, '')}/design.md`;
      const { designItems, summary } = parseArchivedDesignDecisions(designPath, parsed.designMarkdown);
      const capabilities = [...new Set(parsed.capabilities.map((c) => c.trim()).filter(Boolean))].sort();
      const changeId = extractChangeId(parsed.changeName);
      const digest = sha256Hex(new TextEncoder().encode(parsed.designMarkdown));
      const safeId = `${parsed.archivedDate}_${parsed.changeName}`.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 64);
      const dataRef = formatDataRef({
        plugin: 'spec',
        kind: 'archived_design',
        id: safeId,
        version: digest,
      });

      const saved = await options.repository.upsertEntry({
        orgId: input.orgId,
        repo: parsed.repo,
        changeId,
        changeName: parsed.changeName,
        archivedDate: parsed.archivedDate,
        archivePath: parsed.archivePath,
        designPath,
        capabilities,
        designItems,
        summary,
        dataRef,
        createdBy: input.actorId,
      });

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'spec.archived_design.indexed',
        {
          indexId: saved.id,
          repo: saved.repo,
          changeId: saved.changeId,
          archivedDate: saved.archivedDate,
          capabilities: saved.capabilities,
          designItemCount: saved.designItems.length,
          dataRef: saved.dataRef,
        },
      );

      return saved;
    },

    queryByCapability(orgId, capability, queryOpts) {
      return options.repository.listByCapability(orgId, capability.trim(), queryOpts);
    },

    listArchivedDesigns(orgId, listOpts) {
      return options.repository.listAll(orgId, listOpts);
    },
  };
}
