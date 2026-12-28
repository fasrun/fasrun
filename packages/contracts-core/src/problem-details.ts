// RFC 9457 Problem Details formatting for HTTP error responses (SF-5 D-1, R-entry-001).
import { ErrorCodes, isFasrunError, type ErrorCode } from './errors.js';

export const PROBLEM_JSON_CONTENT_TYPE = 'application/problem+json; charset=utf-8';

/** RFC 9457 Problem Details payload extended with Fasrun's `<plugin>.<name>` code and `reqId`. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  /** Stable machine-readable code in `<plugin>.<name>` format. */
  code: string;
  reqId: string;
  errors?: ReadonlyArray<{ field?: string; message: string }>;
}

export interface ToProblemOptions {
  reqId: string;
  plugin?: string;
  instance?: string;
  status?: number;
  code?: string;
}

const DEFAULT_STATUS_BY_CODE: Readonly<Record<ErrorCode, { status: number; title: string; name: string }>> = {
  [ErrorCodes.UNAUTHORIZED]: { status: 401, title: 'Unauthorized', name: 'unauthorized' },
  [ErrorCodes.FORBIDDEN]: { status: 403, title: 'Forbidden', name: 'forbidden' },
  [ErrorCodes.NOT_FOUND]: { status: 404, title: 'Not Found', name: 'not_found' },
  [ErrorCodes.CONFLICT]: { status: 409, title: 'Conflict', name: 'conflict' },
  [ErrorCodes.PRECONDITION_FAILED]: { status: 412, title: 'Precondition Failed', name: 'precondition_failed' },
  [ErrorCodes.VALIDATION_FAILED]: { status: 400, title: 'Bad Request', name: 'validation_failed' },
  [ErrorCodes.CONFIG_INVALID]: { status: 500, title: 'Internal Server Error', name: 'config_invalid' },
  [ErrorCodes.FEATURE_CONFLICT]: { status: 500, title: 'Internal Server Error', name: 'feature_conflict' },
  [ErrorCodes.SERVICE_NOT_IMPLEMENTED]: { status: 501, title: 'Not Implemented', name: 'service_not_implemented' },
  [ErrorCodes.UPSTREAM_UNAVAILABLE]: { status: 503, title: 'Service Unavailable', name: 'upstream_unavailable' },
  [ErrorCodes.ROUTE_PERMISSION_MISSING]: {
    status: 500,
    title: 'Internal Server Error',
    name: 'route_permission_missing',
  },
};

const PLUGIN_CODE_RE = /^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_]*$/;

export function formatProblemCode(plugin: string, name: string): string {
  const safePlugin = plugin.toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'platform';
  const safeName = name.toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'internal_error';
  return `${safePlugin}.${safeName}`;
}

export function isProblemCode(value: string): boolean {
  return PLUGIN_CODE_RE.test(value);
}

/** Converts an unknown thrown error into an RFC 9457 ProblemDetails object. */
export function toProblemDetails(error: unknown, options: ToProblemOptions): ProblemDetails {
  const plugin = options.plugin ?? 'platform';

  if (isFasrunError(error)) {
    const mapped = DEFAULT_STATUS_BY_CODE[error.platformCode];
    const detailCode = typeof error.details.problemCode === 'string' ? error.details.problemCode : undefined;
    const status = options.status ?? (typeof error.details.status === 'number' ? error.details.status : mapped.status);
    const code =
      options.code ?? (detailCode && isProblemCode(detailCode) ? detailCode : formatProblemCode(plugin, mapped.name));
    const problem: ProblemDetails = {
      type: `https://fasrun.dev/problems/${code}`,
      title: mapped.title,
      status,
      detail: error.message,
      code,
      reqId: options.reqId,
    };
    if (options.instance) problem.instance = options.instance;
    if (Array.isArray(error.details.errors)) {
      problem.errors = error.details.errors as ReadonlyArray<{ field?: string; message: string }>;
    }
    return problem;
  }

  const statusCode =
    options.status ??
    (typeof error === 'object' && error !== null && 'statusCode' in error && typeof error.statusCode === 'number'
      ? error.statusCode
      : 500);
  const name =
    statusCode === 400
      ? 'bad_request'
      : statusCode === 401
        ? 'unauthorized'
        : statusCode === 403
          ? 'forbidden'
          : statusCode === 404
            ? 'not_found'
            : statusCode === 409
              ? 'conflict'
              : statusCode === 412
                ? 'precondition_failed'
                : 'internal_error';
  const title =
    statusCode === 400
      ? 'Bad Request'
      : statusCode === 401
        ? 'Unauthorized'
        : statusCode === 403
          ? 'Forbidden'
          : statusCode === 404
            ? 'Not Found'
            : statusCode === 409
              ? 'Conflict'
              : statusCode === 412
                ? 'Precondition Failed'
                : 'Internal Server Error';
  const code = options.code && isProblemCode(options.code) ? options.code : formatProblemCode(plugin, name);
  const detail =
    statusCode >= 500
      ? 'An unexpected internal error occurred'
      : error instanceof Error
        ? error.message
        : String(error);

  const problem: ProblemDetails = {
    type: `https://fasrun.dev/problems/${code}`,
    title,
    status: statusCode,
    detail,
    code,
    reqId: options.reqId,
  };
  if (options.instance) problem.instance = options.instance;
  return problem;
}
