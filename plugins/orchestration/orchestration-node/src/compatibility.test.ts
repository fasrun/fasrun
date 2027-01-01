import { expect, it } from 'vitest';
import { stepCatalogExtensionPoint, conditionCatalogExtensionPoint, type StepCatalogEntry } from './index.js';
import { createStepCatalogRegistry } from '@fasrun/plugin-workflow-node';

it('retains legacy extension ids and executes existing steps without requiring a status or resume handler', async () => {
  expect(stepCatalogExtensionPoint.id).toBe('orchestration.stepCatalog');
  expect(conditionCatalogExtensionPoint.id).toBe('orchestration.conditionCatalog');
  const steps = createStepCatalogRegistry();
  const legacy: StepCatalogEntry = {
    key: 'legacy',
    kind: 'system',
    version: '1.0.0',
    execute: (ctx) => Promise.resolve({ outputs: ctx.inputs }),
  };
  steps.registerStep(legacy);
  expect(
    await steps.getStep('legacy')!.execute({
      orgId: 'org',
      workId: 'work',
      stepId: 'a',
      actorId: 'actor',
      requestId: 'req',
      inputs: { a: 1 },
      inputLabels: {},
    }),
  ).toEqual({ outputs: { a: 1 } });
});
