// Per-run ephemeral E2E test account credential contracts (SF-6 T007, D-6, R-environment-006).

export const E2E_TEST_ACCOUNT_ENV_KEYS = [
  'FASRUN_E2E_USERNAME',
  'FASRUN_E2E_PASSWORD',
  'FASRUN_E2E_TOKEN',
  'FASRUN_E2E_SESSION_ID',
] as const;

export interface RegisterTestAccountInput {
  readonly orgId: string;
  readonly testAccountRef: string;
  readonly username: string;
  readonly baseSecret: string;
  readonly actorId: string;
  readonly requestId: string;
}

export interface RegisteredTestAccountSummary {
  readonly orgId: string;
  readonly testAccountRef: string;
  readonly username: string;
  readonly keyFingerprint: string;
}

export interface IssueTestAccountCredentialInput {
  readonly orgId: string;
  readonly workId: string;
  readonly executionRunId: string;
  readonly testAccountRef: string;
  readonly ttlSeconds?: number;
  readonly actorId: string;
  readonly requestId: string;
}

/**
 * Short-lived per-run E2E test account credential issued by fasrun-connect-svc.
 * MUST be injected strictly via child process environment variables and NEVER written to worktree, git, or logs.
 */
export interface IssuedTestAccountCredential {
  readonly sessionId: string;
  readonly orgId: string;
  readonly workId: string;
  readonly executionRunId: string;
  readonly testAccountRef: string;
  readonly username: string;
  readonly ephemeralPassword: string;
  readonly ephemeralToken: string;
  readonly expiresAt: string;
  readonly secretFingerprint: string;
  readonly envVars: Readonly<Record<string, string>>;
}

export interface RevokeTestAccountCredentialInput {
  readonly orgId: string;
  readonly sessionId: string;
  readonly actorId: string;
  readonly requestId: string;
}

export interface RevokedTestAccountCredentialResult {
  readonly sessionId: string;
  readonly revokedAt: string;
  readonly alreadyRevoked: boolean;
}
