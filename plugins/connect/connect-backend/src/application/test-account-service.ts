// Ephemeral per-run E2E test account credential service running on fasrun-connect-svc (zero DB dependency) (SF-6 T007, D-6, R-environment-006).
// Base credentials are stored strictly as AES-256-GCM envelopes (secretKind = 'test_account'); per-run short-lived credentials are derived in memory,
// delivered solely for child-process env injection, never logged in plaintext, and revoked immediately after the verification step completes.
import { createHmac, randomBytes } from 'node:crypto';
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type {
  EncryptedSecretEnvelopePayload,
  IssuedTestAccountCredential,
  IssueTestAccountCredentialInput,
  RegisteredTestAccountSummary,
  RegisterTestAccountInput,
  RevokedTestAccountCredentialResult,
  RevokeTestAccountCredentialInput,
} from '@fasrun/plugin-connect-common';
import type { TestAccountCredentialService } from '@fasrun/plugin-connect-node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  computeSecretFingerprint,
  decryptSecretEnvelope,
  encryptSecretEnvelope,
  type MasterKeyring,
} from './envelope-crypto.js';
import { CONNECT_INTERNAL_TOKEN_HEADER, verifyInternalToken } from './internal-auth.js';

export const DEFAULT_TEST_ACCOUNT_TTL_SECONDS = 600;
const MAX_TEST_ACCOUNT_TTL_SECONDS = 3600;

export interface StoredTestAccountEnvelope {
  readonly orgId: string;
  readonly testAccountRef: string;
  readonly username: string;
  readonly envelope: EncryptedSecretEnvelopePayload;
}

export interface TestAccountSessionRecord {
  readonly sessionId: string;
  readonly orgId: string;
  readonly workId: string;
  readonly executionRunId: string;
  readonly testAccountRef: string;
  readonly expiresAtMs: number;
  revokedAt?: string;
}

export interface EphemeralTestAccountService extends TestAccountCredentialService {
  registerTestAccount(input: RegisterTestAccountInput): Promise<RegisteredTestAccountSummary>;
  getStoredEnvelope(orgId: string, testAccountRef: string): StoredTestAccountEnvelope | undefined;
  isSessionActive(sessionId: string): boolean;
  getSession(sessionId: string): Readonly<TestAccountSessionRecord> | undefined;
}

export interface EphemeralTestAccountServiceDeps {
  readonly keyring: MasterKeyring;
  readonly audit?: AuditService;
  readonly clock?: () => Date;
  /** Optional external lookup hook (e.g. fetching persisted `test_account` envelope from fasrun-core-svc over internal HTTP). */
  readonly resolveEnvelope?: (orgId: string, testAccountRef: string) => Promise<StoredTestAccountEnvelope | undefined>;
}

export function createEphemeralTestAccountService(deps: EphemeralTestAccountServiceDeps): EphemeralTestAccountService {
  const clock = deps.clock ?? (() => new Date());
  const storedAccounts = new Map<string, StoredTestAccountEnvelope>();
  const sessions = new Map<string, TestAccountSessionRecord>();

  const accountKey = (orgId: string, testAccountRef: string): string => `${orgId}:${testAccountRef}`;

  return {
    async registerTestAccount(input) {
      const ref = input.testAccountRef.trim();
      const username = input.username.trim();
      if (!ref || !username || !input.baseSecret) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          'testAccountRef, username, and baseSecret must be non-empty',
          { problemCode: 'connect.test_account_invalid' },
        );
      }

      const envelope = encryptSecretEnvelope(deps.keyring, 'test_account', input.baseSecret);
      storedAccounts.set(accountKey(input.orgId, ref), {
        orgId: input.orgId,
        testAccountRef: ref,
        username,
        envelope,
      });

      if (deps.audit) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'connect.test_account.registered',
          {
            testAccountRef: ref,
            username,
            secretKind: envelope.secretKind,
            keyFingerprint: envelope.keyFingerprint,
          },
        );
      }

      return {
        orgId: input.orgId,
        testAccountRef: ref,
        username,
        keyFingerprint: envelope.keyFingerprint,
      };
    },

    getStoredEnvelope(orgId, testAccountRef) {
      return storedAccounts.get(accountKey(orgId, testAccountRef));
    },

    async issuePerRunCredential(input) {
      const ref = input.testAccountRef.trim();
      if (!ref) {
        throw new FasrunError(ErrorCodes.VALIDATION_FAILED, 'testAccountRef is required', {
          problemCode: 'connect.test_account_ref_required',
        });
      }

      const stored =
        storedAccounts.get(accountKey(input.orgId, ref)) ??
        (deps.resolveEnvelope ? await deps.resolveEnvelope(input.orgId, ref) : undefined);

      if (!stored) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Test account "${ref}" not found`, {
          problemCode: 'connect.test_account_not_found',
          testAccountRef: ref,
        });
      }

      const ttlSeconds = Math.min(
        Math.max(1, Math.floor(input.ttlSeconds ?? DEFAULT_TEST_ACCOUNT_TTL_SECONDS)),
        MAX_TEST_ACCOUNT_TTL_SECONDS,
      );
      const now = clock();
      const expiresAtMs = now.getTime() + ttlSeconds * 1000;
      const expiresAt = new Date(expiresAtMs).toISOString();
      const sessionId = newId('tas');
      const nonce = randomBytes(16).toString('hex');

      // Decrypt strictly in memory inside fasrun-connect-svc; derive unique revocable per-run credentials.
      const baseSecret = decryptSecretEnvelope(deps.keyring, stored.envelope);
      const passwordDigest = createHmac('sha256', baseSecret)
        .update(`pwd:${input.orgId}:${input.workId}:${input.executionRunId}:${sessionId}:${nonce}`)
        .digest('base64url');
      const tokenDigest = createHmac('sha256', baseSecret)
        .update(`tok:${input.orgId}:${input.workId}:${input.executionRunId}:${sessionId}:${nonce}`)
        .digest('base64url');

      const ephemeralPassword = `e2e_pwd_${passwordDigest.slice(0, 32)}`;
      const ephemeralToken = `e2e_tok_${tokenDigest.slice(0, 40)}`;
      const secretFingerprint = computeSecretFingerprint(`${ephemeralPassword}:${ephemeralToken}`);

      sessions.set(sessionId, {
        sessionId,
        orgId: input.orgId,
        workId: input.workId,
        executionRunId: input.executionRunId,
        testAccountRef: ref,
        expiresAtMs,
      });

      if (deps.audit) {
        await deps.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'connect.test_account.issued',
          {
            sessionId,
            testAccountRef: ref,
            workId: input.workId,
            executionRunId: input.executionRunId,
            username: stored.username,
            expiresAt,
            secretFingerprint,
          },
        );
      }

      return {
        sessionId,
        orgId: input.orgId,
        workId: input.workId,
        executionRunId: input.executionRunId,
        testAccountRef: ref,
        username: stored.username,
        ephemeralPassword,
        ephemeralToken,
        expiresAt,
        secretFingerprint,
        envVars: {
          FASRUN_E2E_USERNAME: stored.username,
          FASRUN_E2E_PASSWORD: ephemeralPassword,
          FASRUN_E2E_TOKEN: ephemeralToken,
          FASRUN_E2E_SESSION_ID: sessionId,
        },
      };
    },

    async revokePerRunCredential(input) {
      const session = sessions.get(input.sessionId);
      if (!session || session.orgId !== input.orgId) {
        throw new FasrunError(ErrorCodes.NOT_FOUND, `Test account session "${input.sessionId}" not found`, {
          problemCode: 'connect.test_account_session_not_found',
          sessionId: input.sessionId,
        });
      }

      const alreadyRevoked = session.revokedAt !== undefined;
      const revokedAt = session.revokedAt ?? clock().toISOString();
      if (!alreadyRevoked) {
        session.revokedAt = revokedAt;
        if (deps.audit) {
          await deps.audit.record(
            { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
            'connect.test_account.revoked',
            {
              sessionId: session.sessionId,
              testAccountRef: session.testAccountRef,
              workId: session.workId,
              executionRunId: session.executionRunId,
              revokedAt,
            },
          );
        }
      }

      return {
        sessionId: session.sessionId,
        revokedAt,
        alreadyRevoked,
      };
    },

    isSessionActive(sessionId) {
      const session = sessions.get(sessionId);
      if (!session || session.revokedAt !== undefined) return false;
      return clock().getTime() < session.expiresAtMs;
    },

    getSession(sessionId) {
      return sessions.get(sessionId);
    },
  };
}

function readInternalTokenHeader(request: FastifyRequest): string | undefined {
  const value = request.headers[CONNECT_INTERNAL_TOKEN_HEADER];
  return Array.isArray(value) ? value[0] : value;
}

const TEST_ACCOUNT_INTERNAL_ROUTE_CONFIG = {
  fasrunAuth: {
    permission: 'public',
    risk: { readOnly: false, destructive: false, idempotent: false },
    summary: 'Internal connect gateway endpoint for per-run E2E test account issuance/revocation',
  },
} as const;

/** Registers `/internal/connect/v1/test-accounts/issue` and `/:sessionId/revoke` on fasrun-connect-svc (D-6). */
export function registerTestAccountInternalRoutes(
  server: FastifyInstance,
  options: {
    readonly service: EphemeralTestAccountService;
    readonly internalToken: string;
  },
): void {
  server.post(
    '/internal/connect/v1/test-accounts/issue',
    { config: TEST_ACCOUNT_INTERNAL_ROUTE_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalTokenHeader(request));
      const body = request.body as IssueTestAccountCredentialInput;
      const issued = await options.service.issuePerRunCredential(body);
      return reply.status(200).send(issued);
    },
  );

  server.post(
    '/internal/connect/v1/test-accounts/:sessionId/revoke',
    { config: TEST_ACCOUNT_INTERNAL_ROUTE_CONFIG },
    async (request, reply) => {
      verifyInternalToken(options.internalToken, readInternalTokenHeader(request));
      const params = request.params as { sessionId: string };
      const body = request.body as Omit<RevokeTestAccountCredentialInput, 'sessionId'>;
      const revoked = await options.service.revokePerRunCredential({
        ...body,
        sessionId: params.sessionId,
      });
      return reply.status(200).send(revoked);
    },
  );
}

/** HTTP client used by fasrun-core-svc to request/revoke per-run E2E test account credentials from fasrun-connect-svc. */
export function createHttpTestAccountClient(options: {
  readonly connectUrl: string;
  readonly internalToken: string;
  readonly fetchFn?: typeof fetch;
}): TestAccountCredentialService {
  const baseUrl = options.connectUrl.replace(/\/+$/, '');
  const fetchImpl = options.fetchFn ?? fetch;

  async function postJson<T>(path: string, body: unknown): Promise<T> {
    const res = await fetchImpl(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [CONNECT_INTERNAL_TOKEN_HEADER]: options.internalToken,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new FasrunError(
        res.status === 401
          ? ErrorCodes.UNAUTHORIZED
          : res.status === 404
            ? ErrorCodes.NOT_FOUND
            : ErrorCodes.VALIDATION_FAILED,
        `Connect test-account endpoint returned HTTP ${String(res.status)}: ${text}`,
        { problemCode: 'connect.test_account_request_failed', status: res.status },
      );
    }
    return (await res.json()) as T;
  }

  return {
    issuePerRunCredential(input) {
      return postJson<IssuedTestAccountCredential>('/internal/connect/v1/test-accounts/issue', input);
    },
    revokePerRunCredential(input) {
      return postJson<RevokedTestAccountCredentialResult>(
        `/internal/connect/v1/test-accounts/${encodeURIComponent(input.sessionId)}/revoke`,
        {
          orgId: input.orgId,
          actorId: input.actorId,
          requestId: input.requestId,
        },
      );
    },
  };
}
