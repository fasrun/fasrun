// Deterministic system step `spec.archive@1.0.0` reusing M0 `archiveSpecs` (SF-6 T011, D-11, R-orchestration-009.S2, R-spec-004).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { StepCatalogEntry } from '@fasrun/plugin-orchestration-node';
import { archiveSpecs, type ArchiveSpecResult } from '@fasrun/plugin-spec-common';
import type { ArchivedDesignIndexService } from '@fasrun/plugin-spec-node';

export const SPEC_ARCHIVE_STEP_KEY = 'spec.archive';
export const SPEC_ARCHIVE_STEP_VERSION = '1.0.0';

function asStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

/**
 * Executes pure in-memory spec archival (`archiveSpecs`), throwing `spec.archive_failed` if validation fails,
 * and records an audit event when `audit` is supplied.
 */
export async function runSpecArchive(input: {
  readonly orgId: string;
  readonly workId?: string;
  readonly repo?: string | undefined;
  readonly changeDir: string;
  readonly files: Readonly<Record<string, string>>;
  readonly date?: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly audit?: AuditService;
  readonly archivedDesignIndexService?: ArchivedDesignIndexService | undefined;
}): Promise<ArchiveSpecResult> {
  const result = archiveSpecs({
    files: input.files,
    changeDir: input.changeDir,
    ...(input.date ? { date: input.date } : {}),
  });

  if (!result.ok) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `spec.archive failed for "${input.changeDir}": ${result.errors.join('; ')}`,
      { problemCode: 'spec.archive_failed', errors: result.errors, changeDir: input.changeDir },
    );
  }

  if (input.archivedDesignIndexService && result.archivedDesignIndexEntry) {
    const entry = result.archivedDesignIndexEntry;
    const designMarkdown = input.files[`${result.sourcePrefix}/design.md`] ?? '';
    if (designMarkdown) {
      await input.archivedDesignIndexService.indexArchivedDesign({
        orgId: input.orgId,
        payload: {
          repo: input.repo ?? 'default',
          changeName: entry.changeName,
          archivedDate: entry.archivedDate,
          archivePath: entry.archivePath,
          designMarkdown,
          capabilities: [...entry.capabilities],
        },
        actorId: input.actorId,
        requestId: input.requestId,
      });
    }
  }

  if (input.audit) {
    await input.audit.record(
      { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
      'spec.change_archived',
      {
        ...(input.workId ? { workId: input.workId } : { repo: input.repo }),
        changeDir: input.changeDir,
        sourcePrefix: result.sourcePrefix,
        archivePrefix: result.archivePrefix,
        updatedSpecCount: Object.keys(result.updatedSpecs).length,
      },
    );
  }

  return result;
}

/** Creates the deterministic orchestration system step `spec.archive@1.0.0` (D-11, R-orchestration-009.S2, R-spec-010). */
export function createSpecArchiveStepEntry(
  getAudit?: () => AuditService | undefined,
  getArchivedDesignIndexService?: () => ArchivedDesignIndexService | undefined,
): StepCatalogEntry {
  return {
    key: SPEC_ARCHIVE_STEP_KEY,
    version: SPEC_ARCHIVE_STEP_VERSION,
    kind: 'system',
    description:
      'Merges approved change spec deltas into current specs, archives the change directory, indexes archived design.md by capability, and validates the post-archive tree (R-spec-004, R-spec-010).',
    deterministic: true,
    requiredPermissions: ['spec.write'],
    async execute(ctx) {
      const changeDir = typeof ctx.inputs['changeDir'] === 'string' ? ctx.inputs['changeDir'] : ctx.workId;
      const repo = typeof ctx.inputs['repo'] === 'string' ? ctx.inputs['repo'] : undefined;
      const files = asStringRecord(ctx.inputs['files']);
      const date = typeof ctx.inputs['date'] === 'string' ? ctx.inputs['date'] : undefined;
      const audit = getAudit?.();
      const archivedDesignIndexService = getArchivedDesignIndexService?.();

      const archived = await runSpecArchive({
        orgId: ctx.orgId,
        workId: ctx.workId,
        ...(repo ? { repo } : {}),
        changeDir,
        files,
        ...(date ? { date } : {}),
        actorId: ctx.actorId,
        requestId: ctx.requestId,
        ...(audit ? { audit } : {}),
        ...(archivedDesignIndexService ? { archivedDesignIndexService } : {}),
      });

      return {
        outputs: {
          ok: true,
          sourcePrefix: archived.sourcePrefix,
          archivePrefix: archived.archivePrefix,
          updatedSpecs: archived.updatedSpecs,
          ...(archived.archivedDesignIndexEntry ? { archivedDesignIndexEntry: archived.archivedDesignIndexEntry } : {}),
        },
        metadata: {
          sourcePrefix: archived.sourcePrefix,
          archivePrefix: archived.archivePrefix,
          updatedSpecCount: Object.keys(archived.updatedSpecs).length,
        },
      };
    },
  };
}
