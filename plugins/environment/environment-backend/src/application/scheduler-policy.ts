// Pure 3-tier concurrency scheduler, node ranking, queue-reason diagnostics, fair team round-robin, and personal subscription isolation guard (SF-6 T003, D-3, R-environment-003).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  DEFAULT_NODE_VERSION_POLICY,
  evaluateNodeVersionPolicy,
  type CallMode,
  type ExecutionEnvTemplateInput,
  type ExecutionEnvTemplateRecord,
  type ExecutionNodeRecord,
  type ExecutionModelFields,
  type ExecutorKey,
  type NodeVersionPolicy,
  type QueueReason,
} from '@fasrun/plugin-environment-common';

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

interface Candidate {
  readonly node: ExecutionNodeRecord;
  readonly callMode: CallMode;
  readonly routing?: ExecutionModelFields;
}
export type NodeSelectionResult =
  | {
      readonly dispatched: true;
      readonly node: ExecutionNodeRecord;
      readonly callMode: CallMode;
      readonly routing?: ExecutionModelFields;
    }
  | {
      readonly dispatched: false;
      readonly queueReason: QueueReason;
      readonly detail: string;
    };

const FORBIDDEN_CREDENTIAL_KEY_RE =
  /^(?:claude|codex|gemini|agy|personal|subscription|local).*(?:cred|token|secret|cookie|auth|key)|^oauth(?:Access|Refresh)?Token$/i;

const FORBIDDEN_CREDENTIAL_VALUE_PATTERNS = [
  /(?:^|[\s"'=:])~\/\.claude(?:\/|$)/i,
  /(?:^|[\s"'=:])~\/\.codex(?:\/|$)/i,
  /(?:^|[\s"'=:])~\/\.gemini(?:\/|$)/i,
  /\/\.claude\/(?:credentials|auth|\.credentials)/i,
  /\/\.codex\/(?:auth|credentials)/i,
  /\/\.gemini\/(?:oauth_creds|credentials)/i,
  /\/\.ssh\/id_/i,
  /\/\.aws\/credentials/i,
];

/**
 * Security guard (R-environment-003.S1, TC-SEC-006): guarantees personal subscription
 * credentials and host credential paths are never serialized or uploaded to control plane.
 */
export function assertNoLocalCredentialFields(payload: unknown, path = 'root'): void {
  if (typeof payload === 'string') {
    for (const pattern of FORBIDDEN_CREDENTIAL_VALUE_PATTERNS) {
      if (pattern.test(payload)) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Personal subscription or host credential path is forbidden in "${path}"`,
          { problemCode: 'environment.local_credential_forbidden', path },
        );
      }
    }
    return;
  }

  if (Array.isArray(payload)) {
    for (let i = 0; i < payload.length; i += 1) {
      assertNoLocalCredentialFields(payload[i], `${path}[${i}]`);
    }
    return;
  }

  if (payload !== null && typeof payload === 'object') {
    for (const [key, value] of Object.entries(payload)) {
      const nextPath = `${path}.${key}`;
      if (FORBIDDEN_CREDENTIAL_KEY_RE.test(key)) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Personal subscription credential field "${nextPath}" must never leave the host machine`,
          { problemCode: 'environment.local_credential_forbidden', path: nextPath },
        );
      }
      assertNoLocalCredentialFields(value, nextPath);
    }
  }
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
  node: ExecutionNodeRecord,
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
  node: ExecutionNodeRecord,
  request: Pick<ExecutionDispatchRequest, 'triggerMemberId' | 'executorKey' | 'template'>,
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
    if (!inPersonalCooldown) {
      return { eligible: true, callMode: 'personal_subscription' };
    }
    if (request.template.allowApiFallback && hasTeamApiMode) {
      return { eligible: true, callMode: 'team_api' };
    }
    return { eligible: false, reason: 'quota_exhausted' };
  }

  if (hasTeamApiMode) {
    return { eligible: true, callMode: 'team_api' };
  }

  return { eligible: false, reason: isOwner ? 'no_team_api' : 'no_personal_access' };
}

export function selectNodeForExecution(input: {
  readonly routeCandidates?: ((nodes: Candidate[]) => Candidate[]) | undefined;
  readonly placement?: { readonly nodeId: string; readonly callMode: CallMode };
  readonly request: ExecutionDispatchRequest;
  readonly nodes: readonly ExecutionNodeRecord[];
  readonly concurrency: ActiveConcurrencySnapshot;
  readonly limits?: ConcurrencyLimits;
  readonly versionPolicy?: NodeVersionPolicy;
  readonly now?: Date;
}): NodeSelectionResult {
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

  const callModeEligible: Candidate[] = [];
  let quotaBlockedCount = 0;
  for (const node of matchingCapabilities) {
    const requestedMode = input.placement?.callMode ?? request.requestedCallMode;
    const resolved = resolveCallModeForNode(
      node,
      requestedMode === 'team_api'
        ? { ...request, template: { ...request.template, callModePreference: 'api_only' } }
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

    const cacheRankA = request.repoFullName && a.node.cachedRepos.includes(request.repoFullName) ? 0 : 1;
    const cacheRankB = request.repoFullName && b.node.cachedRepos.includes(request.repoFullName) ? 0 : 1;
    if (cacheRankA !== cacheRankB) return cacheRankA - cacheRankB;

    const loadA = a.node.activeRuns / a.node.maxConcurrency;
    const loadB = b.node.activeRuns / b.node.maxConcurrency;
    if (loadA !== loadB) return loadA - loadB;

    return a.node.id.localeCompare(b.node.id);
  });

  const best = nodesWithCapacity[0]!;
  return {
    dispatched: true,
    node: best.node,
    callMode: best.callMode,
    ...(best.routing ? { routing: best.routing } : {}),
  };
}

export interface QueuedOrderResult<T extends ExecutionDispatchRequest> {
  readonly ordered: readonly T[];
  readonly nextTeamCursor: string | undefined;
}

/**
 * Orders queued dispatch requests using fair cross-team round-robin and
 * `(priority DESC, createdAt ASC, workId ASC)` within each team (R-environment-003.S2, D-3).
 */
export function orderQueuedRequestsRoundRobin<T extends ExecutionDispatchRequest>(
  requests: readonly T[],
  lastTeamCursor?: string,
): QueuedOrderResult<T> {
  if (requests.length === 0) {
    return { ordered: [], nextTeamCursor: lastTeamCursor };
  }

  const buckets = new Map<string, T[]>();
  for (const req of requests) {
    const key = req.teamId ?? '__org__';
    const list = buckets.get(key) ?? [];
    list.push(req);
    buckets.set(key, list);
  }

  for (const list of buckets.values()) {
    list.sort((a, b) => {
      const prioDiff = (b.priority ?? 0) - (a.priority ?? 0);
      if (prioDiff !== 0) return prioDiff;
      const timeA = a.createdAt ?? '';
      const timeB = b.createdAt ?? '';
      if (timeA !== timeB) return timeA.localeCompare(timeB);
      return a.workId.localeCompare(b.workId);
    });
  }

  const teamKeys = [...buckets.keys()].sort();
  let startIndex = 0;
  if (lastTeamCursor !== undefined) {
    const idx = teamKeys.indexOf(lastTeamCursor);
    if (idx >= 0) {
      startIndex = (idx + 1) % teamKeys.length;
    }
  }

  const rotatedKeys = [...teamKeys.slice(startIndex), ...teamKeys.slice(0, startIndex)];
  const ordered: T[] = [];
  let lastServedTeam: string | undefined = lastTeamCursor;
  let remaining = true;

  while (remaining) {
    remaining = false;
    for (const key of rotatedKeys) {
      const list = buckets.get(key)!;
      const next = list.shift();
      if (next) {
        ordered.push(next);
        lastServedTeam = key;
        if (list.length > 0) {
          remaining = true;
        }
      }
    }
  }

  return { ordered, nextTeamCursor: lastServedTeam };
}
