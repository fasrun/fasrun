import { it, expect } from 'vitest';
import { resolveExecutionModel as resolve } from './model-router.js';
const input = {
  executorKey: 'codex',
  callMode: 'team_api',
  workType: 'feature',
  specLevel: 'standard',
  attemptNumber: 1,
  template: { allowedModels: [] },
  chainEntry: {},
} as const;
it('uses work overrides before template settings and checks both allowlists', () => {
  const fixed = { ...input, chainEntry: { model: 'gpt-fixed' } };
  const explicit = {
    ...fixed,
    workSelection: { mode: 'explicit', model: 'gpt-manual', reasoningEffort: 'low' },
  } as const;
  expect(resolve(fixed)).toMatchObject({ requestedModel: null, resolvedModel: 'gpt-fixed', modelTier: 'explicit' });
  expect(resolve({ ...explicit, modelSource: 'process.stepExecutors' }).modelRoutingReason).toBe('工作流阶段配置');
  expect(resolve(explicit)).toMatchObject({
    modelRoutingReason: '发起工作时手动指定',
    requestedModel: 'gpt-manual',
    resolvedModel: 'gpt-manual',
    reasoningEffort: 'low',
  });
  expect(() => resolve({ ...explicit, orgAllowedModels: ['gpt-fixed'] })).toThrow(/白名单/);
  expect(() => resolve({ ...fixed, template: { allowedModels: ['gpt-manual'] } })).toThrow(/白名单/);
  expect(() => resolve({ ...explicit, template: { allowedModels: ['gpt-fixed'] } })).toThrow(/白名单/);
});
it('routes deterministically by risk, intent, size and retry', () => {
  expect(resolve(input)).toMatchObject({ modelTier: 'balanced', reasoningEffort: 'medium' });
  const small = { ...input, specLevel: 'small', workType: 'maintenance' };
  expect(resolve(small)).toMatchObject({ modelTier: 'fast', reasoningEffort: 'low' });
  for (const patch of [
    { isHighRiskPath: true },
    { workType: 'exploration' },
    { specLevel: 'large' },
    { attemptNumber: 2 },
  ])
    expect(resolve({ ...small, ...patch })).toMatchObject({ modelTier: 'frontier', reasoningEffort: 'high' });
  expect(resolve({ ...small, attemptNumber: 3 }).modelRoutingReason).toContain('第 3 次');
  expect(
    resolve({
      ...input,
      template: {
        allowedModels: [],
        modelRouting: {
          mode: 'auto',
          tiers: { balanced: { codex: { model: 'gpt-special', reasoningEffort: 'high' } } },
        },
      },
    }),
  ).toMatchObject({ resolvedModel: 'gpt-special', reasoningEffort: 'high' });
  expect(
    resolve({ ...input, orgAllowedModels: ['gpt-local'], template: { allowedModels: ['claude-x', 'gpt-local'] } })
      .resolvedModel,
  ).toBe('gpt-local');
  expect(() => resolve({ ...input, template: { allowedModels: ['claude-x'] } })).toThrow(/白名单/);
});
it('routes Claude CLI aliases only to Claude Code under a restricted template', () => {
  const template = { allowedModels: ['sonnet'] };
  expect(resolve({ ...input, executorKey: 'claude-code', template }).resolvedModel).toBe('sonnet');
  expect(() => resolve({ ...input, template })).toThrow(/白名单/);
});
it('allows local defaults only for unrestricted subscriptions', () => {
  const cli = { ...input, workSelection: { mode: 'cli_default' }, callMode: 'personal_subscription' } as const;
  expect(resolve(cli)).toMatchObject({ resolvedModel: null, modelTier: 'cli_default' });
  expect(() => resolve({ ...cli, callMode: 'team_api' })).toThrow();
  expect(() => resolve({ ...cli, orgAllowedModels: ['gpt-x'] })).toThrow();
});

it('resolves tiers from the assigned node and enforces model and effort restrictions', () => {
  const options = {
    ...input,
    executorKey: 'agy',
    models: ['neon', 'neon-medium', 'neon-high', 'neon-flash'].map((id) => ({ id })),
  } as const;
  expect(resolve(options)).toMatchObject({ resolvedModel: 'neon-medium', reasoningEffort: null });
  expect(resolve({ ...options, documentationOnly: true }).resolvedModel).toBe('neon-flash');
  expect(resolve({ ...options, attemptNumber: 2 }).resolvedModel).toBe('neon-high');
  expect(resolve({ ...options, orgAllowedModels: ['neon'] }).resolvedModel).toBe('neon');
  expect(() => resolve({ ...options, template: { allowedModels: ['gemini-2.5-pro'] } })).toThrow(/白名单/);
  expect(
    resolve({
      ...input,
      models: [{ id: 'gpt-6.3-astra', defaultEffort: 'xhigh', supportedEfforts: ['low', 'xhigh'] }],
    }),
  ).toMatchObject({ resolvedModel: 'gpt-6.3-astra', reasoningEffort: 'xhigh' });
  expect(() =>
    resolve({
      ...input,
      models: [{ id: 'gpt-x', supportedEfforts: ['low'] }],
      workSelection: { mode: 'explicit', model: 'gpt-x', reasoningEffort: 'xhigh' },
    }),
  ).toThrow(/推理强度/);
});

it('applies budget downgrade to retries within the allowed catalog', () => {
  expect(
    resolve({
      ...input,
      attemptNumber: 2,
      budgetDowngrade: true,
      chainEntry: { model: 'gpt-fixed' },
      models: [{ id: 'gpt-5-codex-mini' }],
    }),
  ).toMatchObject({ modelTier: 'fast', resolvedModel: 'gpt-5-codex-mini' });
});
