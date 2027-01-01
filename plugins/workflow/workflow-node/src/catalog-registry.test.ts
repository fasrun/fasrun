import { expect, it } from 'vitest';
import { createStepCatalogRegistry, createConditionCatalogRegistry, createTriggerCatalogRegistry } from './index.js';

it('pins versions and uses numeric ordering for the latest step', () => {
  const steps = createStepCatalogRegistry();
  const step = {
    key: 'echo',
    version: '1.10.0',
    kind: 'system' as const,
    execute: () => Promise.resolve({ outputs: {} }),
  };
  steps.registerStep(step);
  steps.registerStep({ ...step, version: '1.2.0' });
  expect(steps.getStep('echo')?.version).toBe('1.10.0');
  expect(steps.getStep('echo', '1.2.0')?.version).toBe('1.2.0');
  expect(steps.listVersions('echo')).toEqual(['1.2.0', '1.10.0']);
  expect(() => steps.registerStep(step)).toThrow(/already registered/);
  expect(() => steps.registerStep({ ...step, version: 'latest' })).toThrow(/Invalid step version/);
  expect(
    createConditionCatalogRegistry().evaluate(
      { must: [{ condition: 'field.equals', params: { field: 'x', value: 2 } }] },
      { x: 2 },
    ),
  ).toBe(true);
});

it('registers all trigger kinds and rejects duplicates', () => {
  const triggers = createTriggerCatalogRegistry();
  for (const kind of ['event', 'manual', 'schedule', 'webhook'] as const) {
    const trigger = { key: kind, kind, version: '1.0.0' };
    triggers.registerTrigger(trigger);
    expect(triggers.getTrigger(kind)).toEqual(trigger);
    expect(() => triggers.registerTrigger(trigger)).toThrow(/already registered/);
  }
  expect(triggers.listTriggers()).toHaveLength(4);
});
