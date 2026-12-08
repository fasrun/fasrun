// Unit tests for data-flow-engine taint propagation, label-versioned refs, agent output stripping, and outbound policy enforcement (SF-5 T018, R-orchestration-005).
import { createInMemoryAuditService } from '@fasrun/backend-defaults';
import type { FileStorageService } from '@fasrun/backend-plugin-api';
import { FasrunError } from '@fasrun/contracts-core';
import type { OrchestrationDataObject } from '@fasrun/plugin-orchestration-common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { OrchestrationRepository } from '../infrastructure/orchestration-repository.js';
import { computeLabeledObjectVersion, createDataFlowEngine, propagateStepLabels } from './data-flow-engine.js';

function createFakeRepoAndStorage(withPutImmutable = true) {
  const objects = new Map<string, OrchestrationDataObject>();
  const blobs = new Map<string, Uint8Array>();
  let seq = 0;

  const repository = {
    insertDataObject(input: Parameters<OrchestrationRepository['insertDataObject']>[0]) {
      seq += 1;
      const record: OrchestrationDataObject = {
        id: `dat_${seq}`,
        orgId: input.orgId,
        workId: input.workId ?? null,
        dataRef: input.dataRef,
        storageKey: input.storageKey,
        sourceLabel: input.sourceLabel,
        trust: input.trust,
        isExcluded: input.isExcluded,
        readScope: [...input.readScope],
        sizeBytes: input.sizeBytes,
        createdAt: new Date().toISOString(),
        createdBy: input.createdBy,
      };
      objects.set(`${input.orgId}:${input.dataRef}`, record);
      return Promise.resolve(record);
    },
    findDataObjectByRef(orgId: string, dataRef: string) {
      return Promise.resolve(objects.get(`${orgId}:${dataRef}`));
    },
  } as unknown as OrchestrationRepository;

  const fileStorage: FileStorageService = {
    put(key, bytes) {
      blobs.set(key, typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes);
      return Promise.resolve();
    },
    get(key) {
      return Promise.resolve(blobs.get(key));
    },
    ...(withPutImmutable
      ? {
          putImmutable(bytes: Uint8Array) {
            const key = `imm/${blobs.size + 1}`;
            blobs.set(key, bytes);
            return Promise.resolve({ key, sha256: `hash_${blobs.size}`, sizeBytes: bytes.byteLength });
          },
        }
      : {}),
  };

  const audit = createInMemoryAuditService();
  return { repository, fileStorage, audit, blobs };
}

describe('DataFlowEngine unit & branch coverage (SF-5 T018)', () => {
  it('computes label-sensitive hashes and propagates untrusted/excluded/readScope monotonically', () => {
    const bytes = new TextEncoder().encode('same-bytes');
    const v1 = computeLabeledObjectVersion(bytes, { source: 'ticket', trust: 'untrusted', excluded: false });
    const v2 = computeLabeledObjectVersion(bytes, {
      source: 'ticket',
      trust: 'confirmed',
      excluded: false,
      readScope: ['b', 'a'],
    });
    expect(v1).not.toBe(v2);

    // Empty inputs default to untrusted, non-excluded, empty readScope.
    expect(propagateStepLabels([], 'step.empty')).toEqual({
      source: 'step.empty',
      trust: 'untrusted',
      excluded: false,
      readScope: [],
    });

    // All confirmed + overlapping scopes -> confirmed + intersection.
    expect(
      propagateStepLabels(
        [
          { trust: 'confirmed', isExcluded: false, readScope: ['internal', 'model_a'] },
          { trust: 'confirmed', isExcluded: false, readScope: ['model_a', 'github'] },
        ],
        'step.merge',
      ),
    ).toEqual({
      source: 'step.merge',
      trust: 'confirmed',
      excluded: false,
      readScope: ['model_a'],
    });

    // Any untrusted or excluded taints output monotonically.
    expect(
      propagateStepLabels(
        [
          { trust: 'confirmed', isExcluded: false, readScope: [] },
          { trust: 'untrusted', isExcluded: true, readScope: ['internal'] },
        ],
        'step.taint',
      ),
    ).toEqual({
      source: 'step.taint',
      trust: 'untrusted',
      excluded: true,
      readScope: ['internal'],
    });
  });

  it('registers, reads, confirms, derives, sanitizes, and enforces outbound checks across all error/success paths', async () => {
    // 1) Fallback storage without putImmutable + Uint8Array content + custom plugin.
    const fallbackCtx = createFakeRepoAndStorage(false);
    const fallbackEngine = createDataFlowEngine(fallbackCtx);
    const binObj = await fallbackEngine.registerObject({
      orgId: 'org_1',
      plugin: 'spec',
      kind: 'draft',
      logicalId: 'doc-1',
      content: new Uint8Array([1, 2, 3]),
      labels: { source: 'spec:draft', trust: 'untrusted', excluded: false },
      createdBy: 'mem_1',
    });
    expect(binObj.dataRef).toContain('ref://spec/draft/doc-1@');
    const loaded = await fallbackEngine.readObject('org_1', binObj.dataRef);
    expect(loaded.content).toEqual(new Uint8Array([1, 2, 3]));

    // Missing dataRef and missing underlying blob both throw NOT_FOUND.
    await expect(fallbackEngine.readObject('org_1', 'ref://missing/x/1@abc')).rejects.toThrowError(FasrunError);
    fallbackCtx.blobs.delete(binObj.storageKey);
    await expect(fallbackEngine.readObject('org_1', binObj.dataRef)).rejects.toThrowError(FasrunError);

    // 2) Full engine with putImmutable.
    const ctx = createFakeRepoAndStorage(true);
    const engine = createDataFlowEngine(ctx);

    const confirmedNoScope = await engine.confirmObject({
      orgId: 'org_1',
      workId: 'wrk_1',
      kind: 'spec',
      logicalId: 'req-1',
      content: 'confirmed spec',
      confirmedBy: 'mem_reviewer',
    });
    expect(confirmedNoScope.trust).toBe('confirmed');

    const confirmedScoped = await engine.confirmObject({
      orgId: 'org_1',
      workId: 'wrk_1',
      kind: 'spec',
      logicalId: 'req-2',
      content: 'scoped spec',
      readScope: ['model_gateway'],
      confirmedBy: 'mem_reviewer',
    });
    expect(confirmedScoped.readScope).toEqual(['model_gateway']);

    const excludedObj = await engine.registerObject({
      orgId: 'org_1',
      workId: 'wrk_1',
      kind: 'secret',
      logicalId: 'env-1',
      content: 'SECRET_TOKEN=xyz',
      labels: { source: 'repo:excluded', trust: 'untrusted', excluded: true },
      readScope: ['internal_only'],
      createdBy: 'system',
    });

    // Derive from confirmed + missing input ref error path.
    const derived = await engine.registerDerivedObject({
      orgId: 'org_1',
      workId: 'wrk_1',
      kind: 'artifact',
      logicalId: 'art-1',
      content: 'derived output',
      inputRefs: [confirmedNoScope.dataRef, confirmedScoped.dataRef],
      source: 'step:build',
      createdBy: 'system',
    });
    expect(derived.trust).toBe('confirmed');
    expect(derived.readScope).toEqual(['model_gateway']);

    await expect(
      engine.registerDerivedObject({
        orgId: 'org_1',
        workId: 'wrk_1',
        kind: 'artifact',
        logicalId: 'art-2',
        content: 'fail',
        inputRefs: ['ref://missing/a/b@0'],
        source: 'step:build',
        createdBy: 'system',
      }),
    ).rejects.toThrowError(FasrunError);

    // Agent output sanitization: strips undeclared keys (auditing), keeps declared keys, extracts requestReplan/replanReason.
    const schema = z.object({ summary: z.string() });
    const sanitized1 = await engine.sanitizeAgentOutput({
      orgId: 'org_1',
      workId: 'wrk_1',
      stepId: 'step_agent',
      rawOutput: {
        summary: 'done',
        overridePlan: ['evil'],
        requestReplan: true,
        replanReason: '  need extra check  ',
      },
      declaredSchema: schema,
      actorId: 'agt_1',
      requestId: 'req_1',
    });
    expect(sanitized1.output).toEqual({ summary: 'done' });
    expect(sanitized1.strippedFields).toEqual(['overridePlan']);
    expect(sanitized1.requestReplan).toBe(true);
    expect(sanitized1.replanReason).toBe('need extra check');

    // Clean agent output with whitespace-only replanReason does not emit audit or replanReason.
    const sanitized2 = await engine.sanitizeAgentOutput({
      orgId: 'org_1',
      workId: 'wrk_1',
      stepId: 'step_agent',
      rawOutput: { summary: 'clean', requestReplan: false, replanReason: '   ' },
      declaredSchema: schema,
      actorId: 'agt_1',
      requestId: 'req_2',
    });
    expect(sanitized2.strippedFields).toEqual([]);
    expect(sanitized2.replanReason).toBeUndefined();

    // Outbound checks: allowed channel, missing ref, excluded ref, out-of-scope channel.
    const allowed = await engine.assertOutboundAllowed({
      orgId: 'org_1',
      workId: 'wrk_1',
      stepId: 'step_out',
      dataRefs: [confirmedNoScope.dataRef, confirmedScoped.dataRef],
      targetChannel: 'model_gateway',
      actorId: 'agt_1',
      requestId: 'req_3',
    });
    expect(allowed).toHaveLength(2);

    await expect(
      engine.assertOutboundAllowed({
        orgId: 'org_1',
        workId: 'wrk_1',
        stepId: 'step_out',
        dataRefs: ['ref://missing/x/y@0'],
        targetChannel: 'model_gateway',
        actorId: 'agt_1',
        requestId: 'req_4',
      }),
    ).rejects.toThrowError(FasrunError);

    await expect(
      engine.assertOutboundAllowed({
        orgId: 'org_1',
        workId: 'wrk_1',
        stepId: 'step_out',
        dataRefs: [excludedObj.dataRef],
        targetChannel: 'model_gateway',
        actorId: 'agt_1',
        requestId: 'req_5',
      }),
    ).rejects.toThrowError(FasrunError);

    await expect(
      engine.assertOutboundAllowed({
        orgId: 'org_1',
        workId: 'wrk_1',
        stepId: 'step_out',
        dataRefs: [confirmedScoped.dataRef],
        targetChannel: 'public_github',
        actorId: 'agt_1',
        requestId: 'req_6',
      }),
    ).rejects.toThrowError(FasrunError);
  });
});
