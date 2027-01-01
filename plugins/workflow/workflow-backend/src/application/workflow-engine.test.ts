import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { WorkflowGraphEventSchema, type WorkflowGraphEvent } from '@fasrun/plugin-workflow-common';
import { createStepCatalogRegistry, type StepCatalogEntry, type WorkflowStepInput } from '@fasrun/plugin-workflow-node';
import { describe, it, expect, vi } from 'vitest';
import { createWorkflowEngine } from './workflow-engine.js';

const input: WorkflowStepInput = {
  runId: 'run_a',
  step: { id: 'gate', catalogKey: 'test.gate', catalogVersion: '1.0.0' },
  context: {
    orgId: 'org_a',
    actorId: 'alice',
    workId: 'w',
    requestId: 'req',
    inputs: { password: 'secret' },
    inputLabels: { password: { source: 'webhook', excluded: true, trust: 'untrusted', readScope: ['internal'] } },
  },
};
const token = 'private-wait-token';
const entry: StepCatalogEntry = {
  key: 'test.gate',
  version: '1.0.0',
  kind: 'human_gate',
  execute: () =>
    Promise.resolve({
      outputs: {},
      status: 'waiting',
      wait: { kind: 'human', waitToken: token, summary: 'secret' },
    }),
  resume: () => Promise.resolve({ outputs: { approved: true } }),
};
function setup(override: Partial<StepCatalogEntry> = {}) {
  const catalog = createStepCatalogRegistry();
  catalog.registerStep({ ...entry, ...override });
  const time = Date.now();
  const engine = createWorkflowEngine({ stepCatalog: catalog, now: () => time });
  const events: WorkflowGraphEvent[] = [];
  engine.subscribeEvents(() => {
    throw new Error('unavailable observer');
  });
  const off = engine.subscribeEvents((e) => events.push(WorkflowGraphEventSchema.parse(e)));
  return { engine, events, catalog, off, time };
}

describe('workflow instruction lifecycle', () => {
  it('pins resume to the original version, preserves labels, isolates tenants and atomically consumes a token once', async () => {
    const execute = vi.fn<StepCatalogEntry['execute']>((ctx) => entry.execute(ctx));
    const resume = vi.fn<NonNullable<StepCatalogEntry['resume']>>((ctx) => entry.resume!(ctx));
    const { engine, catalog, events, off } = setup({ execute, resume });
    const result = await engine.executeStepWithResume(input);
    expect(result).toEqual({
      status: 'waiting',
      checkpoint: {
        orgId: 'org_a',
        runId: 'run_a',
        stepId: 'gate',
        waitKind: 'human',
        waitToken: token,
        catalogKey: 'test.gate',
        catalogVersion: '1.0.0',
      },
    });
    expect(execute.mock.calls[0]?.[0].inputLabels).toEqual(input.context.inputLabels);
    catalog.registerStep({
      ...entry,
      version: '2.0.0',
      resume: () => Promise.reject(new Error('wrong version')),
    });
    await expect(engine.resumeWait('org_b', token, {}, 'bob')).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });
    const one = engine.resumeWait('org_a', token, { key: 'secret' }, 'bob');
    await expect(engine.resumeWait('org_a', token, {}, 'bob')).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    expect(await one).toEqual({ status: 'resolved', outputs: { approved: true } });
    expect(resume).toHaveBeenCalledTimes(1);
    expect(resume).toHaveBeenCalledWith({
      ...input.context,
      stepId: 'gate',
      waitToken: token,
      resumedBy: 'bob',
      resumePayload: { key: 'secret' },
    });
    expect(events.map((e) => e.type)).toEqual([
      'run_started',
      'node_started',
      'node_waiting',
      'node_resumed',
      'node_succeeded',
      'run_finished',
    ]);
    expect(JSON.stringify(events)).not.toMatch(/secret|private-wait-token|password/);
    off();
    engine.createWaitCheckpoint(
      { ...input, context: { ...input.context, orgId: 'org_b' } },
      { kind: 'timer', waitToken: token },
    );
    expect(events).toHaveLength(6);
    expect(() => engine.createWaitCheckpoint({ ...input, runId: 'new' }, { kind: 'human', waitToken: token })).toThrow(
      /already used/,
    );
  });
  it('allows a second wait only on a fresh token and keeps the original labels across resumptions', async () => {
    const { engine, events } = setup({
      resume(ctx) {
        if (ctx.waitToken === token) {
          const labels = ctx.inputLabels.password!;
          labels.trust = 'confirmed';
          return Promise.resolve({ outputs: {}, status: 'waiting', wait: { kind: 'webhook', waitToken: 'fresh' } });
        }
        return Promise.resolve({ outputs: { trust: ctx.inputLabels.password!.trust } });
      },
    });
    await engine.executeStepWithResume(input);
    expect(await engine.resumeWait('org_a', token, {}, 'bob')).toMatchObject({
      status: 'waiting',
      checkpoint: { waitToken: 'fresh' },
    });
    await expect(engine.resumeWait('org_a', token, {}, 'bob')).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    expect(await engine.resumeWait('org_a', 'fresh', {}, 'bob')).toEqual({
      status: 'resolved',
      outputs: { trust: 'untrusted' },
    });
    expect(events.map((e) => e.type)).toEqual([
      'run_started',
      'node_started',
      'node_waiting',
      'node_resumed',
      'node_waiting',
      'node_resumed',
      'node_succeeded',
      'run_finished',
    ]);
  });

  it('refuses expiry at the deadline and missing resume implementations', async () => {
    const { engine, events, time } = setup();
    const record = engine.createWaitCheckpoint(input, { kind: 'timer', timeoutAt: new Date(time).toISOString() });
    await expect(engine.resumeWait('org_a', record.waitToken, {}, 'bob')).rejects.toMatchObject({
      code: ErrorCodes.PRECONDITION_FAILED,
    });
    expect(events.at(-1)).toMatchObject({ type: 'run_finished', status: 'failed' });
    const catalog = createStepCatalogRegistry();
    catalog.registerStep({
      key: entry.key,
      version: entry.version,
      kind: entry.kind,
      execute: (ctx) => entry.execute(ctx),
    });
    const legacy = createWorkflowEngine({ stepCatalog: catalog });
    await legacy.executeStepWithResume(input);
    await expect(legacy.resumeWait('org_a', token, {}, 'bob')).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
    });
  });
  it('classifies transient failures and returns configured defaults without exception data', async () => {
    const { engine, events } = setup({
      execute: () => Promise.reject(new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, 'secret', { stack: 'secret' })),
    });
    const result = await engine.executeStepWithResume({
      ...input,
      step: { ...input.step, errorStrategy: { mode: 'default_value', defaultOutputs: { fallback: true } } },
    });
    expect(result).toEqual({
      status: 'resolved',
      outputs: { fallback: true },
      errorCode: ErrorCodes.UPSTREAM_UNAVAILABLE,
      errorKind: 'transient',
    });
    expect(events.at(-2)).toMatchObject({ type: 'node_failed', errorKind: 'transient' });
    expect(JSON.stringify([result, events])).not.toContain('secret');
  });
  it('routes permanent resume failures to the declared branch without exposing raw codes', async () => {
    const { engine, events } = setup({
      resume: () => Promise.reject(Object.assign(new Error('secret'), { code: 'secret' })),
    });
    await engine.executeStepWithResume({
      ...input,
      step: { ...input.step, errorStrategy: { mode: 'fail_branch', targetStepId: 'fallback' } },
    });
    const result = await engine.resumeWait('org_a', token, {}, 'bob');
    expect(result).toEqual({
      status: 'failed',
      errorCode: 'WORKFLOW_STEP_FAILED',
      errorKind: 'permanent',
      targetStepId: 'fallback',
    });
    expect(events.slice(-3).map((e) => e.type)).toEqual(['node_resumed', 'node_failed', 'run_finished']);
    expect(JSON.stringify(events)).not.toContain('secret');
  });
  it('rejects invalid waits, handles explicit failures and accepts status-less legacy results', async () => {
    for (const response of [
      { status: 'waiting' as const, outputs: {} },
      { status: 'failed' as const, outputs: { secret: true } },
    ]) {
      const { engine } = setup({ execute: () => Promise.resolve(response) });
      expect(await engine.executeStepWithResume(input)).toMatchObject({ status: 'failed', errorKind: 'permanent' });
    }
    const { engine } = setup({ execute: () => Promise.resolve({ outputs: { ok: true } }) });
    expect(await engine.executeStepWithResume(input)).toEqual({ status: 'resolved', outputs: { ok: true } });
    await expect(engine.executeStepWithResume(input)).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
  });
  it('checks tenant and run ownership and separates unpause from token consumption', async () => {
    const { engine } = setup();
    await engine.executeStepWithResume(input);
    const command = (type: 'pause' | 'resume') => engine.sendCommand('org_a', 'run_a', { type });
    await expect(engine.sendCommand('org_b', 'run_a', { type: 'pause' })).rejects.toMatchObject({
      code: ErrorCodes.NOT_FOUND,
    });
    for (let i = 0; i < 2; i++) expect(await command('pause')).toEqual({ status: 'paused' });
    await expect(engine.resumeWait('org_a', token, {}, 'bob')).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    engine.createWaitCheckpoint({ ...input, runId: 'other' }, { kind: 'webhook', waitToken: 'other' });
    await expect(engine.sendCommand('org_a', 'other', { type: 'resume', waitToken: token })).rejects.toMatchObject({
      code: ErrorCodes.CONFLICT,
    });
    for (let i = 0; i < 2; i++) expect(await command('resume')).toEqual({ status: 'waiting' });
    expect(await engine.sendCommand('org_a', 'run_a', { type: 'resume', waitToken: token })).toMatchObject({
      status: 'resolved',
    });
    await expect(command('pause')).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
  });
  it('aborts only once, invalidates the checkpoint and never emits the abort reason', async () => {
    const { engine, events } = setup();
    await engine.executeStepWithResume(input);
    for (let i = 0; i < 2; i++)
      expect(await engine.sendCommand('org_a', 'run_a', { type: 'abort', reason: 'secret' })).toEqual({
        status: 'aborted',
      });
    await expect(engine.resumeWait('org_a', token, {}, 'bob')).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    expect(events.filter((e) => e.type === 'run_finished')).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain('secret');
  });
  it('holds an in-flight result while paused and discards it on abort', async () => {
    const { engine, events } = setup({ execute: () => Promise.resolve({ outputs: {} }) });
    const result = engine.executeStepWithResume(input);
    await engine.sendCommand('org_a', 'run_a', { type: 'pause' });
    expect(events.at(-1)?.type).toBe('node_started');
    await engine.sendCommand('org_a', 'run_a', { type: 'abort' });
    await expect(result).rejects.toMatchObject({ code: ErrorCodes.CONFLICT });
    expect(events.map((e) => e.type)).toEqual(['run_started', 'node_started', 'run_finished']);
  });
});
