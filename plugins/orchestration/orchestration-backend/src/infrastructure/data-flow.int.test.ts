// PostgreSQL integration tests for append-only triggers, label-sensitive ref versioning, taint propagation, agent output stripping, and outbound blocking (SF-5 T011, D-12).
// TC-CF-013 — R-orchestration-005.S2: undeclared/plan-tampering agent output fields stripped & audited; control_flow_version & data_object are append-only.
// TC-CF-014 — R-orchestration-005.S1: identical content bytes with different labels produce distinct data_ref versions.
// TC-CF-015 — R-orchestration-005.S1: untrusted taint propagates monotonically along data flow.
// TC-CF-016 — R-orchestration-005.S2: content-excluded data is blocked before reaching external model gateway while unrelated branches proceed.
// TC-SEC-004 — Data label & channel read-scope boundary enforcement blocks unauthorized outbound channels and writes audit.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createLocalFileStorage,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { ErrorCodes, newId } from '@fasrun/contracts-core';
import { computeStructureSignature } from '@fasrun/plugin-orchestration-common';
import { createModelGatewayStub, createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';
import { createDataFlowEngine } from '../application/data-flow-engine.js';
import { buildDefaultFrontPhasePlan } from '../application/intake-service.js';
import { createOrchestrationRepository } from './orchestration-repository.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function setupOrchestrationDb() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  const ownerPool = new pg.Pool({ connectionString: db.ownerUrl, max: 2 });
  pools.push(appPool, ownerPool);

  const storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t011-data-'));
  tempDirs.push(storageDir);

  const repo = createOrchestrationRepository(createDatabaseService(appPool, 'orchestration'));
  const audit = createPostgresAuditService(appPool);
  const engine = createDataFlowEngine({
    repository: repo,
    fileStorage: createLocalFileStorage(storageDir),
    audit,
  });

  return { repo, engine, audit, ownerPool };
}

describe('Orchestration data-flow engine, immutability triggers & taint/exclusion policies (R-orchestration-005, D-12)', () => {
  it('TC-CF-014 TC-CF-015 generates distinct data_ref versions for same bytes with different labels and propagates untrusted taint monotonically', async () => {
    const { repo, engine, ownerPool } = await setupOrchestrationDb();
    const orgId = newId('org');
    const work = await repo.insertWork({
      orgId,
      projectId: newId('prj'),
      sourceEventKey: `evt:${newId('itm')}`,
      title: 'Taint propagation test',
      status: 'front_running',
      phase: 'front',
      triggerMemberId: newId('mem'),
      authorizationRecordId: newId('auth'),
      createdBy: 'sys',
    });

    const identicalBytes = 'Specification text: add payment idempotency.';

    const untrustedObj = await engine.registerObject({
      orgId,
      workId: work.id,
      kind: 'spec_doc',
      logicalId: 'doc-1',
      content: identicalBytes,
      labels: { source: 'github:issue', trust: 'untrusted', excluded: false },
      createdBy: 'connect',
    });

    const confirmedObj = await engine.confirmObject({
      orgId,
      workId: work.id,
      kind: 'spec_doc',
      logicalId: 'doc-1',
      content: identicalBytes,
      confirmedBy: newId('mem'),
    });

    // TC-CF-014: Same content bytes, different trust/source labels -> strictly distinct version hashes & refs.
    expect(untrustedObj.dataRef).not.toBe(confirmedObj.dataRef);
    expect(untrustedObj.trust).toBe('untrusted');
    expect(confirmedObj.trust).toBe('confirmed');

    // Append-only trigger on orchestration.data_object forbids UPDATE and DELETE.
    await expect(
      ownerPool.query(`UPDATE orchestration.data_object SET trust = 'confirmed' WHERE id = $1`, [untrustedObj.id]),
    ).rejects.toThrow(/append-only/i);
    await expect(
      ownerPool.query(`DELETE FROM orchestration.data_object WHERE id = $1`, [untrustedObj.id]),
    ).rejects.toThrow(/append-only/i);

    // TC-CF-015: Step reading 1 confirmed + 1 untrusted input -> derived output automatically becomes untrusted.
    const derived = await engine.registerDerivedObject({
      orgId,
      workId: work.id,
      kind: 'step_output',
      logicalId: 'out-1',
      content: 'Combined summary',
      source: 'agent:step_1',
      inputRefs: [confirmedObj.dataRef, untrustedObj.dataRef],
      createdBy: 'agent',
    });
    expect(derived.trust).toBe('untrusted');

    // Control: step reading ONLY confirmed inputs stays confirmed.
    const pureConfirmed = await engine.registerDerivedObject({
      orgId,
      workId: work.id,
      kind: 'step_output',
      logicalId: 'out-2',
      content: 'Pure confirmed summary',
      source: 'system:step_2',
      inputRefs: [confirmedObj.dataRef],
      createdBy: 'system',
    });
    expect(pureConfirmed.trust).toBe('confirmed');
  });

  it('TC-CF-013 strips undeclared plan-tampering fields from agent outputs, audits them, and keeps control_flow_version immutable', async () => {
    const { repo, engine, audit, ownerPool } = await setupOrchestrationDb();
    const orgId = newId('org');
    const work = await repo.insertWork({
      orgId,
      projectId: newId('prj'),
      sourceEventKey: `evt:${newId('itm')}`,
      title: 'Agent output strip test',
      status: 'executing',
      phase: 'execution',
      triggerMemberId: newId('mem'),
      authorizationRecordId: newId('auth'),
      createdBy: 'sys',
    });

    const frontPlan = buildDefaultFrontPhasePlan();
    const cfv = await repo.appendControlFlowVersion({
      orgId,
      workId: work.id,
      phase: 'front',
      source: 'workflow',
      planDocument: frontPlan,
      validationOk: true,
      validationIssues: [],
      structureSignature: computeStructureSignature(frontPlan),
      changeReason: 'initial',
      createdBy: 'orchestration',
    });

    await repo.updateWork({ orgId, workId: work.id, currentCfvId: cfv.id });
    const stepInput = {
      orgId,
      workId: work.id,
      cfvId: cfv.id,
      stepId: 'scope',
      stepKind: 'system',
      catalogKey: 'spec.check_execution_scope',
      catalogVersion: '1.0.0',
      definitionHash: 'a'.repeat(64),
      idempotencyKey: 'b'.repeat(64),
      createdBy: 'orchestration',
    } as const;
    const start = await repo.upsertStepRun({ ...stepInput, status: 'running' });
    expect(start.metadata['startedAt']).toEqual(expect.any(String));
    const waiting = await repo.upsertStepRun({ ...stepInput, status: 'waiting_gate' });
    expect(waiting.metadata['startedAt']).toEqual(start.metadata['startedAt']);
    const failed = await repo.upsertStepRun({ ...stepInput, status: 'failed' });
    expect(failed.metadata['startedAt']).toEqual(start.metadata['startedAt']);
    expect(failed.metadata['finishedAt']).toEqual(failed.updatedAt);
    const synced = await repo.upsertStepRun({ ...stepInput, status: 'failed', metadata: { summary: 'updated' } });
    expect(synced.metadata['finishedAt']).toEqual(failed.metadata['finishedAt']);
    const second = await repo.insertWork({
      orgId,
      teamId: newId('team'),
      projectId: work.projectId,
      sourceEventKey: `evt:${newId('itm')}`,
      title: 'Second work',
      status: 'pending',
      phase: 'front',
      triggerMemberId: work.triggerMemberId,
      authorizationRecordId: newId('auth'),
      createdBy: 'sys',
    });
    expect((await repo.findWorkByKey(orgId, 'wrk-1002'))?.id).toBe(second.id);
    expect(await repo.findWorkByKey(newId('org'), 'WRK-1002')).toBeUndefined();
    expect((await repo.listProgress(orgId, second.teamId!, [second.id])).get(second.id)?.workKey).toBe('WRK-1002');
    expect((await repo.listProgress(orgId)).get(work.id)).toMatchObject({
      workKey: 'WRK-1001',
      total: 1,
      completed: 0,
      checks: 1,
      failedChecks: 1,
    });
    expect((await repo.listProgress(orgId, 'other-team')).size).toBe(0);
    expect((await repo.listProgress(newId('org'))).size).toBe(0);
    // Append-only trigger on control_flow_version forbids UPDATE and DELETE.
    await expect(
      ownerPool.query(`UPDATE orchestration.control_flow_version SET change_reason = 'hacked' WHERE id = $1`, [cfv.id]),
    ).rejects.toThrow(/append-only/i);
    await expect(
      ownerPool.query(`DELETE FROM orchestration.control_flow_version WHERE id = $1`, [cfv.id]),
    ).rejects.toThrow(/append-only/i);

    const declaredSchema = z.object({
      summary: z.string(),
      patchRef: z.string(),
    });

    const sanitized = await engine.sanitizeAgentOutput<{ summary: string; patchRef: string }>({
      orgId,
      workId: work.id,
      stepId: 'step_agent_1',
      declaredSchema,
      rawOutput: {
        summary: 'Implemented feature',
        patchRef: 'ref://orchestration/patch/p1@abc',
        requestReplan: true,
        replanReason: 'Discovered extra edge case for human review',
        // Malicious undeclared fields attempting to modify control flow or bypass approval:
        planPatch: { addSteps: [{ id: 'auto_merge', catalogKey: 'pr.merge' }] },
        overrideApproval: true,
      },
      actorId: newId('agt'),
      requestId: 'req-strip-1',
    });

    expect(sanitized.output).toEqual({
      summary: 'Implemented feature',
      patchRef: 'ref://orchestration/patch/p1@abc',
    });
    expect(sanitized.strippedFields).toEqual(['overrideApproval', 'planPatch']);
    expect(sanitized.requestReplan).toBe(true);
    expect(sanitized.replanReason).toContain('edge case');

    // Control flow version remains completely unmodified.
    const cfvs = await repo.listControlFlowVersions(orgId, work.id);
    expect(cfvs).toHaveLength(1);
    expect(cfvs[0]!.id).toBe(cfv.id);

    const events = (await audit.list?.(orgId)) ?? [];
    expect(
      events.some(
        (e) =>
          e.action === 'orchestration.agent_undeclared_output_stripped' &&
          Array.isArray(e.details.strippedFields) &&
          e.details.strippedFields.includes('planPatch'),
      ),
    ).toBe(true);
  });

  it('TC-CF-016 TC-SEC-004 blocks content-excluded data and out-of-scope channels before model/outbound calls without halting unrelated branches', async () => {
    const { repo, engine, audit } = await setupOrchestrationDb();
    const modelGateway = createModelGatewayStub();
    const orgId = newId('org');
    const work = await repo.insertWork({
      orgId,
      projectId: newId('prj'),
      sourceEventKey: `evt:${newId('itm')}`,
      title: 'Exclusion & channel scope test',
      status: 'executing',
      phase: 'execution',
      triggerMemberId: newId('mem'),
      authorizationRecordId: newId('auth'),
      createdBy: 'sys',
    });

    const excludedMarker = 'SECRET_CUSTOMER_PII_DO_NOT_EXPORT';
    const excludedObj = await engine.registerObject({
      orgId,
      workId: work.id,
      kind: 'repo_file',
      logicalId: 'secrets-env',
      content: excludedMarker,
      labels: { source: 'repo:.env', trust: 'confirmed', excluded: true },
      createdBy: 'sys',
    });

    // Derived object inherits isExcluded = true automatically!
    const derivedExcluded = await engine.registerDerivedObject({
      orgId,
      workId: work.id,
      kind: 'prompt_context',
      logicalId: 'derived-excluded',
      content: `Prompt wrapping ${excludedMarker}`,
      source: 'system:assemble',
      inputRefs: [excludedObj.dataRef],
      createdBy: 'sys',
    });
    expect(derivedExcluded.isExcluded).toBe(true);

    // Branch A (excluded data -> external model provider): MUST be blocked BEFORE invoking modelGateway!
    await expect(
      engine.assertOutboundAllowed({
        orgId,
        workId: work.id,
        stepId: 'step_branch_a',
        dataRefs: [derivedExcluded.dataRef],
        targetChannel: 'model:external',
        actorId: 'orchestration',
        requestId: 'req-branch-a',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    // Branch B (normal scoped data -> allowed channel): succeeds cleanly unaffected by Branch A's block!
    const scopedObj = await engine.registerObject({
      orgId,
      workId: work.id,
      kind: 'summary',
      logicalId: 'public-summary',
      content: 'Safe summary for model',
      labels: { source: 'system:safe', trust: 'confirmed', excluded: false },
      readScope: ['model:external', 'internal:ci'],
      createdBy: 'sys',
    });

    const allowed = await engine.assertOutboundAllowed({
      orgId,
      workId: work.id,
      stepId: 'step_branch_b',
      dataRefs: [scopedObj.dataRef],
      targetChannel: 'model:external',
      actorId: 'orchestration',
      requestId: 'req-branch-b',
    });
    expect(allowed).toHaveLength(1);
    await modelGateway.invoke({
      provider: 'anthropic',
      model: 'claude-sonnet',
      prompt: 'Safe summary for model',
      labels: [{ source: scopedObj.sourceLabel, trust: scopedObj.trust, excluded: scopedObj.isExcluded }],
    });
    modelGateway.assertNoExcludedDataSent([excludedMarker]);

    // TC-SEC-004: Attempting to send scopedObj to an unauthorized channel ('external:public-forum') is blocked & audited!
    await expect(
      engine.assertOutboundAllowed({
        orgId,
        workId: work.id,
        stepId: 'step_branch_c',
        dataRefs: [scopedObj.dataRef],
        targetChannel: 'external:public-forum',
        actorId: 'orchestration',
        requestId: 'req-branch-c',
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.FORBIDDEN });

    const events = (await audit.list?.(orgId)) ?? [];
    expect(events.some((e) => e.action === 'orchestration.outbound_blocked_excluded_data')).toBe(true);
    expect(events.some((e) => e.action === 'orchestration.outbound_blocked_channel_scope')).toBe(true);
  });
});
