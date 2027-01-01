import { expect, it, vi } from 'vitest';
import { defaultMappings } from '@fasrun/plugin-connect-common';
import { externalSource } from './external-sources.js';

const ctx = { orgId: 'org', integrationId: 'int' };
it.each([
  ['github', 'number'],
  ['jira', 'key'],
  ['linear', 'identifier'],
])('binds %s schema, transport and probe classification', async (provider, key) => {
  const source = externalSource(provider);
  expect(source.discoverSchema(ctx)[0]?.name).toEqual(key);
  expect(source.isTransient({ status: 503 })).toBe(true);
  expect(source.isTransient({ status: 422 })).toBe(false);
  await expect(source.pullDelta(ctx)).rejects.toThrow();
  await expect(source.pushBack(ctx, {})).rejects.toThrow();
  const push = vi.fn(() => Promise.resolve());
  await source.pushBack({ ...ctx, push }, { status: 'todo' });
  expect(push).toHaveBeenCalledWith({ status: 'todo' });
});
it('normalizes Linear identifiers, nested state and priority before preview', () => {
  const preview = externalSource('linear').previewMapping(
    { ...ctx, recent: { identifier: 'LIN-1', title: 'Issue', priority: 1, state: { name: 'Done' }, apiKey: 'secret' } },
    { mappings: defaultMappings('custom') },
  );
  expect(preview.sourceSample).toMatchObject({ externalKey: 'LIN-1', status: 'Done', priority: 'P0' });
  expect(JSON.stringify(preview)).not.toContain('secret');
});
