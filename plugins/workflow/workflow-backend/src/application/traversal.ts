import type { RuntimeVariableResolver } from '@fasrun/plugin-workflow-node';
import { setTimeout as delay } from 'node:timers/promises';
import type { DataLabels } from '@fasrun/contracts-core';
import {
  WorkflowWaitKindSchema,
  ApprovalFormSchema,
  dependencies,
  targets,
  evaluateConditionExpression,
  type WorkflowNode,
  type VariableSelector,
  type WorkflowGraphEvent,
  type WorkflowNodeExecution,
} from '@fasrun/plugin-workflow-common';
import type { WorkflowFailure, StepExecutionContext } from '@fasrun/plugin-workflow-node';
import { combineLabels, external, TaintedVariablePool, type Values, type Variable } from './tainted-variable-pool.js';
import { classify } from './workflow-engine.js';
import { digest, invalid, type Run, type Wait } from '../infrastructure/repository.js';
import { validateGraph, type Catalogs } from './validate.js';
import type { Session } from './graph-runner.js';

interface Answer {
  outputs: Values;
  labels: DataLabels;
  failure?: WorkflowFailure;
  target?: string;
  handled?: boolean;
}
// The outer cursor starts directly at the suspended node. Nested bodies recover
// their local scopes from path-indexed results without re-invoking completed steps.
export interface Cursor {
  pool: [string, Variable][];
  pending: string[];
  skipped: string[];
  choices: [string, Answer][];
}
export interface Journal {
  done?: Answer;
  wait?: Wait;
}
export interface Resume {
  token: string;
  payload: unknown;
  actorId: string;
}
export class Stop extends Error {}
class Suspended extends Error {}
class Failed extends Error {
  constructor(readonly failure: WorkflowFailure) {
    super();
  }
}
const isTainted = (l: DataLabels) => l.excluded === true || l.trust === 'untrusted';
type NodeEvent<T = WorkflowGraphEvent> = T extends { stepId: string } ? Omit<T, 'at' | 'runId' | 'orgId'> : never;
import { newId } from '@fasrun/contracts-core';
import { vault, type WorkflowKey } from './sealed.js';
interface Runtime extends Catalogs {
  resolveVariables?: RuntimeVariableResolver | undefined;
  run: Run;
  state: Session;
  waitKey: () => WorkflowKey;
  resume?: Resume;
  debug?: boolean;
  now: () => number;
  emit: (event: NodeEvent) => void;
  append: (node: WorkflowNodeExecution) => Promise<void>;
  guard: () => Promise<void>;
  bounded: <T>(promise: Promise<T>) => Promise<T>;
}
export async function traverse(
  rt: Runtime,
  child?: { def: Session['definition']; path: string; pool: TaintedVariablePool; labels: DataLabels },
) {
  const { run, state: s, stepCatalog, conditionCatalog } = rt;
  const def = child?.def ?? s.definition;
  let terminal: Values = {};
  const { select } = validateGraph(def, rt);
  const root =
    child?.pool ??
    (s.cursor ? TaintedVariablePool.restore(s.cursor.pool) : new TaintedVariablePool(s.inputs, s.labels));
  root.set({ scope: 'sys', key: 'runId' }, run.id, combineLabels([]));
  const issued: string[] = [];
  const evaluate = (expr: Parameters<typeof evaluateConditionExpression>[0], values: Values) =>
    evaluateConditionExpression(expr, values, (key, v) => conditionCatalog.getCondition(key, v)?.evaluate);
  function charge() {
    if (
      s.steps >= s.definition.limits.maxSteps ||
      (child &&
        Object.keys(s.journal).filter((path) => path.startsWith(child.path + '/')).length >= def.limits.maxSteps)
    ) {
      s.halted = true;
      throw new Stop();
    }
    s.steps++;
  }
  async function block(
    pool: TaintedVariablePool,
    path: string,
    group: WorkflowNode[],
    inherited: DataLabels,
  ): Promise<DataLabels> {
    const cursor = path === '' ? s.cursor : undefined;
    const choices = new Map<string, Answer>(cursor?.choices);
    const skipped = new Set<string>(cursor?.skipped);
    const pending = cursor ? group.filter((n) => cursor.pending.includes(n.id)) : group;
    for (const [index, n] of pending.entries()) {
      await rt.guard();
      const routes = group.filter((source) => targets(source).includes(n.id));
      const chosen = routes.map((source) => choices.get(source.id)).filter((a) => a?.target === n.id);
      const deps = dependencies(n);
      if ((routes.length && !chosen.length) || (deps.length && !chosen.length && deps.every((id) => skipped.has(id)))) {
        skipped.add(n.id);
        continue;
      }
      const fail = chosen.find((a) => a?.failure)?.failure;
      const controls = [
        inherited,
        ...chosen.map((a) => a!.labels),
        ...deps.flatMap((id) => (choices.has(id) ? [choices.get(id)!.labels] : [])),
      ];
      let answer: Answer;
      try {
        answer = await visit(n, pool, path + '/' + n.id, combineLabels(controls), fail);
      } catch (error) {
        if (path === '' && error instanceof Suspended) {
          s.cursor = {
            pool: pool.snapshot(),
            pending: pending.slice(index).map((x) => x.id),
            skipped: [...skipped],
            choices: [...choices],
          };
        }
        throw error;
      }
      if (path === (child?.path ?? '')) terminal = answer.outputs;
      pool.setNodeOutput(n.id, answer.outputs, answer.labels);
      choices.set(n.id, answer);
      if (answer.failure && !answer.handled) throw new Failed(answer.failure);
      if (answer.failure && answer.target) skipped.add(n.id);
    }
    return combineLabels([inherited, ...Array.from(choices.values(), (a) => a.labels)]);
  }
  async function visit(
    n: WorkflowNode,
    pool: TaintedVariablePool,
    path: string,
    inherited: DataLabels,
    fail?: WorkflowFailure,
  ): Promise<Answer> {
    const prev = s.journal[path];
    if (prev?.done) return prev.done;
    if (prev?.wait && (!rt.resume || digest(run.orgId, rt.resume.token) !== prev.wait.tokenDigest))
      throw new Suspended();
    if (!prev) {
      charge();
      s.journal[path] = {};
      rt.emit({ type: 'node_started', stepId: n.id });
    } else if (prev.wait) {
      charge();
      rt.emit({ type: 'node_resumed', stepId: n.id });
    }
    const start = rt.now(),
      inputs: Values = Object.create(null) as Values,
      inputLabels: Record<string, DataLabels> = {};
    // A resume payload is external even when resume throws and takes a recovery edge.
    let labels = prev?.wait ? combineLabels([inherited, external]) : inherited;
    const read = (v: VariableSelector): Variable => {
      const item = pool.get(v);
      if (!item) throw invalid();
      labels = combineLabels([labels, item.labels]);
      return item;
    };
    const resolve = (selectors: Record<string, VariableSelector>, source: TaintedVariablePool) =>
      Object.fromEntries(
        Object.entries(selectors).map(([k, v]) => {
          const item = source.get(v);
          if (!item) throw invalid();
          labels = combineLabels([labels, item.labels]);
          return [k, item.value];
        }),
      );
    async function execute(): Promise<Answer> {
      // Resolve all available labels before taking an error strategy for a missing input.
      let missingInput = false;
      for (const [k, v] of Object.entries(n.inputs)) {
        // Only a selector embedded in the published graph can name an environment reference.
        const item =
          pool.get(v) ??
          (v.scope === 'env' && n.kind === 'step'
            ? {
                value: /^(vars|secrets)\.[A-Z][A-Z0-9_]{1,63}$/.test(v.key) ? '${{ ' + v.key + ' }}' : v.key,
                labels: combineLabels([]),
              }
            : undefined);
        if (!item) {
          missingInput = true;
          continue;
        }
        labels = combineLabels([labels, item.labels]);
        inputs[k] = item.value;
        inputLabels[k] = combineLabels([inherited, item.labels]);
      }
      if (missingInput) throw invalid();
      if (fail) {
        inputs.errorCode = fail.errorCode;
        inputs.errorKind = fail.errorKind;
        inputLabels.errorCode = inputLabels.errorKind = inherited;
      }
      if (n.kind === 'step') {
        const entry = stepCatalog.getStep(n.catalogKey, n.catalogVersion)!;
        if (rt.debug && !entry.supportsDryRun) throw invalid();
        let bound = inputs;
        let secrets: string[] = [];
        const trusted = Object.fromEntries(
          Object.entries(n.inputs)
            .filter(([key, selector]) => selector.scope === 'env' && inputLabels[key]?.trust === 'confirmed')
            .map(([key]) => [key, inputs[key]]),
        );
        if (rt.resolveVariables && JSON.stringify(trusted).includes('${{')) {
          // Debug sessions must never unseal production credentials.
          if (rt.debug) throw invalid();
          const result = await rt.bounded(
            rt.resolveVariables({ orgId: run.orgId, ...(run.teamId ? { teamId: run.teamId } : {}), input: trusted }),
          );
          const resolved = result.resolved as Values;
          bound = { ...inputs };
          for (const key of Object.keys(trusted)) bound[key] = resolved[key];
          secrets = result.usedSecrets;
          if (secrets.length) {
            labels = { ...labels, excluded: true, tags: { ...labels.tags, secret_material: 'true' } };
            for (const k of Object.keys(inputs)) inputLabels[k] = labels;
          }
        }
        const context: StepExecutionContext = {
          orgId: run.orgId,
          actorId: run.createdBy,
          requestId: run.id,
          workId: run.id,
          stepId: n.id,
          inputs: bound,
          inputLabels,
          ...(rt.debug ? { dryRun: true, replayMode: true } : {}),
        };
        for (let attempt = 0; ; attempt++) {
          try {
            const result = await rt.bounded(
              prev?.wait
                ? entry.resume!({
                    ...structuredClone(context),
                    waitToken: rt.resume!.token,
                    resumedBy: rt.resume!.actorId,
                    resumePayload: rt.resume!.payload,
                  })
                : entry.execute(structuredClone(context)),
            );
            await rt.guard();
            if (result.status === 'failed')
              throw new Failed({
                errorCode: 'WORKFLOW_STEP_FAILED',
                errorKind: result.errorKind === 'transient' ? 'transient' : 'permanent',
              });
            if (result.status === 'waiting') {
              const w = result.wait;
              if (
                secrets.some((secret) => w?.waitToken.includes(secret)) ||
                !w?.waitToken.trim() ||
                w.waitToken !== w.waitToken.trim() ||
                !WorkflowWaitKindSchema.safeParse(w.kind).success ||
                w.waitToken.length > 512 ||
                !entry.resume ||
                (n.waitKind && w.kind !== n.waitKind)
              )
                throw invalid();
              const delaySec = n.delaySec ?? w.delaySec;
              const timestamp = n.resumeAt ?? w.resumeAt;
              if (delaySec !== undefined && (!Number.isInteger(delaySec) || delaySec < 1 || delaySec > 604800))
                throw invalid();
              const resumeAt =
                w.kind === 'timer'
                  ? timestamp
                    ? Date.parse(timestamp)
                    : delaySec
                      ? rt.now() + delaySec * 1000
                      : undefined
                  : undefined;
              if (
                resumeAt !== undefined &&
                (!Number.isFinite(resumeAt) || resumeAt < rt.now() - 300000 || resumeAt > rt.now() + 30 * 86400000)
              )
                throw invalid();
              if (w.kind === 'timer' && n.catalogKey === 'workflow.timer' && resumeAt === undefined) throw invalid();
              const form = w.kind === 'human' ? (n.approvalFormSchema ?? w.approvalFormSchema) : undefined;
              const timeoutAt = w.timeoutAt
                ? Date.parse(w.timeoutAt)
                : resumeAt !== undefined
                  ? Math.max(s.deadline, resumeAt + Math.max(3600000, def.limits.timeoutSec * 1000))
                  : s.deadline;
              const tokenDigest = digest(run.orgId, w.waitToken);
              if (!Number.isFinite(timeoutAt) || timeoutAt <= rt.now() || s.used.includes(tokenDigest)) throw invalid();
              s.used.push(tokenDigest);
              const id = newId('wfw');
              s.journal[path] = {
                wait: {
                  id,
                  nodeId: n.id,
                  tokenDigest,
                  timeoutAt,
                  waitKind: w.kind,
                  ...(resumeAt !== undefined ? { resumeAt: new Date(resumeAt).toISOString() } : {}),
                  ...(form ? { formSchema: ApprovalFormSchema.parse(form) } : {}),
                  ...(resumeAt !== undefined || w.kind === 'human'
                    ? { sealedToken: vault(rt.waitKey(), run.orgId + ':' + id, 'wait').seal(w.waitToken) }
                    : {}),
                },
              };
              issued.push(w.waitToken);
              throw new Suspended();
            }
            return {
              outputs: secrets.length
                ? Object.fromEntries(
                    Object.entries(result.outputs)
                      .filter(([k]) => !secrets.some((v) => k.includes(v)))
                      .map(([k, value]) => {
                        const serialized = JSON.stringify(value);
                        return [
                          k,
                          secrets.some((v) => serialized?.includes(JSON.stringify(v).slice(1, -1)))
                            ? '[REDACTED]'
                            : value,
                        ];
                      }),
                  )
                : result.outputs,
              labels,
            };
          } catch (e) {
            if (e instanceof Suspended || e instanceof Stop) throw e;
            const failure = e instanceof Failed ? e.failure : classify(e);
            if (prev?.wait || attempt >= (n.retry?.maxRetries ?? 0) || failure.errorKind !== 'transient')
              throw new Failed(failure);
            charge();
            const backoff = (n.retry?.backoffSeconds ?? 0) * 1000;
            if (backoff) await rt.bounded(delay(backoff, undefined, { ref: false }));
            await rt.guard();
          }
        }
      }
      if (n.kind === 'sub_workflow') {
        const sub = s.children?.[n.definitionId];
        if (!sub) throw invalid();
        // A shared journal and step budget keep nested waits atomic with their parent.
        try {
          const result = await traverse(
            {
              ...rt,
              run: { ...run, triggerKind: 'sub_workflow', definitionId: sub.id, definitionVersion: sub.version },
            },
            { def: sub, path: path + '/child', pool: new TaintedVariablePool(inputs, inputLabels), labels },
          );
          issued.push(...result.issued);
          if (result.status === 'waiting') throw new Suspended();
          return {
            outputs: result.outputs,
            labels: combineLabels([labels, result.labels]),
            ...(n.next ? { target: n.next } : {}),
          };
        } catch (error) {
          if (error instanceof Suspended || error instanceof Stop || n.onError !== 'default_value') throw error;
          return {
            outputs: n.defaultValue ?? {},
            labels: combineLabels([labels, external]),
            ...(n.next ? { target: n.next } : {}),
          };
        }
      }
      if (n.kind === 'branch') {
        const matched = evaluate(n.condition, inputs);
        return { outputs: { matched }, labels, target: matched ? n.trueTarget : n.falseTarget };
      }
      if (n.kind === 'parallel') {
        const forks = n.branches.map(() => pool.forkBranch());
        const results = await Promise.allSettled(
          n.branches.map((ids, i) => block(forks[i]!, path + '/' + i, select(ids), labels)),
        );
        const failed = results.find((r) => r.status === 'rejected' && !(r.reason instanceof Suspended));
        if (failed?.status === 'rejected') throw failed.reason;
        if (results.some((r) => r.status === 'rejected')) throw new Suspended();
        labels = combineLabels([labels, ...results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))]);
        pool.mergeBranches(forks);
        return { outputs: resolve(n.aggregator, pool), labels };
      }
      if (n.kind === 'iteration') {
        const values = read(n.source).value;
        if (!Array.isArray(values)) throw invalid();
        if (values.length > def.limits.maxLoopIterations) throw new Stop();
        const items: unknown[] = [];
        for (const [i, value] of values.entries()) {
          const local = pool.forkBranch();
          local.set({ scope: 'loop', key: 'item' }, value, labels);
          local.set({ scope: 'loop', key: 'index' }, i, labels);
          try {
            labels = combineLabels([labels, await block(local, path + '/' + i, select(n.body), labels)]);
            items.push(resolve({ item: n.output }, local).item);
          } catch (e) {
            if (!(e instanceof Failed) || n.errorMode === 'terminated') throw e;
            labels = combineLabels([labels, ...local.snapshot().map(([, v]) => v.labels)]);
            if (n.errorMode === 'continue_on_error') items.push(null);
          }
        }
        return { outputs: { items }, labels };
      }
      let vars = resolve(n.loopVariables, pool);
      for (let i = 0; i < n.maxIterations; i++) {
        const local = pool.forkBranch();
        for (const [key, value] of Object.entries({ ...vars, index: i }))
          local.set({ scope: 'loop', key }, value, labels);
        labels = combineLabels([labels, await block(local, path + '/' + i, select(n.body), labels)]);
        vars = { ...vars, ...resolve(n.updates, local) };
        if (evaluate(n.exitCondition, { ...inputs, ...vars, index: i })) return { outputs: vars, labels };
      }
      throw new Stop();
    }
    let answer: Answer | undefined;
    try {
      answer = await execute();
    } catch (e) {
      if (e instanceof Suspended && !s.journal[path]?.wait) throw e;
      if (!(e instanceof Suspended)) {
        const failure = e instanceof Failed ? e.failure : classify(e);
        const strategy = n.kind === 'step' && !(e instanceof Stop) ? n.errorStrategy : undefined;
        answer = { outputs: {}, labels, failure };
        if (strategy?.mode === 'default_value') answer = { ...answer, handled: true, outputs: strategy.defaultOutputs };
        if (strategy?.mode === 'fail_branch')
          answer = { ...answer, handled: true, target: strategy.targetStepId, outputs: { ...failure } };
        if (e instanceof Stop) s.halted = true;
      }
    }
    const wait = answer ? undefined : s.journal[path]?.wait;
    const record: WorkflowNodeExecution = {
      nodeId: n.id,
      nodeKind: n.kind,
      durationMs: Math.max(0, rt.now() - start),
      status: answer?.failure ? 'failed' : wait ? 'waiting' : 'resolved',
      inputsSummary: labels.tags?.secret_material ? '[REDACTED]' : Object.keys(inputs).length + ' 项输入',
      outputsSummary: labels.tags?.secret_material
        ? '[REDACTED]'
        : Object.keys(answer?.outputs ?? {}).length + ' 项输出',
      tainted: isTainted(answer?.labels ?? labels),
      ...answer?.failure,
    };
    await rt.append(record);
    if (!answer && wait) {
      rt.emit({ type: 'node_waiting', stepId: n.id, waitKind: wait.waitKind });
      throw new Suspended();
    }
    if (!answer) throw invalid();
    s.journal[path] = { done: answer };
    if (answer.failure) rt.emit({ type: 'node_failed', stepId: n.id, ...answer.failure });
    else rt.emit({ type: 'node_succeeded', stepId: n.id });
    if (s.halted) throw new Stop();
    return answer;
  }
  try {
    const labels = await block(root, child?.path ?? '', select(), child?.labels ?? combineLabels([]));
    return { status: 'resolved' as const, issued, pool: root, outputs: terminal, labels };
  } catch (e) {
    if (e instanceof Suspended) return { status: 'waiting' as const, issued, pool: root };
    throw e;
  }
}
