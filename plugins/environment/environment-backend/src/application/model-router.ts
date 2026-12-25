import type {
  ExecutionEnvTemplateRecord,
  ExecutorKey,
  ExecutorChainEntry,
  ExecutionModelFields,
} from '@fasrun/plugin-environment-common';
type Input = {
  executorKey: ExecutorKey;
  callMode: string;
  workType: string;
  specLevel: string;
  attemptNumber: number;
  isHighRiskPath?: boolean;
  documentationOnly?: boolean;
  template: Pick<ExecutionEnvTemplateRecord, 'allowedModels' | 'modelRouting'>;
  chainEntry: Partial<ExecutorChainEntry>;
  workSelection?:
    | { mode: 'auto' | 'cli_default' }
    | { mode: 'explicit'; model: string; reasoningEffort?: 'low' | 'medium' | 'high' | undefined }
    | undefined;
  orgAllowedModels?: readonly string[];
};
const defaults = {
  codex: { fast: 'gpt-5-codex-mini', balanced: 'gpt-5-codex', frontier: 'gpt-5.2-codex' },
  'claude-code': { fast: 'claude-haiku-4-5', balanced: 'claude-sonnet-4-5', frontier: 'claude-opus-4-5' },
  agy: { fast: 'gemini-2.5-flash', balanced: 'gemini-2.5-pro', frontier: 'gemini-3-pro-preview' },
};
const vendor = { codex: /^(?:gpt-|o\d|codex)/i, 'claude-code': /^(?:claude-|sonnet$|opus$|haiku$)/i, agy: /^gemini-/i };
export function resolveExecutionModel(input: Input): ExecutionModelFields {
  const { executorKey, template, chainEntry, workSelection, attemptNumber, orgAllowedModels } = input;
  const allowed = template.allowedModels;
  const valid = (name: string) =>
    /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(name) &&
    name !== 'unknown' &&
    (!allowed.length || allowed.includes(name)) &&
    (!orgAllowedModels || orgAllowedModels.includes(name));
  const requested = workSelection?.mode === 'explicit' ? workSelection : undefined;
  const fixed = requested?.model ?? chainEntry.model;
  if (fixed) {
    if (!valid(fixed)) throw new Error('指定模型不在环境模板或组织模型白名单内');
    return {
      requestedModel: requested?.model ?? null,
      resolvedModel: fixed,
      modelTier: 'explicit',
      reasoningEffort: requested?.reasoningEffort ?? chainEntry.reasoningEffort ?? null,
      modelRoutingReason: requested ? '发起工作时手动指定' : '环境模板固定配置',
    };
  }
  if (
    workSelection?.mode === 'cli_default' ||
    (template.modelRouting?.mode === 'fixed' && input.callMode === 'personal_subscription')
  ) {
    if (input.callMode !== 'personal_subscription' || allowed.length || orgAllowedModels)
      throw new Error('当前调用模式或白名单不允许使用本机默认模型');
    return {
      requestedModel: null,
      resolvedModel: null,
      modelTier: 'cli_default',
      reasoningEffort: null,
      modelRoutingReason: '跟随本机 CLI 默认',
    };
  }
  const high =
    attemptNumber >= 2 || input.specLevel === 'large' || input.workType === 'exploration' || input.isHighRiskPath;
  const small =
    input.documentationOnly || (['small', 'clarify'].includes(input.specLevel) && input.workType === 'maintenance');
  const tier = high ? 'frontier' : small ? 'fast' : 'balanced';
  const custom = template.modelRouting?.tiers?.[tier]?.[executorKey];
  const builtIn = defaults[executorKey];
  const candidates = [
    custom?.model,
    builtIn[tier],
    ...(tier === 'fast' ? [builtIn.balanced, builtIn.frontier] : [builtIn.balanced, builtIn.fast, builtIn.frontier]),
    ...(allowed.length ? allowed : (orgAllowedModels ?? [])).filter((m) => vendor[executorKey].test(m)).sort(),
  ];
  const model = candidates.find((name): name is string => !!name && valid(name));
  if (!model) throw new Error('执行器没有可用模型，请检查环境模板与组织模型白名单');
  return {
    requestedModel: null,
    resolvedModel: model,
    modelTier: tier,
    reasoningEffort:
      (model === custom?.model ? custom.reasoningEffort : undefined) ??
      chainEntry.reasoningEffort ??
      (high ? 'high' : small ? 'low' : 'medium'),
    modelRoutingReason:
      attemptNumber >= 2
        ? '失败重试自动升档（第 ' + attemptNumber + ' 次）'
        : high
          ? '自动路由：复杂或高风险工作 · 高阶档'
          : small
            ? '自动路由：小改动 · 轻量档'
            : '自动路由：常规开发 · 均衡档',
  };
}
