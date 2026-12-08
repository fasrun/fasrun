// Spec layer, change proposal, current spec index, and replaceable SpecDrafter contracts (SF-5 T014, D-14, R-spec-005, R-spec-006).
import { z } from 'zod';

export const SpecLayerKindSchema = z.enum(['requirements', 'design', 'tasks']);
export type SpecLayerKind = z.infer<typeof SpecLayerKindSchema>;

export const SpecLayerStatusSchema = z.enum(['draft', 'in_review', 'changes_requested', 'approved']);
export type SpecLayerStatus = z.infer<typeof SpecLayerStatusSchema>;

export const ChangeProposalStatusSchema = z.enum(['draft', 'in_review', 'approved', 'archived', 'rejected']);
export type ChangeProposalStatus = z.infer<typeof ChangeProposalStatusSchema>;

export const SpecDrafterInputSchema = z
  .object({
    workId: z.string().min(1),
    layer: SpecLayerKindSchema,
    contextRefs: z.array(z.string().min(1)),
    clarifications: z.array(z.string()).optional(),
  })
  .strict();

export interface SpecDrafterInput {
  readonly workId: string;
  readonly layer: SpecLayerKind;
  readonly contextRefs: readonly string[];
  readonly clarifications?: readonly string[];
}

/**
 * Controlled output schema for the replaceable SpecDrafter agent step contract (R-spec-005).
 * Explicitly strips any undeclared fields (e.g. privilege/plan-tampering fields) so callers
 * can detect & audit stripped keys without letting them take effect (TC-SPEC-015).
 */
export const SpecDrafterOutputSchema = z
  .object({
    status: z.enum(['drafted', 'needs_clarification', 'request_replan']),
    question: z.string().min(1).optional(),
    reason: z.string().min(1).optional(),
    files: z.record(z.string().min(1), z.string()).optional(),
  })
  .strip();

export type SpecDrafterOutput = z.infer<typeof SpecDrafterOutputSchema>;

export interface SpecLayerRecord {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly layer: SpecLayerKind;
  readonly layerVersion: number;
  readonly contentDataRef: string;
  readonly prNumber: number | null;
  readonly prUrl: string | null;
  readonly status: SpecLayerStatus;
  readonly requiredApprovers: readonly string[];
  readonly approvedBy: readonly string[];
  readonly approvedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface ChangeProposalRecord {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly changeDir: string;
  readonly deltaDataRef: string;
  readonly status: ChangeProposalStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface CurrentSpecIndexRecord {
  readonly id: string;
  readonly orgId: string;
  readonly repo: string;
  readonly capability: string;
  readonly specPath: string;
  readonly specVersion: string;
  readonly contentHash: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}
