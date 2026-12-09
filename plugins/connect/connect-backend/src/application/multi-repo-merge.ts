// Multi-repo dependency-ordered PR merge coordinator (SF-6 T008, D-8, R-connect-006).
// Validates all PRs before merging any repository, executes strictly in topological DAG order,
// hands rebase conflicts back to the repair loop when no repo has merged yet, and transitions to `needs_human`
// WITHOUT rolling back already-merged repos when a mid-sequence merge fails.
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type {
  MultiRepoMergeFailureSummary,
  MultiRepoMergePlan,
  MultiRepoMergeResult,
  MultiRepoPullRequestSpec,
  RepoMergeMode,
  SingleRepoMergeOutcome,
} from '@fasrun/plugin-connect-common';
import type { ConnectWritebackService, MultiRepoMergeCoordinator } from '@fasrun/plugin-connect-node';

/**
 * Deterministic topological sort (Kahn's algorithm) ordering dependency repositories BEFORE dependent repositories.
 * Throws `connect.cyclic_repo_dependency` on cycles and `connect.unknown_repo_dependency` on missing dependency targets.
 */
export function topologicalSortPullRequests(
  pullRequests: readonly MultiRepoPullRequestSpec[],
): readonly MultiRepoPullRequestSpec[] {
  const byRepo = new Map<string, MultiRepoPullRequestSpec>();
  for (const pr of pullRequests) {
    if (byRepo.has(pr.repo)) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Duplicate repository "${pr.repo}" in multi-repo merge plan`,
        {
          problemCode: 'connect.duplicate_repo_in_merge_plan',
          repo: pr.repo,
        },
      );
    }
    byRepo.set(pr.repo, pr);
  }

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const pr of pullRequests) {
    inDegree.set(pr.repo, 0);
    dependents.set(pr.repo, []);
  }

  for (const pr of pullRequests) {
    for (const depRepo of pr.dependsOnRepos) {
      if (!byRepo.has(depRepo)) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Repository "${pr.repo}" depends on "${depRepo}" which is not present in the merge plan`,
          { problemCode: 'connect.unknown_repo_dependency', repo: pr.repo, dependsOn: depRepo },
        );
      }
      if (depRepo === pr.repo) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Repository "${pr.repo}" cannot depend on itself`, {
          problemCode: 'connect.cyclic_repo_dependency',
          repo: pr.repo,
        });
      }
      dependents.get(depRepo)!.push(pr.repo);
      inDegree.set(pr.repo, (inDegree.get(pr.repo) ?? 0) + 1);
    }
  }

  // Deterministic tie-breaking: preserve input order among currently ready nodes.
  const indexOrder = new Map<string, number>(pullRequests.map((pr, i) => [pr.repo, i]));
  const ready: string[] = [...inDegree.entries()]
    .filter(([, deg]) => deg === 0)
    .map(([repo]) => repo)
    .sort((a, b) => (indexOrder.get(a) ?? 0) - (indexOrder.get(b) ?? 0));

  const ordered: MultiRepoPullRequestSpec[] = [];
  while (ready.length > 0) {
    const current = ready.shift()!;
    ordered.push(byRepo.get(current)!);
    const nextDeps = dependents.get(current) ?? [];
    for (const dependent of nextDeps) {
      const nextDeg = (inDegree.get(dependent) ?? 0) - 1;
      inDegree.set(dependent, nextDeg);
      if (nextDeg === 0) {
        ready.push(dependent);
        ready.sort((a, b) => (indexOrder.get(a) ?? 0) - (indexOrder.get(b) ?? 0));
      }
    }
  }

  if (ordered.length !== pullRequests.length) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      'Multi-repo merge plan contains a cyclic repository dependency',
      { problemCode: 'connect.cyclic_repo_dependency' },
    );
  }

  return ordered;
}

export interface MultiRepoMergeCoordinatorDeps {
  readonly writeback: ConnectWritebackService;
  readonly audit?: AuditService;
  /** Optional distributed per-repo lock (e.g. ConnectWritebackRepository.withRepoSerialMergeLock). */
  readonly withRepoLock?: <T>(orgId: string, repo: string, fn: () => Promise<T>) => Promise<T>;
}

export function createMultiRepoMergeCoordinator(deps: MultiRepoMergeCoordinatorDeps): MultiRepoMergeCoordinator {
  return {
    async executeMultiRepoMerge(plan: MultiRepoMergePlan): Promise<MultiRepoMergeResult> {
      if (plan.pullRequests.length === 0) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Multi-repo merge plan must include at least one PR', {
          problemCode: 'connect.empty_merge_plan',
        });
      }

      // 1. Validate topological DAG order FIRST.
      const orderedPrs = topologicalSortPullRequests(plan.pullRequests);
      const orderedRepos = orderedPrs.map((p) => p.repo);

      // 2. Pre-flight check across the ENTIRE PR set before merging ANY repository (R-connect-006).
      const unmet = orderedPrs
        .map((pr) => {
          const missing: string[] = [];
          if (!pr.independentReviewApproved) missing.push('independent_review');
          if (!pr.mergeApproved) missing.push('merge_approval');
          if (!pr.ciPassed) missing.push('ci');
          return missing.length > 0 ? { repo: pr.repo, pullNumber: pr.pullNumber, missing } : undefined;
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);

      if (unmet.length > 0) {
        throw new FasrunError(
          ErrorCodes.PRECONDITION_FAILED,
          `Cannot start multi-repo merge: unmet approval/CI preconditions on ${unmet.map((u) => `${u.repo}#${String(u.pullNumber)}(${u.missing.join(',')})`).join(', ')}`,
          { problemCode: 'connect.merge_preconditions_unmet', unmet },
        );
      }

      const auditCtx = { orgId: plan.orgId, actorId: plan.actorId, requestId: plan.requestId };
      const mergedPrs: Array<{
        readonly repo: string;
        readonly pullNumber: number;
        readonly mode: RepoMergeMode;
        readonly mergeCommitSha?: string;
        readonly queuePosition?: number;
      }> = [];
      const outcomes: SingleRepoMergeOutcome[] = [];

      let failedPr: MultiRepoMergeFailureSummary | undefined;

      for (let i = 0; i < orderedPrs.length; i += 1) {
        const pr = orderedPrs[i]!;
        const mode: RepoMergeMode = pr.mergeQueueEnabled ? 'merge_queue' : 'serial_rebase_merge';
        const idempotencyKey = `merge:${plan.workId}:${pr.repo}#${String(pr.pullNumber)}:${mode}`;

        const runSingleRepo = async () =>
          deps.writeback.executeWriteback({
            orgId: plan.orgId,
            integrationId: pr.integrationId,
            idempotencyKey,
            actorId: plan.actorId,
            payload: pr.mergeQueueEnabled
              ? {
                  actionKind: 'pull_request_enqueue_merge_queue',
                  repo: pr.repo,
                  pullNumber: pr.pullNumber,
                }
              : {
                  actionKind: 'pull_request_serial_rebase_merge',
                  repo: pr.repo,
                  pullNumber: pr.pullNumber,
                },
          });

        try {
          const res =
            !pr.mergeQueueEnabled && deps.withRepoLock
              ? await deps.withRepoLock(plan.orgId, pr.repo, runSingleRepo)
              : await runSingleRepo();

          const summary = res.responseSummary;
          const statusStr = typeof summary['status'] === 'string' ? summary['status'] : undefined;

          if (statusStr === 'enqueued' || statusStr === 'merged') {
            const mergeCommitSha =
              typeof summary['mergeCommitSha'] === 'string' ? summary['mergeCommitSha'] : undefined;
            const queuePosition = typeof summary['queuePosition'] === 'number' ? summary['queuePosition'] : undefined;

            mergedPrs.push({
              repo: pr.repo,
              pullNumber: pr.pullNumber,
              mode,
              ...(mergeCommitSha ? { mergeCommitSha } : {}),
              ...(queuePosition !== undefined ? { queuePosition } : {}),
            });
            outcomes.push({
              repo: pr.repo,
              pullNumber: pr.pullNumber,
              status: statusStr,
              mode,
              ...(mergeCommitSha ? { mergeCommitSha } : {}),
              ...(queuePosition !== undefined ? { queuePosition } : {}),
              ...(res.receiptId ? { receiptId: res.receiptId } : {}),
            });

            if (deps.audit) {
              await deps.audit.record(auditCtx, 'connect.merge.repo_completed', {
                workId: plan.workId,
                repo: pr.repo,
                pullNumber: pr.pullNumber,
                mode,
                status: statusStr,
                ...(mergeCommitSha ? { mergeCommitSha } : {}),
                ...(queuePosition !== undefined ? { queuePosition } : {}),
              });
            }
            continue;
          }

          if (statusStr === 'rebase_conflict') {
            const conflictFiles = Array.isArray(summary['conflictFiles'])
              ? summary['conflictFiles'].filter((f): f is string => typeof f === 'string')
              : [];
            const reason = `Rebase conflict on ${pr.repo}#${String(pr.pullNumber)} (${conflictFiles.join(', ') || 'conflicting changes'})`;
            outcomes.push({
              repo: pr.repo,
              pullNumber: pr.pullNumber,
              status: 'rebase_conflict',
              mode,
              conflictFiles,
              reason,
            });
            failedPr = {
              repo: pr.repo,
              pullNumber: pr.pullNumber,
              status: 'rebase_conflict',
              reason,
              conflictFiles,
            };
          } else {
            const reason =
              typeof summary['reason'] === 'string'
                ? summary['reason']
                : `Merge failed on ${pr.repo}#${String(pr.pullNumber)} (status=${String(statusStr ?? 'unknown')})`;
            outcomes.push({
              repo: pr.repo,
              pullNumber: pr.pullNumber,
              status: 'failed',
              mode,
              reason,
            });
            failedPr = {
              repo: pr.repo,
              pullNumber: pr.pullNumber,
              status: 'failed',
              reason,
            };
          }
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          outcomes.push({
            repo: pr.repo,
            pullNumber: pr.pullNumber,
            status: 'failed',
            mode,
            reason,
          });
          failedPr = {
            repo: pr.repo,
            pullNumber: pr.pullNumber,
            status: 'failed',
            reason,
          };
        }

        // Stop remaining repos immediately; NEVER roll back already-merged repos (R-connect-006.S2).
        const remainingPrs = orderedPrs.slice(i + 1).map((pending) => {
          outcomes.push({
            repo: pending.repo,
            pullNumber: pending.pullNumber,
            status: 'skipped',
            reason: `Skipped after failure on ${pr.repo}#${String(pr.pullNumber)}`,
          });
          return { repo: pending.repo, pullNumber: pending.pullNumber };
        });

        // If a rebase conflict occurred before any repo merged, hand back to the repair loop (R-connect-006.S1).
        if (failedPr.status === 'rebase_conflict' && mergedPrs.length === 0) {
          if (deps.audit) {
            await deps.audit.record(auditCtx, 'connect.merge.rebase_conflict', {
              workId: plan.workId,
              repo: failedPr.repo,
              pullNumber: failedPr.pullNumber,
              conflictFiles: failedPr.conflictFiles ?? [],
            });
          }
          return {
            status: 'repair_required',
            orderedRepos,
            mergedPrs,
            failedPr,
            pendingPrs: remainingPrs,
            rolledBack: false,
            outcomes,
          };
        }

        const needsHumanSummary = [
          `Multi-repo merge halted at ${failedPr.repo}#${String(failedPr.pullNumber)}: ${failedPr.reason}.`,
          `Already merged (NOT rolled back): ${mergedPrs.map((m) => `${m.repo}#${String(m.pullNumber)}`).join(', ') || 'none'}.`,
          `Unmerged/pending: ${remainingPrs.map((p) => `${p.repo}#${String(p.pullNumber)}`).join(', ') || 'none'}.`,
        ].join(' ');

        if (deps.audit) {
          await deps.audit.record(auditCtx, 'connect.merge.partial_failure_needs_human', {
            workId: plan.workId,
            mergedPrs: mergedPrs.map((m) => ({ repo: m.repo, pullNumber: m.pullNumber, mode: m.mode })),
            failedPr,
            pendingPrs: remainingPrs,
            rolledBack: false,
          });
        }

        return {
          status: 'needs_human',
          orderedRepos,
          mergedPrs,
          failedPr,
          pendingPrs: remainingPrs,
          rolledBack: false,
          outcomes,
          needsHumanSummary,
        };
      }

      if (deps.audit) {
        await deps.audit.record(auditCtx, 'connect.merge.all_completed', {
          workId: plan.workId,
          orderedRepos,
          mergedPrs: mergedPrs.map((m) => ({ repo: m.repo, pullNumber: m.pullNumber, mode: m.mode })),
        });
      }

      return {
        status: 'completed',
        orderedRepos,
        mergedPrs,
        pendingPrs: [],
        rolledBack: false,
        outcomes,
      };
    },
  };
}
