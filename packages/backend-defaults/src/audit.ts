// Append-only SHA-256 hash-chained AuditService backed by governance.audit_event (SF-5 D-1, TC-SEC-008).
import type { AuditChainVerificationResult, AuditRecord, AuditService } from '@fasrun/backend-plugin-api';
import {
  AUDIT_GENESIS_HASH,
  computeAuditEventHash,
  ErrorCodes,
  FasrunError,
  isId,
  newId,
  redactSecrets,
  type AuditContext,
} from '@fasrun/contracts-core';
import type pg from 'pg';
import { ORG_SETTING_NAME } from './database.js';

interface AuditRow {
  id: string;
  org_id: string;
  seq: string | number;
  action: string;
  actor_id: string;
  actor_display: string | null;
  request_id: string;
  details: Record<string, unknown>;
  prev_hash: string;
  event_hash: string;
  created_at: Date | string;
  created_by: string;
}

function rowToRecord(row: AuditRow): AuditRecord {
  const createdAt =
    row.created_at instanceof Date ? row.created_at.toISOString() : new Date(row.created_at).toISOString();
  return {
    id: row.id,
    orgId: row.org_id,
    seq: Number(row.seq),
    action: row.action,
    actorId: row.actor_id,
    ...(row.actor_display !== null ? { actorDisplay: row.actor_display } : {}),
    requestId: row.request_id,
    details: row.details,
    prevHash: row.prev_hash,
    eventHash: row.event_hash,
    createdAt,
    createdBy: row.created_by,
  };
}

/** Verifies sequence continuity, prevHash links, and canonical SHA-256 hashes over an ordered audit chain. */
export function verifyAuditRecords(records: readonly AuditRecord[]): AuditChainVerificationResult {
  let expectedPrevHash = AUDIT_GENESIS_HASH;
  let expectedSeq = 1;

  for (const record of records) {
    if (record.seq !== expectedSeq) {
      return {
        ok: false,
        checkedCount: expectedSeq - 1,
        brokenAtSeq: record.seq,
        reason: `Expected seq ${expectedSeq} but found ${record.seq} (gap or deleted record)`,
      };
    }
    if (record.prevHash !== expectedPrevHash) {
      return {
        ok: false,
        checkedCount: expectedSeq - 1,
        brokenAtSeq: record.seq,
        reason: `prev_hash mismatch at seq ${record.seq}`,
      };
    }
    const recomputed = computeAuditEventHash({
      id: record.id,
      orgId: record.orgId,
      seq: record.seq,
      action: record.action,
      actorId: record.actorId,
      actorDisplay: record.actorDisplay ?? null,
      requestId: record.requestId,
      details: record.details,
      prevHash: record.prevHash,
      createdAt: record.createdAt,
      createdBy: record.createdBy,
    });
    if (recomputed !== record.eventHash) {
      return {
        ok: false,
        checkedCount: expectedSeq - 1,
        brokenAtSeq: record.seq,
        reason: `event_hash mismatch at seq ${record.seq} (record tampered)`,
      };
    }
    expectedPrevHash = record.eventHash;
    expectedSeq += 1;
  }

  return { ok: true, checkedCount: records.length };
}

function buildActorDisplay(context: AuditContext): string | null {
  if (context.actorDisplay) return context.actorDisplay;
  if (context.clientName) return `${context.actorId} 经 ${context.clientName}`;
  return null;
}

/** PostgreSQL-backed AuditService writing per-org (and platform) SHA-256 hash chains into governance.audit_event. */
export function createPostgresAuditService(pool: pg.Pool): AuditService {
  return {
    async record(context: AuditContext, action: string, details: Record<string, unknown> = {}): Promise<void> {
      if (!isId('org', context.orgId)) {
        throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Invalid audit organization id "${context.orgId}"`, {
          orgId: context.orgId,
        });
      }
      const redactedDetails = redactSecrets(details);
      const actorDisplay = buildActorDisplay(context);
      const id = newId('aud');
      const createdAt = new Date().toISOString();
      const createdBy = context.actorId;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT set_config($1, $2, true)', [ORG_SETTING_NAME, context.orgId]);
        await client.query("SELECT pg_advisory_xact_lock(hashtext('fasrun_audit'), hashtext($1))", [context.orgId]);

        const prevRes = await client.query<{ seq: string; event_hash: string }>(
          'SELECT seq, event_hash FROM governance.audit_event WHERE org_id = $1 ORDER BY seq DESC LIMIT 1',
          [context.orgId],
        );
        const prev = prevRes.rows[0];
        const seq = prev ? Number(prev.seq) + 1 : 1;
        const prevHash = prev ? prev.event_hash : AUDIT_GENESIS_HASH;

        const eventHash = computeAuditEventHash({
          id,
          orgId: context.orgId,
          seq,
          action,
          actorId: context.actorId,
          actorDisplay,
          requestId: context.requestId,
          details: redactedDetails,
          prevHash,
          createdAt,
          createdBy,
        });

        await client.query(
          `INSERT INTO governance.audit_event
            (id, org_id, seq, action, actor_id, actor_display, request_id, details, prev_hash, event_hash, created_at, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11::timestamptz, $12)`,
          [
            id,
            context.orgId,
            seq,
            action,
            context.actorId,
            actorDisplay,
            context.requestId,
            JSON.stringify(redactedDetails),
            prevHash,
            eventHash,
            createdAt,
            createdBy,
          ],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    async verifyChain(orgId: string): Promise<AuditChainVerificationResult> {
      const records = await this.list!(orgId, 100_000);
      return verifyAuditRecords(records);
    },

    async list(orgId: string, limit = 1000): Promise<readonly AuditRecord[]> {
      if (!isId('org', orgId)) {
        throw new FasrunError(ErrorCodes.CONFIG_INVALID, `Invalid audit organization id "${orgId}"`, { orgId });
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT set_config($1, $2, true)', [ORG_SETTING_NAME, orgId]);
        const res = await client.query<AuditRow>(
          `SELECT id, org_id, seq, action, actor_id, actor_display, request_id, details, prev_hash, event_hash, created_at, created_by
           FROM governance.audit_event
           WHERE org_id = $1
           ORDER BY seq ASC
           LIMIT $2`,
          [orgId, limit],
        );
        await client.query('COMMIT');
        return res.rows.map(rowToRecord);
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

/** In-memory hash-chained AuditService used by hosts without a direct database connection (e.g., fasrun-connect-svc). */
export function createInMemoryAuditService(): AuditService {
  const chains = new Map<string, AuditRecord[]>();

  return {
    record(context: AuditContext, action: string, details: Record<string, unknown> = {}): Promise<void> {
      const chain = chains.get(context.orgId) ?? [];
      const prev = chain[chain.length - 1];
      const seq = prev ? prev.seq + 1 : 1;
      const prevHash = prev ? prev.eventHash : AUDIT_GENESIS_HASH;
      const redactedDetails = redactSecrets(details);
      const actorDisplay = buildActorDisplay(context);
      const id = newId('aud');
      const createdAt = new Date().toISOString();
      const createdBy = context.actorId;
      const eventHash = computeAuditEventHash({
        id,
        orgId: context.orgId,
        seq,
        action,
        actorId: context.actorId,
        actorDisplay,
        requestId: context.requestId,
        details: redactedDetails,
        prevHash,
        createdAt,
        createdBy,
      });
      const entry: AuditRecord = {
        id,
        orgId: context.orgId,
        seq,
        action,
        actorId: context.actorId,
        ...(actorDisplay !== null ? { actorDisplay } : {}),
        requestId: context.requestId,
        details: redactedDetails,
        prevHash,
        eventHash,
        createdAt,
        createdBy,
      };
      chain.push(entry);
      chains.set(context.orgId, chain);
      return Promise.resolve();
    },

    verifyChain(orgId: string): Promise<AuditChainVerificationResult> {
      return Promise.resolve(verifyAuditRecords(chains.get(orgId) ?? []));
    },

    list(orgId: string, limit = 1000): Promise<readonly AuditRecord[]> {
      return Promise.resolve((chains.get(orgId) ?? []).slice(0, limit));
    },
  };
}
