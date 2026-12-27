import { expect, it } from 'vitest';
import { launchModelOptions } from './work-executors.js';

it('uses the eligible node catalog for previews and choices, even when policy removes every model', () => {
  const template = { allowedModels: [], executorChain: [] };
  const id = 'gemini-4-neon-medium';
  const catalogs = { agy: [{ id, label: 'Neon' }] };
  const options = launchModelOptions(template, undefined, catalogs);
  expect(options.modelsByExecutor.agy).toEqual(catalogs.agy);
  expect(options.modelPreviews.agy).toMatchObject({ fast: id, balanced: id, frontier: id });
  const filtered = launchModelOptions(template, ['gemini-2.5-pro'], catalogs);
  expect(filtered.modelsByExecutor.agy).toEqual([]);
  expect(filtered.modelPreviews.agy).toEqual({ personalDefault: false });
});
