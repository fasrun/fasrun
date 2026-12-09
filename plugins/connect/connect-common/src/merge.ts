// Multi-repo dependency-ordered merge coordination contracts (SF-6 T008, D-8, R-connect-006).

export type RepoMergeMode = 'merge_queue' | 'serial_rebase_merge';

export interface MultiRepoPullRequestSpec {
  readonly repo: string;
  readonly pullNumber: number;
  readonly integrationId: string;
  readonly dependsOnRepos: readonly string[];
  readonly independentReviewApproved: boolean;
  readonly mergeApproved: boolean;
  readonly ciPassed: boolean;
  readonly mergeQueueEnabled?: boolean;
}

export interface MultiRepoMergePlan {
  readonly orgId: string;
  readonly workId: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly pullRequests: readonly MultiRepoPullRequestSpec[];
}

export type SingleRepoMergeStatus = 'enqueued' | 'merged' | 'rebase_conflict' | 'failed' | 'skipped';

export interface SingleRepoMergeOutcome {
  readonly repo: string;
  readonly pullNumber: number;
  readonly status: SingleRepoMergeStatus;
  readonly mode?: RepoMergeMode;
  readonly mergeCommitSha?: string;
  readonly queuePosition?: number;
  readonly conflictFiles?: readonly string[];
  readonly reason?: string;
  readonly receiptId?: string;
}

export interface MultiRepoMergeFailureSummary {
  readonly repo: string;
  readonly pullNumber: number;
  readonly status: 'rebase_conflict' | 'failed';
  readonly reason: string;
  readonly conflictFiles?: readonly string[];
}

export interface MultiRepoMergeResult {
  readonly status: 'completed' | 'repair_required' | 'needs_human';
  readonly orderedRepos: readonly string[];
  readonly mergedPrs: readonly {
    readonly repo: string;
    readonly pullNumber: number;
    readonly mode: RepoMergeMode;
    readonly mergeCommitSha?: string;
    readonly queuePosition?: number;
  }[];
  readonly failedPr?: MultiRepoMergeFailureSummary;
  readonly pendingPrs: readonly { readonly repo: string; readonly pullNumber: number }[];
  /** Multi-repo merge NEVER auto-rolls back already-merged repositories (R-connect-006.S2). */
  readonly rolledBack: false;
  readonly outcomes: readonly SingleRepoMergeOutcome[];
  readonly needsHumanSummary?: string;
}
