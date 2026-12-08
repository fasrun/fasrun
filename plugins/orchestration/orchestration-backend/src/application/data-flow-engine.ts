// Immutable data objects, label-sensitive ref versioning, monotonic taint propagation, agent output stripping, and outbound policy enforcement (SF-5 T011, D-12, R-orchestration-005, TC-CF-013..016, TC-SEC-004).
import type { AuditService, FileStorageService } from '@fasrun/backend-plugin-api';
import {
  canonicalJson,
  ErrorCodes,
  FasrunError,
  formatDataRef,
  sha256Hex,
  type DataLabels,
} from '@fasrun/contracts-core';
import type { OrchestrationDataObject } from '@fasrun/plugin-orchestration-common';
import type { z } from 'zod';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';

/** Computes version hash over BOTH content bytes and canonical labels so identical bytes with different labels get distinct versions (TC-CF-014). */
export function computeLabeledObjectVersion(
  contentBytes: Uint8Array,
  labels: {
    readonly source: string;
    readonly trust: 'untrusted' | 'confirmed';
    readonly excluded: boolean;
    readonly readScope?: readonly string[];
  },
): string {
  const labelBytes = new TextEncoder().encode(
    canonicalJson({
      source: labels.source,
      trust: labels.trust,
      excluded: labels.excluded,
      readScope: [...(labels.readScope ?? [])].sort(),
    }),
  );
  const combined = new Uint8Array(contentBytes.byteLength + 1 + labelBytes.byteLength);
  combined.set(contentBytes, 0);
  combined[contentBytes.byteLength] = 0x1e; // ASCII record separator
  combined.set(labelBytes, contentBytes.byteLength + 1);
  return sha256Hex(combined);
}

/**
 * Monotonic label propagation across data-flow steps (TC-CF-015, TC-CF-016):
 * - If ANY input is `untrusted`, output is strictly `untrusted`.
 * - If ANY input is `isExcluded = true`, output inherits `isExcluded = true`.
 * - Read scopes intersect when non-empty to prevent scope widening.
 */
export function propagateStepLabels(
  inputs: readonly Pick<OrchestrationDataObject, 'trust' | 'isExcluded' | 'readScope'>[],
  source: string,
): {
  readonly source: string;
  readonly trust: 'untrusted' | 'confirmed';
  readonly excluded: boolean;
  readonly readScope: readonly string[];
} {
  const anyUntrusted = inputs.length === 0 || inputs.some((i) => i.trust === 'untrusted');
  const anyExcluded = inputs.some((i) => i.isExcluded);

  const nonEmptyScopes = inputs.filter((i) => i.readScope.length > 0).map((i) => new Set(i.readScope));
  let mergedScope: string[] = [];
  if (nonEmptyScopes.length > 0) {
    const first = nonEmptyScopes[0]!;
    mergedScope = [...first].filter((s) => nonEmptyScopes.every((set) => set.has(s))).sort();
  }

  return {
    source,
    trust: anyUntrusted ? 'untrusted' : 'confirmed',
    excluded: anyExcluded,
    readScope: mergedScope,
  };
}

export interface AgentOutputSanitizationResult<T extends Record<string, unknown>> {
  readonly output: T;
  readonly strippedFields: readonly string[];
  readonly requestReplan: boolean;
  /** Stored strictly as untrusted display text for humans; never fed into planner context. */
  readonly replanReason?: string;
}

export interface DataFlowEngine {
  registerObject(input: {
    readonly orgId: string;
    readonly workId?: string | null;
    readonly plugin?: string;
    readonly kind: string;
    readonly logicalId: string;
    readonly content: Uint8Array | string;
    readonly labels: DataLabels;
    readonly readScope?: readonly string[];
    readonly createdBy: string;
  }): Promise<OrchestrationDataObject>;

  readObject(
    orgId: string,
    dataRef: string,
  ): Promise<{
    readonly object: OrchestrationDataObject;
    readonly content: Uint8Array;
  }>;

  /** Explicit human confirmation produces a brand-new `trust: 'confirmed'` object with a distinct version hash (TC-CF-014). */
  confirmObject(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly logicalId: string;
    readonly kind: string;
    readonly content: Uint8Array | string;
    readonly confirmedBy: string;
    readonly readScope?: readonly string[];
  }): Promise<OrchestrationDataObject>;

  /** Registers step output inheriting monotonic taint/exclusion labels from its inputs (TC-CF-015). */
  registerDerivedObject(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly kind: string;
    readonly logicalId: string;
    readonly content: Uint8Array | string;
    readonly source: string;
    readonly inputRefs: readonly string[];
    readonly createdBy: string;
  }): Promise<OrchestrationDataObject>;

  /** Strips undeclared/plan-tampering fields from agent step output via Zod `.strip()` and audits every stripped field (TC-CF-013). */
  sanitizeAgentOutput<T extends Record<string, unknown>>(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly stepId: string;
    readonly rawOutput: Record<string, unknown>;
    readonly declaredSchema: z.ZodObject<z.ZodRawShape>;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<AgentOutputSanitizationResult<T>>;

  /** Enforces content-exclusion and channel read-scope policies before any outbound/model call (TC-CF-016, TC-SEC-004). */
  assertOutboundAllowed(input: {
    readonly orgId: string;
    readonly workId: string;
    readonly stepId: string;
    readonly dataRefs: readonly string[];
    readonly targetChannel: string;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<readonly OrchestrationDataObject[]>;
}

const RESERVED_AGENT_CONTROL_KEYS = new Set(['requestReplan', 'replanReason']);

export function createDataFlowEngine(options: {
  readonly repository: OrchestrationRepository;
  readonly fileStorage: FileStorageService;
  readonly audit: AuditService;
}): DataFlowEngine {
  async function persistObject(input: {
    readonly orgId: string;
    readonly workId?: string | null;
    readonly plugin?: string;
    readonly kind: string;
    readonly logicalId: string;
    readonly content: Uint8Array | string;
    readonly labels: DataLabels;
    readonly readScope?: readonly string[];
    readonly createdBy: string;
  }): Promise<OrchestrationDataObject> {
    const bytes = typeof input.content === 'string' ? new TextEncoder().encode(input.content) : input.content;
    const excluded = input.labels.excluded === true;
    const readScope = [...(input.readScope ?? [])].sort();
    const versionHash = computeLabeledObjectVersion(bytes, {
      source: input.labels.source,
      trust: input.labels.trust,
      excluded,
      readScope,
    });
    const dataRef = formatDataRef({
      plugin: input.plugin ?? 'orchestration',
      kind: input.kind,
      id: input.logicalId,
      version: versionHash,
    });

    const storageKey = options.fileStorage.putImmutable
      ? (await options.fileStorage.putImmutable(bytes)).key
      : `sha256/${sha256Hex(bytes)}`;
    if (!options.fileStorage.putImmutable) {
      await options.fileStorage.put(storageKey, bytes);
    }

    return options.repository.insertDataObject({
      orgId: input.orgId,
      workId: input.workId ?? null,
      dataRef,
      storageKey,
      sourceLabel: input.labels.source,
      trust: input.labels.trust,
      isExcluded: excluded,
      readScope,
      sizeBytes: bytes.byteLength,
      createdBy: input.createdBy,
    });
  }

  return {
    registerObject: persistObject,

    async readObject(orgId, dataRef) {
      const obj = await options.repository.findDataObjectByRef(orgId, dataRef);
      if (!obj) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Data object "${dataRef}" not found`, {
          dataRef,
          problemCode: 'orchestration.data_object_not_found',
        });
      }
      const content = await options.fileStorage.get(obj.storageKey);
      if (!content) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Underlying storage object "${obj.storageKey}" missing`, {
          dataRef,
          problemCode: 'orchestration.storage_object_missing',
        });
      }
      return { object: obj, content };
    },

    confirmObject(input) {
      return persistObject({
        orgId: input.orgId,
        workId: input.workId,
        kind: input.kind,
        logicalId: input.logicalId,
        content: input.content,
        labels: { source: `human:confirm:${input.confirmedBy}`, trust: 'confirmed', excluded: false },
        ...(input.readScope ? { readScope: input.readScope } : {}),
        createdBy: input.confirmedBy,
      });
    },

    async registerDerivedObject(input) {
      const inputObjects: OrchestrationDataObject[] = [];
      for (const ref of input.inputRefs) {
        const obj = await options.repository.findDataObjectByRef(input.orgId, ref);
        if (!obj) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Input data object "${ref}" not found`, {
            dataRef: ref,
            problemCode: 'orchestration.data_object_not_found',
          });
        }
        inputObjects.push(obj);
      }

      const propagated = propagateStepLabels(inputObjects, input.source);
      return persistObject({
        orgId: input.orgId,
        workId: input.workId,
        kind: input.kind,
        logicalId: input.logicalId,
        content: input.content,
        labels: {
          source: propagated.source,
          trust: propagated.trust,
          excluded: propagated.excluded,
        },
        readScope: propagated.readScope,
        createdBy: input.createdBy,
      });
    },

    async sanitizeAgentOutput<T extends Record<string, unknown>>(input: {
      readonly orgId: string;
      readonly workId: string;
      readonly stepId: string;
      readonly rawOutput: Record<string, unknown>;
      readonly declaredSchema: z.ZodObject<z.ZodRawShape>;
      readonly actorId: string;
      readonly requestId: string;
    }): Promise<AgentOutputSanitizationResult<T>> {
      const declaredKeys = new Set(Object.keys(input.declaredSchema.shape));
      const rawKeys = Object.keys(input.rawOutput);
      const strippedFields = rawKeys.filter((k) => !declaredKeys.has(k) && !RESERVED_AGENT_CONTROL_KEYS.has(k)).sort();

      const requestReplan = input.rawOutput.requestReplan === true;
      const replanReason =
        typeof input.rawOutput.replanReason === 'string' && input.rawOutput.replanReason.trim().length > 0
          ? input.rawOutput.replanReason.trim()
          : undefined;

      // Strip all undeclared fields strictly via Zod .strip().
      const parsed = input.declaredSchema.strip().parse(input.rawOutput) as T;

      if (strippedFields.length > 0) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'orchestration.agent_undeclared_output_stripped',
          {
            workId: input.workId,
            stepId: input.stepId,
            strippedFields,
          },
        );
      }

      return {
        output: parsed,
        strippedFields,
        requestReplan,
        ...(replanReason ? { replanReason } : {}),
      };
    },

    async assertOutboundAllowed(input) {
      const resolved: OrchestrationDataObject[] = [];
      for (const ref of input.dataRefs) {
        const obj = await options.repository.findDataObjectByRef(input.orgId, ref);
        if (!obj) {
          throw new FasrunError(ErrorCodes.NOT_FOUND, `Data object "${ref}" not found`, {
            dataRef: ref,
            problemCode: 'orchestration.data_object_not_found',
          });
        }
        if (obj.isExcluded) {
          await options.audit.record(
            { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
            'orchestration.outbound_blocked_excluded_data',
            {
              workId: input.workId,
              stepId: input.stepId,
              dataRef: obj.dataRef,
              targetChannel: input.targetChannel,
              sourceLabel: obj.sourceLabel,
            },
          );
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            `Outbound transfer to "${input.targetChannel}" blocked: data object "${obj.dataRef}" carries content-exclusion label`,
            {
              problemCode: 'orchestration.excluded_data_blocked',
              dataRef: obj.dataRef,
              targetChannel: input.targetChannel,
              stepId: input.stepId,
            },
          );
        }
        if (obj.readScope.length > 0 && !obj.readScope.includes(input.targetChannel)) {
          await options.audit.record(
            { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
            'orchestration.outbound_blocked_channel_scope',
            {
              workId: input.workId,
              stepId: input.stepId,
              dataRef: obj.dataRef,
              targetChannel: input.targetChannel,
              allowedReadScope: obj.readScope,
            },
          );
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            `Outbound transfer to "${input.targetChannel}" blocked: channel outside data object read scope [${obj.readScope.join(', ')}]`,
            {
              problemCode: 'orchestration.channel_scope_blocked',
              dataRef: obj.dataRef,
              targetChannel: input.targetChannel,
              stepId: input.stepId,
            },
          );
        }
        resolved.push(obj);
      }
      return resolved;
    },
  };
}
