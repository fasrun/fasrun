// Constant-time internal service token verification for /internal/connect/v1/* (SF-5 T007, D-7).
import { createHash, timingSafeEqual } from 'node:crypto';
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';

export const CONNECT_INTERNAL_TOKEN_HEADER = 'x-fasrun-internal-token';

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/** Verifies an internal service-to-service header token using constant-time SHA-256 comparison. */
export function verifyInternalToken(expectedToken: string | undefined, providedToken: string | undefined): void {
  if (!expectedToken || !providedToken) {
    throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Missing or invalid internal service token', {
      problemCode: 'connect.internal_unauthorized',
    });
  }
  const ok = timingSafeEqual(digest(expectedToken), digest(providedToken));
  if (!ok) {
    throw new FasrunError(ErrorCodes.UNAUTHORIZED, 'Missing or invalid internal service token', {
      problemCode: 'connect.internal_unauthorized',
    });
  }
}
