import type { RuntimeVariableResolver } from '@fasrun/plugin-workflow-node';
import { setTimeout as delay } from 'node:timers/promises';
import { ErrorCodes, FasrunError, newId, type DataLabels } from '@fasrun/contracts-core';
import {
  WorkflowDefinitionSchema,
  WorkflowGraphEventSchema,
  WorkflowCommandSchema,
  SingleNodeDebugInputSchema,
  SingleNodeDebugResultSchema,
  type WorkflowGraphEvent,
  type WorkflowDefinition,
  type WorkflowNodeExecution,
  type WorkflowCommand,
  type SingleNodeDebugInput,
} from '@fasrun/plugin-workflow-common';
import {
  checkHumanForm,
  createMemoryWorkflowRepository,
  invalid,
  conflict,
  missing,
  digest,
  type Run,
  type WorkflowRepository,
} from '../infrastructure/repository.js';
import { traverse, Stop, type Journal, type Cursor, type Resume } from './traversal.js';
import { requiresPermissions, validateGraph, type Catalogs } from './validate.js';
import type { Values } from './tainted-variable-pool.js';

import { randomBytes } from 'node:crypto';
import { vault, type WorkflowKey } from './sealed.js';
import type { Wait } from '../infrastructure/repository.js';
import { WorkflowRunTriggerKindSchema, type WorkflowRunTriggerKind } from '@fasrun/plugin-workflow-common';
export interface AutomationOptions {
  masterKey?: WorkflowKey | undefined;
  onHumanWaitIssued?: (run: Run, wait: Pick<Wait, 'id' | 'nodeId' | 'formSchema'>) => Promise<void>;
  warnWorkflow?: (reason: string, id: string) => void;
  authorizeApproval?: (run: Run, actorId: string) => Promise<boolean>;
  authorizeActor?: (org: string, team: string, actor: string, permissions: string[]) => Promise<boolean>;
}
export interface Session {
  children?: Record<string, WorkflowDefinition>;
  definition: WorkflowDefinition;
  inputs: Values;
  labels: Record<string, DataLabels>;
  started: number;
  deadline: number;
  suspendedAt?: number;
  steps: number;
  halted?: boolean;
  used: string[];
  // Path includes branch/iteration indices. Only completed instructions are replayed from this journal.
  cursor?: Cursor;
  journal: Record<string, Journal>;
}
export interface GraphRunRequest {
  triggerKind?: WorkflowRunTriggerKind;
  authorize?: (permission: string) => Promise<boolean>;
  pinnedVersions?: Record<string, number>;
  orgId: string;
  actorId: string;
  definition: WorkflowDefinition;
  inputs?: Values;
  labels?: Record<string, DataLabels>;
}
type Listener = (event: WorkflowGraphEvent) => void;
export function createGraphRunner(
  options: Catalogs &
    AutomationOptions & {
      resolveVariables?: RuntimeVariableResolver | undefined;
      repository?: WorkflowRepository;
      now?: () => number;
    },
) {
  const repository = options.repository ?? createMemoryWorkflowRepository(),
    now = options.now ?? Date.now;
  const masterKey = options.masterKey ?? (repository.persistent ? undefined : randomBytes(32).toString('hex'));
  const missingKey = () => new FasrunError(ErrorCodes.UPSTREAM_UNAVAILABLE, '未配置工作流密钥');
  async function inspect(org: string, definition: WorkflowDefinition) {
    const children: Record<string, WorkflowDefinition> = {};
    const permissions = new Set<string>();
    const visited = new Set<string>();
    async function walk(def: WorkflowDefinition, path: string[]) {
      if (path.length > 3 || path.includes(def.id) || def.teamId !== definition.teamId) throw invalid();
      const key = [...path, def.id].join('/');
      if (visited.has(key)) return;
      if (visited.size >= 500) throw invalid();
      visited.add(key);
      validate(def);
      for (const p of requiresPermissions(def.graph.nodes, options)) permissions.add(p);
      for (const n of def.graph.nodes)
        if (n.kind === 'sub_workflow') {
          let child = children[n.definitionId];
          if (!child) {
            const row = await repository.definition(org, n.definitionId);
            if (
              !row?.published ||
              row.status === 'archived' ||
              row.teamId !== definition.teamId ||
              row.published.status !== 'published' ||
              row.published.id !== n.definitionId
            )
              throw invalid();
            child = children[n.definitionId] = row.published;
          }
          await walk(child, [...path, def.id]);
        }
    }
    await walk(definition, []);
    return {
      children,
      permissions: [...permissions],
      versions: Object.fromEntries([definition, ...Object.values(children)].map((d) => [d.id, d.version])),
    };
  }
  const listeners = new Set<Listener>();
  const controllers = new Map<string, AbortController>();
  function publish(event: unknown) {
    const parsed = Object.freeze(WorkflowGraphEventSchema.parse(event));
    for (const listener of listeners)
      void Promise.resolve()
        .then(() => listener(parsed))
        .catch(() => undefined);
  }
  function validate(def: WorkflowDefinition) {
    return validateGraph(def, options);
  }
  async function drive(run: Run, state: Session, resume?: Resume, debug?: WorkflowNodeExecution[]) {
    const { id: runId, orgId } = run;
    const emit = (event: object) => {
      if (!debug) publish({ ...event, orgId, runId, at: new Date(now()).toISOString() });
    };
    const ctrl = new AbortController();
    controllers.set(runId, ctrl);
    const timer = setTimeout(() => ctrl.abort(), Math.max(0, state.deadline - now()));
    const check = () => {
      if (ctrl.signal.aborted || now() >= state.deadline || state.halted) throw new Stop();
    };
    async function guard() {
      check();
      if (debug) return;
      for (;;) {
        const current = await repository.run(orgId, runId);
        check();
        if (!current || current.commandState === 'aborted') throw new Stop();
        if (current.commandState !== 'paused') return;
        await delay(30);
        check();
      }
    }
    async function bounded<T>(operation: Promise<T>) {
      let stop: () => void;
      const interrupted = new Promise<never>((_, reject) => {
        stop = () => reject(new Stop());
        ctrl.signal.addEventListener('abort', stop, { once: true });
        if (ctrl.signal.aborted) stop();
      });
      try {
        return await Promise.race([operation, interrupted]);
      } finally {
        ctrl.signal.removeEventListener('abort', stop!);
      }
    }
    try {
      if (!resume) emit({ type: 'run_started' });
      let keyUnavailable = false;
      let result: Awaited<ReturnType<typeof traverse>> | undefined;
      try {
        result = await traverse({
          ...options,
          waitKey: () => {
            if (!masterKey) {
              keyUnavailable = true;
              throw new Stop();
            }
            return masterKey;
          },
          run,
          state,
          now,
          guard,
          bounded,
          emit,
          ...(resume ? { resume } : {}),
          debug: !!debug,
          append: async (node) => {
            if (debug) debug.push(node);
            else await repository.append(run, node);
          },
        });
        await guard();
        run.status = result.status;
      } catch {
        run.status = 'failed';
      }
      run.durationMs = Math.max(0, now() - state.started);
      run.summary = { ...run.summary, steps: state.steps };
      if (!debug) {
        const current = await repository.run(orgId, runId);
        if (current?.status === 'aborted') run.status = 'aborted';
        else {
          const waits =
            run.status === 'waiting' ? Object.values(state.journal).flatMap((j) => (j.wait ? [j.wait] : [])) : [];
          if (waits.length) state.suspendedAt = now();
          try {
            await repository.settle(run, waits, state);
          } catch (error) {
            if (!waits.length) throw error;
            run.status = 'failed';
            await repository.settle(run, [], state);
          }
          if (run.status === 'waiting' && options.onHumanWaitIssued) {
            const issued = new Set(result!.issued.map((t) => digest(orgId, t)));
            for (const w of waits)
              if (w.waitKind === 'human' && issued.has(w.tokenDigest)) {
                // Approval tokens belong to the assigned todo, never the initiating HTTP caller.
                result!.issued = result!.issued.filter((t) => digest(orgId, t) !== w.tokenDigest);
                try {
                  await options.onHumanWaitIssued(run, {
                    id: w.id,
                    nodeId: w.nodeId,
                    ...(w.formSchema ? { formSchema: w.formSchema } : {}),
                  });
                } catch {
                  options.warnWorkflow?.('human_wait_issue_failed', run.id);
                  await repository.fail(orgId, run.id, w.id);
                  run.status = 'failed';
                  break;
                }
              }
          }
        }
      }
      if (run.status !== 'waiting') emit({ type: 'run_finished', status: run.status });
      if (keyUnavailable) throw missingKey();
      return { run, waitTokens: run.status === 'waiting' ? result!.issued : [], pool: result?.pool };
    } finally {
      clearTimeout(timer);
      controllers.delete(runId);
    }
  }
  async function start(
    request: GraphRunRequest,
    debug?: WorkflowNodeExecution[],
    persist = (run: Run) => repository.create(run),
  ) {
    const definition = WorkflowDefinitionSchema.parse(structuredClone(request.definition));
    if ('orgId' in request.definition && request.definition.orgId !== request.orgId) throw missing();
    const { children, permissions, versions } = await inspect(request.orgId, definition);
    if (request.pinnedVersions && JSON.stringify(versions) !== JSON.stringify(request.pinnedVersions)) throw conflict();
    const parentPermissions = requiresPermissions(definition.graph.nodes, options);
    for (const p of permissions)
      if (
        request.authorize
          ? !(await request.authorize(p))
          : Object.keys(children).length && !parentPermissions.has(p) && !options.authorizeActor
      )
        throw invalid();
    if (
      options.authorizeActor &&
      !request.authorize &&
      !debug &&
      !(await options.authorizeActor(request.orgId, definition.teamId, request.actorId, permissions))
    )
      throw invalid();

    if (!debug && definition.status !== 'published') throw invalid();
    const started = now();
    const state: Session = {
      children,
      definition,
      inputs: structuredClone(request.inputs ?? {}),
      labels: structuredClone(request.labels ?? {}),
      started,
      deadline: started + definition.limits.timeoutSec * 1000,
      steps: 0,
      used: [],
      journal: {},
    };
    const run: Run = {
      id: newId('wfr'),
      orgId: request.orgId,
      teamId: definition.teamId,
      definitionId: definition.id,
      definitionVersion: definition.version,
      status: 'running',
      triggerKind: WorkflowRunTriggerKindSchema.parse(request.triggerKind ?? 'manual'),
      commandState: 'running',
      createdBy: request.actorId,
      durationMs: 0,
      summary: { steps: 0, permissions },
    };
    if (!debug) await persist(run);
    return { run: structuredClone(run), completion: drive(run, state, undefined, debug) };
  }
  const denied = () => new FasrunError(ErrorCodes.FORBIDDEN, 'Workflow permission denied');
  async function authorizeContinuation(run: Run) {
    if (
      options.authorizeActor &&
      !(await options.authorizeActor(run.orgId, run.teamId, run.createdBy, run.summary.permissions))
    )
      throw denied();
  }
  async function continueClaimed(run: Run, state: Session, resume: Resume) {
    if (state.suspendedAt !== undefined) state.deadline += Math.max(0, now() - state.suspendedAt);
    run.status = 'running';
    return drive(run, state, resume);
  }
  function openWait(org: string, wait: Wait) {
    if (!masterKey) throw missingKey();
    if (!wait.sealedToken) throw invalid();
    const token = vault(masterKey, org + ':' + wait.id, 'wait').open(wait.sealedToken);
    if (digest(org, token) !== wait.tokenDigest) throw invalid();
    return token;
  }
  // Validate before taking locks. The caller owns the shared todo/checkpoint
  // transaction and may only invoke the returned continuation after commit.
  async function prepareHumanApproval(
    org: string,
    id: string,
    runId: string,
    payload: unknown,
    actorId: string,
    rework?: { decision: 'reject' } | { decision: 'rework'; note: string; targetNodeId: string | undefined },
  ) {
    const item = await repository.wait(org, id);
    if (!item || item.run.id !== runId || item.wait.waitKind !== 'human') throw conflict();
    const { run, wait } = item;
    if (!options.authorizeApproval || !(await options.authorizeApproval(run, actorId))) throw denied();
    await authorizeContinuation(run);
    if (wait.timeoutAt <= now()) {
      await repository.fail(org, runId, id);
      throw conflict();
    }
    if (rework?.decision === 'reject') {
      return async (store: WorkflowRepository) => {
        await store.command(org, runId, 'aborted', id);
        return () => {
          publish({ type: 'run_finished', status: 'aborted', orgId: org, runId, at: new Date(now()).toISOString() });
          controllers.get(runId)?.abort();
          return Promise.resolve({
            run: { ...run, status: 'aborted' as const, commandState: 'aborted' as const },
            waitTokens: [],
            pool: undefined,
          });
        };
      };
    }
    if (rework && (!rework.note.trim() || (rework.targetNodeId !== undefined && rework.targetNodeId !== wait.nodeId)))
      throw invalid();
    checkHumanForm(wait, payload, !!rework);
    let token: string;
    try {
      token = openWait(org, wait);
    } catch (error) {
      if (error instanceof FasrunError && error.platformCode === ErrorCodes.UPSTREAM_UNAVAILABLE) throw error;
      options.warnWorkflow?.('human_wait_unseal_failed', id);
      await repository.fail(org, runId, id);
      throw conflict();
    }
    return async (store: WorkflowRepository) => {
      const state = await store.claim(org, wait.tokenDigest, now(), payload, !!rework);
      // Only server-validated routing metadata may extend the form after both schema checks.
      const result = rework
        ? { ...(payload as object), ...rework, targetNodeId: rework.targetNodeId ?? wait.nodeId }
        : payload;
      return () => continueClaimed(run, state, { token, payload: result, actorId });
    };
  }
  async function resumeWait(org: string, token: string, payload: unknown, actorId: string) {
    if (!actorId.trim()) throw denied();
    const hash = digest(org, token);
    const found = await repository.lookup(org, hash);
    if (!found) throw missing();
    const { waitKind, ...run } = found;
    if (waitKind === 'human') {
      // Managed approvals are only consumable by the joint todo transaction.
      if (options.authorizeApproval) throw denied();
      if (options.authorizeActor && !(await options.authorizeActor(org, run.teamId, actorId, ['work.answer'])))
        throw denied();
    }
    await authorizeContinuation(run);
    return continueClaimed(run, await repository.claim(org, hash, now(), payload), { token, payload, actorId });
  }
  async function resumeCheckpoint(
    org: string,
    id: string,
    kind: 'timer' | 'human',
    payload: unknown,
    actorId: string,
    runId?: string,
  ) {
    const item = await repository.wait(org, id);
    if (!item || item.wait.waitKind !== kind || (runId && item.run.id !== runId)) throw missing();
    return resumeWait(org, openWait(org, item.wait), payload, actorId);
  }
  async function wakeDueTimers(org: string) {
    // takeDue consumes the checkpoint. Leave it retryable until the key is restored.
    if (repository.persistent && !options.masterKey) return 0;
    let count = 0;
    for (let n = 0; n < 100; n++) {
      const due = await repository.takeDue(org, now());
      if (!due) break;
      const { run, state, waitId } = due;
      if (!state) {
        options.warnWorkflow?.('wait_expired', waitId);
        continue;
      }
      try {
        const wait = Object.values(state.journal).find((j) => j.wait?.id === waitId)?.wait;
        if (!wait || wait.waitKind !== 'timer') throw invalid();
        await authorizeContinuation(run);
        await continueClaimed(run, state, { token: openWait(org, wait), payload: {}, actorId: 'timer' });
        count++;
      } catch {
        options.warnWorkflow?.('timer_resume_failed', waitId);
        await repository.fail(org, run.id);
      }
    }
    return count;
  }
  async function sendCommand(org: string, id: string, raw: WorkflowCommand, actorId: string) {
    const c = WorkflowCommandSchema.parse(raw);
    const run = await repository.run(org, id);
    if (!run) throw missing();
    if (run.status === 'aborted' && c.type === 'abort') return { run, waitTokens: [] };
    if (!['running', 'waiting'].includes(run.status)) throw conflict();
    if (c.type === 'resume' && c.waitToken && (await repository.lookup(org, digest(org, c.waitToken)))?.id !== id)
      throw conflict();
    const command = c.type === 'pause' ? 'paused' : c.type === 'abort' ? 'aborted' : 'running';
    await repository.command(org, id, command);
    if (command === 'aborted') {
      if (run.status === 'waiting')
        publish({ type: 'run_finished', status: 'aborted', orgId: org, runId: id, at: new Date(now()).toISOString() });
      controllers.get(id)?.abort();
    }
    if (c.type === 'resume' && c.waitToken) return resumeWait(org, c.waitToken, c.payload, actorId);
    return { run: (await repository.run(org, id))!, waitTokens: [] };
  }
  async function debugSingleNode(
    orgId: string,
    input: SingleNodeDebugInput,
    definition?: WorkflowDefinition,
    actorId = 'debug',
  ) {
    const data = SingleNodeDebugInputSchema.parse(input);
    const def =
      definition ?? (await repository.definitions(orgId)).find((d) => d.graph.nodes.some((n) => n.id === data.nodeId));
    if (!def || ('orgId' in def && def.orgId !== orgId)) throw missing();
    const n = def.graph.nodes.find((n) => n.id === data.nodeId);
    if (!n) throw missing();
    const inputs = Object.fromEntries(
      Object.keys({ ...data.mockVariables, ...n.inputs }).map((k) => [k, { scope: 'input' as const, key: k }]),
    );
    const records: WorkflowNodeExecution[] = [];
    if (n.kind !== 'step') {
      const { previewControl } = await import('./preview.js');
      return previewControl(n, data, options, def.limits);
    }
    const isolated = {
      id: def.id,
      version: def.version,
      teamId: def.teamId,
      name: def.name,
      status: def.status,
      limits: def.limits,
      graph: {
        nodes: [
          { kind: n.kind, id: n.id, catalogKey: n.catalogKey, catalogVersion: n.catalogVersion, inputs, dependsOn: [] },
        ],
      },
    };
    const job = await start(
      {
        orgId,
        actorId,
        definition: isolated,
        inputs: data.mockVariables,
        labels: data.mockLabels as Record<string, DataLabels>,
      },
      records,
    );
    await job.completion;
    const node = records[0];
    if (!node) throw invalid();
    return SingleNodeDebugResultSchema.parse({
      nodeId: n.id,
      status: node.status,
      dryRun: true,
      tainted: node.tainted,
      outputsSummary: node.outputsSummary,
      errorCode: node.errorCode,
      errorKind: node.errorKind,
    });
  }
  return {
    repository,
    validate,
    start,
    async run(request: GraphRunRequest) {
      return (await start(request)).completion;
    },
    resumeWait,
    inspect,
    prepareHumanApproval,
    resumeCheckpoint,
    wakeDueTimers,
    sendCommand,
    debugSingleNode,
    subscribeEvents(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export type GraphRunner = ReturnType<typeof createGraphRunner>;
