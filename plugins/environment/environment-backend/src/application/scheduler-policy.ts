import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { isLocalCredentialPath, type ExecutionDispatchRequest } from '@fasrun/plugin-environment-common';
export {
  DEFAULT_CONCURRENCY_LIMITS,
  matchesRequiredLabels,
  canNodeServeRequest,
  resolveCallModeForNode,
  selectNodeForExecution,
  type ConcurrencyLimits,
  type ActiveConcurrencySnapshot,
  type ExecutionDispatchRequest,
  type CallModeResolution,
  type NodeSelectionResult,
} from '@fasrun/plugin-environment-common';

const FORBIDDEN_CREDENTIAL_KEY_RE =
  /^(?:claude|codex|gemini|agy|personal|subscription|local).*(?:cred|token|secret|cookie|auth|key)|^oauth(?:Access|Refresh)?Token$/i;

/**
 * Security guard (R-environment-003.S1, TC-SEC-006): guarantees personal subscription
 * credentials and host credential paths are never serialized or uploaded to control plane.
 */
export function assertNoLocalCredentialFields(payload: unknown, path = 'root'): void {
  if (typeof payload === 'string') {
    if (isLocalCredentialPath(payload)) {
      throw new FasrunError(
        ErrorCodes.FORBIDDEN,
        'Personal subscription or host credential path is forbidden in "' + path + '"',
        { problemCode: 'environment.local_credential_forbidden', path },
      );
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
