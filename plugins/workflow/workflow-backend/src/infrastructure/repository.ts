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
import type { ApprovalForm } from '@fasrun/plugin-workflow-common';
import type { Envelope } from '../application/sealed.js';
export type DueWait = { run: Run; waitId: string; state?: Session };
export function checkWait(
  w: { resumeAt?: string | null | undefined; formSchema?: ApprovalForm | null | undefined },
  now: number,
  payload: unknown,
  rework = false,
) {
  if (w.resumeAt && Date.parse(w.resumeAt) > now) throw conflict();
  if (!w.formSchema) return;
  const obj = payload === undefined ? {} : payload;
  if (
    !obj ||
    typeof obj !== 'object' ||
    Array.isArray(obj) ||
    Object.keys(obj).some((k) => !w.formSchema!.some((f) => f.key === k))
  )
    throw invalid();
  for (const f of w.formSchema) {
    if (!Object.hasOwn(obj, f.key)) {
      if (!rework && f.required) throw invalid();
      continue;
    }
    const value = (obj as Record<string, unknown>)[f.key];
    if (f.type === 'select' ? typeof value !== 'string' || !f.options?.includes(value) : typeof value !== f.type)
      throw invalid();
    if (
      (typeof value === 'string' && (value.length > 4000 || (f.required && !value.trim()))) ||
      (typeof value === 'number' && !Number.isFinite(value))
    )
      throw invalid();
  }
}
export function checkHumanForm(wait: Wait, payload: unknown, rework = false) {
  const obj = payload === undefined ? {} : payload;
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || Object.keys(obj).length > 16) throw invalid();
  for (const [key, val] of Object.entries(obj)) {
    if (!key || key.length > 128 || ['__proto__', 'constructor', 'prototype'].includes(key)) throw invalid();
    if (typeof val === 'string' ? val.length > 4000 : typeof val !== 'boolean' && !Number.isFinite(val))
      throw invalid();
  }
  if (Buffer.byteLength(JSON.stringify(obj)) > 65536) throw invalid();
  checkWait(wait, 0, obj, rework);
}
export interface Wait {
  id: string;
  resumeAt?: string;
  formSchema?: ApprovalForm;
  sealedToken?: Envelope;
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
  readonly persistent?: boolean;
  definitions(org: string): Promise<Definition[]>;
  definition(org: string, id: string): Promise<Definition | undefined>;
  saveDefinition(def: Definition): Promise<Definition>;
  runs(org: string): Promise<Run[]>;
  run(org: string, id: string): Promise<Run | undefined>;
  create(run: Run): Promise<void>;
  command(org: string, id: string, command: Run['commandState'], expectedWaitId?: string): Promise<void>;
  append(run: Run, node: WorkflowNodeExecution): Promise<void>;
  nodes(org: string, id: string): Promise<WorkflowNodeExecution[]>;
  settle(run: Run, waits: Wait[], state: Session): Promise<void>;
  lookup(org: string, hash: string): Promise<(Run & { waitKind: string }) | undefined>;
  takeDue(org: string, now: number): Promise<DueWait | undefined>;
  fail(org: string, runId: string, waitId?: string): Promise<void>;
  listDueTimerWaits(org: string, nowIso: string, limit: number): Promise<string[]>;
  wait(org: string, id: string): Promise<{ run: Run; wait: Wait } | undefined>;
  claim(org: string, hash: string, now: number, payload?: unknown, rework?: boolean): Promise<Session>;
}
export function createMemoryWorkflowRepository(): WorkflowRepository {
  const defs = new Map<string, Definition>(),
    runs = new Map<string, Run>(),
    nodes = new Map<string, WorkflowNodeExecution[]>();
  const waits = new Map<string, { run: Run; state: Session | null; timeoutAt: number; wait: Wait }>();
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
    command(org, id, command, expectedWaitId) {
      const run = get(org, id);
      if (expectedWaitId && ![...waits.values()].some((w) => w.run === run && w.state && w.wait.id === expectedWaitId))
        throw conflict();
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
      for (const w of list)
        waits.set(w.tokenDigest, { run, state: saved, timeoutAt: w.timeoutAt, wait: structuredClone(w) });
      return Promise.resolve();
    },
    lookup(org, h) {
      const w = waits.get(h);
      return Promise.resolve(
        w?.run.orgId === org ? { ...structuredClone(w.run), waitKind: w.wait.waitKind } : undefined,
      );
    },
    fail(org, id, waitId) {
      const run = get(org, id);
      if (waitId && ![...waits.values()].some((w) => w.run === run && w.state && w.wait.id === waitId))
        return Promise.resolve();
      if (run.status === 'waiting' || run.status === 'running') {
        run.status = 'failed';
        clear(run);
      }
      return Promise.resolve();
    },
    takeDue(org, now) {
      for (const w of waits.values()) {
        if (!w.state || w.run.orgId !== org || w.run.status !== 'waiting') continue;
        const state = w.state,
          waitId = w.wait.id;
        if (w.timeoutAt <= now && ['timer', 'human'].includes(w.wait.waitKind)) {
          w.run.status = 'failed';
          clear(w.run);
          return Promise.resolve({ run: structuredClone(w.run), waitId });
        }
        if (
          w.run.commandState === 'running' &&
          w.wait.waitKind === 'timer' &&
          w.wait.resumeAt &&
          Date.parse(w.wait.resumeAt) <= now
        ) {
          w.state = null;
          w.run.status = 'running';
          return Promise.resolve({ run: structuredClone(w.run), waitId, state: structuredClone(state) });
        }
      }
      return Promise.resolve(undefined);
    },
    listDueTimerWaits(org, nowIso, limit) {
      return Promise.resolve(
        [...waits.values()]
          .filter(
            (x) =>
              x.run.orgId === org &&
              x.state &&
              x.run.status === 'waiting' &&
              x.run.commandState === 'running' &&
              x.wait.resumeAt &&
              x.wait.resumeAt <= nowIso,
          )
          .slice(0, limit)
          .map((x) => x.wait.id),
      );
    },
    wait(org, id) {
      const w = [...waits.values()].find((x) => x.run.orgId === org && x.state && x.wait.id === id);
      return Promise.resolve(w ? structuredClone({ run: w.run, wait: w.wait }) : undefined);
    },
    claim(org, h, now, payload, rework) {
      const w = waits.get(h);
      if (!w || w.run.orgId !== org) throw missing();
      if (!w.state || w.run.status !== 'waiting' || w.run.commandState !== 'running') throw conflict();
      checkWait(w.wait, now, payload, rework && w.wait.waitKind === 'human');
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
