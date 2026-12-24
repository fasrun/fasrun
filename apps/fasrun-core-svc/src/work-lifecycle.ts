import type { createExecutionKeyClient } from '@fasrun/plugin-connect-backend';
import type { FasrunTelemetryRecorder } from '@fasrun/plugin-insight-node';
import { createHash } from 'node:crypto';
import type { AuditService, DataRefService, FileStorageService } from '@fasrun/backend-plugin-api';
import type { OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import {
  createEntryTodoNotificationRepository,
  createTodoNotificationService,
  type CreateTodoNotificationServiceOptions,
} from '@fasrun/plugin-entry-backend';
import {
  createEnvironmentRepository,
  createExecutionScheduler,
  createSchedulerRepository,
  formatAttemptBranchName,
  redactNodeText,
  type ExecutionSchedulerDeps,
  type NodeFrameEvent,
  type NodeGrpcServer,
  type InfraRetryEvent,
} from '@fasrun/plugin-environment-backend';
import type { ExecutionRunRecord } from '@fasrun/plugin-environment-common';
import { createKnowledgeRepository, withOrganizationLock } from '@fasrun/plugin-knowledge-backend';
import { createOrchestrationRepository } from '@fasrun/plugin-orchestration-backend';
import {
  WorkLaunchSchema,
  type WorkRecord,
  type StepRunRecord,
  type PlanDocument,
} from '@fasrun/plugin-orchestration-common';
import { createSpecRepository } from '@fasrun/plugin-spec-backend';

type Dispatch = Parameters<NonNullable<ExecutionSchedulerDeps['onDispatch']>>[0];
type Resolution = Parameters<NonNullable<CreateTodoNotificationServiceOptions['onTodoResolved']>>[0];
type Action = 'pause' | 'resume' | 'retry' | 'cancel';
type Deps = {
  telemetry: FasrunTelemetryRecorder;
  gateway: ReturnType<typeof createExecutionKeyClient>;
  modelAllowed: (work: WorkRecord, provider: string, model: string) => Promise<boolean>;
  db: OrgScopedDatabaseService;
  audit: AuditService;
  storage: FileStorageService;
  refs: DataRefService;
  scheduler: Omit<ExecutionSchedulerDeps, 'repository' | 'onDispatch'>;
  transport: () => NodeGrpcServer | undefined;
  githubEnabled: (orgId: string, repo: string, id: unknown) => Promise<boolean>;
  completed: (work: WorkRecord) => Promise<void>;
};
type LogItem = { seq: number; timestamp: string; stream: string; text: string };
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const active = (r: ExecutionRunRecord) => ['preparing', 'running', 'waiting_input'].includes(r.status);
const ended = (work: WorkRecord) => ['completed', 'cancelled'].includes(work.status);
const count = (v: unknown) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? Math.min(v, 2147483647) : 0;
function reportedUsage(payload: Record<string, unknown>, previous: ExecutionRunRecord['usageSummary']) {
  const tokens = payload['tokens'];
  const usage = typeof tokens === 'object' && tokens ? (tokens as Record<string, unknown>) : payload;
  const total = typeof tokens === 'number' ? tokens : usage['totalTokens'];
  const prompt = usage['promptTokens'],
    completion = usage['completionTokens'];
  if (
    ![total, prompt, completion].some((value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
  )
    return previous;
  const promptTokens = count(prompt),
    completionTokens = count(completion);
  const totalTokens = count(total) || count(promptTokens + completionTokens);
  if (
    previous &&
    (totalTokens < previous.totalTokens ||
      (totalTokens === previous.totalTokens && prompt == null && completion == null))
  )
    return previous;
  return { promptTokens, completionTokens, totalTokens };
}
const stepKey = 'execute_work';
const logKey = (org: string, run: string) => 'execution-logs/' + digest(org + '/' + run) + '.json';
function missing(): never {
  throw new FasrunError(ErrorCodes.NOT_FOUND, '工作或执行记录不存在');
}
export function availableActions(
  work: WorkRecord,
  steps: readonly StepRunRecord[],
  runs: readonly ExecutionRunRecord[],
): Action[] {
  if (ended(work)) return [];
  const paused = steps.some(
    (s) => s.cfvId === work.currentCfvId && s.stepId === stepKey && s.metadata['paused'] === true,
  );
  if (paused) return ['resume', 'cancel'];
  const execution = steps.find((s) => s.cfvId === work.currentCfvId && s.stepId === stepKey);
  if (
    work.status === 'executing' &&
    execution &&
    runs.some((r) => r.stepRunId === execution.id && (active(r) || r.status === 'queued'))
  )
    return ['pause', 'cancel'];
  if (
    work.phase === 'execution' &&
    ['failed', 'needs_human'].includes(work.status) &&
    steps.some((s) => s.cfvId === work.currentCfvId && s.stepId === stepKey)
  )
    return ['retry', 'cancel'];
  return ['cancel'];
}
const missingGateway = '未配置团队模型网关，请在「连接器」配置模型网关或改用个人订阅';
export function createWorkLifecycle(deps: Deps) {
  const keyScope = (run: ExecutionRunRecord) => ({
    orgId: run.orgId,
    workId: run.workId,
    executionRunId: run.id,
    actorId: run.createdBy,
  });
  async function revoke(run: ExecutionRunRecord, completed = false) {
    if (run.callMode !== 'team_api') return;
    try {
      await deps.gateway.revoke({ ...keyScope(run), completed });
    } catch {
      await deps.audit.record(
        { orgId: run.orgId, actorId: run.createdBy, requestId: newId('req') },
        'connect.model_gateway.revoke_failed',
        { workId: run.workId, executionId: run.id },
      );
    }
  }
  async function issue({ run, template }: Dispatch, work: WorkRecord, configuredModel: string | undefined) {
    const provider = { codex: 'openai', 'claude-code': 'anthropic', agy: 'google' }[run.executorKey];
    const model =
      configuredModel ??
      template.allowedModels[0] ??
      { codex: 'gpt-5-codex', 'claude-code': 'claude-sonnet-4', agy: 'gemini-2.5-pro' }[run.executorKey];
    if (
      (template.allowedModels.length && !template.allowedModels.includes(model)) ||
      !(await deps.modelAllowed(work, provider, model))
    )
      return '当前模型不符合执行环境或组织安全策略，请检查模型白名单。';
    try {
      return (
        (await deps.gateway.issue({
          ...keyScope(run),
          model,
          provider,
          ttlSeconds: Math.min(3600, template.timeoutSeconds),
        })) ?? missingGateway
      );
    } catch {
      await revoke(run);
      return '团队模型网关签发短时凭据失败，请检查连接器和模型权限后重试。';
    }
  }
  // Both the public scheduler and the transaction-scoped work scheduler use this
  // allowlist. Never forward arbitrary input, repository URLs or integration credentials.
  async function prepareDispatch(
    event: Dispatch,
    work: WorkRecord,
    goal: string,
    branch: string | undefined,
    configuredModel: string | undefined,
  ) {
    const { nodeId, run, template, callMode, orgId } = event;
    const repo = work.repo ?? '';
    const cache = repo ? await createKnowledgeRepository(deps.db).getLatestFasfileCache(orgId, repo) : undefined;
    const github = await deps.githubEnabled(orgId, repo, cache?.parsedSummary.integrationId);
    const key = callMode === 'team_api' ? await issue(event, work, configuredModel) : undefined;
    if (typeof key === 'string') return key;
    return (traceId: string, parentSpanId: string, answer = '') => {
      const grpc = deps.transport();
      if (!grpc?.isNodeConnected(nodeId)) {
        void disconnected(orgId, run.id, nodeId).catch(() => undefined);
        return;
      }
      grpc.sendToNode(nodeId, {
        kind: 'dispatch',
        runId: run.id,
        payload: {
          traceId,
          parentSpanId,
          ...key,
          github,
          runId: run.id,
          workId: work.id,
          stepRunId: run.stepRunId,
          attemptNumber: run.attemptNumber,
          executorKey: run.executorKey,
          callMode,
          branchName: run.branchName,
          repo,
          title: redactNodeText(work.title),
          goal: redactNodeText(goal),
          baseBranch: branch ?? cache?.branch ?? 'main',
          fasfileSummary: redactNodeText(cache?.rawContent, 8192),
          timeoutMs: template.timeoutSeconds * 1000,
          allowedDomains: template.allowedDomains,
          allowedTools: template.allowedTools,
          answer,
        },
      });
    };
  }
  async function onDispatch(event: Dispatch) {
    const { run, orgId, nodeId } = event;
    const orch = createOrchestrationRepository(deps.db);
    const work = await orch.findWorkById(orgId, run.workId);
    if (!work) return;
    const steps = await orch.listStepRunsByWork(orgId, work.id);
    const step = steps.find((s) => s.id === run.stepRunId);
    const traceId = deps.telemetry.generateTraceId(),
      rootSpanId = deps.telemetry.generateSpanId();
    const chain = {
      orgId,
      teamId: work.teamId ?? work.projectId,
      workId: work.id,
      executionId: run.id,
      traceId,
      controlFlowVersion: step?.cfvId ?? work.currentCfvId ?? '',
      stepId: step?.stepId ?? stepKey,
      attributes: { stepRunId: run.stepRunId },
    };
    await deps.audit.record(
      { orgId, actorId: run.createdBy, requestId: newId('evt') },
      'orchestration.execution.dispatched',
      {
        traceId,
        rootSpanId,
        workId: work.id,
        executionId: run.id,
        stepRunId: run.stepRunId,
        controlFlowVersion: chain.controlFlowVersion,
      },
    );
    await deps.telemetry.recordStepRun({
      ...chain,
      spanId: rootSpanId,
      status: 'unset',
      startTimeMs: Date.parse(run.createdAt),
    });
    await deps.telemetry.recordNodeStateEvent({
      ...chain,
      nodeId,
      spanId: deps.telemetry.generateSpanId(),
      parentSpanId: rootSpanId,
      state: 'dispatched',
    });
    // Standalone scheduler callers can own the transport and release the slot themselves.
    if (!deps.transport()?.isNodeConnected(nodeId)) return;
    const intake = (await createEntryTodoNotificationRepository(deps.db).listTodos({ orgId, workId: work.id })).find(
      (t) => t.gateId === 'intake:' + work.id,
    );
    const send = await prepareDispatch(
      event,
      work,
      intake?.decisionCard.blockingReason || work.title,
      undefined,
      event.template.executorChain.find((c) => c.executor === run.executorKey)?.model,
    );
    if (typeof send === 'string') {
      await createSchedulerRepository(deps.db).releaseRunSlot(orgId, run.id, 'failed', new Date());
      throw new FasrunError(ErrorCodes.CONFIG_INVALID, send);
    }
    send(traceId, rootSpanId);
  }
  const readLogs = async (org: string, run: string): Promise<LogItem[]> => {
    const bytes = await deps.storage.get(logKey(org, run));
    return bytes ? (JSON.parse(Buffer.from(bytes).toString('utf8')) as LogItem[]) : [];
  };
  // Serialize gate decisions, interventions, reconnects and terminal frames across hosts.
  // Queue outbound frames until the corresponding transaction is visible to other sessions.
  async function change(
    orgId: string,
    workId: string,
    actorId: string,
    requestId: string,
    event:
      | { todo: Resolution }
      | { frame: NodeFrameEvent }
      | { action: Action; teamId: string | null }
      | { queued: string }
      | { infra: InfraRetryEvent },
  ) {
    const after: Array<() => void> = [];
    let released = false;
    let issued: ExecutionRunRecord | undefined;
    await withOrganizationLock(deps.db, orgId, 'lifecycle:' + workId, async (db) => {
      const orch = createOrchestrationRepository(db('orchestration'));
      const env = createEnvironmentRepository(db('environment'));
      const knowledge = createKnowledgeRepository(db('knowledge'));
      const specs = createSpecRepository(db('spec'));
      const entry = createEntryTodoNotificationRepository(
        db('entry'),
        async (org, id) => (await orch.findWorkById(org, id))?.workSeq,
      );
      const todos = createTodoNotificationService({ repository: entry, audit: deps.audit });
      const work = await orch.findWorkById(orgId, workId);
      if (!work || ('action' in event && event.teamId && work.teamId !== event.teamId)) {
        if ('action' in event) missing();
        return;
      }
      const runs = await env.listRunsByWork(orgId, workId);
      const steps = await orch.listStepRunsByWork(orgId, workId);
      const current = steps.find((s) => s.cfvId === work.currentCfvId && s.stepId === stepKey);
      if ('action' in event && !availableActions(work, steps, runs).includes(event.action))
        throw new FasrunError(ErrorCodes.CONFLICT, '当前状态不支持此操作');
      if (ended(work)) return;
      const recorder = deps.telemetry;
      const meta = current?.metadata ?? steps.find((s) => s.cfvId === work.currentCfvId)?.metadata;
      let traceId = typeof meta?.['traceId'] === 'string' ? meta['traceId'] : recorder.generateTraceId();
      let rootSpanId = typeof meta?.['rootSpanId'] === 'string' ? meta['rootSpanId'] : recorder.generateSpanId();
      const chain = (step?: StepRunRecord, run?: ExecutionRunRecord) => ({
        orgId,
        workId,
        teamId: work.teamId ?? work.projectId,
        traceId,
        executionId: run?.id ?? null,
        controlFlowVersion: step?.cfvId ?? work.currentCfvId ?? '',
        stepId: step?.stepId ?? 'intake',
        attributes: { stepRunId: step?.id ?? '' },
      });
      const state = async (step: StepRunRecord, run: ExecutionRunRecord, nodeId: string, status: string) => {
        const data = { ...chain(step, run), executionId: run.id };
        const terminal = ['cancelled', 'failed', 'completed'].includes(status);
        if (terminal)
          await recorder.recordStepRun({
            ...data,
            spanId: rootSpanId,
            status: status === 'completed' ? 'ok' : 'error',
            startTimeMs: Date.parse(run.createdAt),
          });
        await recorder.recordNodeStateEvent({
          ...data,
          spanId: recorder.generateSpanId(),
          parentSpanId: rootSpanId,
          nodeId,
          state: terminal
            ? 'finished'
            : status === 'running'
              ? 'started'
              : status === 'heartbeat_lost'
                ? 'heartbeat_lost'
                : 'dispatched',
          reason: status,
        });
      };
      const repo = work.repo ?? '';
      const actor = { orgId, actorId, requestId };
      const member = work.triggerMemberId;
      const update = async (patch: Partial<Pick<WorkRecord, 'status' | 'phase'>> & { currentCfvId?: string }) => {
        await orch.updateWork({ orgId, workId, ...patch });
        await deps.audit.record(actor, 'orchestration.work.transitioned', {
          workId,
          from: work.status,
          ...patch,
          action: 'action' in event ? event.action : undefined,
        });
      };
      const stopGates = async () => {
        for (const t of await entry.listTodos({ orgId, workId, status: 'pending' }))
          await entry.invalidateGateTodos(orgId, t.gateId, new Date());
      };
      const gate = async (
        kind: 'spec_review' | 'acceptance' | 'waiting_input' | 'needs_human',
        reason: string,
        ref: string,
      ) => {
        const question = kind === 'waiting_input';
        const choice = kind === 'needs_human' ? 'retry' : 'approve';
        await todos.createTodo({
          ...actor,
          workId,
          teamId: work.teamId ?? work.projectId,
          kind,
          gateId: kind + ':' + workId + ':' + ref,
          title:
            { spec_review: '规格确认', acceptance: '验收确认', needs_human: '需人处理', waiting_input: '执行提问' }[
              kind
            ] +
            ' · ' +
            work.title,
          assigneeMemberIds: [member],
          decisionCard: {
            blockingReason: redactNodeText(reason),
            allowFreeTextAnswer: question,
            ...(question ? {} : { recommendedOptionId: choice }),
            options: question
              ? []
              : [
                  { id: choice, value: choice, label: choice === 'retry' ? '重试' : '批准', recommended: true },
                  { id: 'cancel', value: 'cancel', label: '取消工作', danger: true },
                ],
          },
        });
      };
      const setStep = (s: StepRunRecord, status: StepRunRecord['status'], metadata: Record<string, unknown> = {}) =>
        orch.upsertStepRun({
          orgId,
          workId,
          cfvId: s.cfvId,
          stepId: s.stepId,
          stepKind: s.stepKind,
          catalogKey: s.catalogKey,
          catalogVersion: s.catalogVersion,
          definitionHash: s.definitionHash,
          idempotencyKey: s.idempotencyKey,
          status,
          metadata,
          createdBy: actorId,
        });
      const step = (
        cfvId: string,
        definition: PlanDocument['steps'][number],
        status: StepRunRecord['status'],
        metadata: Record<string, unknown> = {},
      ) =>
        orch.upsertStepRun({
          orgId,
          workId,
          cfvId,
          stepId: definition.id,
          stepKind: definition.kind,
          catalogKey: definition.catalogKey,
          catalogVersion: definition.catalogVersion,
          definitionHash: digest(JSON.stringify(definition)),
          idempotencyKey: digest(cfvId + '/' + definition.id),
          status,
          metadata: { traceId, rootSpanId, ...metadata },
          createdBy: actorId,
        });
      const versions = await orch.listControlFlowVersions(orgId, workId);
      const front = versions.find((v) => v.phase === 'front' && v.versionNumber === 1);
      const launch = WorkLaunchSchema.safeParse(front?.planDocument.metadata?.['launch']).data;
      const intake = (await entry.listTodos({ orgId, workId })).find((t) => t.gateId === 'intake:' + workId);
      const goal = redactNodeText(intake?.decisionCard.blockingReason || work.title);
      const scheduler = createExecutionScheduler({
        ...deps.scheduler,
        isNodeReady: (nodeId) => deps.transport()?.isNodeConnected(nodeId) ?? false,
        repository: createSchedulerRepository(db('environment')),
      });
      let answer = '';
      const release = async (run: ExecutionRunRecord, finalStatus: 'completed' | 'failed' | 'cancelled') => {
        await scheduler.completeRunAndRelease({ ...actor, runId: run.id, finalStatus });
        if (active(run)) await revoke(run, finalStatus === 'completed');
        released = true;
      };
      const stop = async () => {
        for (const r of runs.filter((r) => active(r) || r.status === 'queued')) {
          if (current && r.nodeId) await state(current, r, r.nodeId, 'cancelled');
          await release(r, 'cancelled');
          if (r.nodeId)
            after.push(() => {
              const grpc = deps.transport();
              if (r.nodeId && grpc?.isNodeConnected(r.nodeId))
                grpc.sendToNode(r.nodeId, { kind: 'cancel', runId: r.id, payload: { runId: r.id } });
            });
        }
        await stopGates();
      };
      const needHuman = async (s: StepRunRecord, reason: string) => {
        await setStep(s, 'failed', { paused: false, queueReason: null, summary: reason });
        await update({ phase: 'execution', currentCfvId: s.cfvId, status: 'needs_human' });
        await gate('needs_human', reason, newId('evt'));
      };
      async function dispatch(s: StepRunRecord, index: number, queued?: ExecutionRunRecord) {
        const setting = await knowledge.getRepoSetting(orgId, repo);
        const template = setting?.defaultEnvTemplateId
          ? await env.findEnvTemplateById(orgId, setting.defaultEnvTemplateId)
          : (await env.listEnvTemplates(orgId))[0];
        const chainEntry = template?.executorChain.flatMap((c) => Array.from({ length: c.maxAttempts }, () => c))[
          index
        ];
        const executor = chainEntry?.executor;
        if (!template || !executor || !repo || !setting || (setting.teamId && setting.teamId !== work!.teamId)) {
          if (queued) await release(queued, 'cancelled');
          return needHuman(
            s,
            !executor && template ? '执行链已耗尽，请检查日志后重试。' : '请检查仓库归属与默认执行环境。',
          );
        }
        const attemptNumber = queued?.attemptNumber ?? Math.max(0, ...runs.map((r) => r.attemptNumber)) + 1;
        const result = await scheduler.dispatchExecutionRun({
          ...actor,
          workId,
          workSeq: work!.workSeq,
          stepRunId: s.id,
          teamId: work!.teamId ?? null,
          triggerMemberId: member,
          ...(work!.source === 'workbench' && work!.callMode ? { requestedCallMode: work!.callMode } : {}),
          executorKey: executor,
          template,
          repoFullName: repo,
          attemptNumber,
          branchName: formatAttemptBranchName(workId, attemptNumber),
          ...(queued ? { runId: queued.id } : {}),
        });
        if (!queued) {
          traceId = recorder.generateTraceId();
          rootSpanId = recorder.generateSpanId();
        }
        const run = result.run;
        if (result.dispatched) {
          const send = await prepareDispatch(
            { orgId, run, template, nodeId: result.node.id, callMode: result.callMode },
            work!,
            goal,
            launch?.branch,
            chainEntry.model,
          );
          if (typeof send === 'string') {
            await scheduler.completeRunAndRelease({ ...actor, runId: run.id, finalStatus: 'failed' });
            released = true;
            await deps.audit.record(actor, 'orchestration.execution.blocked', {
              workId,
              executionId: run.id,
              stepRunId: s.id,
              reason: send,
            });
            return needHuman(s, send);
          }
          if (result.callMode === 'team_api') issued = run;
          after.push(() => send(traceId, rootSpanId, answer));
        }
        if (!queued || result.dispatched) {
          await deps.audit.record(
            actor,
            result.dispatched ? 'orchestration.execution.dispatched' : 'orchestration.execution.queued',
            { traceId, rootSpanId, workId, executionId: run.id, stepRunId: s.id, controlFlowVersion: s.cfvId },
          );
          await recorder.recordStepRun({
            ...chain(s, run),
            spanId: rootSpanId,
            status: 'unset',
            startTimeMs: Date.parse(run.createdAt),
          });
          if (result.dispatched) await state(s, run, result.node.id, 'dispatched');
        }
        await setStep(s, result.dispatched ? 'running' : 'pending', {
          traceId,
          rootSpanId,
          ['trace:' + run.id]: traceId,
          chainIndex: index,
          paused: false,
          runId: result.run.id,
          queueReason: result.dispatched ? null : result.queueReason,
        });
        if (work!.status !== 'executing' || work!.currentCfvId !== s.cfvId)
          await update({ phase: 'execution', currentCfvId: s.cfvId, status: 'executing' });
      }
      const begin = async () => {
        if (launch?.endMode === 'spec_only' || launch?.specLevel === 'clarify') return complete();
        const plan: PlanDocument = {
          schemaVersion: 1,
          phase: 'execution',
          workflowVersion: front?.planDocument.workflowVersion ?? '1.0.0',
          initialInputs: {},
          steps: [
            {
              id: stepKey,
              kind: 'agent',
              catalogKey: 'execution.run',
              catalogVersion: '1.0.0',
              inputs: {},
              outputs: {},
              dependsOn: [],
              requiredPermissions: ['work.view'],
              estimatedCostCents: 0,
            },
          ],
        };
        const version = await orch.appendControlFlowVersion({
          orgId,
          workId,
          phase: 'execution',
          source: 'planner',
          planDocument: plan,
          validationOk: true,
          validationIssues: [],
          structureSignature: digest(JSON.stringify(plan)),
          changeReason: '受理与规格门禁已通过',
          createdBy: actorId,
        });
        await dispatch(await step(version.id, plan.steps[0]!, 'pending'), 0);
      };
      const complete = async () => {
        await stopGates();
        await update({ status: 'completed' });
        if (work.sourceEventKey.startsWith('github:issue:'))
          after.push(() => {
            void deps
              .completed(work)
              .catch(() => deps.audit.record(actor, 'connect.issue_comment_failed', { workId }))
              .catch(() => undefined);
          });
      };
      if ('queued' in event) {
        const run = runs.find((r) => r.id === event.queued && r.status === 'queued');
        if (
          run &&
          current &&
          run.stepRunId === current.id &&
          work.status === 'executing' &&
          run.queueReason !== 'budget_hold'
        )
          await dispatch(current, count(current.metadata['chainIndex']), run);
        return;
      }
      if ('infra' in event) {
        await revoke(event.infra.run);
        if (current && current.metadata['runId'] === event.infra.run.id) {
          await state(current, event.infra.run, event.infra.nodeId, 'heartbeat_lost');
          if (event.infra.exhausted) await state(current, event.infra.run, event.infra.nodeId, 'failed');
          if (work.status === 'waiting_human_gate' && current.status === 'waiting_gate') {
            await stopGates();
            if (!event.infra.exhausted) await release(event.infra.run, 'cancelled');
            await needHuman(current, '等待回答时执行节点离线，请重试或取消工作。');
            return;
          }
        }
        if (
          current &&
          work.status === 'executing' &&
          current.metadata['runId'] === event.infra.run.id &&
          event.infra.exhausted
        )
          await needHuman(current, '执行节点离线且重试次数已用尽。');
        return;
      }
      if ('frame' in event) {
        const { frame, nodeId } = event.frame;
        const run = runs.find((r) => r.id === frame.runId && r.nodeId === nodeId && active(r));
        if (!run || !current || run.stepRunId !== current.id || current.metadata['runId'] !== run.id) return;
        const payload = frame.payload;
        if (
          (payload['traceId'] !== undefined && payload['traceId'] !== traceId) ||
          (payload['parentSpanId'] !== undefined && payload['parentSpanId'] !== rootSpanId)
        )
          return;
        if (frame.kind === 'log') {
          const text = redactNodeText(payload['text'] ?? payload['message']);
          if (!text) return;
          const items = await readLogs(orgId, run.id);
          if (items.some((i) => i.seq === frame.seq)) return;
          await recorder.recordLog({
            ...chain(current, run),
            level: payload['stream'] === 'stderr' ? 'warn' : 'info',
            component: 'execution-node',
            plugin: 'environment',
            spanId: rootSpanId,
            message: '执行日志分片',
            attributes: {
              seq: frame.seq,
              stream: payload['stream'] === 'stderr' ? 'stderr' : 'stdout',
              length: text.length,
              stepRunId: current.id,
            },
          });
          items.push({
            seq: frame.seq,
            timestamp: new Date().toISOString(),
            stream: payload['stream'] === 'stderr' ? 'stderr' : 'stdout',
            text,
          });
          await deps.storage.put(logKey(orgId, run.id), Buffer.from(JSON.stringify(items.slice(-1000))));
          return;
        }
        const usageSummary = reportedUsage(payload, run.usageSummary);
        if (frame.kind === 'telemetry') {
          if (usageSummary && usageSummary !== run.usageSummary)
            await env.recordRunProgress(orgId, run.id, nodeId, { usageSummary });
          return;
        }
        if (frame.kind !== 'status' && frame.kind !== 'question') return;
        const status = frame.kind === 'question' ? 'waiting_input' : payload['status'];
        if (status === 'waiting_input') {
          if (run.status === 'waiting_input') return;
          await env.recordRunProgress(orgId, run.id, nodeId, { status: 'waiting_input' });
          await setStep(current, 'waiting_gate', { questionId: redactNodeText(payload['questionId'], 100) });
          await gate(
            'waiting_input',
            redactNodeText(payload['prompt'] ?? payload['question']) || '请补充执行信息',
            run.id + ':' + frame.seq,
          );
          await update({ status: 'waiting_human_gate' });
          return;
        }
        if (status === 'running') {
          if (run.status === 'preparing') {
            await env.recordRunProgress(orgId, run.id, nodeId, { status: 'running' });
            await state(current, run, nodeId, 'running');
          }
          return;
        }
        if (status !== 'failed' && status !== 'completed' && status !== 'cancelled') return;
        const { promptTokens = 0, completionTokens = 0 } = usageSummary ?? {};
        const exitCode = typeof payload['exitCode'] === 'number' ? payload['exitCode'] : status === 'completed' ? 0 : 1;
        const finalStatus = status === 'completed' && exitCode !== 0 ? 'failed' : status;
        const summary = redactNodeText(payload['summary']);
        const commitSha =
          typeof payload['commitSha'] === 'string' && /^[a-f0-9]{7,64}$/i.test(payload['commitSha'])
            ? payload['commitSha']
            : undefined;
        const output = await deps.refs.write!({
          orgId,
          plugin: 'environment',
          kind: 'result',
          labels: { trust: 'untrusted', source: 'node' },
          content: JSON.stringify({ exitCode, summary, commitSha }),
          createdBy: nodeId,
        });
        if (
          !(await env.recordRunProgress(orgId, run.id, nodeId, {
            outputDataRef: output.ref,
            activeElapsedMs:
              count(payload['activeElapsedMs']) || count(Date.now() - Date.parse(run.startedAt ?? run.createdAt)),
            usageSummary,
          }))
        )
          return;
        await recorder.recordDataRefAccess({
          ...chain(current, run),
          executionId: run.id,
          spanId: recorder.generateSpanId(),
          parentSpanId: rootSpanId,
          operation: 'write',
          dataRef: output.ref,
          version: 'v1',
          labels: ['untrusted', 'node'],
        });
        if (promptTokens || completionTokens)
          await recorder.recordStepRun({
            ...chain(current, run),
            spanId: recorder.generateSpanId(),
            parentSpanId: rootSpanId,
            name: 'executor.usage',
            startTimeMs: Date.parse(run.startedAt ?? run.createdAt),
            genAi: {
              system: run.executorKey,
              model: 'unknown',
              inputTokens: promptTokens,
              outputTokens: completionTokens,
              callMode: run.callMode,
            },
          });
        await state(current, run, nodeId, finalStatus);
        await release(run, finalStatus);
        await stopGates();
        if (finalStatus === 'completed') {
          await setStep(current, 'completed', { summary, exitCode, commitSha });
          await gate('acceptance', [work.title, repo, summary, commitSha].filter(Boolean).join('\n'), run.id);
          await update({ status: 'waiting_human_gate' });
        } else if (finalStatus === 'cancelled') await needHuman(current, '节点已停止执行，请重试或取消工作。');
        else await dispatch(current, count(current.metadata['chainIndex']) + 1);
        return;
      }
      if ('action' in event) {
        await stop();
        if (event.action === 'cancel') {
          if (current) await setStep(current, 'skipped', { paused: false });
          await update({ status: 'cancelled' });
          return;
        }
        if (!current) missing();
        if (event.action === 'pause') {
          await setStep(current, 'blocked', { paused: true });
          await update({ status: 'needs_human' });
          return;
        }
        await dispatch(current, event.action === 'resume' ? count(current.metadata['chainIndex']) : 0);
        return;
      }
      const { todo, selectedOptionId, decision, answerText } = event.todo;
      const isIntake = todo.gateId === 'intake:' + workId;
      if (!isIntake && !todo.gateId.startsWith(todo.kind + ':' + workId + ':')) return;
      if (isIntake && work.phase !== 'front') return;
      const gateStep = current ?? steps.find((s) => s.cfvId === work.currentCfvId && s.status === 'waiting_gate');
      const gateRun = runs.find((r) => r.id === current?.metadata['runId']);
      const start = Date.parse(todo.createdAt),
        end = Date.parse(todo.resolvedAt ?? new Date().toISOString());
      await recorder.recordGateWait({
        ...chain(gateStep, gateRun),
        ...(meta ? { parentSpanId: rootSpanId } : { spanId: rootSpanId }),
        gateId: todo.gateId,
        gateKind: isIntake ? 'intake' : todo.kind,
        startTimeMs: start,
        endTimeMs: end,
        waitDurationMs: Math.max(0, end - start),
      });
      const selected =
        selectedOptionId ?? (decision === 'adopt_recommendation' ? todo.decisionCard.recommendedOptionId : decision);
      if (decision === 'reject' || selected === 'reject' || selected === 'cancel') {
        await stop();
        await update({ status: 'cancelled' });
        return;
      }
      if (isIntake) {
        if (!front) return;
        const clarify = launch?.specLevel === 'clarify';
        const needsSpec =
          front.planDocument.steps.some((s) => s.catalogKey === 'gate.spec_review') || launch?.endMode === 'spec_only';
        const summary = [work.title, repo, goal, redactNodeText(answerText)].filter(Boolean).join('\n');
        const layers =
          clarify || !needsSpec
            ? []
            : launch?.specLevel === 'small'
              ? (['requirements'] as const)
              : (['requirements', 'design', 'tasks'] as const);
        const refs: string[] = [];
        for (const layer of layers) {
          const content =
            layer === 'requirements'
              ? '## 目标\n' +
                summary +
                '\n## 范围\n' +
                repo +
                '\n## 用户场景\n### US-1 ' +
                work.title +
                '\nR-work-001 ' +
                goal +
                '\n## 成功标准\n满足上述目标并通过仓库检查。\n## 待澄清\n'
              : layer === 'design'
                ? '## 背景与约束\n' +
                  summary +
                  '\n## 方案\n### D-1 对应 R-work-001\n遵守仓库 Fasfile，最小化改动。\n## 接口与数据的变化\n评审时确认。\n## 影响范围\n' +
                  repo +
                  '\n## 风险与回退\n恢复原分支。\n## 项目长期约束检查\n按 Fasfile 验证。'
                : '## 任务\n- [ ] T001 ' + goal + '（D-1 / R-work-001）\n- [ ] T002 运行仓库检查并提交验收证据。';
          const data = await deps.refs.write!({
            orgId,
            plugin: 'spec',
            kind: layer,
            content,
            createdBy: actorId,
            labels: { source: 'work', trust: 'untrusted' },
          });
          refs.push(data.ref);
          const draft = await specs.insertSpecLayer({
            orgId,
            workId,
            layer,
            contentDataRef: data.ref,
            createdBy: actorId,
            requiredApprovers: [member],
          });
          await specs.updateSpecLayerReviewState({ orgId, specLayerId: draft.id, status: 'in_review' });
        }
        for (const s of front.planDocument.steps) {
          const pending = s.kind === 'human_gate' && (needsSpec || clarify);
          const spanId = recorder.generateSpanId();
          const created = await step(front.id, s, pending ? 'waiting_gate' : 'completed', {
            spanId,
            ...(clarify ? { clarification: summary } : { specRefs: refs }),
          });
          await recorder.recordStepRun({
            ...chain(created),
            spanId,
            parentSpanId: rootSpanId,
            status: pending ? 'unset' : 'ok',
          });
        }
        if (!clarify && !needsSpec) {
          await begin();
          return;
        }
        await update({ status: 'waiting_human_gate' });
        await gate(
          clarify ? 'acceptance' : 'spec_review',
          summary +
            (clarify ? '\n仅澄清，不执行代码。' : '\n待审规格：' + (layers.length === 1 ? '需求' : '需求、设计、任务')),
          front.id,
        );
        return;
      }
      if (todo.kind === 'waiting_input') {
        const run = runs.find((r) => r.status === 'waiting_input' && todo.gateId.includes(':' + r.id + ':'));
        if (!current || !run || !run.nodeId) return;
        answer = redactNodeText(answerText || selected);
        const node = run.nodeId,
          grpc = deps.transport();
        if (grpc?.isNodeConnected(node)) {
          await env.recordRunProgress(orgId, run.id, node, { status: 'running' });
          await setStep(current, 'running');
          await update({ status: 'executing' });
          after.push(() => {
            grpc.sendToNode(node, {
              kind: 'input_answer',
              runId: run.id,
              payload: { answer, questionId: current.metadata['questionId'] },
            });
          });
        } else {
          await release(run, 'cancelled');
          await dispatch(current, count(current.metadata['chainIndex']));
        }
        return;
      }
      if (todo.kind === 'needs_human' && current && selected === 'retry') {
        await dispatch(current, 0);
        return;
      }
      if (selected !== 'approve' && decision !== 'approve') return;
      if (work.phase === 'front' && front)
        for (const s of steps.filter((s) => s.cfvId === front.id && s.status === 'waiting_gate')) {
          await setStep(s, 'completed');
          if (typeof s.metadata['spanId'] === 'string')
            await recorder.recordStepRun({
              ...chain(s),
              spanId: s.metadata['spanId'],
              parentSpanId: rootSpanId,
              startTimeMs: Date.parse(s.createdAt),
            });
        }
      if (todo.kind === 'spec_review' && front && work.phase === 'front') {
        for (const l of await specs.listSpecLayersByWork(orgId, workId))
          if (l.status === 'in_review')
            await specs.updateSpecLayerReviewState({
              orgId,
              specLayerId: l.id,
              status: 'approved',
              approvedBy: [actorId],
              approvedAt: new Date(),
            });

        await begin();
      } else if (['acceptance', 'merge_approval', 'code_review'].includes(todo.kind)) await complete();
    }).catch(async (error: unknown) => {
      if (issued) await revoke(issued);
      throw error;
    });
    for (const send of after) send();
    if (released && !('queued' in event)) await wake(orgId);
  }
  async function disconnected(orgId: string, runId: string, nodeId: string) {
    const env = createEnvironmentRepository(deps.db);
    const result = await env.markRunInfraRetry({ orgId, runId, maxInfraRetries: 3 });
    if (result) {
      await change(orgId, result.run.workId, 'scheduler', newId('evt'), {
        infra: { orgId, nodeId, reason: 'heartbeat_timeout', ...result },
      });
      await wake(orgId);
    }
  }
  async function wake(orgId: string) {
    const queued = (
      await createEnvironmentRepository(deps.db).listOperationalRuns(orgId, undefined, new Date())
    ).filter((r) => r.status === 'queued');
    for (const r of queued) await change(orgId, r.workId, 'scheduler', newId('evt'), { queued: r.id });
  }
  return {
    wake,
    revoke,
    onDispatch,
    async resolved(todo: Resolution) {
      const t = todo.todo;
      if (t.gateId !== 'intake:' + t.workId && !t.gateId.startsWith(t.kind + ':' + t.workId + ':')) return;
      await change(todo.orgId, todo.todo.workId, todo.actorId, todo.requestId, { todo });
    },
    async receive(frame: NodeFrameEvent) {
      if (
        !frame.frame.runId ||
        (!['status', 'question', 'log'].includes(frame.frame.kind) &&
          !(frame.frame.kind === 'telemetry' && frame.frame.payload['tokens'] != null))
      )
        return;
      const r = await createEnvironmentRepository(deps.db).findRunById(frame.orgId, frame.frame.runId);
      if (r?.nodeId === frame.nodeId) await change(frame.orgId, r.workId, frame.nodeId, newId('evt'), { frame });
    },
    async infra(infra: InfraRetryEvent) {
      await change(infra.orgId, infra.run.workId, infra.nodeId, newId('evt'), { infra });
      await wake(infra.orgId);
    },
    async intervene(input: {
      action: Action;
      orgId: string;
      teamId: string | null;
      workId: string;
      actorId: string;
      requestId: string;
    }) {
      await change(input.orgId, input.workId, input.actorId, input.requestId, input);
      return { ok: true };
    },
    async logs(orgId: string, workId: string, runId: string, teamId: string | null) {
      const run = await createEnvironmentRepository(deps.db).findRunById(orgId, runId);
      if (!run || run.workId !== workId || (teamId && run.teamId !== teamId)) missing();
      return { items: await readLogs(orgId, runId) };
    },
  };
}
