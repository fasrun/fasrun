// Legacy repository onboarding, archive retrospective summaries, knowledge change proposals, and weekly retrospective contracts (SF-9 T006, D-6, R-knowledge-003, TC-KNW-002).
import { z } from 'zod';

export const CHANGE_PROPOSAL_TARGET_KINDS = ['process_template', 'fasfile'] as const;
export type KnowledgeChangeProposalTargetKind = (typeof CHANGE_PROPOSAL_TARGET_KINDS)[number];

export const CHANGE_PROPOSAL_STATUSES = ['proposed', 'approved', 'rejected'] as const;
export type KnowledgeChangeProposalStatus = (typeof CHANGE_PROPOSAL_STATUSES)[number];

export const MISSING_TEST_LABEL = '缺少用例' as const;
export const LEGACY_ONBOARDING_GATE_TIMEOUT_HOURS = 72 as const;

export interface LegacyOnboardingCapabilityDraft {
  readonly capability: string;
  readonly specPath: string;
  readonly prTitle: string;
  readonly prBranch: string;
  readonly markdown: string;
  readonly linkedTests: readonly string[];
  readonly scenariosMissingTests: readonly string[];
  readonly requiresApprovalRole: 'design_reviewer';
}

export interface LegacyRepoOnboardingResult {
  readonly repo: string;
  readonly processTemplateKey: 'legacy-repo-onboarding';
  readonly gateTimeoutHours: typeof LEGACY_ONBOARDING_GATE_TIMEOUT_HOURS;
  readonly fasfileDraftPr: {
    readonly prTitle: string;
    readonly prBranch: string;
    readonly fasfileYaml: string;
    readonly fasrunYaml: string;
    readonly detectedBuildCommands: readonly string[];
    readonly detectedTestCommands: readonly string[];
    readonly requiresApprovalRole: 'team_lead';
  };
  readonly capabilitySpecPrs: readonly LegacyOnboardingCapabilityDraft[];
  readonly acceptsWorkBeforeCompletion: true;
}

export const RunLegacyOnboardingInputSchema = z.object({
  repo: z.string().trim().min(1).max(256),
  commitSha: z.string().trim().min(4).max(64).optional().default('HEAD'),
  files: z.record(z.string(), z.string()),
  excludedPatterns: z.array(z.string().trim().min(1).max(256)).optional().default([]),
});

export type RunLegacyOnboardingInput = z.infer<typeof RunLegacyOnboardingInputSchema>;

export interface RetrospectiveRecord {
  readonly id: string;
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly workTitle: string;
  readonly repairReasons: readonly string[];
  readonly clarificationQuestions: readonly string[];
  readonly rejectionReasons: readonly string[];
  readonly stageDurationsMs: Readonly<Record<string, number>>;
  readonly feedbackSummary: Readonly<Record<string, unknown>>;
  readonly summaryMarkdown: string;
  readonly evalCandidate: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export interface KnowledgeChangeProposalRecord {
  readonly proposalCode?: string;
  readonly id: string;
  readonly orgId: string;
  readonly retrospectiveId: string | null;
  readonly workId: string | null;
  readonly targetKind: KnowledgeChangeProposalTargetKind;
  readonly targetRef: string;
  readonly title: string;
  readonly rationale: string;
  readonly proposedPayload: Readonly<Record<string, unknown>>;
  readonly status: KnowledgeChangeProposalStatus;
  /** Invariant: agent-proposed knowledge changes are untrusted and NEVER auto-applied. */
  readonly trust: 'untrusted';
  readonly reviewedBy: string | null;
  readonly reviewedAt: string | null;
  readonly reviewNote: string | null;
  readonly appliedResult: Readonly<Record<string, unknown>> | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly version: number;
}

export const CreateRetrospectiveInputSchema = z.object({
  workId: z.string().trim().min(1).max(128),
  repo: z.string().trim().min(1).max(256),
  workTitle: z.string().trim().min(1).max(500),
  repairReasons: z.array(z.string().trim().min(1).max(500)).default([]),
  clarificationQuestions: z.array(z.string().trim().min(1).max(500)).default([]),
  rejectionReasons: z.array(z.string().trim().min(1).max(500)).default([]),
  stageDurationsMs: z.record(z.string(), z.number().nonnegative()).default({}),
  feedbackSummary: z.record(z.string(), z.unknown()).default({}),
  evalCandidate: z.boolean().optional().default(false),
  proposals: z
    .array(
      z.object({
        targetKind: z.enum(CHANGE_PROPOSAL_TARGET_KINDS),
        targetRef: z.string().trim().min(1).max(256),
        title: z.string().trim().min(1).max(200),
        rationale: z.string().trim().min(1).max(2000),
        proposedPayload: z.record(z.string(), z.unknown()),
      }),
    )
    .optional()
    .default([]),
});

export type CreateRetrospectiveInput = z.infer<typeof CreateRetrospectiveInputSchema>;

export const ReviewChangeProposalInputSchema = z.object({
  reviewNote: z.string().trim().max(1000).optional(),
});

export type ReviewChangeProposalInput = z.infer<typeof ReviewChangeProposalInputSchema>;

export const MarkEvalCandidateInputSchema = z.object({
  evalCandidate: z.boolean(),
});

export type MarkEvalCandidateInput = z.infer<typeof MarkEvalCandidateInputSchema>;

export const RunWeeklyRetrospectiveInputSchema = z.object({
  periodStart: z.string().trim().min(4).max(64).optional(),
  periodEnd: z.string().trim().min(4).max(64).optional(),
});

export type RunWeeklyRetrospectiveInput = z.infer<typeof RunWeeklyRetrospectiveInputSchema>;

export interface WeeklyRetrospectiveReport {
  readonly orgId: string;
  readonly processTemplateKey: 'weekly-retrospective';
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly totalRetrospectives: number;
  readonly evalCandidateCount: number;
  readonly pendingProposalCount: number;
  readonly topRepairReasons: readonly { readonly reason: string; readonly count: number }[];
  readonly adoptionRecommendations: readonly string[];
  readonly reportMarkdown: string;
  /** Invariant: weekly retrospective NEVER writes code or opens code PRs. */
  readonly opensCodePr: false;
  readonly codePrsCreated: 0;
  readonly generatedAt: string;
}
