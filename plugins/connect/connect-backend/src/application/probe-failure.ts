import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { GithubUnavailable } from './github-transport.js';

const networkCodes = new Set([
  'ABORT_ERR',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EAI_AGAIN',
  'ENOTFOUND',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
]);

// Only persist a flag. Gateway responses, URLs and transport diagnostics can contain secrets.
export function isTransientProbeFailure(error: unknown): boolean {
  if (error instanceof GithubUnavailable) return true;
  if (!error || typeof error !== 'object') return false;
  const details = error instanceof FasrunError ? error.details : undefined;
  const status =
    details?.['status'] ?? ('statusCode' in error ? error.statusCode : 'status' in error ? error.status : undefined);
  if (typeof status === 'number')
    return status === 429 || status === 408 || status === 502 || status === 503 || status === 504;
  if (details?.['verificationFailure'] === 'credentials') return false;
  if (
    details?.['verificationFailure'] === 'gateway' ||
    (error instanceof FasrunError && error.platformCode === ErrorCodes.UPSTREAM_UNAVAILABLE)
  )
    return true;
  if ('code' in error && typeof error.code === 'string' && networkCodes.has(error.code)) return true;
  if (
    'cause' in error &&
    error.cause &&
    typeof error.cause === 'object' &&
    'name' in error.cause &&
    error.cause.name === 'TimeoutError'
  )
    return true;
  if (!(error instanceof Error)) return false;
  if (error.name === 'TimeoutError' || /^(?:fetch failed|request timed out|connection refused)$/i.test(error.message))
    return true;
  const cause = error.cause;
  return (
    !!cause &&
    typeof cause === 'object' &&
    'code' in cause &&
    typeof cause.code === 'string' &&
    networkCodes.has(cause.code)
  );
}
