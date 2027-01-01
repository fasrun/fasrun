import { expect, it } from 'vitest';
import { newId } from '@fasrun/contracts-core';
import { createMcpToolRegistry } from '@fasrun/plugin-entry-backend';
import { createCapabilityRegistry } from '@fasrun/plugin-runtime';
import { createMemoryWorkflowRepository, createWorkflowCatalogs } from '@fasrun/plugin-workflow-backend';
import { WorkflowDefinitionSchema } from '@fasrun/plugin-workflow-common';
import { hostAssistantTools } from './assistant-tools.js';

it('exposes only the scoped published snapshot with pinned write permissions', async () => {
  const catalogs = createWorkflowCatalogs();
  const repository = createMemoryWorkflowRepository();
  const orgId = newId('org');
  const scope = {
    orgId,
    teamId: 'team',
    actorId: 'member',
    requestId: 'req',
    actorDisplay: '林夏',
    personaId: 'general' as const,
  };
  catalogs.stepCatalog.registerStep({
    key: 'echo',
    kind: 'system',
    version: '1.0.0',
    requiredPermissions: ['work.create'],
    execute: (ctx) => Promise.resolve({ outputs: ctx.inputs }),
  });
  const published = WorkflowDefinitionSchema.parse({
    id: newId('wfd'),
    teamId: 'team',
    name: 'test',
    status: 'published',
    version: 1,
    graph: { nodes: [{ kind: 'step', id: 'first', catalogKey: 'echo', catalogVersion: '1.0.0' }] },
  });
  await repository.saveDefinition({
    ...published,
    orgId,
    createdBy: scope.actorId,
    revision: 0,
    status: 'draft',
    published,
  });
  const tools = hostAssistantTools({
    catalogs,
    repository,
    registry: () => createCapabilityRegistry(),
    installations: () => Promise.resolve([]),
    mcp: createMcpToolRegistry(),
  });
  expect(await tools({ ...scope, teamId: 'other' })).toEqual([]);
  expect(await tools({ ...scope, orgId: newId('org') })).toEqual([]);
  const [tool] = await tools(scope);
  expect(tool).toMatchObject({
    source: 'workflow',
    name: 'workflow:' + published.id,
    version: '1',
    readOnly: false,
    permissions: ['automation.manage', 'work.create'],
  });
  expect(await repository.runs(orgId)).toHaveLength(0);
  expect(await tool!.execute({})).toMatchObject({ status: 'resolved' });
  expect(await repository.runs(orgId)).toHaveLength(1);
});
