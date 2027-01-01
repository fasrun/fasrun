import {
  evaluateConditionExpression,
  SingleNodeDebugResultSchema,
  type WorkflowNode,
  type SingleNodeDebugInput,
  type WorkflowGraphLimits,
} from '@fasrun/plugin-workflow-common';
import type { Catalogs } from './validate.js';
import { external } from './tainted-variable-pool.js';
import { invalid } from '../infrastructure/repository.js';

// A control preview never dispatches children. Its output is the next scheduling decision.
export function previewControl(
  n: Exclude<WorkflowNode, { kind: 'step' }>,
  data: SingleNodeDebugInput,
  catalogs: Catalogs,
  limits: WorkflowGraphLimits,
) {
  const { mockVariables: values, mockLabels } = data;
  const tainted = Object.keys(values).some((k) => {
    const label = mockLabels[k] ?? external;
    return label.excluded || label.trust === 'untrusted';
  });
  let summary: string;
  if (n.kind === 'sub_workflow') summary = n.definitionId;
  else if (n.kind === 'parallel') {
    if (n.branches.length > limits.maxParallelBranches) throw invalid();
    summary = n.branches.length + ' 个并行分支';
  } else if (n.kind === 'iteration') {
    const items = values[n.source.key];
    if (!Array.isArray(items) || items.length > limits.maxLoopIterations) throw invalid();
    summary = items.length + ' 次迭代';
  } else {
    const yes = evaluateConditionExpression(
      n.kind === 'branch' ? n.condition : n.exitCondition,
      values,
      (k, v) => catalogs.conditionCatalog.getCondition(k, v)?.evaluate,
    );
    summary = n.kind === 'branch' ? (yes ? n.trueTarget : n.falseTarget) : yes ? '退出循环' : '继续循环';
  }
  return SingleNodeDebugResultSchema.parse({
    nodeId: n.id,
    status: 'resolved',
    dryRun: true,
    tainted,
    outputsSummary: summary,
  });
}
