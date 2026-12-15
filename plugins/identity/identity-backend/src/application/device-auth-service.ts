// OAuth 2.0 RFC 8628 device authorization confirmation state machine (SF-7 T002, D-2, R-identity-006.S1, TC-PRF-001).
// Tokens are strictly withheld (returning `authorization_pending`) until an authenticated human explicitly confirms the device code.
import { randomBytes } from 'node:crypto';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type {
  DeviceAuthConfirmResponse,
  DeviceAuthStartRequest,
  DeviceAuthStartResponse,
  DeviceAuthStatus,
  DeviceAuthTokenRequest,
  DeviceAuthTokenResult,
} from '@fasrun/plugin-identity-common';
import type { DeviceAuthService } from '@fasrun/plugin-identity-node';
import { SignJWT } from 'jose';

const USER_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const DEFAULT_DEVICE_CODE_TTL_SECONDS = 600;
export const DEFAULT_DEVICE_POLL_INTERVAL_SECONDS = 5;
export const DEFAULT_DEVICE_ACCESS_TOKEN_TTL_SECONDS = 900;
export const DEFAULT_DEVICE_TOKEN_ISSUER = 'https://auth.fasrun.dev/realms/fasrun';
export const DEFAULT_DEVICE_TOKEN_AUDIENCE = 'fasrun-api';
/** First-party clients exempt from C9 third-party MCP client pre-registration enforcement. */
export const FIRST_PARTY_OAUTH_CLIENT_IDS: ReadonlySet<string> = new Set(['fasrun-cli', 'fasrun-portal-web']);

export type VerifyRegisteredOAuthClientFn = (input: {
  readonly orgId: string;
  readonly clientId: string;
}) => Promise<{ readonly allowed: boolean; readonly clientName?: string; readonly reason?: string }>;

interface StoredDeviceAuthSession {
  readonly deviceCode: string;
  readonly userCode: string;
  readonly clientId: string;
  clientName: string;
  readonly scopes: readonly string[];
  readonly audience: string;
  readonly expiresAtMs: number;
  status: DeviceAuthStatus;
  confirmedBy?: string;
  confirmedOrgId?: string;
  confirmedAt?: string;
}

export interface CreateDeviceAuthServiceOptions {
  readonly audit: AuditService;
  readonly signingSecret?: string | Uint8Array;
  readonly issuer?: string;
  readonly defaultAudience?: string;
  readonly verificationUri?: string;
  readonly deviceCodeTtlSeconds?: number;
  readonly pollIntervalSeconds?: number;
  readonly accessTokenTtlSeconds?: number;
  readonly verifyRegisteredClient?: VerifyRegisteredOAuthClientFn;
  readonly clock?: () => Date;
}

function normalizeUserCode(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (cleaned.length === 8) return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
  return raw.trim().toUpperCase();
}

function generateUserCode(): string {
  const bytes = randomBytes(8);
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += USER_CODE_ALPHABET[bytes[i]! % USER_CODE_ALPHABET.length]!;
  }
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

function generateDeviceCode(): string {
  return randomBytes(32).toString('base64url');
}

export function createDeviceAuthService(options: CreateDeviceAuthServiceOptions): DeviceAuthService {
  const clock = options.clock ?? (() => new Date());
  const issuer = options.issuer ?? DEFAULT_DEVICE_TOKEN_ISSUER;
  const defaultAudience = options.defaultAudience ?? DEFAULT_DEVICE_TOKEN_AUDIENCE;
  const verificationUri = options.verificationUri ?? `${issuer.replace(/\/+$/, '')}/device`;
  const deviceCodeTtlSeconds = options.deviceCodeTtlSeconds ?? DEFAULT_DEVICE_CODE_TTL_SECONDS;
  const pollIntervalSeconds = options.pollIntervalSeconds ?? DEFAULT_DEVICE_POLL_INTERVAL_SECONDS;
  const accessTokenTtlSeconds = options.accessTokenTtlSeconds ?? DEFAULT_DEVICE_ACCESS_TOKEN_TTL_SECONDS;
  const signingKey =
    typeof options.signingSecret === 'string'
      ? new TextEncoder().encode(options.signingSecret)
      : (options.signingSecret ?? randomBytes(32));

  const byDeviceCode = new Map<string, StoredDeviceAuthSession>();
  const byUserCode = new Map<string, StoredDeviceAuthSession>();

  return {
    start(input: DeviceAuthStartRequest): Promise<DeviceAuthStartResponse> {
      const clientId = input.clientId.trim();
      if (!clientId) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Device authorization requires a non-empty clientId', {
          problemCode: 'identity.device_auth_invalid_client',
        });
      }
      const scopes = input.scopes.map((s) => s.trim()).filter(Boolean);
      if (scopes.length === 0) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Device authorization requires at least one scope', {
          problemCode: 'identity.device_auth_invalid_scope',
        });
      }
      const clientName = input.clientName?.trim() || clientId;
      const audience = input.audience?.trim() || defaultAudience;
      const deviceCode = generateDeviceCode();
      const userCode = generateUserCode();
      const nowMs = clock().getTime();
      const session: StoredDeviceAuthSession = {
        deviceCode,
        userCode,
        clientId,
        clientName,
        scopes,
        audience,
        expiresAtMs: nowMs + deviceCodeTtlSeconds * 1000,
        status: 'pending',
      };
      byDeviceCode.set(deviceCode, session);
      byUserCode.set(userCode, session);

      const separator = verificationUri.includes('?') ? '&' : '?';
      return Promise.resolve({
        deviceCode,
        userCode,
        verificationUri,
        verificationUriComplete: `${verificationUri}${separator}user_code=${encodeURIComponent(userCode)}`,
        clientId,
        clientName,
        scopes,
        expiresIn: deviceCodeTtlSeconds,
        interval: pollIntervalSeconds,
        status: 'pending',
      });
    },

    async confirm(input): Promise<DeviceAuthConfirmResponse> {
      if (input.actorKind === 'service' || input.actorId.startsWith('sac_')) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'identity.service_account_interactive_login_denied',
          {
            serviceAccountId: input.actorId,
            channel: 'device_auth_confirm',
            userCode: normalizeUserCode(input.userCode),
          },
        );
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Service accounts are forbidden from interactive login and OAuth device authorization confirmation',
          {
            serviceAccountId: input.actorId,
            problemCode: 'identity.service_account_interactive_login_forbidden',
          },
        );
      }

      if (input.actorKind === 'agent') {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Agent identities cannot confirm OAuth 2.0 device authorization requests',
          { problemCode: 'identity.device_auth_agent_forbidden' },
        );
      }

      const normalized = normalizeUserCode(input.userCode);
      const session = byUserCode.get(normalized);
      if (!session) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Device authorization code "${normalized}" not found`, {
          problemCode: 'identity.device_auth_not_found',
        });
      }

      const now = clock();
      if (session.expiresAtMs <= now.getTime()) {
        session.status = 'expired';
        throw new FasrunError(ErrorCodes.CONFLICT, 'Device authorization code has expired', {
          problemCode: 'identity.device_auth_expired',
        });
      }
      if (session.status !== 'pending') {
        throw new FasrunError(
          ErrorCodes.CONFLICT,
          `Device authorization code has already been resolved with status "${session.status}"`,
          { status: session.status, problemCode: 'identity.device_auth_already_resolved' },
        );
      }

      if (
        input.decision === 'approve' &&
        options.verifyRegisteredClient &&
        !FIRST_PARTY_OAUTH_CLIENT_IDS.has(session.clientId)
      ) {
        const verdict = await options.verifyRegisteredClient({
          orgId: input.orgId,
          clientId: session.clientId,
        });
        if (!verdict.allowed) {
          await options.audit.record(
            { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
            'identity.mcp_client_token_denied',
            {
              clientId: session.clientId,
              phase: 'confirm',
              reason: verdict.reason ?? 'MCP client is not pre-registered or has been disabled',
            },
          );
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            verdict.reason ?? `MCP client "${session.clientId}" is not pre-registered or has been disabled`,
            {
              clientId: session.clientId,
              problemCode: 'identity.mcp_client_not_registered',
            },
          );
        }
        if (verdict.clientName) {
          session.clientName = verdict.clientName;
        }
      }

      const confirmedAt = now.toISOString();
      const nextStatus = input.decision === 'approve' ? 'approved' : 'denied';
      session.status = nextStatus;
      session.confirmedBy = input.actorId;
      session.confirmedOrgId = input.orgId;
      session.confirmedAt = confirmedAt;

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        nextStatus === 'approved' ? 'identity.device_auth_approved' : 'identity.device_auth_denied',
        {
          clientId: session.clientId,
          clientName: session.clientName,
          scopes: session.scopes,
          audience: session.audience,
          userCode: session.userCode,
          decision: input.decision,
        },
      );

      return {
        userCode: session.userCode,
        clientId: session.clientId,
        clientName: session.clientName,
        scopes: session.scopes,
        status: nextStatus,
        confirmedBy: input.actorId,
        confirmedAt,
      };
    },

    async exchangeToken(input: DeviceAuthTokenRequest): Promise<DeviceAuthTokenResult> {
      const session = byDeviceCode.get(input.deviceCode);
      if (!session || session.clientId !== input.clientId) {
        return {
          ok: false,
          status: 400,
          payload: {
            error: 'invalid_grant',
            error_description: 'Unknown device_code or client_id mismatch',
          },
        };
      }

      const now = clock();
      if (session.expiresAtMs <= now.getTime()) {
        session.status = 'expired';
        return {
          ok: false,
          status: 400,
          payload: {
            error: 'expired_token',
            error_description: 'The device_code has expired',
          },
        };
      }

      if (session.status === 'pending') {
        return {
          ok: false,
          status: 400,
          payload: {
            error: 'authorization_pending',
            error_description: 'The authorization request is still pending explicit user confirmation',
          },
        };
      }

      if (session.status === 'denied') {
        return {
          ok: false,
          status: 400,
          payload: {
            error: 'access_denied',
            error_description: 'The user denied the device authorization request',
          },
        };
      }

      if (session.status !== 'approved' || !session.confirmedBy || !session.confirmedOrgId) {
        return {
          ok: false,
          status: 400,
          payload: {
            error: 'invalid_grant',
            error_description: 'The device_code has already been consumed',
          },
        };
      }

      if (options.verifyRegisteredClient && !FIRST_PARTY_OAUTH_CLIENT_IDS.has(session.clientId)) {
        const verdict = await options.verifyRegisteredClient({
          orgId: session.confirmedOrgId,
          clientId: session.clientId,
        });
        if (!verdict.allowed) {
          await options.audit.record(
            { orgId: session.confirmedOrgId, actorId: session.confirmedBy, requestId: newId('req') },
            'identity.mcp_client_token_denied',
            {
              clientId: session.clientId,
              phase: 'token_exchange',
              reason: verdict.reason ?? 'MCP client is not pre-registered or has been disabled',
            },
          );
          return {
            ok: false,
            status: 403,
            payload: {
              error: 'unauthorized_client',
              error_description:
                verdict.reason ?? `MCP client "${session.clientId}" is not registered or has been disabled`,
            },
          };
        }
      }

      session.status = 'consumed';
      const issuedAtSec = Math.floor(now.getTime() / 1000);
      const expSec = issuedAtSec + accessTokenTtlSeconds;
      const scopeString = session.scopes.join(' ');
      const accessToken = await new SignJWT({
        org_id: session.confirmedOrgId,
        client_id: session.clientId,
        scope: scopeString,
        kind: 'member',
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setIssuer(issuer)
        .setSubject(session.confirmedBy)
        .setAudience(session.audience)
        .setJti(newId('tok'))
        .setIssuedAt(issuedAtSec)
        .setExpirationTime(expSec)
        .sign(signingKey);

      await options.audit.record(
        { orgId: session.confirmedOrgId, actorId: session.confirmedBy, requestId: newId('req') },
        'identity.device_auth_token_issued',
        {
          clientId: session.clientId,
          audience: session.audience,
          scopes: session.scopes,
          expiresIn: accessTokenTtlSeconds,
        },
      );

      return {
        ok: true,
        status: 200,
        payload: {
          access_token: accessToken,
          token_type: 'Bearer',
          expires_in: accessTokenTtlSeconds,
          scope: scopeString,
          audience: session.audience,
          org_id: session.confirmedOrgId,
        },
      };
    },
  };
}
