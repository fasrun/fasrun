// Pure 3-tier concurrency scheduler, node ranking, queue-reason diagnostics, fair team round-robin, and personal subscription isolation guard (SF-6 T003, D-3, R-environment-003).

import {
  type CallMode,
  type ExecutionEnvTemplateInput,
  type ExecutionEnvTemplateRecord,
  type ExecutionNodeRecord,
  type ExecutionModelFields,
  type ExecutorKey,
  type QueueReason,
} from './contracts.js';
import { DEFAULT_NODE_VERSION_POLICY, evaluateNodeVersionPolicy, type NodeVersionPolicy } from './version.js';

export interface ConcurrencyLimits {
  readonly teamMaxConcurrency: number;
  readonly orgMaxConcurrency: number;
}

export const DEFAULT_CONCURRENCY_LIMITS: ConcurrencyLimits = {
  teamMaxConcurrency: 4,
  orgMaxConcurrency: 16,
};

export interface ActiveConcurrencySnapshot {
  readonly orgActiveRuns: number;
  readonly activeRunsByTeam: Readonly<Record<string, number>>;
}

export interface ExecutionDispatchRequest {
  /** Unspecified preserves the owner-first ordering of older launches. */
  readonly poolScope?: 'all' | 'personal' | 'team';
  readonly requestedCallMode?: CallMode;
  readonly runId?: string;
  readonly orgId: string;
  readonly workId: string;
  readonly stepRunId: string;
  readonly teamId: string | null;
  readonly triggerMemberId: string;
  readonly executorKey: ExecutorKey;
  readonly template: ExecutionEnvTemplateRecord | ExecutionEnvTemplateInput;
  readonly repoFullName?: string;
  readonly priority?: number;
  readonly createdAt?: string;
  readonly budgetHold?: boolean;
}

export type CallModeResolution =
  | { readonly eligible: true; readonly callMode: CallMode }
  | {
      readonly eligible: false;
      readonly reason: 'missing_executor' | 'quota_exhausted' | 'no_personal_access' | 'no_team_api';
    };

export type SchedulingNode = Pick<
  ExecutionNodeRecord,
  | 'id'
  | 'teamIds'
  | 'ownerMemberId'
  | 'executors'
  | 'enabledCallModes'
  | 'personalQuotaCooldownUntil'
  | 'status'
  | 'nodeVersion'
  | 'labels'
  | 'cachedRepos'
  | 'maxConcurrency'
  | 'activeRuns'
  | 'certRevokedAt'
> & { lastSeenAt?: string };
export type SchedulingRequest = Pick<
  ExecutionDispatchRequest,
  'teamId' | 'triggerMemberId' | 'executorKey' | 'budgetHold' | 'repoFullName' | 'poolScope' | 'requestedCallMode'
> & { template: Pick<ExecutionEnvTemplateInput, 'requiredLabels' | 'allowApiFallback' | 'callModePreference'> };
interface Candidate<T> {
  readonly node: T;
  readonly callMode: CallMode;
  readonly routing?: ExecutionModelFields;
}
export type NodeSelectionResult<T = ExecutionNodeRecord> =
  | {
      readonly dispatched: true;
      readonly node: T;
      readonly callMode: CallMode;
      readonly routing?: ExecutionModelFields;
    }
  | {
      readonly dispatched: false;
      readonly queueReason: QueueReason;
      readonly detail: string;
    };

export function personalExecutorReady(entry: SchedulingNode['executors'][number], now = Date.now()) {
  return (
    entry.personalSubscriptionLoggedIn &&
    entry.availability !== 'auth_required' &&
    (entry.availability !== 'cooldown' || (!!entry.cooldownUntil && Date.parse(entry.cooldownUntil) <= now))
  );
}
export function matchesRequiredLabels(
  nodeLabels: Readonly<Record<string, string>>,
  requiredLabels: Readonly<Record<string, string>>,
): boolean {
  for (const [key, expected] of Object.entries(requiredLabels)) {
    if (nodeLabels[key] !== expected) return false;
  }
  return true;
}

/**
 * Determines whether a node is allowed to accept work from this caller/team:
 * - Owner's own machine (`node.ownerMemberId === triggerMemberId`)
 * - Team-shared node (`teamId !== null && node.teamIds.includes(teamId)`)
 * - Dedicated org-shared API-only runner (`teamIds.length === 0`, no personal_subscription, has team_api)
 */
export function canNodeServeRequest(
  node: SchedulingNode,
  request: Pick<ExecutionDispatchRequest, 'triggerMemberId' | 'teamId'>,
): boolean {
  if (node.ownerMemberId === request.triggerMemberId) {
    return true;
  }
  if (request.teamId !== null && node.teamIds.includes(request.teamId)) {
    return true;
  }
  return (
    node.teamIds.length === 0 &&
    !node.enabledCallModes.includes('personal_subscription') &&
    node.enabledCallModes.includes('team_api')
  );
}

/**
 * Enforces strict section 2.3 personal-subscription isolation:
 * - `personal_subscription` is ONLY ever permitted when `triggerMemberId === node.ownerMemberId`,
 *   template prefers `personal_first`, node enables `personal_subscription`, executor is logged in,
 *   and personal quota cooldown is not active.
 * - Any other work (another member's work, team-shared nodes, `api_only` templates) is STRICTLY
 *   restricted to `team_api`.
 */
export function resolveCallModeForNode(
  node: SchedulingNode,
  request: Pick<SchedulingRequest, 'triggerMemberId' | 'executorKey' | 'template'>,
  now: Date = new Date(),
): CallModeResolution {
  const installed = node.executors.find((entry) => entry.executor === request.executorKey);
  if (!installed) {
    return { eligible: false, reason: 'missing_executor' };
  }

  const isOwner = request.triggerMemberId === node.ownerMemberId;
  const hasPersonalMode = node.enabledCallModes.includes('personal_subscription');
  const hasTeamApiMode = node.enabledCallModes.includes('team_api');
  const inPersonalCooldown =
    node.personalQuotaCooldownUntil !== null && new Date(node.personalQuotaCooldownUntil).getTime() > now.getTime();

  if (
    isOwner &&
    request.template.callModePreference === 'personal_first' &&
    hasPersonalMode &&
    installed.personalSubscriptionLoggedIn
  ) {
    if (!inPersonalCooldown && personalExecutorReady(installed, now.getTime())) {
      return { eligible: true, callMode: 'personal_subscription' };
    }
    if (request.template.allowApiFallback && hasTeamApiMode) {
      return { eligible: true, callMode: 'team_api' };
    }
    return {
      eligible: false,
      reason: inPersonalCooldown || installed.availability === 'cooldown' ? 'quota_exhausted' : 'no_personal_access',
    };
  }

  if (hasTeamApiMode) {
    return { eligible: true, callMode: 'team_api' };
  }

  return { eligible: false, reason: isOwner ? 'no_team_api' : 'no_personal_access' };
}

export function hasFreshHeartbeat(lastSeenAt: string, now = Date.now(), timeoutMs = 90_000) {
  return now - Date.parse(lastSeenAt) <= timeoutMs;
}

export function selectNodeForExecution<T extends SchedulingNode = ExecutionNodeRecord>(input: {
  readonly teamApiBudgetHold?: boolean;
  readonly preferredNodeLabels?: readonly string[];
  readonly routeCandidates?: ((nodes: Candidate<T>[]) => Candidate<T>[]) | undefined;
  readonly placement?: { readonly nodeId: string; readonly callMode: CallMode };
  readonly request: ExecutionDispatchRequest | SchedulingRequest;
  readonly nodes: readonly T[];
  readonly concurrency: ActiveConcurrencySnapshot;
  readonly limits?: ConcurrencyLimits;
  readonly versionPolicy?: NodeVersionPolicy;
  readonly now?: Date;
  readonly heartbeatTimeoutMs?: number | undefined;
}): NodeSelectionResult<T> {
  const limits = input.limits ?? DEFAULT_CONCURRENCY_LIMITS;
  const versionPolicy = input.versionPolicy ?? DEFAULT_NODE_VERSION_POLICY;
  const now = input.now ?? new Date();
  const { request, concurrency } = input;

  if (request.budgetHold === true) {
    return {
      dispatched: false,
      queueReason: 'budget_hold',
      detail: 'Execution paused by budget hold policy',
    };
  }

  const onlineEligible = input.nodes.filter(
    (node) =>
      (!input.placement ||
        (node.id === input.placement.nodeId &&
          ((request.teamId !== null && node.teamIds.includes(request.teamId)) ||
            (!node.teamIds.length &&
              node.enabledCallModes.includes('team_api') &&
              !node.enabledCallModes.includes('personal_subscription'))))) &&
      (request.poolScope !== 'team' ||
        (node.ownerMemberId !== request.triggerMemberId && node.enabledCallModes.includes('team_api'))) &&
      node.status === 'online' &&
      (node.lastSeenAt === undefined || hasFreshHeartbeat(node.lastSeenAt, now.getTime(), input.heartbeatTimeoutMs)) &&
      node.labels['fasrun.paused'] !== 'true' &&
      node.certRevokedAt === null &&
      evaluateNodeVersionPolicy(node.nodeVersion, versionPolicy).compatible &&
      canNodeServeRequest(node, request),
  );

  if (onlineEligible.length === 0) {
    return {
      dispatched: false,
      queueReason: 'no_online_node',
      detail: 'No online compatible execution node is available for this caller/team',
    };
  }

  const matchingCapabilities = onlineEligible.filter(
    (node) =>
      node.executors.some((e) => e.executor === request.executorKey) &&
      matchesRequiredLabels(node.labels, request.template.requiredLabels),
  );

  if (matchingCapabilities.length === 0) {
    return {
      dispatched: false,
      queueReason: 'no_matching_labels',
      detail: `No online node matches executor "${request.executorKey}" and required labels`,
    };
  }

  const callModeEligible: Candidate<T>[] = [];
  let quotaBlockedCount = 0;
  for (const node of matchingCapabilities) {
    const requestedMode = input.placement?.callMode ?? request.requestedCallMode;
    const resolved = resolveCallModeForNode(
      node,
      requestedMode === 'team_api'
        ? { ...request, template: { ...request.template, callModePreference: 'api_only' } }
        : requestedMode === 'personal_subscription'
          ? { ...request, template: { ...request.template, allowApiFallback: false } }
          : request,
      now,
    );
    if (resolved.eligible && (!requestedMode || resolved.callMode === requestedMode)) {
      callModeEligible.push({ node, callMode: resolved.callMode });
    } else if (!resolved.eligible && resolved.reason === 'quota_exhausted') {
      quotaBlockedCount += 1;
    }
  }

  if (callModeEligible.length === 0) {
    if (quotaBlockedCount > 0) {
      return {
        dispatched: false,
        queueReason: 'quota_exhausted',
        detail: 'Personal subscription quota is in cooldown and API fallback is unavailable or disabled',
      };
    }
    return {
      dispatched: false,
      queueReason: 'no_online_node',
      detail: 'No matching node permits an eligible call mode for this trigger member',
    };
  }

  if (concurrency.orgActiveRuns >= limits.orgMaxConcurrency) {
    return {
      dispatched: false,
      queueReason: 'concurrency_full',
      detail: `Organization concurrency limit (${limits.orgMaxConcurrency}) reached`,
    };
  }

  if (request.teamId !== null) {
    const teamActive = concurrency.activeRunsByTeam[request.teamId] ?? 0;
    if (teamActive >= limits.teamMaxConcurrency) {
      return {
        dispatched: false,
        queueReason: 'concurrency_full',
        detail: `Team "${request.teamId}" concurrency limit (${limits.teamMaxConcurrency}) reached`,
      };
    }
  }

  const candidates = input.routeCandidates?.(callModeEligible) ?? callModeEligible;
  const nodesWithCapacity = candidates.filter(({ node }) => node.activeRuns < node.maxConcurrency);
  if (nodesWithCapacity.length === 0) {
    return {
      dispatched: false,
      queueReason: 'concurrency_full',
      detail: 'All matching nodes are currently at max concurrency',
    };
  }

  nodesWithCapacity.sort((a, b) => {
    const ownerRankA = a.node.ownerMemberId === request.triggerMemberId ? 0 : 1;
    const ownerRankB = b.node.ownerMemberId === request.triggerMemberId ? 0 : 1;
    if (request.poolScope !== 'all' && ownerRankA !== ownerRankB) return ownerRankA - ownerRankB;

    const teamRankA = request.teamId !== null && a.node.teamIds.includes(request.teamId) ? 0 : 1;
    const teamRankB = request.teamId !== null && b.node.teamIds.includes(request.teamId) ? 0 : 1;
    if (teamRankA !== teamRankB) return teamRankA - teamRankB;

    const labels = input.preferredNodeLabels;
    if (labels?.length) {
      const score = (node: T) =>
        labels.filter((label) => Object.hasOwn(node.labels, label) || Object.values(node.labels).includes(label))
          .length;
      const preference = score(b.node) - score(a.node);
      if (preference) return preference;
    }
    const cacheRankA = request.repoFullName && a.node.cachedRepos.includes(request.repoFullName) ? 0 : 1;
    const cacheRankB = request.repoFullName && b.node.cachedRepos.includes(request.repoFullName) ? 0 : 1;
    if (cacheRankA !== cacheRankB) return cacheRankA - cacheRankB;

    const loadA = a.node.activeRuns / a.node.maxConcurrency;
    const loadB = b.node.activeRuns / b.node.maxConcurrency;
    if (loadA !== loadB) return loadA - loadB;

    return a.node.id.localeCompare(b.node.id);
  });

  const best =
    (input.teamApiBudgetHold ? nodesWithCapacity.find((c) => c.callMode === 'personal_subscription') : undefined) ??
    nodesWithCapacity[0]!;
  if (input.teamApiBudgetHold && best.callMode === 'team_api')
    return { dispatched: false, queueReason: 'budget_hold', detail: '团队预算达到降级阈值，P1 等待放行' };
  return {
    dispatched: true,
    node: best.node,
    callMode: best.callMode,
    ...(best.routing ? { routing: best.routing } : {}),
  };
}
