import type { WorkflowNode } from './graph.js';

export function targets(n: WorkflowNode): string[] {
  if (n.kind === 'sub_workflow' && n.next) return [n.next];
  if (n.kind === 'branch') return [n.trueTarget, n.falseTarget];
  return n.kind === 'step' && n.errorStrategy?.mode === 'fail_branch' ? [n.errorStrategy.targetStepId] : [];
}
export function bodies(n: WorkflowNode): string[][] {
  if (n.kind === 'parallel') return n.branches;
  return n.kind === 'iteration' || n.kind === 'bounded_loop' ? [n.body] : [];
}
export function dependencies(n: WorkflowNode) {
  const vars = Object.values(n.inputs);
  if (n.kind === 'iteration') vars.push(n.source);
  if (n.kind === 'bounded_loop') vars.push(...Object.values(n.loopVariables));
  return [...new Set([...n.dependsOn, ...vars.flatMap((v) => (v.nodeId ? [v.nodeId] : []))])];
}
/** Explicit dependencies and conditional edges both participate in cycle detection. */
export function graphLayers(nodes: readonly WorkflowNode[]): WorkflowNode[][] {
  const pending = new Map(nodes.map((n) => [n.id, new Set(dependencies(n))]));
  if (pending.size !== nodes.length) throw new Error('Duplicate node');
  for (const n of nodes)
    for (const id of targets(n)) {
      const deps = pending.get(id);
      if (!deps) throw new Error('Missing target');
      deps.add(n.id);
    }
  const layers: WorkflowNode[][] = [];
  while (pending.size) {
    const layer = nodes.filter((n) => pending.get(n.id)?.size === 0);
    if (!layer.length) throw new Error('Cyclic graph or missing dependency');
    layers.push(layer);
    for (const n of layer) {
      pending.delete(n.id);
      for (const deps of pending.values()) deps.delete(n.id);
    }
  }
  return layers;
}
