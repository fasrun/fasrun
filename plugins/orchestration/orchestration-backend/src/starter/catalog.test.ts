// Extension point integration tests for step & condition catalogs (SF-5 T004, D-10, R-orchestration-002.S1).
// TC-ORCHESTRATION-003 — R-orchestration-002.S1: plugins register versioned steps and condition evaluators via extension points.
import { createBackendModule } from '@fasrun/backend-plugin-api';
import { ErrorCodes, isFasrunError } from '@fasrun/contracts-core';
import { conditionCatalogExtensionPoint, stepCatalogExtensionPoint } from '@fasrun/plugin-orchestration-node';
import { startTestBackend } from '@fasrun/test-utils';
import { describe, expect, it } from 'vitest';
import { createConditionCatalogRegistry, createStepCatalogRegistry } from '../application/catalog-registry.js';
import { orchestrationPlugin } from './plugin.js';

describe('orchestration step & condition catalog extension points (R-orchestration-002.S1)', () => {
  it('TC-ORCHESTRATION-003 registers versioned steps and conditions from modules via extension points and exposes them', async () => {
    const sampleModule = createBackendModule({
      pluginId: 'orchestration',
      moduleId: 'sample-catalog-contrib',
      register(env) {
        env.registerInit({
          deps: {
            steps: stepCatalogExtensionPoint,
            conditions: conditionCatalogExtensionPoint,
          },
          init({ steps, conditions }) {
            steps.registerStep({
              key: 'spec.validate',
              version: '1.0.0',
              kind: 'system',
              deterministic: true,
              requiredPermissions: ['spec.read'],
              execute: () => Promise.resolve({ outputs: { valid: true } }),
            });
            steps.registerStep({
              key: 'spec.validate',
              version: '2.0.0',
              kind: 'system',
              deterministic: true,
              requiredPermissions: ['spec.read'],
              execute: () => Promise.resolve({ outputs: { valid: true, strict: true } }),
            });
            conditions.registerCondition({
              key: 'spec.is_high_risk',
              version: '1.0.0',
              description: 'Checks whether changed paths touch high-risk directories',
              evaluate: (_params, ctx) =>
                Array.isArray(ctx.paths) && ctx.paths.some((p) => String(p).startsWith('.github/')),
            });
          },
        });
      },
    });

    const backend = await startTestBackend({ features: [orchestrationPlugin, sampleModule] });
    try {
      const stepsRes = await backend.server.inject({ method: 'GET', url: '/api/orchestration/v1/catalog/steps' });
      expect(stepsRes.statusCode).toBe(200);
      expect(stepsRes.json()).toEqual({
        items: [
          {
            key: 'spec.validate',
            version: '1.0.0',
            kind: 'system',
            requiredPermissions: ['spec.read'],
            deterministic: true,
          },
          {
            key: 'spec.validate',
            version: '2.0.0',
            kind: 'system',
            requiredPermissions: ['spec.read'],
            deterministic: true,
          },
        ],
      });

      const condRes = await backend.server.inject({ method: 'GET', url: '/api/orchestration/v1/catalog/conditions' });
      expect(condRes.statusCode).toBe(200);
      const condBody = condRes.json<{ items: Array<{ key: string; version: string }> }>();
      expect(condBody.items).toContainEqual(expect.objectContaining({ key: 'spec.is_high_risk', version: '1.0.0' }));
      expect(condBody.items).toContainEqual(expect.objectContaining({ key: 'field.equals', version: '1.0.0' }));
    } finally {
      await backend.stop();
    }
  });

  it('TC-ORCHESTRATION-003 resolves exact vs latest step versions, rejects duplicate registrations, and evaluates builtin & custom conditions', async () => {
    const steps = createStepCatalogRegistry();
    steps.registerStep({
      key: 'connect.comment',
      version: '1.0.0',
      kind: 'system',
      deterministic: true,
      execute: () => Promise.resolve({ outputs: { v: 1 } }),
    });
    steps.registerStep({
      key: 'connect.comment',
      version: '1.2.0',
      kind: 'system',
      deterministic: true,
      execute: () => Promise.resolve({ outputs: { v: 2 } }),
    });

    expect(steps.listVersions('connect.comment')).toEqual(['1.0.0', '1.2.0']);
    const v1 = await steps.getStep('connect.comment', '1.0.0')?.execute({
      orgId: 'org_1',
      workId: 'wrk_1',
      stepId: 's1',
      inputs: {},
      inputLabels: {},
      actorId: 'sys',
      requestId: 'req-1',
    });
    const latest = await steps.getStep('connect.comment')?.execute({
      orgId: 'org_1',
      workId: 'wrk_1',
      stepId: 's1',
      inputs: {},
      inputLabels: {},
      actorId: 'sys',
      requestId: 'req-1',
    });
    expect(v1?.outputs).toEqual({ v: 1 });
    expect(latest?.outputs).toEqual({ v: 2 });

    let dupErr: unknown;
    try {
      steps.registerStep({
        key: 'connect.comment',
        version: '1.0.0',
        kind: 'system',
        execute: () => Promise.resolve({ outputs: {} }),
      });
    } catch (e) {
      dupErr = e;
    }
    expect(isFasrunError(dupErr, ErrorCodes.FEATURE_CONFLICT)).toBe(true);

    const conditions = createConditionCatalogRegistry();
    expect(
      conditions.evaluate(
        {
          must: [
            { condition: 'field.equals', params: { field: 'work.size', value: 'large' } },
            { condition: 'path.matches_prefix', params: { field: 'changedPaths', prefix: 'fasrun/specs/' } },
            { condition: 'number.lte', params: { field: 'budget.costCents', max: 5000 } },
          ],
        },
        { work: { size: 'large' }, changedPaths: ['fasrun/specs/identity/spec.md'], budget: { costCents: 2500 } },
      ),
    ).toBe(true);
  });
});
