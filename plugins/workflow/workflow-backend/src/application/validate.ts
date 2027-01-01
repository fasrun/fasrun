import {
  bodies,
  targets,
  dependencies,
  graphLayers,
  type WorkflowDefinition,
  type WorkflowNode,
  type ConditionNode,
} from '@fasrun/plugin-workflow-common';
import type { ConditionCatalogExtensionPoint, StepCatalogExtensionPoint } from '@fasrun/plugin-workflow-node';
import { invalid } from '../infrastructure/repository.js';
export interface Catalogs {
  stepCatalog: StepCatalogExtensionPoint;
  conditionCatalog: ConditionCatalogExtensionPoint;
}
export function validateGraph(def: WorkflowDefinition, catalogs: Catalogs) {
  const { nodes } = def.graph;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const owners = new Map<string, { parent: string; body: string[] }>();
  const check = (expr: ConditionNode): void => {
    if ('condition' in expr) {
      if (!catalogs.conditionCatalog.getCondition(expr.condition, expr.version)) throw invalid();
      return;
    }
    const list = 'must' in expr ? expr.must : 'should' in expr ? expr.should : expr.must_not;
    list.forEach(check);
  };
  for (const n of nodes) {
    if (n.kind === 'step' && !catalogs.stepCatalog.getStep(n.catalogKey, n.catalogVersion)) throw invalid();
    if (n.kind === 'parallel' && n.branches.length > def.limits.maxParallelBranches) throw invalid();
    if (n.kind === 'bounded_loop') {
      if (n.maxIterations > def.limits.maxLoopIterations) throw invalid();
      check(n.exitCondition);
    }
    if (n.kind === 'branch') {
      if (n.trueTarget === n.falseTarget) throw invalid();
      check(n.condition);
    }
    for (const body of bodies(n))
      for (const id of body) {
        if (owners.has(id) || !byId.has(id)) throw invalid();
        owners.set(id, { parent: n.id, body });
      }
  }
  for (const n of nodes) {
    const group = owners.get(n.id)?.body;
    for (const id of targets(n)) if (owners.get(id)?.body !== group) throw invalid();
    for (const id of dependencies(n)) if (owners.has(id) && owners.get(id)?.body !== group) throw invalid();
    const results =
      n.kind === 'parallel'
        ? Object.values(n.aggregator)
        : n.kind === 'bounded_loop'
          ? Object.values(n.updates)
          : n.kind === 'iteration'
            ? [n.output]
            : [];
    for (const v of results) if (v.nodeId && owners.get(v.nodeId)?.parent !== n.id) throw invalid();
  }
  try {
    // Parent completion requires every body. Include those edges in cycle checks.
    const order = graphLayers(nodes.map((n) => ({ ...n, dependsOn: [...n.dependsOn, ...bodies(n).flat()] }))).flat();
    // Enforce total simultaneous fan-out even when a branch contains parallel groups.
    const widths = new Map<string, number>();
    for (const node of order) {
      const children = bodies(node).map((body) => Math.max(...body.map((id) => widths.get(id)!)));
      const width = children.length ? children.reduce((sum, n) => sum + n, 0) : 1;
      if (width > def.limits.maxParallelBranches) throw invalid();
      widths.set(node.id, width);
    }
    const select = (ids?: string[]) =>
      order.filter((n) => (ids ? ids.includes(n.id) : !owners.has(n.id))).map((n) => byId.get(n.id)!);
    return { select, byId };
  } catch {
    throw invalid();
  }
}
export function requiresPermissions(nodes: WorkflowNode[], catalogs: Catalogs) {
  return new Set(
    nodes.flatMap((n) =>
      n.kind === 'step'
        ? (catalogs.stepCatalog.getStep(n.catalogKey, n.catalogVersion)?.requiredPermissions ?? [])
        : [],
    ),
  );
}
