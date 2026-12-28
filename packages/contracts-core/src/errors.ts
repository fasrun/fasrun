/** Error codes shared by every component; each code is stable once released. */
export const ErrorCodes = {
  /** A plugin depends on a platform service that has no implementation in this backend. */
  SERVICE_NOT_IMPLEMENTED: 'FASRUN_SERVICE_NOT_IMPLEMENTED',
  /** Configuration is missing or does not pass validation. */
  CONFIG_INVALID: 'FASRUN_CONFIG_INVALID',
  /** Two features register the same plugin, module or extension point. */
  FEATURE_CONFLICT: 'FASRUN_FEATURE_CONFLICT',
  /** Request has missing, expired, or invalid authentication credentials. */
  UNAUTHORIZED: 'FASRUN_UNAUTHORIZED',
  /** Authenticated principal lacks permission or cross-organization access was attempted. */
  FORBIDDEN: 'FASRUN_FORBIDDEN',
  /** Target resource does not exist or is outside the caller's organization scope. */
  NOT_FOUND: 'FASRUN_NOT_FOUND',
  /** Request conflicts with current state or reuses an Idempotency-Key with a different payload. */
  CONFLICT: 'FASRUN_CONFLICT',
  /** Optimistic concurrency check (If-Match / ETag) failed. */
  PRECONDITION_FAILED: 'FASRUN_PRECONDITION_FAILED',
  /** Input payload, cursor, or data reference failed validation. */
  VALIDATION_FAILED: 'FASRUN_VALIDATION_FAILED',
  /** A required upstream service is temporarily unavailable. */
  UPSTREAM_UNAVAILABLE: 'FASRUN_UPSTREAM_UNAVAILABLE',
  /** A business HTTP route or MCP tool failed to declare required permission metadata. */
  ROUTE_PERMISSION_MISSING: 'FASRUN_ROUTE_PERMISSION_MISSING',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

/** Typed error carrying a stable code and structured details for logs and API responses. */
export class FasrunError extends Error {
  /** Stable platform classification, even when a subclass exposes a plugin-specific public code. */
  readonly platformCode: ErrorCode;
  readonly code: ErrorCode | `${string}.${string}`;
  readonly details: Readonly<Record<string, unknown>>;

  constructor(code: ErrorCode, message: string, details: Record<string, unknown> = {}, options?: ErrorOptions) {
    super(message, options);
    this.name = 'FasrunError';
    this.platformCode = code;
    this.code = code;
    this.details = details;
  }
}

export function isFasrunError(value: unknown, code?: ErrorCode): value is FasrunError {
  return value instanceof FasrunError && (code === undefined || value.platformCode === code);
}
