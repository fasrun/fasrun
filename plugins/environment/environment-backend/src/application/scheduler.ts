import type { ExecutionModelFields } from '@fasrun/plugin-environment-common';
// Transactional 3-tier concurrency execution scheduler service (SF-6 T003, D-3, R-environment-003).
import type { AuditService } from '@fasrun/backend-plugin-api';
import {
  DEFAULT_NODE_VERSION_POLICY,
  type CallMode,
  type ExecutionNodeRecord,
  type ExecutionRunRecord,
  type NodeVersionPolicy,
  type QueueReason,
} from '@fasrun/plugin-environment-common';
import type { SchedulerRepository } from '../infrastructure/scheduler-repository.js';
import {
  assertNoLocalCredentialFields,
  DEFAULT_CONCURRENCY_LIMITS,
  orderQueuedRequestsRoundRobin,
  selectNodeForExecution,
  type ConcurrencyLimits,
  type ExecutionDispatchRequest,
} from './scheduler-policy.js';

export interface DispatchExecutionInput extends ExecutionDispatchRequest {
  readonly teamApiBudgetHold?: boolean;
  readonly independentPlacement?: boolean;
  readonly workSeq?: number;
  readonly attemptNumber: number;
  readonly routing?: ExecutionModelFields | undefined;
  readonly routeCandidates?: Parameters<typeof selectNodeForExecution<ExecutionNodeRecord>>[0]['routeCandidates'];
  readonly branchName: string;
  readonly actorId: string;
  readonly requestId: string;
  readonly dispatchPayload?: Readonly<Record<string, unknown>>;
}

export type DispatchExecutionOutcome =
  | {
      readonly dispatched: true;
      readonly run: ExecutionRunRecord;
      readonly node: ExecutionNodeRecord;
      readonly callMode: CallMode;
    }
  | {
      readonly dispatched: false;
      readonly run: ExecutionRunRecord;
      readonly queueReason: QueueReason;
      readonly detail: string;
    };

export interface ExecutionSchedulerDeps {
  readonly resolveWorkSeq?: (orgId: string, workId: string) => Promise<number | undefined>;
  readonly repository: SchedulerRepository;
  // Resolved from the authorized work, never from an executor-supplied payload.
  readonly resolvePlacement?: (
    request: DispatchExecutionInput,
  ) => Promise<{ nodeId: string; callMode: CallMode } | undefined>;
  readonly audit?: AuditService;
  readonly limits?: ConcurrencyLimits;
  readonly resolveOrgPolicy?: (
    orgId: string,
  ) => Promise<{ orgMaxConcurrency: number; defaultTeamMaxConcurrency: number; nodeVersionPolicy: NodeVersionPolicy }>;
  readonly teamPolicy?: (
    orgId: string,
    teamId: string,
  ) => Promise<{ teamMaxConcurrency: number | null; preferredNodeLabels: readonly string[] } | undefined>;
  readonly versionPolicy?: NodeVersionPolicy;
  readonly heartbeatTimeoutMs?: number;
  readonly clock?: () => Date;
  readonly isNodeReady?: (nodeId: string) => boolean;
  readonly onRunReleased?: (run: ExecutionRunRecord) => Promise<void>;
  readonly onDispatch?: (event: {
    readonly template: ExecutionDispatchRequest['template'];
    readonly orgId: string;
    readonly nodeId: string;
    readonly run: ExecutionRunRecord;
    readonly callMode: CallMode;
  }) => void | Promise<void>;
}

export interface ExecutionSchedulerService {
  dispatchExecutionRun(input: DispatchExecutionInput): Promise<DispatchExecutionOutcome>;
  scheduleBatch(inputs: readonly DispatchExecutionInput[]): Promise<readonly DispatchExecutionOutcome[]>;
  markPersonalQuotaExhausted(input: {
    readonly orgId: string;
    readonly nodeId: string;
    readonly cooldownUntil: Date;
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ExecutionNodeRecord | undefined>;
  completeRunAndRelease(input: {
    readonly orgId: string;
    readonly runId: string;
    readonly finalStatus: 'completed' | 'failed' | 'cancelled' | 'taken_over';
    readonly actorId: string;
    readonly requestId: string;
  }): Promise<ExecutionRunRecord | undefined>;
}

export function createExecutionScheduler(deps: ExecutionSchedulerDeps): ExecutionSchedulerService {
  const clock = deps.clock ?? (() => new Date());
  const roundRobinCursorByOrg = new Map<string, string | undefined>();

  const dispatchExecutionRun = async (input: DispatchExecutionInput): Promise<DispatchExecutionOutcome> => {
    // Never permit personal subscription credentials or local credential paths in dispatch payloads (TC-SEC-006).
    if (input.dispatchPayload) {
      assertNoLocalCredentialFields(input.dispatchPayload, 'dispatchPayload');
    }

    const workSeq = input.workSeq ?? (await deps.resolveWorkSeq?.(input.orgId, input.workId));
    const placement = await deps.resolvePlacement?.(input);
    const [org, policy] = await Promise.all([
      deps.resolveOrgPolicy?.(input.orgId),
      input.teamId ? deps.teamPolicy?.(input.orgId, input.teamId) : undefined,
    ]);
    const limits = org
      ? { teamMaxConcurrency: org.defaultTeamMaxConcurrency, orgMaxConcurrency: org.orgMaxConcurrency }
      : (deps.limits ?? DEFAULT_CONCURRENCY_LIMITS);
    const versionPolicy = org?.nodeVersionPolicy ?? deps.versionPolicy ?? DEFAULT_NODE_VERSION_POLICY;
    const now = clock();
    const outcome = await deps.repository.withOrgDispatchLock(input.orgId, async (txRepo) => {
      const [nodes, concurrency] = await Promise.all([txRepo.listOrgNodes(), txRepo.getActiveConcurrency()]);
      const selection = selectNodeForExecution({
        request: input,
        teamApiBudgetHold: input.teamApiBudgetHold ?? false,
        routeCandidates: input.routeCandidates,
        ...(placement ? { placement } : {}),
        nodes: deps.isNodeReady ? nodes.filter((n) => deps.isNodeReady!(n.id)) : nodes,
        heartbeatTimeoutMs: deps.heartbeatTimeoutMs,
        concurrency,
        limits: {
          ...limits,
          teamMaxConcurrency: Math.min(
            policy?.teamMaxConcurrency ?? limits.teamMaxConcurrency,
            limits.orgMaxConcurrency,
          ),
        },
        preferredNodeLabels: policy?.preferredNodeLabels ?? [],
        versionPolicy,
        now,
      });

      if (selection.dispatched) {
        const run = await txRepo.claimNodeAndUpsertRun({
          ...(input.runId ? { runId: input.runId } : {}),
          orgId: input.orgId,
          workId: input.workId,
          stepRunId: input.stepRunId,
          teamId: input.teamId,
          workSeq,
          attemptNumber: input.attemptNumber,
          executorKey: input.executorKey,
          callMode: selection.callMode,
          nodeId: selection.node.id,
          branchName: input.branchName,
          routing: selection.routing ?? input.routing,
          createdBy: input.actorId,
          now,
        });
        return {
          dispatched: true as const,
          run,
          node: { ...selection.node, activeRuns: selection.node.activeRuns + 1 },
          callMode: selection.callMode,
        };
      }

      const run = await txRepo.upsertQueuedRun({
        ...(input.runId ? { runId: input.runId } : {}),
        orgId: input.orgId,
        workId: input.workId,
        stepRunId: input.stepRunId,
        teamId: input.teamId,
        workSeq,
        attemptNumber: input.attemptNumber,
        executorKey: input.executorKey,
        callMode: placement?.callMode ?? input.requestedCallMode ?? 'team_api',
        branchName: input.branchName,
        routing: input.routing,
        queueReason: selection.queueReason,
        createdBy: input.actorId,
        now,
      });
      return {
        dispatched: false as const,
        run,
        queueReason: selection.queueReason,
        detail: selection.detail,
      };
    });

    if (outcome.dispatched) {
      if (deps.onDispatch) {
        await deps.onDispatch({
          template: input.template,
          orgId: input.orgId,
          nodeId: outcome.node.id,
          run: outcome.run,
          callMode: outcome.callMode,
        });
      }
      if (deps.audit) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'environment.run.dispatched',
          {
            runId: outcome.run.id,
            workId: input.workId,
            nodeId: outcome.node.id,
            executorKey: input.executorKey,
            callMode: outcome.callMode,
          },
        );
      }
    } else if (deps.audit) {
      await deps.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'environment.run.queued',
        {
          runId: outcome.run.id,
          workId: input.workId,
          queueReason: outcome.queueReason,
          detail: outcome.detail,
        },
      );
    }

    return outcome;
  };

  return {
    dispatchExecutionRun,

    async scheduleBatch(inputs) {
      if (inputs.length === 0) return [];
      const orgId = inputs[0]!.orgId;
      const prevCursor = roundRobinCursorByOrg.get(orgId);
      const { ordered } = orderQueuedRequestsRoundRobin(inputs, prevCursor);
      const results: DispatchExecutionOutcome[] = [];
      let lastDispatchedTeam = prevCursor;

      for (const req of ordered) {
        const res = await dispatchExecutionRun(req);
        results.push(res);
        if (res.dispatched) {
          lastDispatchedTeam = req.teamId ?? '__org__';
        }
      }

      if (lastDispatchedTeam !== undefined) {
        roundRobinCursorByOrg.set(orgId, lastDispatchedTeam);
      }
      return results;
    },

    async markPersonalQuotaExhausted(input) {
      const updated = await deps.repository.setNodePersonalQuotaCooldown(
        input.orgId,
        input.nodeId,
        input.cooldownUntil,
        clock(),
      );
      if (updated && deps.audit) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'environment.node.personal_quota_cooldown',
          {
            nodeId: input.nodeId,
            cooldownUntil: input.cooldownUntil.toISOString(),
          },
        );
      }
      return updated;
    },

    async completeRunAndRelease(input) {
      const updated = await deps.repository.releaseRunSlot(input.orgId, input.runId, input.finalStatus, clock());
      if (updated && deps.audit) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'environment.run.finished',
          {
            runId: input.runId,
            finalStatus: input.finalStatus,
          },
        );
      }
      if (updated) await deps.onRunReleased?.(updated);
      return updated;
    },
  };
}
