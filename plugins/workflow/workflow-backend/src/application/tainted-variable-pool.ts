import type { DataLabels } from '@fasrun/contracts-core';
import type { VariableSelector } from '@fasrun/plugin-workflow-common';

export interface Variable {
  value: unknown;
  labels: DataLabels;
}
export type Values = Record<string, unknown>;
export function combineLabels(labels: readonly DataLabels[]): DataLabels {
  let scope: string[] | undefined;
  for (const item of labels)
    if (item.readScope !== undefined) {
      const allowed = new Set(item.readScope);
      scope = scope === undefined ? [...allowed] : scope.filter((s) => allowed.has(s));
    }
  return {
    source: labels.length === 1 ? labels[0]!.source : 'workflow:aggregate',
    trust: labels.some((l) => l.trust === 'untrusted') ? 'untrusted' : 'confirmed',
    excluded: labels.some((l) => l.excluded === true),
    ...(scope === undefined ? {} : { readScope: scope }),
    ...(labels.some((l) => l.tags)
      ? {
          tags: {
            ...Object.fromEntries(labels.flatMap((l) => Object.entries(l.tags ?? {}))),
            ...(labels.some((l) => l.tags?.secret_material === 'true') ? { secret_material: 'true' } : {}),
          },
        }
      : {}),
  };
}
const keyOf = (s: VariableSelector) => JSON.stringify([s.scope, s.nodeId ?? null, s.key]);
export const external: DataLabels = { source: 'workflow:input', trust: 'untrusted' };
export class TaintedVariablePool {
  private storage = new Map<string, Variable>();
  private changed = new Set<string>();
  constructor(inputs: Values = {}, labels: Record<string, DataLabels> = {}) {
    for (const [key, value] of Object.entries(inputs))
      this.set({ scope: 'input', key }, value, Object.hasOwn(labels, key) ? labels[key]! : external);
  }
  static restore(snapshot: [string, Variable][]) {
    const pool = new TaintedVariablePool();
    pool.storage = new Map(structuredClone(snapshot));
    return pool;
  }
  get(s: VariableSelector) {
    return structuredClone(this.storage.get(keyOf(s)));
  }
  set(s: VariableSelector, value: unknown, labels: DataLabels) {
    const k = keyOf(s),
      prior = this.storage.get(k);
    this.storage.set(k, structuredClone({ value, labels: prior ? combineLabels([prior.labels, labels]) : labels }));
    this.changed.add(k);
  }
  setNodeOutput(nodeId: string, outputs: Values, labels: DataLabels) {
    for (const [key, value] of Object.entries(outputs)) this.set({ scope: 'node', nodeId, key }, value, labels);
  }
  forkBranch() {
    const copy = new TaintedVariablePool();
    copy.storage = structuredClone(this.storage);
    return copy;
  }
  mergeBranches(branches: readonly TaintedVariablePool[]) {
    for (const branch of branches)
      for (const k of branch.changed) {
        const prior = this.storage.get(k),
          item = branch.storage.get(k)!;
        this.storage.set(
          k,
          structuredClone({
            value: item.value,
            labels: prior ? combineLabels([prior.labels, item.labels]) : item.labels,
          }),
        );
        this.changed.add(k);
      }
  }
  snapshot() {
    return structuredClone([...this.storage.entries()]);
  }
}
