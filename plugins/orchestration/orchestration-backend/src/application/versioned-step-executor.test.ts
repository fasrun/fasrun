import { expect, it, vi } from 'vitest';
import type { DurableStepExecutionContext } from '../infrastructure/runtime/durable-runtime.js';
import { createStepCatalogRegistry } from './catalog-registry.js';
import { resolveInputLabels, resolveStepInputs } from './step-inputs.js';
import { createVersionedStepExecutor } from './versioned-step-executor.js';

const ctx: DurableStepExecutionContext = {
  orgId: 'org-a',
  workId: 'work',
  cfvId: 'cfv',
  versionNumber: 1,
  definitionHash: 'definition',
  idempotencyKey: 'key',
  replayMode: false,
  step: {
    id: 'target',
    kind: 'system',
    catalogKey: 'sys.target',
    catalogVersion: '1.0.0',
    dependsOn: ['upstream'],
    requiredPermissions: [],
    outputs: {},
    inputs: {
      patch: { from: 'step', stepId: 'upstream', outputKey: 'draft', type: 'string' },
      context: { from: 'initial', key: 'raw', type: 'json' },
    },
  },
  resolvedInputs: { patch: 'text' },
};

it('forwards all input labels to the pinned implementation and supports older callers', async () => {
  const catalog = createStepCatalogRegistry();
  const execute = vi.fn().mockResolvedValue({ outputs: {} });
  catalog.registerStep({ key: 'sys.target', version: '1.0.0', kind: 'system', execute });
  const executor = createVersionedStepExecutor(catalog);
  const inputLabels = {
    patch: { source: 'agent', trust: 'untrusted', excluded: true, readScope: ['local'], tags: { origin: 'external' } },
  } as const;
  await executor.executeStep({ ...ctx, inputLabels });
  expect(execute).toHaveBeenCalledWith(expect.objectContaining({ inputLabels, inputs: ctx.resolvedInputs }));
  await executor.executeStep(ctx);
  expect(execute).toHaveBeenLastCalledWith(expect.objectContaining({ inputLabels: {} }));
});

it('maps materialized output refs and initial objects to input slots using only tenant registry labels', async () => {
  const dataRef = 'ref://orchestration/draft/item@0123456789abcdef';
  const raw = { dataRef, trust: 'confirmed', isExcluded: false };
  const { resolvedInputs, inputRefs } = resolveStepInputs(
    ctx.step,
    { raw },
    { upstream: { draft: 'text' } },
    { upstream: { draft: dataRef } },
  );
  expect(resolvedInputs).toEqual({ patch: 'text', context: raw });
  const findDataObjectByRef = vi.fn().mockResolvedValueOnce({
    sourceLabel: 'agent',
    trust: 'untrusted',
    isExcluded: true,
    readScope: ['local'],
  });
  const expected = { source: 'agent', trust: 'untrusted', excluded: true, readScope: ['local'] };
  expect(await resolveInputLabels({ findDataObjectByRef }, 'org-a', resolvedInputs, inputRefs)).toEqual({
    patch: expected,
    context: expected,
  });
  expect(findDataObjectByRef).toHaveBeenCalledExactlyOnceWith('org-a', dataRef);
  expect(await resolveInputLabels({ findDataObjectByRef }, 'org-b', resolvedInputs, inputRefs)).toEqual({});
  expect(findDataObjectByRef).toHaveBeenLastCalledWith('org-b', dataRef);
});
