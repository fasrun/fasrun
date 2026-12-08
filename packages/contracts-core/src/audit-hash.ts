// Deterministic SHA-256 hash chain for append-only audit events (SF-5 D-1, TC-SEC-008).
import { canonicalJson, sha256Hex } from './data-ref.js';

export const AUDIT_GENESIS_HASH = '0'.repeat(64);

export interface AuditHashInput {
  readonly id: string;
  readonly orgId: string;
  readonly seq: number;
  readonly action: string;
  readonly actorId: string;
  readonly actorDisplay?: string | null;
  readonly requestId: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly prevHash: string;
  readonly createdAt: string;
  readonly createdBy: string;
}

/** Computes the canonical SHA-256 hex digest linking an audit event to `prevHash`. */
export function computeAuditEventHash(input: AuditHashInput): string {
  const payload = canonicalJson({
    id: input.id,
    orgId: input.orgId,
    seq: input.seq,
    action: input.action,
    actorId: input.actorId,
    actorDisplay: input.actorDisplay ?? null,
    requestId: input.requestId,
    details: input.details,
    prevHash: input.prevHash,
    createdAt: input.createdAt,
    createdBy: input.createdBy,
  });
  return sha256Hex(new TextEncoder().encode(payload));
}
