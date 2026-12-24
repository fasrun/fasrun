// View models for B8 Current Specifications, Traceability & 3-Source Drift Findings (SF-8 T010, D-9, R-spec-009, TC-UI-005).
import type {
  SpecChange,
  SpecLifecycle,
  DriftSourceKind,
  DriftStatus,
  SpecRepoSummary,
  SpecSearchHit,
  SpecCatalogResponse,
  SpecDriftFinding,
  ScenarioTraceStatus,
} from '@fasrun/plugin-spec-common';

export interface SpecScenarioItem {
  readonly body?: string;
  readonly id: string;
  readonly title: string;
  readonly given: string;
  readonly when: string;
  readonly then: string;
  readonly traceStatus?: ScenarioTraceStatus | 'unchecked';
  readonly testFiles?: readonly string[];
  readonly tracedTestIds: readonly string[];
}

export interface SpecRequirementItem {
  readonly id: string;
  readonly capability: string;
  readonly capabilityLabel: string;
  readonly title: string;
  readonly repo: string;
  readonly specPath: string;
  readonly body?: string;
  readonly status: 'verified' | 'drift_detected' | 'synced';
  readonly updatedAt: string;
  readonly scenarios: readonly SpecScenarioItem[];
}

export interface SpecDriftFindingView {
  readonly id: string;
  readonly orgId: string;
  readonly repo: string;
  readonly capability: string;
  readonly sourceKind: DriftSourceKind;
  readonly severity: 'high' | 'medium' | 'low';
  readonly title: string;
  readonly summary: string;
  readonly evidence?: Readonly<Record<string, unknown>>;
  readonly affectedPath: string;
  readonly scenarioId?: string | null;
  readonly requirementId?: string | undefined;
  readonly status: DriftStatus;
  readonly driftCode?: string;
  readonly fixWorkKey?: string | null;
  readonly fixWorkId?: string | null;
  readonly detectedAt: string;
}

export interface SpecWebStateSnapshot {
  readonly orgId: string;
  readonly orgName: string;
  readonly repo?: string;
  readonly branch?: string | undefined;
  readonly mainline?: SpecCatalogResponse['mainline'];
  readonly lifecycle?: SpecLifecycle | undefined;
  readonly traceVerified?: boolean;
  readonly requirements: readonly SpecRequirementItem[];
  readonly drifts: readonly SpecDriftFindingView[];
}

export interface SpecWebActions {
  readonly submit?: ((input: SpecChange) => Promise<void>) | undefined;
  readonly scan?: () => void;
  readonly busy?: boolean;
  readonly createDriftFixWork: (drift: SpecDriftFindingView) => void | Promise<void>;
  readonly dismissDrift?: (driftId: string) => void;
}

export interface CatalogSource {
  submit?(input: SpecChange): Promise<{ workId: string; workKey?: string }>;
  summary(signal: AbortSignal): Promise<{ items: SpecRepoSummary[]; totalRepos: number }>;
  load(repo: string, signal: AbortSignal): Promise<{ catalog: SpecCatalogResponse; drifts: SpecDriftFinding[] }>;
  search(
    q: string,
    offset: number,
    signal: AbortSignal,
    limit?: number,
  ): Promise<{ items: SpecSearchHit[]; total: number }>;
  scan(repo: string): Promise<unknown>;
  createDriftFixWork(id: string): Promise<unknown>;
}
export interface RepositorySpecsProps {
  orgId: string;
  orgName: string;
  teamNames: ReadonlyMap<string, string>;
  summaries: readonly SpecRepoSummary[];
  source: CatalogSource;
  canCreateFixWork: boolean;
}
