import type {
  ExecutionEnvTemplateRecord,
  ExecutorKey,
  ExecutorChainEntry,
  ExecutionModelFields,
  ExecutorModel,
  ReasoningEffort,
} from './contracts.js';
type Input = {
  executorKey: ExecutorKey;
  callMode: string;
  workType: string;
  specLevel: string;
  attemptNumber: number;
  budgetDowngrade?: boolean;
  isHighRiskPath?: boolean;
  documentationOnly?: boolean;
  template: Pick<ExecutionEnvTemplateRecord, 'allowedModels' | 'modelRouting'>;
  chainEntry: Partial<ExecutorChainEntry>;
  modelSource?: string;
  workSelection?:
    | { mode: 'auto' | 'cli_default' }
    | { mode: 'explicit'; model: string; reasoningEffort?: ReasoningEffort | undefined }
    | undefined;
  orgAllowedModels?: readonly string[];
  models?: readonly ExecutorModel[];
};
const defaults = {
  codex: { fast: 'gpt-5-codex-mini', balanced: 'gpt-5-codex', frontier: 'gpt-5.2-codex' },
  'claude-code': { fast: 'claude-haiku-4-5', balanced: 'claude-sonnet-4-5', frontier: 'claude-opus-4-5' },
  agy: { fast: 'gemini-2.5-flash', balanced: 'gemini-2.5-pro', frontier: 'gemini-3-pro-preview' },
};
const vendor = { codex: /^(?:gpt-|o\d|codex)/i, 'claude-code': /^(?:claude-|sonnet$|opus$|haiku$)/i, agy: /^gemini-/i };
export class ModelRoutingError extends Error {}

export function resolveExecutionModel(input: Input): ExecutionModelFields {
  const { executorKey, template, chainEntry, workSelection, attemptNumber, orgAllowedModels } = input;
  const allowed = template.allowedModels;
  const valid = (name: string) =>
    /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(name) &&
    name !== 'unknown' &&
    (!allowed.length || allowed.includes(name)) &&
    (!orgAllowedModels || orgAllowedModels.includes(name));
  const catalog = input.models ?? [];
  const available = catalog.filter((m) => valid(m.id));
  const effortFor = (id: string, preferred?: ReasoningEffort, explicit = false) => {
    const entry = available.find((m) => m.id === id);
    const supported = entry?.supportedEfforts;
    if (executorKey === 'agy' && !supported?.length) return null;
    if (preferred && (!supported?.length || supported.includes(preferred))) return preferred;
    if (explicit && preferred) throw new ModelRoutingError('所选模型不支持指定推理强度');
    if (entry?.defaultEffort && (!supported?.length || supported.includes(entry.defaultEffort)))
      return entry.defaultEffort;
    return supported?.[0] ?? null;
  };
  const requested = workSelection?.mode === 'explicit' ? workSelection : undefined;
  const fixed = input.budgetDowngrade ? undefined : (requested?.model ?? chainEntry.model);
  if (fixed) {
    if (!valid(fixed)) throw new ModelRoutingError('指定模型不在环境模板或组织模型白名单内');
    // Catalogs can omit private aliases and versioned Claude IDs. Explicit choices still require both allowlists.
    return {
      requestedModel: requested?.model ?? null,
      resolvedModel: fixed,
      modelTier: 'explicit',
      reasoningEffort: effortFor(
        fixed,
        requested?.reasoningEffort ?? chainEntry.reasoningEffort,
        !!requested?.reasoningEffort,
      ),
      modelRoutingReason: requested
        ? input.modelSource === 'process.stepExecutors'
          ? '工作流阶段配置'
          : '发起工作时手动指定'
        : '环境模板固定配置',
    };
  }
  if (
    workSelection?.mode === 'cli_default' ||
    (template.modelRouting?.mode === 'fixed' && input.callMode === 'personal_subscription')
  ) {
    if (input.callMode !== 'personal_subscription' || allowed.length || orgAllowedModels)
      throw new ModelRoutingError('当前调用模式或白名单不允许使用本机默认模型');
    return {
      requestedModel: null,
      resolvedModel: null,
      modelTier: 'cli_default',
      reasoningEffort: null,
      modelRoutingReason: '跟随本机 CLI 默认',
    };
  }
  const high =
    !input.budgetDowngrade &&
    (attemptNumber >= 2 || input.specLevel === 'large' || input.workType === 'exploration' || input.isHighRiskPath);
  const small =
    input.budgetDowngrade ||
    input.documentationOnly ||
    (['small', 'clarify'].includes(input.specLevel) && input.workType === 'maintenance');
  const tier = high ? 'frontier' : small ? 'fast' : 'balanced';
  const custom = template.modelRouting?.tiers?.[tier]?.[executorKey];
  const builtIn = defaults[executorKey];
  const match = {
    fast: /(?:^|[._:/-])(?:low|flash|mini|haiku)(?:$|[._:/-])/i,
    balanced: /(?:^|[._:/-])(?:medium|sonnet)(?:$|[._:/-])/i,
    frontier: /(?:^|[._:/-])(?:high|xhigh|opus|pro)(?:$|[._:/-])/i,
  }[tier];
  const fallback = catalog.length
    ? [available.find((m) => match.test(m.id))?.id, available[0]?.id]
    : [
        ...(tier === 'fast'
          ? [builtIn.balanced, builtIn.frontier]
          : [builtIn.balanced, builtIn.fast, builtIn.frontier]),
        ...(allowed.length ? allowed : (orgAllowedModels ?? [])).filter((m) => vendor[executorKey].test(m)).sort(),
      ];
  const model = [custom?.model, builtIn[tier], ...fallback].find(
    (id): id is string => !!id && valid(id) && (!catalog.length || available.some((m) => m.id === id)),
  );
  if (!model) throw new ModelRoutingError('执行器没有可用模型，请检查节点模型目录与环境、组织模型白名单');
  return {
    requestedModel: null,
    resolvedModel: model,
    modelTier: tier,
    reasoningEffort: effortFor(
      model,
      (model === custom?.model ? custom.reasoningEffort : undefined) ??
        chainEntry.reasoningEffort ??
        (high ? 'high' : small ? 'low' : 'medium'),
    ),
    modelRoutingReason: input.budgetDowngrade
      ? '团队月度预算达到组织阈值，自动降级至轻量档'
      : attemptNumber >= 2
        ? '失败重试自动升档（第 ' + attemptNumber + ' 次）'
        : high
          ? '自动路由：复杂或高风险工作 · 高阶档'
          : small
            ? '自动路由：小改动 · 轻量档'
            : '自动路由：常规开发 · 均衡档',
  };
}
