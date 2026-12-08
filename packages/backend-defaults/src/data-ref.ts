// Immutable data-ref store with scope enforcement and audit logging (SF-5 D-1, R-orchestration-005).
import type {
  AuditService,
  DataRefReadResult,
  DataRefService,
  FileStorageService,
  ReadDataRefOptions,
  StoredDataRef,
  WriteDataRefInput,
} from '@fasrun/backend-plugin-api';
import {
  computeDataRefVersion,
  ErrorCodes,
  FasrunError,
  formatDataRef,
  newId,
  parseDataRef,
} from '@fasrun/contracts-core';

export interface CreateDataRefServiceOptions {
  readonly fileStorage: FileStorageService;
  readonly audit: AuditService;
}

/** Creates the default DataRefService backed by FileStorageService with org/scope enforcement and audit logging. */
export function createDataRefService(options: CreateDataRefServiceOptions): DataRefService {
  const index = new Map<string, StoredDataRef>();

  async function readInternal(ref: string, readOptions?: ReadDataRefOptions): Promise<DataRefReadResult> {
    parseDataRef(ref);
    const meta = index.get(ref);
    if (!meta) {
      throw new FasrunError(ErrorCodes.NOT_FOUND, `Data reference not found: "${ref}"`, {
        ref,
        problemCode: 'platform.data_ref_not_found',
      });
    }

    if (readOptions) {
      if (meta.orgId !== readOptions.orgId) {
        await options.audit.record(
          { orgId: readOptions.orgId, actorId: readOptions.actorId, requestId: readOptions.requestId },
          'data_ref.read_denied',
          { ref, reason: 'cross_org_access' },
        );
        throw new FasrunError(ErrorCodes.FORBIDDEN, 'Cross-organization data reference access denied', {
          ref,
          problemCode: 'platform.data_ref_forbidden',
        });
      }

      const allowedScopes = meta.labels.readScope;
      if (
        readOptions.requiredScope &&
        allowedScopes &&
        allowedScopes.length > 0 &&
        !allowedScopes.includes(readOptions.requiredScope)
      ) {
        await options.audit.record(
          { orgId: readOptions.orgId, actorId: readOptions.actorId, requestId: readOptions.requestId },
          'data_ref.read_denied',
          { ref, requiredScope: readOptions.requiredScope, reason: 'read_scope_exceeded' },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Data reference scope does not permit "${readOptions.requiredScope}"`,
          {
            ref,
            requiredScope: readOptions.requiredScope,
            problemCode: 'platform.data_ref_scope_denied',
          },
        );
      }
    }

    const bytes = await options.fileStorage.get(meta.storageKey);
    if (!bytes) {
      throw new FasrunError(ErrorCodes.NOT_FOUND, `Backing object missing for data reference "${ref}"`, { ref });
    }

    if (readOptions) {
      await options.audit.record(
        { orgId: readOptions.orgId, actorId: readOptions.actorId, requestId: readOptions.requestId },
        'data_ref.read',
        {
          ref,
          trust: meta.labels.trust,
          excluded: Boolean(meta.labels.excluded),
          ...(readOptions.authorizationRecordId ? { authorizationRecordId: readOptions.authorizationRecordId } : {}),
        },
      );
    }

    return { ref, content: bytes, labels: meta.labels };
  }

  return {
    async write(input: WriteDataRefInput): Promise<StoredDataRef> {
      const contentBytes = typeof input.content === 'string' ? new TextEncoder().encode(input.content) : input.content;
      const version = computeDataRefVersion(contentBytes, input.labels);
      const id = input.id ?? newId('dat');
      const ref = formatDataRef({ plugin: input.plugin, kind: input.kind, id, version });

      let storageKey: string;
      if (options.fileStorage.putImmutable) {
        const stored = await options.fileStorage.putImmutable(contentBytes);
        storageKey = stored.key;
      } else {
        storageKey = `data-refs/${input.plugin}/${id}/${version}`;
        await options.fileStorage.put(storageKey, contentBytes);
      }

      const record: StoredDataRef = {
        ref,
        orgId: input.orgId,
        storageKey,
        labels: input.labels,
        sizeBytes: contentBytes.byteLength,
        createdAt: new Date().toISOString(),
      };
      index.set(ref, record);
      return record;
    },

    async read(ref: string, readOptions?: ReadDataRefOptions): Promise<Uint8Array> {
      const result = await readInternal(ref, readOptions);
      return result.content;
    },

    readWithLabels(ref: string, readOptions: ReadDataRefOptions): Promise<DataRefReadResult> {
      return readInternal(ref, readOptions);
    },
  };
}
