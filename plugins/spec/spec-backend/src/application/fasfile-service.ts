// Work baseline-commit Fasfile snapshot, security non-loosening validation, and pre_confirm_domains routing (SF-5 T015, D-14, R-spec-007, TC-SPEC-018, TC-SPEC-019, TC-SPC-001).
import type { AuditService, FileStorageService } from '@fasrun/backend-plugin-api';
import { canonicalJson, ErrorCodes, FasrunError, sha256Hex } from '@fasrun/contracts-core';
import {
  buildFasfileConstraintsSummary,
  matchPreConfirmDomains,
  parseAndValidateFasfile,
  type FasfileDocument,
  type OrgSecurityPolicyBaseline,
  type PreConfirmDomainMatchResult,
} from '@fasrun/plugin-spec-common';

export interface WorkExecutionConstraints {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly baselineCommitSha: string;
  readonly dataRef: string;
  readonly summary: string;
  readonly fasfile: FasfileDocument;
}

export interface FasfileBaselineSnapshot {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly baselineCommitSha: string;
  readonly dataRef: string;
  readonly storageKey: string;
  readonly fasfile: FasfileDocument;
  readonly capturedAt: string;
}

export interface SnapshotBaselineFasfileInput {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly baselineCommitSha: string;
  readonly fasfileYaml: string;
  readonly orgSecurityPolicy?: OrgSecurityPolicyBaseline;
  readonly actorId: string;
  readonly requestId: string;
}

export interface FasfileBaselineService {
  /** Validates and pins a work's baseline-commit Fasfile as an immutable dataRef; rejects any security loosening. */
  snapshotBaselineFasfile(input: SnapshotBaselineFasfileInput): Promise<FasfileBaselineSnapshot>;

  /** Returns the immutable Fasfile snapshot pinned at the work's start commit (unaffected by later main-branch edits). */
  getWorkBaselineFasfile(orgId: string, workId: string): Promise<FasfileBaselineSnapshot | undefined>;

  /** Evaluates `pre_confirm_domains` against the work's pinned baseline Fasfile snapshot. */
  resolvePreConfirmRouting(
    orgId: string,
    workId: string,
    target: {
      readonly changedPaths?: readonly string[];
      readonly tags?: readonly string[];
      readonly specText?: string;
    },
  ): Promise<PreConfirmDomainMatchResult>;

  /** Builds structured execution-time constraints summary from the work's pinned baseline Fasfile (SF-6 T009, D-9, R-spec-008.S1). */
  buildWorkExecutionConstraints(orgId: string, workId: string): Promise<WorkExecutionConstraints | undefined>;
}

const EMPTY_MATCH: PreConfirmDomainMatchResult = {
  matchedDomains: [],
  requiredReviewers: [],
  requiredRoles: [],
};

export function createFasfileBaselineService(options: {
  readonly fileStorage: FileStorageService;
  readonly audit: AuditService;
  readonly clock?: () => Date;
}): FasfileBaselineService {
  const clock = options.clock ?? (() => new Date());
  const snapshotKey = (orgId: string, workId: string) => `spec/${orgId}/fasfile_work_pointer/${workId}.json`;

  async function readWorkSnapshot(orgId: string, workId: string): Promise<FasfileBaselineSnapshot | undefined> {
    const pointerBytes = await options.fileStorage.get(snapshotKey(orgId, workId));
    if (!pointerBytes) return undefined;
    const pointer = JSON.parse(Buffer.from(pointerBytes).toString('utf8')) as {
      readonly storageKey: string;
    };
    const payloadBytes = await options.fileStorage.get(pointer.storageKey);
    if (!payloadBytes) return undefined;
    return JSON.parse(Buffer.from(payloadBytes).toString('utf8')) as FasfileBaselineSnapshot;
  }

  return {
    async snapshotBaselineFasfile(input) {
      // If this work already pinned its baseline Fasfile, return the immutable baseline snapshot (baseline version isolation, TC-SPEC-019).
      const existing = await readWorkSnapshot(input.orgId, input.workId);
      if (existing) {
        return existing;
      }

      const validation = parseAndValidateFasfile(input.fasfileYaml, input.orgSecurityPolicy);
      if (!validation.ok) {
        await options.audit.record(
          { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
          'spec.fasfile_validation_rejected',
          {
            workId: input.workId,
            repo: input.repo,
            baselineCommitSha: input.baselineCommitSha,
            issues: validation.issues,
          },
        );
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Fasfile validation failed: ${validation.issues.map((i) => `[${i.code}] ${i.message}`).join('; ')}`,
          {
            problemCode: 'spec.fasfile_invalid',
            issues: validation.issues,
          },
        );
      }

      const capturedAt = clock().toISOString();
      const canonicalPayload = canonicalJson({
        repo: input.repo,
        baselineCommitSha: input.baselineCommitSha,
        fasfile: validation.document,
      });
      const digest = sha256Hex(new TextEncoder().encode(canonicalPayload));
      const dataRef = `ref://spec/fasfile_baseline/${input.workId}@${digest.slice(0, 16)}`;
      const storageKey = `spec/${input.orgId}/fasfile_baseline/${input.workId}/${digest}.json`;

      const snapshot: FasfileBaselineSnapshot = {
        orgId: input.orgId,
        workId: input.workId,
        repo: input.repo,
        baselineCommitSha: input.baselineCommitSha,
        dataRef,
        storageKey,
        fasfile: validation.document,
        capturedAt,
      };

      await options.fileStorage.put(storageKey, new TextEncoder().encode(canonicalJson(snapshot)));
      await options.fileStorage.put(
        snapshotKey(input.orgId, input.workId),
        new TextEncoder().encode(canonicalJson({ storageKey, dataRef, baselineCommitSha: input.baselineCommitSha })),
      );

      await options.audit.record(
        { orgId: input.orgId, actorId: input.actorId, requestId: input.requestId },
        'spec.fasfile_baseline_snapshotted',
        {
          workId: input.workId,
          repo: input.repo,
          baselineCommitSha: input.baselineCommitSha,
          dataRef,
        },
      );

      return snapshot;
    },

    async getWorkBaselineFasfile(orgId, workId) {
      return readWorkSnapshot(orgId, workId);
    },

    async resolvePreConfirmRouting(orgId, workId, target) {
      const snapshot = await readWorkSnapshot(orgId, workId);
      if (!snapshot) return EMPTY_MATCH;
      return matchPreConfirmDomains(snapshot.fasfile, target);
    },

    async buildWorkExecutionConstraints(orgId, workId) {
      const snapshot = await readWorkSnapshot(orgId, workId);
      if (!snapshot) return undefined;
      return {
        orgId: snapshot.orgId,
        workId: snapshot.workId,
        repo: snapshot.repo,
        baselineCommitSha: snapshot.baselineCommitSha,
        dataRef: snapshot.dataRef,
        summary: buildFasfileConstraintsSummary(snapshot.fasfile, {
          repo: snapshot.repo,
          baselineCommitSha: snapshot.baselineCommitSha,
        }),
        fasfile: snapshot.fasfile,
      };
    },
  };
}
