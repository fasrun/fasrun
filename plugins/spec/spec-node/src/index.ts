// Replaceable SpecDrafter agent contract and cross-plugin spec extension points (SF-5 T014, D-14, R-spec-005).
import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  ArchivedDesignIndexRecord,
  ChangeProposalRecord,
  CreateDriftFixWorkInput,
  DriftSourceKind,
  DriftStatus,
  IndexArchivedDesignInput,
  RunDriftScanInput,
  SpecCatalogResponse,
  SpecDrafterInput,
  SpecDriftFinding,
  SpecLayerKind,
  SpecLayerRecord,
  TestTraceEntry,
} from '@fasrun/plugin-spec-common';

/**
 * Replaceable clarification-grading & spec-drafting agent contract (R-spec-005).
 * M1 injects a controllable stub (`createSpecDrafterStub`) for end-to-end verification;
 * M2 plugs in real execution nodes / LLM executors behind this exact same interface.
 */
export interface SpecDrafter {
  draft(input: SpecDrafterInput): Promise<Readonly<Record<string, unknown>>>;
}

export interface SpecDrafterExtensionPoint {
  setDrafter(drafter: SpecDrafter): void;
  getDrafter(): SpecDrafter | undefined;
}

export const specDrafterExtensionPoint = createExtensionPoint<SpecDrafterExtensionPoint>({
  id: 'spec.drafter',
});

export interface SpecQueryService {
  getSpecLayer(orgId: string, specLayerId: string): Promise<SpecLayerRecord | undefined>;
  listSpecLayersByWork(orgId: string, workId: string, layer?: SpecLayerKind): Promise<readonly SpecLayerRecord[]>;
  listChangeProposalsByWork(orgId: string, workId: string): Promise<readonly ChangeProposalRecord[]>;
}

export const specQueryServiceRef = createServiceRef<SpecQueryService>({
  id: 'spec.queryService',
});

export const SPEC_DRIFT_CHECK_STEP_KEY = 'spec.drift_check';
export const SPEC_DRIFT_CHECK_STEP_VERSION = '1.0.0';

/** Cross-plugin B8 current-spec catalog and three-source drift detection service (SF-8 T006, D-6, R-spec-009). */
export interface SpecDriftDetectionService {
  getSpecCatalog(input: {
    readonly orgId: string;
    readonly repo: string;
    readonly specFiles: Readonly<Record<string, string>>;
    readonly testFileSources?: Readonly<Record<string, string>>;
    readonly testTraces?: readonly TestTraceEntry[];
  }): Promise<SpecCatalogResponse>;
  scanDrifts(input: {
    readonly orgId: string;
    readonly payload: RunDriftScanInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{
    readonly findings: readonly SpecDriftFinding[];
    readonly bySource: Readonly<Record<DriftSourceKind, number>>;
  }>;
  listDrifts(
    orgId: string,
    filter?: {
      readonly repo?: string;
      readonly capability?: string;
      readonly sourceKind?: DriftSourceKind;
      readonly status?: DriftStatus;
    },
  ): Promise<readonly SpecDriftFinding[]>;
  getDrift(orgId: string, driftId: string): Promise<SpecDriftFinding | undefined>;
  changeDismissal(input: {
    orgId: string;
    driftId: string;
    actorId: string;
    requestId: string;
    teamId: string | null;
    dismissal?: { category: string; reason: string };
  }): Promise<SpecDriftFinding>;
  createFixWorkFromDrift(input: {
    readonly orgId: string;
    readonly driftId: string;
    readonly payload: CreateDriftFixWorkInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<{
    readonly finding: SpecDriftFinding;
    readonly workId: string;
  }>;
}

export const specDriftDetectionServiceRef = createServiceRef<SpecDriftDetectionService>({
  id: 'spec.driftDetectionService',
  scope: 'root',
});

/** Cross-plugin service indexing archived `design.md` decisions by capability domain for planning context reference (SF-9 T006, D-6, R-spec-010, TC-KNW-003). */
export interface ArchivedDesignIndexService {
  indexArchivedDesign(input: {
    readonly orgId: string;
    readonly payload: IndexArchivedDesignInput;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ArchivedDesignIndexRecord>;
  queryByCapability(
    orgId: string,
    capability: string,
    options?: { readonly repo?: string | undefined; readonly limit?: number | undefined },
  ): Promise<readonly ArchivedDesignIndexRecord[]>;
  listArchivedDesigns(
    orgId: string,
    options?: { readonly repo?: string | undefined; readonly limit?: number | undefined },
  ): Promise<readonly ArchivedDesignIndexRecord[]>;
}

export const archivedDesignIndexServiceRef = createServiceRef<ArchivedDesignIndexService>({
  id: 'spec.archivedDesignIndexService',
  scope: 'root',
});
