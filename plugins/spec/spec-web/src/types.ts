// View models for B8 Current Specifications, Traceability & 3-Source Drift Findings (SF-8 T010, D-9, R-spec-009, TC-UI-005).
import type { DriftSourceKind, DriftStatus } from '@fasrun/plugin-spec-common';

export interface SpecScenarioItem {
  readonly body?: string;
  readonly id: string;
  readonly title: string;
  readonly given: string;
  readonly when: string;
  readonly then: string;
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
  readonly affectedPath: string;
  readonly requirementId?: string;
  readonly status: DriftStatus;
  readonly fixWorkId?: string | null;
  readonly detectedAt: string;
}

export interface SpecWebStateSnapshot {
  readonly orgId: string;
  readonly orgName: string;
  readonly requirements: readonly SpecRequirementItem[];
  readonly drifts: readonly SpecDriftFindingView[];
}

export interface SpecWebActions {
  readonly createDriftFixWork: (drift: SpecDriftFindingView) => void;
  readonly dismissDrift?: (driftId: string) => void;
}
