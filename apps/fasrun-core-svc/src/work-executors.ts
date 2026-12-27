import { resolveExecutionModel } from '@fasrun/plugin-environment-backend';
import type { ExecutionEnvTemplateRecord, ExecutionNodeRecord } from '@fasrun/plugin-environment-common';
import {
  type StepExecutor,
  type StepExecutors,
  type StepExecutorRole,
  type WorkLaunch,
  modelMatchesExecutor,
  workExecutorNames,
  workExecutorModels,
  type WorkCreateOptions,
  type WorkExecutor,
  type WorkModel,
} from '@fasrun/plugin-orchestration-common';

// Revalidate hard constraints after spec approval. Transient offline/capacity/quota conditions belong to the scheduler.
export function pinnedExecutorIssue(
  node: ExecutionNodeRecord | undefined,
  memberId: string,
  executor: WorkExecutor,
  personal: boolean,
  template: Pick<ExecutionEnvTemplateRecord, 'callModePreference'>,
) {
  if (!node || node.certRevokedAt || node.status === 'revoked') return '所选机器不可用，请重新选择执行节点。';
  const installed = node.executors.find((e) => e.executor === executor);
  if (!installed) return '所选机器未安装 ' + workExecutorNames[executor];
  if (personal && (node.ownerMemberId !== memberId || !installed.personalSubscriptionLoggedIn))
    return '所选机器未登录 ' + workExecutorNames[executor] + ' 个人订阅';
  if (
    (personal && template.callModePreference === 'api_only') ||
    !node.enabledCallModes.includes(personal ? 'personal_subscription' : 'team_api')
  )
    return '所选机器或执行环境不支持当前调用方式';
}

type ModelTemplate = Pick<ExecutionEnvTemplateRecord, 'allowedModels' | 'executorChain' | 'modelRouting'>;
export function launchModelPolicy(template: ModelTemplate | undefined, orgAllowedModels?: string[]) {
  const allowedModels = template?.allowedModels.length
    ? template.allowedModels.filter((m) => !orgAllowedModels || orgAllowedModels.includes(m))
    : (orgAllowedModels ?? []);
  const modelRestricted = !!template?.allowedModels.length || orgAllowedModels !== undefined;
  return { allowedModels, modelRestricted };
}

export function launchModelOptions(
  template: ModelTemplate | undefined,
  orgAllowedModels?: string[],
  catalogs: Partial<Record<WorkExecutor, readonly WorkModel[]>> = {},
) {
  const { allowedModels, modelRestricted } = launchModelPolicy(template, orgAllowedModels);
  const first = template?.executorChain[0];
  const modelsByExecutor: NonNullable<WorkCreateOptions['modelsByExecutor']> = {};
  const modelPreviews: NonNullable<WorkCreateOptions['modelPreviews']> = {};
  for (const executorKey of Object.keys(workExecutorModels) as WorkExecutor[]) {
    const chainEntry = template?.executorChain.find((entry) => entry.executor === executorKey);
    const allowed = (id: string) => !modelRestricted || allowedModels.includes(id);
    const reported = catalogs[executorKey]?.filter((m) => allowed(m.id));
    const eligible = (id: string) =>
      reported ? reported.some((m) => m.id === id) : modelMatchesExecutor(executorKey, id) && allowed(id);
    const tiers = template?.modelRouting?.tiers;
    const configured = Object.values(tiers ?? {}).map((t) => t?.[executorKey]?.model);
    const candidates = [chainEntry?.model, ...configured, ...workExecutorModels[executorKey], ...allowedModels];
    modelsByExecutor[executorKey] =
      reported ?? [...new Set(candidates.filter((id): id is string => !!id && eligible(id)))].map((id) => ({ id }));
    if (!template) continue;
    // Run the dispatch router with a representative input per tier, including custom tiers and both allowlists.
    const preview = (workType: string) => {
      try {
        const result = resolveExecutionModel({
          executorKey,
          callMode: 'team_api',
          workType,
          specLevel: 'small',
          attemptNumber: 1,
          template,
          chainEntry: chainEntry ?? {},
          ...(reported ? { models: reported.map(({ id }) => ({ id })) } : {}),
          ...(orgAllowedModels ? { orgAllowedModels } : {}),
        });
        return result.resolvedModel && eligible(result.resolvedModel) ? result.resolvedModel : undefined;
      } catch {
        // A policy with no compatible model must not produce a misleading estimate.
        return undefined;
      }
    };
    const fast = preview('maintenance'),
      balanced = preview('feature'),
      frontier = preview('exploration');
    modelPreviews[executorKey] = {
      ...(chainEntry?.model && eligible(chainEntry.model) ? { fixed: chainEntry.model } : {}),
      ...(fast ? { fast } : {}),
      ...(balanced ? { balanced } : {}),
      ...(frontier ? { frontier } : {}),
      personalDefault: template.modelRouting?.mode === 'fixed' && !chainEntry?.model,
    };
  }
  const fixedModel = first && modelPreviews[first.executor]?.fixed;
  return {
    allowedModels,
    modelRestricted,
    modelsByExecutor,
    modelPreviews,
    ...(first ? { executorKey: first.executor } : {}),
    ...(fixedModel ? { fixedModel } : {}),
  };
}

export function stepRoute(
  role: StepExecutorRole,
  launch: WorkLaunch | undefined,
  defaults: StepExecutors,
  override?: StepExecutor,
) {
  const step =
    override ?? (launch?.overrideWorkflowExecutors ? undefined : (launch?.stepExecutors?.[role] ?? defaults[role]));
  const executor = step?.executor ?? launch?.executor;
  const selection = step
    ? step.modelId
      ? { mode: 'explicit' as const, model: step.modelId, reasoningEffort: step.reasoningEffort }
      : { mode: step.modelPolicy === 'cli_default' ? ('cli_default' as const) : ('auto' as const) }
    : launch?.modelSelection;
  const modelSource = override
    ? 'override'
    : launch?.overrideWorkflowExecutors
      ? 'launch'
      : launch?.stepExecutors?.[role]
        ? 'launch.stepExecutors'
        : defaults[role]
          ? 'process.stepExecutors'
          : launch && (launch.executor !== 'auto' || launch.modelSelection?.mode !== 'auto')
            ? 'launch'
            : 'organization';
  return { executor: executor === 'auto' ? undefined : executor, selection, modelSource, step };
}
