// Replaceable SpecDrafter agent contract and cross-plugin spec extension points (SF-5 T014, D-14, R-spec-005).
import { createExtensionPoint, createServiceRef } from '@fasrun/backend-plugin-api';
import type {
  ChangeProposalRecord,
  SpecDrafterInput,
  SpecLayerKind,
  SpecLayerRecord,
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
