import { ErrorCodes, FasrunError, sha256Hex } from '@fasrun/contracts-core';
import type { WorkflowDefinition, WorkflowNodeExecution, WorkflowWaitKind } from '@fasrun/plugin-workflow-common';
import type { Session } from '../application/graph-runner.js';

export const invalid = () => new FasrunError(ErrorCodes.VALIDATION_FAILED, 'Invalid workflow');
export const conflict = () => new FasrunError(ErrorCodes.CONFLICT, 'Workflow transition rejected');
export const missing = () => new FasrunError(ErrorCodes.NOT_FOUND, 'Workflow not found');
export const digest = (org: string, token: string) => sha256Hex(new TextEncoder().encode(JSON.stringify([org, token])));
export interface Definition extends WorkflowDefinition {
  orgId: string;
  createdBy: string;
  revision: number;
  published: WorkflowDefinition | null;
}
export interface Run {
  orgId: string;
  id: string;
  teamId: string;
  definitionId: string;
  definitionVersion: number;
  createdBy: string;
  status: 'running' | 'waiting' | 'resolved' | 'aborted' | 'failed';
  commandState: 'running' | 'paused' | 'aborted';
  triggerKind: string;
  durationMs: number;
  summary: { steps: number; permissions: string[] };
}
export interface Wait {
  tokenDigest: string;
  nodeId: string;
  waitKind: WorkflowWaitKind;
  timeoutAt: number;
}
// Both repositories persist the same sanitized copy. Neither the current execution
// nor the definition is modified when a parallel branch suspends.
export function checkpointState(state: Session): Session {
  const saved = structuredClone(state);
  const masked = '[REDACTED]';
  for (const [key, labels] of Object.entries(saved.labels))
    if (labels.tags?.secret_material) saved.inputs[key] = masked;
  for (const [, entry] of saved.cursor?.pool ?? []) if (entry.labels.tags?.secret_material) entry.value = masked;
  const answers = [
    ...Object.values(saved.journal).map((entry) => entry.done),
    ...(saved.cursor?.choices ?? []).map(([, answer]) => answer),
  ];
  for (const answer of answers)
    if (answer?.labels.tags?.secret_material) {
      answer.outputs = Object.fromEntries(Object.keys(answer.outputs).map((k) => [k, masked]));
    }
  return saved;
}
export interface WorkflowRepository {
  definitions(org: string): Promise<Definition[]>;
  definition(org: string, id: string): Promise<Definition | undefined>;
  saveDefinition(def: Definition): Promise<Definition>;
  runs(org: string): Promise<Run[]>;
  run(org: string, id: string): Promise<Run | undefined>;
  create(run: Run): Promise<void>;
  command(org: string, id: string, command: Run['commandState']): Promise<void>;
  append(run: Run, node: WorkflowNodeExecution): Promise<void>;
  nodes(org: string, id: string): Promise<WorkflowNodeExecution[]>;
  settle(run: Run, waits: Wait[], state: Session): Promise<void>;
  lookup(org: string, hash: string): Promise<Run | undefined>;
  claim(org: string, hash: string, now: number): Promise<Session>;
}
export function createMemoryWorkflowRepository(): WorkflowRepository {
  const defs = new Map<string, Definition>(),
    runs = new Map<string, Run>(),
    nodes = new Map<string, WorkflowNodeExecution[]>();
  const waits = new Map<string, { run: Run; state: Session | null; timeoutAt: number }>();
  function get(org: string, id: string) {
    const run = runs.get(id);
    if (run?.orgId !== org) throw missing();
    return run;
  }
  function clear(run: Run) {
    for (const w of waits.values()) if (w.run === run) w.state = null;
  }
  return {
    definitions(org) {
      return Promise.resolve(structuredClone([...defs.values()].filter((d) => d.orgId === org)));
    },
    definition(org, id) {
      const d = defs.get(id);
      return Promise.resolve(d?.orgId === org ? structuredClone(d) : undefined);
    },
    saveDefinition(d) {
      const old = defs.get(d.id);
      if ((old && old.orgId !== d.orgId) || (old?.revision ?? 0) !== d.revision) throw conflict();
      const next = { ...d, revision: d.revision + 1 };
      defs.set(d.id, structuredClone(next));
      return Promise.resolve(next);
    },
    runs(org) {
      return Promise.resolve(structuredClone([...runs.values()].filter((r) => r.orgId === org)));
    },
    run(org, id) {
      const r = runs.get(id);
      return Promise.resolve(r?.orgId === org ? structuredClone(r) : undefined);
    },
    create(run) {
      if (runs.has(run.id)) throw conflict();
      runs.set(run.id, structuredClone(run));
      nodes.set(run.id, []);
      return Promise.resolve();
    },
    command(org, id, command) {
      const run = get(org, id);
      if (run.commandState === command) return Promise.resolve();
      if (!['running', 'waiting'].includes(run.status)) throw conflict();
      run.commandState = command;
      if (command === 'aborted') {
        run.status = 'aborted';
        clear(run);
      }
      return Promise.resolve();
    },
    append(run, node) {
      get(run.orgId, run.id);
      nodes.get(run.id)!.push(structuredClone(node));
      return Promise.resolve();
    },
    nodes(org, id) {
      get(org, id);
      return Promise.resolve(structuredClone(nodes.get(id)!));
    },
    settle(r, list, state) {
      const run = get(r.orgId, r.id);
      if (run.status !== 'running') throw conflict();
      for (const w of list) {
        const old = waits.get(w.tokenDigest);
        if (old && (!old.state || old.run !== run)) throw conflict();
      }
      Object.assign(run, r, { commandState: run.commandState });
      clear(run);
      const saved = checkpointState(state);
      for (const w of list) waits.set(w.tokenDigest, { run, state: saved, timeoutAt: w.timeoutAt });
      return Promise.resolve();
    },
    lookup(org, h) {
      const w = waits.get(h);
      return Promise.resolve(w?.run.orgId === org ? structuredClone(w.run) : undefined);
    },
    claim(org, h, now) {
      const w = waits.get(h);
      if (!w || w.run.orgId !== org) throw missing();
      if (!w.state || w.run.status !== 'waiting' || w.run.commandState !== 'running') throw conflict();
      const state = w.state;
      w.state = null;
      if (now >= w.timeoutAt) {
        w.run.status = 'failed';
        clear(w.run);
        throw conflict();
      }
      w.run.status = 'running';
      return Promise.resolve(structuredClone(state));
    },
  };
}
