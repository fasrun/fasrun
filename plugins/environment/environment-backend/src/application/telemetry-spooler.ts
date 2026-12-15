// Disk-backed offline telemetry spooler with priority eviction (debug/info first, preserving error & spans) and mTLS stream replay for FASRUN-NODE-SVC (SF-7 T006, D-6, R-insight-001.S2).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assertTelemetrySafePayload,
  TelemetryEnvelopeSchema,
  type TelemetryEnvelope,
} from '@fasrun/plugin-insight-common';
import type { TelemetrySink } from '@fasrun/plugin-insight-node';

/** Default 1 GiB disk spool budget per R-insight-001. */
export const DEFAULT_TELEMETRY_SPOOL_MAX_BYTES = 1024 * 1024 * 1024;
export const TELEMETRY_SPOOL_FILENAME = 'telemetry-spool.jsonl';

/**
 * Eviction priority (lower number is evicted FIRST when over byte budget):
 * 0 = debug log, 1 = info log, 2 = warn log or metric, 3 = error/fatal log or trace span (preserved).
 */
export type TelemetryEvictionPriority = 0 | 1 | 2 | 3;

export interface SpooledTelemetryEntry {
  readonly spoolSeq: number;
  readonly priority: TelemetryEvictionPriority;
  readonly bytes: number;
  readonly envelope: TelemetryEnvelope;
}

export interface TelemetryStreamTransport {
  isConnected(): boolean;
  sendTelemetry(envelope: TelemetryEnvelope, spoolSeq: number): void;
}

export interface TelemetrySpoolStats {
  readonly bufferedCount: number;
  readonly bufferedBytes: number;
  readonly maxBytes: number;
  readonly sentDirectCount: number;
  readonly replayedCount: number;
  readonly evictedDebugCount: number;
  readonly evictedInfoCount: number;
  readonly evictedWarnOrMetricCount: number;
  readonly evictedHighPriorityCount: number;
  readonly spoolFilePath: string;
}

export interface NodeTelemetrySpoolerOptions {
  readonly spoolDir: string;
  readonly maxBytes?: number;
  readonly transport?: TelemetryStreamTransport;
}

export interface NodeTelemetrySpooler extends TelemetrySink {
  setTransport(transport: TelemetryStreamTransport | undefined): void;
  enqueue(envelope: TelemetryEnvelope): { readonly deliveredImmediately: boolean; readonly spoolSeq: number };
  flush(): { readonly flushedCount: number; readonly remainingCount: number };
  listBuffered(): readonly SpooledTelemetryEntry[];
  getStats(): TelemetrySpoolStats;
}

export function classifyTelemetryPriority(envelope: TelemetryEnvelope): TelemetryEvictionPriority {
  if (envelope.kind === 'span') return 3;
  if (envelope.kind === 'metric') return 2;
  switch (envelope.data.level) {
    case 'debug':
      return 0;
    case 'info':
      return 1;
    case 'warn':
      return 2;
    case 'error':
    case 'fatal':
      return 3;
  }
}

function serializeEntry(entry: SpooledTelemetryEntry): string {
  return `${JSON.stringify(entry)}\n`;
}

/** Creates a disk-backed offline telemetry spooler reusing the existing outbound mTLS gRPC node stream (R-insight-001.S2). */
export function createNodeTelemetrySpooler(options: NodeTelemetrySpoolerOptions): NodeTelemetrySpooler {
  const maxBytes = Math.max(256, options.maxBytes ?? DEFAULT_TELEMETRY_SPOOL_MAX_BYTES);
  mkdirSync(options.spoolDir, { recursive: true });
  const spoolFilePath = join(options.spoolDir, TELEMETRY_SPOOL_FILENAME);
  const tmpFilePath = `${spoolFilePath}.tmp`;

  let transport: TelemetryStreamTransport | undefined = options.transport;
  let nextSeq = 1;
  let bufferedBytes = 0;
  let sentDirectCount = 0;
  let replayedCount = 0;
  let evictedDebugCount = 0;
  let evictedInfoCount = 0;
  let evictedWarnOrMetricCount = 0;
  let evictedHighPriorityCount = 0;
  const entries: SpooledTelemetryEntry[] = [];

  // Recover any previously spooled offline telemetry on startup.
  if (existsSync(spoolFilePath)) {
    const raw = readFileSync(spoolFilePath, 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as Partial<SpooledTelemetryEntry>;
        const envelope = TelemetryEnvelopeSchema.parse(parsed.envelope);
        const spoolSeq = typeof parsed.spoolSeq === 'number' && parsed.spoolSeq > 0 ? parsed.spoolSeq : nextSeq++;
        if (spoolSeq >= nextSeq) nextSeq = spoolSeq + 1;
        const priority = classifyTelemetryPriority(envelope);
        const rawBytes = Buffer.byteLength(`${trimmed}\n`, 'utf8');
        entries.push({ spoolSeq, priority, bytes: rawBytes, envelope });
        bufferedBytes += rawBytes;
      } catch {
        // Ignore corrupted partial line at tail from abrupt power loss.
      }
    }
  }

  const persist = (): void => {
    const body = entries.map(serializeEntry).join('');
    writeFileSync(tmpFilePath, body, 'utf8');
    renameSync(tmpFilePath, spoolFilePath);
  };

  const evictToBudget = (): void => {
    while (bufferedBytes > maxBytes && entries.length > 0) {
      let victimIndex = -1;
      for (const targetPriority of [0, 1, 2, 3] as const) {
        victimIndex = entries.findIndex((e) => e.priority === targetPriority);
        if (victimIndex !== -1) break;
      }
      if (victimIndex === -1) break;
      const [removed] = entries.splice(victimIndex, 1);
      if (!removed) break;
      bufferedBytes = Math.max(0, bufferedBytes - removed.bytes);
      if (removed.priority === 0) evictedDebugCount += 1;
      else if (removed.priority === 1) evictedInfoCount += 1;
      else if (removed.priority === 2) evictedWarnOrMetricCount += 1;
      else evictedHighPriorityCount += 1;
    }
  };

  const flushInternal = (): { readonly flushedCount: number; readonly remainingCount: number } => {
    if (!transport || !transport.isConnected() || entries.length === 0) {
      return { flushedCount: 0, remainingCount: entries.length };
    }
    let flushedCount = 0;
    while (entries.length > 0 && transport.isConnected()) {
      const entry = entries[0];
      if (!entry) break;
      try {
        transport.sendTelemetry(entry.envelope, entry.spoolSeq);
        entries.shift();
        bufferedBytes = Math.max(0, bufferedBytes - entry.bytes);
        flushedCount += 1;
        replayedCount += 1;
      } catch {
        break;
      }
    }
    persist();
    return { flushedCount, remainingCount: entries.length };
  };

  const enqueueInternal = (
    rawEnvelope: TelemetryEnvelope,
  ): { readonly deliveredImmediately: boolean; readonly spoolSeq: number } => {
    assertTelemetrySafePayload(rawEnvelope);
    const envelope = TelemetryEnvelopeSchema.parse(rawEnvelope);
    const spoolSeq = nextSeq++;

    if (transport && transport.isConnected()) {
      if (entries.length > 0) {
        flushInternal();
      }
      if (entries.length === 0 && transport.isConnected()) {
        try {
          transport.sendTelemetry(envelope, spoolSeq);
          sentDirectCount += 1;
          return { deliveredImmediately: true, spoolSeq };
        } catch {
          // Fall through to disk spool if socket closed mid-write.
        }
      }
    }

    const priority = classifyTelemetryPriority(envelope);
    const placeholder: SpooledTelemetryEntry = { spoolSeq, priority, bytes: 0, envelope };
    const lineBytes = Buffer.byteLength(serializeEntry(placeholder), 'utf8');
    const entry: SpooledTelemetryEntry = { spoolSeq, priority, bytes: lineBytes, envelope };
    entries.push(entry);
    bufferedBytes += lineBytes;
    evictToBudget();
    persist();
    return { deliveredImmediately: false, spoolSeq };
  };

  return {
    setTransport(nextTransport) {
      transport = nextTransport;
    },
    enqueue: enqueueInternal,
    emit(envelope) {
      enqueueInternal(envelope);
    },
    flush: flushInternal,
    listBuffered() {
      return [...entries];
    },
    getStats() {
      return {
        bufferedCount: entries.length,
        bufferedBytes,
        maxBytes,
        sentDirectCount,
        replayedCount,
        evictedDebugCount,
        evictedInfoCount,
        evictedWarnOrMetricCount,
        evictedHighPriorityCount,
        spoolFilePath,
      };
    },
  };
}
