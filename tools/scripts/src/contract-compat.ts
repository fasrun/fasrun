// Contract snapshot compatibility checker across all 8 Fasrun contract surfaces:
// HTTP OpenAPI, MCP tools, CloudEvents events, extension points, step catalog,
// WASM host functions, container gRPC services, and PluginManifestSchema
// (SF-9 T002, D-2, R-platform-024.S2, TC-PLG-001).

export const CONTRACT_SURFACES = [
  'httpOpenApi',
  'mcpTools',
  'events',
  'extensionPoints',
  'stepCatalog',
  'wasmHostFunctions',
  'grpcServices',
  'pluginManifest',
] as const;

export type ContractSurfaceName = (typeof CONTRACT_SURFACES)[number];

export interface ContractFieldSpec {
  readonly type: string;
  readonly required: boolean;
  readonly enumValues?: readonly string[];
}

export interface ContractEntrySnapshot {
  readonly id: string;
  readonly signature?: string;
  readonly requestFields?: Readonly<Record<string, ContractFieldSpec>>;
  readonly responseFields?: Readonly<Record<string, ContractFieldSpec>>;
}

export interface ContractSnapshot {
  readonly schemaVersion: 1;
  readonly majorVersion: number;
  readonly minorVersion: number;
  readonly surfaces: Readonly<Record<ContractSurfaceName, readonly ContractEntrySnapshot[]>>;
}

export interface BreakingChangeViolation {
  readonly surface: ContractSurfaceName;
  readonly entryId: string;
  readonly kind:
    | 'entry_removed'
    | 'signature_changed'
    | 'field_removed'
    | 'field_type_changed'
    | 'required_input_added'
    | 'required_output_dropped'
    | 'enum_narrowed';
  readonly message: string;
}

export interface ContractCompatibilityReport {
  readonly compatible: boolean;
  readonly majorBumped: boolean;
  readonly breakingChanges: readonly BreakingChangeViolation[];
  readonly additiveChanges: readonly string[];
  readonly requiresTransitionAdapter: boolean;
}

function compareFieldMaps(
  surface: ContractSurfaceName,
  entryId: string,
  direction: 'request' | 'response',
  baseMap: Readonly<Record<string, ContractFieldSpec>> | undefined,
  nextMap: Readonly<Record<string, ContractFieldSpec>> | undefined,
  breaking: BreakingChangeViolation[],
  additive: string[],
): void {
  const prev = baseMap ?? {};
  const next = nextMap ?? {};

  for (const [field, prevSpec] of Object.entries(prev)) {
    const nextSpec = next[field];
    if (!nextSpec) {
      breaking.push({
        surface,
        entryId,
        kind: 'field_removed',
        message: `${surface}/${entryId} ${direction} field "${field}" was removed without a major version bump`,
      });
      continue;
    }
    if (nextSpec.type !== prevSpec.type) {
      breaking.push({
        surface,
        entryId,
        kind: 'field_type_changed',
        message: `${surface}/${entryId} ${direction} field "${field}" changed type from "${prevSpec.type}" to "${nextSpec.type}"`,
      });
    }
    if (direction === 'request' && !prevSpec.required && nextSpec.required) {
      breaking.push({
        surface,
        entryId,
        kind: 'required_input_added',
        message: `${surface}/${entryId} request field "${field}" became required`,
      });
    }
    if (direction === 'response' && prevSpec.required && !nextSpec.required) {
      breaking.push({
        surface,
        entryId,
        kind: 'required_output_dropped',
        message: `${surface}/${entryId} response field "${field}" is no longer required`,
      });
    }
    if (prevSpec.enumValues) {
      const nextSet = new Set(nextSpec.enumValues ?? []);
      for (const val of prevSpec.enumValues) {
        if (!nextSet.has(val)) {
          breaking.push({
            surface,
            entryId,
            kind: 'enum_narrowed',
            message: `${surface}/${entryId} ${direction} field "${field}" removed enum value "${val}"`,
          });
        }
      }
      for (const val of nextSpec.enumValues ?? []) {
        if (!prevSpec.enumValues.includes(val)) {
          additive.push(`${surface}/${entryId}.${field}+enum:${val}`);
        }
      }
    }
  }

  for (const [field, nextSpec] of Object.entries(next)) {
    if (field in prev) continue;
    if (direction === 'request' && nextSpec.required) {
      breaking.push({
        surface,
        entryId,
        kind: 'required_input_added',
        message: `${surface}/${entryId} added new required request field "${field}" without a major version bump`,
      });
    } else {
      additive.push(`${surface}/${entryId}.${direction}+${field}`);
    }
  }
}

/**
 * Compares a candidate contract snapshot against a committed baseline snapshot.
 * Rejects any breaking change unless `candidate.majorVersion > baseline.majorVersion`.
 */
export function checkContractCompatibility(
  baseline: ContractSnapshot,
  candidate: ContractSnapshot,
): ContractCompatibilityReport {
  const breakingChanges: BreakingChangeViolation[] = [];
  const additiveChanges: string[] = [];

  for (const surface of CONTRACT_SURFACES) {
    const baseEntries = new Map((baseline.surfaces[surface] ?? []).map((e) => [e.id, e]));
    const nextEntries = new Map((candidate.surfaces[surface] ?? []).map((e) => [e.id, e]));

    for (const [id, prev] of baseEntries) {
      const next = nextEntries.get(id);
      if (!next) {
        breakingChanges.push({
          surface,
          entryId: id,
          kind: 'entry_removed',
          message: `${surface}/${id} was removed without a major version bump`,
        });
        continue;
      }
      if (prev.signature !== undefined && next.signature !== prev.signature) {
        breakingChanges.push({
          surface,
          entryId: id,
          kind: 'signature_changed',
          message: `${surface}/${id} signature changed from "${prev.signature}" to "${next.signature ?? 'none'}"`,
        });
      }
      compareFieldMaps(
        surface,
        id,
        'request',
        prev.requestFields,
        next.requestFields,
        breakingChanges,
        additiveChanges,
      );
      compareFieldMaps(
        surface,
        id,
        'response',
        prev.responseFields,
        next.responseFields,
        breakingChanges,
        additiveChanges,
      );
    }

    for (const id of nextEntries.keys()) {
      if (!baseEntries.has(id)) {
        additiveChanges.push(`${surface}+${id}`);
      }
    }
  }

  const majorBumped = candidate.majorVersion > baseline.majorVersion;
  const compatible = breakingChanges.length === 0 || majorBumped;

  return {
    compatible,
    majorBumped,
    breakingChanges,
    additiveChanges,
    requiresTransitionAdapter: majorBumped && breakingChanges.length > 0,
  };
}
