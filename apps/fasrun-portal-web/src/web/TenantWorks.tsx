import {
  quickPreferences,
  saveWorkPreference,
  ComposerModal,
  optionsFor,
  createFromDraft,
  type Draft,
} from './WorkComposer.js';
import { repositoryAddress } from '@fasrun/plugin-knowledge-web';
import { personName } from './member-display.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { TodoInboxPage } from '@fasrun/plugin-entry-web';
import {
  CreateWorkPage,
  type CreateWorkPageProps,
  isArchivedWork,
  WorkInspector,
  WorkListPage,
  type WorkDetailTabKey,
  type DetailedWorkModel,
  type OrchestrationActions,
} from '@fasrun/plugin-orchestration-web';
import { Button, ConfirmDialog, GitPullRequest, Inbox, SlideOverDrawer, Terminal } from '@fasrun/ui';
import type { PortalAuthSession } from '../auth.js';
import { WorkArchived, portalApi, type WorkContext, type TenantData, type Work } from './api/portal-api.js';
import { statusOf } from './TenantHome.js';

// Allocate once per mounted draft. Show the same key that the POST and any retry use.
function WorkWizard({
  submit,
  ...props
}: Omit<CreateWorkPageProps, 'onSubmit'> & {
  submit: (values: Parameters<CreateWorkPageProps['onSubmit']>[0], key: string) => void;
}) {
  const [requestKey] = useState(() => crypto.randomUUID());
  return <CreateWorkPage {...props} requestKey={requestKey} onSubmit={(values) => submit(values, requestKey)} />;
}

interface Props {
  notify?: (message: string, tone: 'success' | 'error') => void;
  wizard?: Draft;
  openAssistant?: () => void;
  rememberWizard?: (value: Draft | undefined) => void;
  startWizard?: (title: string, copy?: Draft) => void;
  data: TenantData;
  session: PortalAuthSession;
  busy: boolean;
  onDirtyChange: (dirty: boolean) => void;
  path: string;
  workId: string | null;
  syncBrowserUrl?: boolean;
  workTab: WorkDetailTabKey;
  openWork: OrchestrationActions['onOpenWorkDetail'];
  navigate: (path: string) => void;
  openConnections: () => void;
  loadMoreWorks?: () => Promise<void>;
  refresh: () => void;
  run: (task: () => Promise<string | void>) => void;
}
const ticketChannels = new Map([
  ['github', 'GitHub Issue'],
  ['jira', 'Jira'],
  ['feishu', '飞书'],
  ['gitlab', 'GitLab'],
  ['gitee', 'Gitee'],
]);
const workChannels = new Map([
  ['workbench', '工作台'],
  ['scheduled', '定时规则'],
  ['proactive', '主动规则'],
  ['external_ticket', '外部工单'],
  ['drift_remediation', '漂移修复'],
]);

// Preserve the mounted list (filters, scroll, focus) while exposing a reloadable detail URL.
function showDetailUrl(id: string, tab: WorkDetailTabKey, runId?: string) {
  const from = window.location.href;
  const next = new URL(from);
  next.pathname = '/works/detail';
  const listTab = next.searchParams.get('tab');
  if (window.location.pathname === '/works' && listTab) next.searchParams.set('listTab', listTab);
  next.searchParams.delete('tab');
  next.searchParams.set('work', id);
  next.searchParams.set('tab', tab);
  if (runId) next.searchParams.set('run', runId);
  else next.searchParams.delete('run');
  window.history.replaceState(window.history.state, '', next);
  return () => {
    if (window.location.href === next.href) window.history.replaceState(window.history.state, '', from);
  };
}

// Keep loaded rows for local filters (including initiator names). When more pages exist,
// supplement them from the scoped search endpoint without advancing the unfiltered cursor.
function useWorkSearch(
  data: TenantData,
  session: PortalAuthSession,
  path: string,
  loadMoreWorks: Props['loadMoreWorks'],
  notify: Props['notify'],
) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{
    data: TenantData;
    query: string;
    items: Work[];
    next: string | null;
    signal: AbortSignal;
    loading?: boolean;
  }>();
  const enabled = path === '/works' && !!query && !!data.workCursor && data.permissions.has('work.view');
  const current = enabled && result?.data === data && result.query === query ? result : undefined;
  useEffect(() => {
    if (!enabled) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      void portalApi
        .moreWorks(session, data.member, null, signal, query)
        .then((page) => {
          if (signal.aborted) return;
          if (page.workScopeVersion !== data.workScopeVersion) {
            setResult(undefined);
            return;
          }
          setResult({ data, query, items: page.workList, next: page.workCursor, signal });
        })
        .catch(() => {
          if (!signal.aborted) notify?.('搜索工作失败，请刷新后重试。', 'error');
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, session, data, query, notify]);
  async function moreMatches() {
    if (!current?.next || current.loading || current.signal.aborted) return;
    const { signal, next } = current;
    setResult({ ...current, loading: true });
    try {
      const page = await portalApi.moreWorks(session, data.member, next, signal, query);
      if (signal.aborted) return;
      if (page.workScopeVersion !== data.workScopeVersion) {
        setResult(undefined);
        return;
      }
      setResult({ ...current, items: [...current.items, ...page.workList], next: page.workCursor });
    } catch {
      if (signal.aborted) return;
      setResult(current);
      notify?.('加载更多工作失败，请重试。', 'error');
    }
  }
  const works = useMemo(() => {
    if (!current) return data.workList;
    const unique = new Map(data.workList.map((row) => [row.id, row]));
    for (const item of current.items) unique.set(item.id, item);
    return [...unique.values()];
  }, [current, data.workList]);
  return {
    works,
    setQuery,
    loadMore: enabled ? (current?.next ? moreMatches : undefined) : data.workCursor ? loadMoreWorks : undefined,
  };
}

export function TenantWorks({
  notify,
  wizard,
  openAssistant,
  rememberWizard,
  startWizard,
  data,
  session,
  busy,
  path,
  workId,
  workTab,
  syncBrowserUrl,
  openWork,
  navigate,
  openConnections,
  refresh,
  loadMoreWorks,
  run,
  onDirtyChange,
}: Props) {
  function intakeGoal(todos: TenantData['todos'], id: string) {
    const text = todos.find((t) => t.workId === id && t.gateId === 'intake:' + id)?.decisionCard.blockingReason?.trim();
    return text === '请确认工作目标与受理信息。' ? undefined : text;
  }
  const { works, setQuery, loadMore } = useWorkSearch(data, session, path, loadMoreWorks, notify);
  const detailId = path === '/works/detail' ? workId : null;
  const listed = detailId ? data.workList.find((w) => w.id === detailId) : undefined;
  const [lookup, setLookup] = useState<{ id: string; item?: Work }>();
  const canView = data.permissions.has('work.view');
  useEffect(() => {
    if (!detailId || listed || !canView) {
      setLookup(undefined);
      return;
    }
    // Deep links can address a work outside the current list.
    const controller = new AbortController();
    const { signal } = controller;
    void portalApi
      .workSummary(session, data.member, detailId, signal)
      .then((item) => {
        if (!signal.aborted) setLookup({ id: detailId, item });
      })
      .catch(() => {
        if (!signal.aborted) setLookup({ id: detailId });
      });
    return () => controller.abort();
  }, [detailId, listed, session, data.member, canView]);
  const detail = listed ?? (canView && lookup?.id === detailId ? lookup.item : undefined);
  const query = new URLSearchParams(window.location.search);
  const [editRevision, refreshInspector] = useState(0);
  const loadContext = useCallback(
    async (id: string, signal: AbortSignal) => {
      const context = await portalApi.workContext(id, signal);
      // During a rolling upgrade the work summary may already include the node code
      // while the detail endpoint still omits the machine. Match only the exact attempt.
      const summary = detail?.id === id ? detail : works.find((w) => w.id === id);
      const latestId = summary?.latestExecutionId ?? summary?.latestRun?.id;
      const codeFor = (run: WorkContext['runs'][number]) =>
        run.nodeCode ?? (run.id === latestId ? summary?.nodeCode : undefined);
      const machines = context.runs.some(
        (run) =>
          codeFor(run) &&
          (!run.machine || !run.nodeVersion || (run.executorKey && !run.executorVersion && run.ownMachine !== false)),
      )
        ? await portalApi.pollMachines(signal).catch(() => [])
        : [];
      const machineInfo = (node: Pick<WorkContext['runs'][number], 'machine' | 'machineOwner' | 'ownMachine'>) => {
        const owner = node.ownMachine ? data.member : personName(node.machineOwner);
        return { machine: node.machine, machineOwner: owner === '—' ? undefined : owner };
      };
      const todos = data.todos.filter((t) => t.workId === id);
      const repo = summary?.repo;
      const provider = repo ? (data.providers[repo] ?? 'github') : undefined;
      const address = repo && provider ? repositoryAddress(repo, provider) : undefined;
      const pullRequestsUrl =
        address?.valid && provider !== 'custom'
          ? provider === 'github'
            ? 'https://github.com/' + address.repo + '/pulls'
            : 'https://' + address.repo + (provider === 'gitlab' ? '/-/merge_requests' : '/pulls')
          : undefined;
      return {
        ...context,
        ...(data.permissions.has('work.create') || data.permissions.has('work.operate')
          ? {
              repairPr: async (override?: Parameters<typeof portalApi.repairPr>[1]) => {
                await portalApi.repairPr(id, override);
              },
            }
          : {}),
        syncPr: () => portalApi.syncPr(id),
        ...(context.canReturn && context.runs[0]
          ? {
              returnForRepair: async (reason: string) => {
                await portalApi.returnForRepair(id, context.evidenceRunId ?? context.runs[0]!.id, reason);
              },
            }
          : {}),
        goal: context.goal ?? summary?.description ?? intakeGoal(data.todos, id),
        pullRequestsUrl,
        approvers: [
          ...(context.approvers ?? []),
          ...todos.flatMap((t) => {
            if (t.kind !== 'merge_approval' && t.kind !== 'code_review') return [];
            const role = t.kind === 'merge_approval' ? '合并审批人' : '代码评审人';
            if (t.resolvedBy && t.resolvedByName) return [{ memberId: t.resolvedBy, name: t.resolvedByName, role }];
            return t.assigneeMemberIds.includes(session.user.memberId)
              ? [{ memberId: session.user.memberId, name: data.member, role }]
              : [];
          }),
        ],
        ...(data.permissions.has('observe.view') && context.canObserve !== false
          ? { canObserve: true, loadLogs: (runId: string, signal: AbortSignal) => portalApi.runLogs(id, runId, signal) }
          : { canObserve: false }),
        ...(data.permissions.has('work.intervene')
          ? {
              intervene: async (action: string) => {
                await portalApi.intervene(id, action);
                refresh();
              },
            }
          : {}),
        ...(context.planned ? { planned: { ...context.planned, ...machineInfo(context.planned) } } : {}),
        runs: context.runs.map((r) => {
          const nodeCode = codeFor(r) ?? null;
          const node = nodeCode && machines.find((m) => m.nodeCode === nodeCode);
          const info =
            node && !r.machine
              ? { machine: node.hostname, machineOwner: node.ownerName, ownMachine: node.owned === true }
              : r;
          // The current installation is a fallback, not a historical version snapshot.
          const installedVersion =
            node && r.executorKey && node.executors?.find((x) => x.startsWith(r.executorKey + ' '))?.split(' ')[1];
          return {
            ...r,
            nodeCode,
            ...(node && !r.nodeVersion ? { nodeVersion: node.version } : {}),
            ...machineInfo(info),
            ...(installedVersion ? { installedVersion } : {}),
          };
        }),
        layers: context.layers.map((l) => ({
          ...l,
          reviewers: (l.reviewers ?? []).map((r) => ({
            ...r,
            ...(r.self ? { memberId: session.user.memberId } : {}),
            name: r.self ? data.member : (personName(r.name) ?? '—'),
          })),
        })),
      };
    },
    [data.member, data.permissions, detail, works, data.todos, data.providers, session.user.memberId, refresh],
  );
  const loadBudget = useCallback(
    async (teamId: string, signal: AbortSignal) => {
      const row = await portalApi.quota({ ...session, teamId }, signal);
      return (
        row && {
          used: row.usagePct,
          warning: row.warnTriggered,
          blocked: row.hardLimitTriggered,
          organization: row.policy.scopeType === 'organization',
        }
      );
    },
    [session],
  );
  const loadScheduleAccount = useCallback(
    async (teamId: string, repo: string, id: string, signal: AbortSignal) => {
      const target = data.repos.find((r) => r.teamId === teamId && r.repo === repo);
      if (!target) return null;
      return portalApi.workScheduleAccount({ orgId: session.orgId, teamId, repo, projectId: target.id, id }, signal);
    },
    [data.repos, session.orgId],
  );
  const [draft, setDraft] = useState<{
    edit: Omit<Work, 'launch'>;
    rejected?: { title: string; description: string };
    dirty: boolean;
    seed: Draft;
    stage: 'open' | 'locked' | 'drafted';
  }>();
  const [editing, setEditing] = useState<{ id: string; copy: boolean }>();
  const [editError, setEditError] = useState('');
  const canCreate = data.permissions.has('work.create');
  const onCopyWork =
    canCreate && startWizard && data.repos.length
      ? (id: string) => {
          setEditError('');
          setEditing({ id, copy: true });
        }
      : undefined;
  const onEditWork = data.permissions.has('work.intervene')
    ? (id: string) => {
        setEditError('');
        setEditing({ id, copy: false });
      }
    : undefined;
  useEffect(() => {
    if (!editing) return;
    const controller = new AbortController();
    void portalApi
      .editableWork(editing.id, controller.signal)
      .then((item) => {
        if (controller.signal.aborted) return;
        if (item.id !== editing.id) throw Error();
        if (!editing.copy && (item.status === 'completed' || item.status === 'cancelled')) {
          setEditError('已结束的工作已封存，不可编辑');
          return;
        }
        if (!editing.copy && item.version == null) throw Error();
        const stage =
          item.launch && data.permissions.has('work.create') && !item.latestExecutionId
            ? (item.configurationStage ?? 'locked')
            : 'locked';
        const seed: Draft = {
          title: item.title,
          repo: item.repo,
          teamId: item.teamId ?? session.teamId ?? '',
          goal: item.description ?? intakeGoal(data.todos, item.id) ?? '',
          workType: item.workType ?? 'feature',
          callMode: item.callMode ?? 'team_api',
          maxReplans: item.maxReplans ?? 2,
          processTemplateKey: item.automaticWorkflow ? '' : (item.processTemplateId ?? ''),
          ...(item.launch ? { launch: item.launch } : {}),
        };
        if (editing.copy) {
          const target = data.repos.find((r) => r.teamId === seed.teamId && r.repo === item.repo);
          if (!canCreate || !target || !startWizard) {
            setEditError('原仓库已不可用或无权新建工作。');
            return;
          }
          // Only carry reusable settings. Never replay a ticket, branch, node, authorization or execution.
          const source = item.launch;
          const copy: Draft = {
            ...seed,
            processTemplateKey: item.processTemplateId ?? '',
            ...(source
              ? {
                  launch: {
                    specLevel: source.specLevel,
                    placement: 'auto',
                    executor: source.executor ?? 'auto',
                    permission: 'policy',
                    endMode: source.endMode,
                    ...(source.modelSelection ? { modelSelection: source.modelSelection } : {}),
                    ...(source.overrideWorkflowExecutors ? { overrideWorkflowExecutors: true } : {}),
                  },
                }
              : {}),
          };
          setEditing(undefined);
          startWizard(item.title, copy);
          return;
        }
        setDraft({ edit: item, dirty: false, seed, stage });
        setEditing(undefined);
      })
      .catch(() => {
        if (!controller.signal.aborted) setEditError('无法加载最新工作，请重试。');
      });
    return () => controller.abort();
  }, [editing, session.teamId, data.permissions, data.todos, canCreate, data.repos, startWizard]);
  const [discard, setDiscard] = useState(false);
  function closeDraft() {
    onDirtyChange(false);
    setDiscard(false);
    setDraft(undefined);
    setEditing(undefined);
  }
  const teamName = session.teamName ?? '全部团队';
  const openRepos = () => navigate('/repos');
  const cancelEdit = () => {
    if (!busy) {
      if (draft?.dirty) setDiscard(true);
      else closeDraft();
    }
  };
  function renderDraft() {
    const props = optionsFor(data, session);
    if (draft) {
      const { edit, stage, seed } = draft;
      if (draft.rejected)
        return (
          <ComposerModal name="工作已封存" close={cancelEdit}>
            <section className="wc-leave">
              <h2>工作已封存</h2>
              <p>编辑期间工作已结束。以下文字未保存，可复制后再离开。</p>
              <p>{draft.rejected.title}</p>
              <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{draft.rejected.description}</p>
              <Button onClick={cancelEdit}>关闭</Button>
            </section>
          </ComposerModal>
        );
      const repos = props.repos.filter((r) => r.repo === edit.repo && (!edit.teamId || r.teamId === edit.teamId));
      return (
        <ComposerModal name="编辑工作" close={cancelEdit}>
          <CreateWorkPage
            {...props}
            inDrawer
            composer="edit"
            repos={
              repos.length
                ? repos
                : [{ repo: edit.repo, teamId: seed.teamId ?? '', defaultProcessKey: '', defaultAutonomyLevel: 'L1' }]
            }
            busy={busy}
            seed={seed}
            initialTitle={edit.title}
            onCancel={cancelEdit}
            edit={{
              workKey: edit.workKey ?? edit.progress?.workKey ?? '编号待同步',
              repo: edit.repo,
              description: seed.goal ?? '',
              stage,
              stateLabel:
                stage !== 'locked'
                  ? '待确认'
                  : edit.status === 'waiting_human_gate'
                    ? '等待评审'
                    : edit.status === 'executing'
                      ? '执行中'
                      : '配置锁定',
              save: (values) =>
                run(async () => {
                  try {
                    await portalApi.editWork(edit.id, { version: edit.version!, ...values });
                  } catch (error) {
                    if (error instanceof WorkArchived)
                      setDraft({ ...draft, rejected: { title: values.title, description: values.description } });
                    throw error;
                  }
                  refreshInspector((n) => n + 1);
                  closeDraft();
                  return '工作已更新';
                }),
            }}
            onDraftChange={(dirty = false) => {
              if (draft.dirty !== dirty) setDraft({ ...draft, dirty });
              onDirtyChange(dirty);
            }}
            onSubmit={() => {}}
          />
        </ComposerModal>
      );
    }
    if (!canCreate || !props.repos.length)
      return (
        <section
          style={{
            maxWidth: 520,
            margin: '64px auto',
            padding: 32,
            border: '1px solid var(--fasrun-color-border)',
            borderRadius: 12,
            background: 'var(--fasrun-color-surface)',
            textAlign: 'center',
          }}
        >
          <h1>新建工作</h1>
          {canCreate ? (
            <>
              <p>还没有接入仓库</p>
              <Button onClick={openRepos}>前往仓库</Button>
            </>
          ) : (
            <p>当前账号无发起工作权限。</p>
          )}
          <Button onClick={() => navigate('/works')}>返回我的工作</Button>
        </section>
      );
    return (
      <WorkWizard
        {...props}
        key={JSON.stringify(wizard)}
        inDrawer
        composer="wizard"
        {...(openAssistant ? { openAssistant } : {})}
        syncTickets={portalApi.pull}
        {...(data.permissions.has('cost.view') ? { loadBudget } : {})}
        {...(data.permissions.has('automation.manage') ? { loadScheduleAccount } : {})}
        {...(data.permissions.has('work.view') ? { loadMachineDetails: portalApi.pollMachines } : {})}
        {...(rememberWizard ? { rememberWizard } : {})}
        wizardDefaults={quickPreferences(session, data)}
        {...(wizard ? { seed: wizard } : {})}
        busy={busy}
        onDraftChange={(dirty = false) => onDirtyChange(dirty)}
        onCancel={() => navigate('/works')}
        submit={(values, key) =>
          run(async () => {
            const result = await createFromDraft(data, values, key);
            saveWorkPreference(session, values.teamId, values.repo, values.callMode);
            rememberWizard?.(undefined);
            onDirtyChange(false);
            openWork(result.work.id);
            return '工作已创建';
          })
        }
      />
    );
  }
  const workModel = (w: Work): DetailedWorkModel => {
    const setting = data.repos.find((r) => r.repo === w.repo && (!w.teamId || r.teamId === w.teamId));
    const level = setting?.autonomyLevel;
    const teamId = w.teamId ?? setting?.teamId ?? '';
    const gate = data.todos.find((t) => t.workId === w.id && t.status === 'pending');
    const gates = {
      waiting_input: 'waiting_input',
      needs_human: 'needs_human',
      spec_review: 'spec_review',
      acceptance: 'pending_acceptance',
      merge_approval: 'pending_merge',
      code_review: 'pending_review',
    } as const;
    const gateStatus = gate && Object.hasOwn(gates, gate.kind) ? gates[gate.kind as keyof typeof gates] : undefined;
    const kind = w.progress?.referenceKind ?? w.launch?.reference?.kind;
    const badge =
      w.source === 'scheduled' || kind === 'schedule'
        ? '定时规则'
        : w.source === 'proactive'
          ? '主动规则'
          : kind === 'chat'
            ? '对话'
            : kind === 'webhook'
              ? 'Webhook'
              : undefined;
    const sourceChannel =
      badge ??
      ticketChannels.get(w.externalTicketProvider?.toLowerCase() ?? '') ??
      workChannels.get(w.source) ??
      '其他来源';
    return {
      id: w.id,
      phase: w.phase,
      latestRun: w.latestRun,
      latestExecutionCode: w.latestExecutionCode,
      executionCodes: w.executionCodes,
      executionIds: w.executionIds,
      launch: w.launch,
      updatedAt: w.updatedAt,
      priority: w.dispatchPriority,
      progress: w.progress,
      callMode: w.callMode,
      costCents: data.permissions.has('cost.view') ? w.costCents : undefined,
      orgId: session.orgId,
      teamId,
      teamName: data.teams.find((t) => t.teamId === teamId)?.name ?? teamName,
      key: w.workKey ?? '编号待同步',
      title: w.title,
      summary: [
        w.repo,
        sourceChannel,
        w.phase === 'front' ? '前置阶段' : w.phase === 'execution' ? '执行阶段' : w.phase,
      ]
        .filter(Boolean)
        .join(' · '),
      repository: w.repo ?? '',
      sourceChannel,
      sourceBadge: badge,
      triggerMemberId: w.triggerMemberId,
      triggerMemberName: w.triggerMemberName ?? '—',
      authorizationRecordId: w.authorizationRecordId,
      externalUrl: w.externalUrl,
      externalTicketKey: w.externalTicketKey,
      externalTicketLabel: w.externalTicketLabel,
      externalTicketProvider: w.externalTicketProvider,
      status: ['completed', 'cancelled', 'failed'].includes(w.status)
        ? statusOf(w.status)
        : w.status === 'needs_human' && w.progress?.paused
          ? 'paused'
          : (gateStatus ??
            (w.status === 'front_running'
              ? w.progress?.activeKey?.includes('spec')
                ? 'specifying'
                : 'clarifying'
              : statusOf(w.status))),
      autonomyLevel: level === 'L1' || level === 'L2' || level === 'L3' ? level : null,
      lastExecutionFailed: !isArchivedWork(w.status) && (w.latestRun?.status === 'failed' || w.status === 'failed'),
      activeDurationMs: 0,
      latestExecutionId: w.latestExecutionId ?? '',
      latestTraceId: w.latestTraceId ?? '',
      specPrs: [],
      planSteps: [],
      reviewPrs: w.reviewPrs ?? [],
    };
  };
  const state = {
    orgId: session.orgId,
    orgName: session.orgName,
    teamId: session.teamId,
    teamName,
    works: works.map(workModel),
    executions: [],
    dispatchQueue: [],
    escalations: [],
    teamBacklogs: [],
    todos: data.todos,
  };
  const pending = data.todos.filter(
    (t) => t.status === 'pending' && t.assigneeMemberIds.includes(session.user.memberId),
  );
  const canAnswer = data.permissions.has('work.answer') && !busy;
  const resolve = ({
    todoId,
    selectedOptionId,
    freeTextAnswer,
    confirmedRisk,
  }: {
    todoId: string;
    selectedOptionId?: string;
    freeTextAnswer?: string;
    confirmedRisk?: boolean;
  }) => {
    const todo = pending.find((t) => t.id === todoId);
    if (!todo || !canAnswer) return;
    const option = todo.decisionCard.options.find((o) => o.id === selectedOptionId);
    const answer = todo.decisionCard.allowFreeTextAnswer || option?.requireNote ? freeTextAnswer?.trim() : undefined;
    if (!option && !answer) return;
    run(async () => {
      const result = await portalApi.resolve(todoId, option?.id, option?.value ?? 'answer', answer, confirmedRisk);
      const receipts = result?.syncResults ?? [];
      if (receipts.some((r) => !r.synced)) return '待办已处理，部分渠道同步失败';
      if (todo.externalCardRefs.some((ref) => !receipts.some((r) => r.channel === ref.channel)))
        return '待办已处理，部分渠道暂无同步回执';
      return '待办已处理';
    });
  };
  if (path === '/todos')
    return (
      <TodoInboxPage
        state={state}
        memberId={session.user.memberId}
        canDecide={canAnswer}
        onOpenWork={openWork}
        renderContext={(id) => <Activity id={id} />}
        onNotifications={openConnections}
        onReload={refresh}
        externalFeedback
        actions={{ resolveTodo: resolve }}
      />
    );
  const openTodos = () => navigate('/todos');
  const getDecision = (id: string) => {
    const todo = pending.find((t) => t.workId === id && isDrawerDecision(t.kind));
    if (!todo || !data.permissions.has('work.answer') || !isDrawerDecision(todo.kind)) return undefined;
    const card = todo.decisionCard;
    return {
      id: todo.id,
      kind: todo.kind,
      createdAt: todo.createdAt,
      busy,
      prompt: card.blockingReason || todo.title,
      options: card.options,
      recommended: card.recommendedOptionId ?? card.options.find((o) => o.recommended)?.id,
      custom: !!card.allowFreeTextAnswer,
      submit: (answer: { selectedOptionId?: string; freeTextAnswer?: string; confirmedRisk?: boolean }) =>
        resolve({ todoId: todo.id, ...answer }),
    };
  };
  const work = detail ? workModel(detail) : undefined;
  const creating = path === '/works/new';
  return (
    <>
      <div
        className="wl-slot"
        hidden={creating}
        style={creating ? { display: 'none' } : undefined}
        inert={!!work || !!editing || !!draft || creating}
        data-editing={!!draft?.edit}
      >
        <WorkListPage
          notify={notify}
          editRevision={editRevision}
          shellShortcuts
          syncListUrl={syncBrowserUrl}
          onRefresh={refresh}
          refreshing={busy}
          activeWorks={data.summary?.activeWorks}
          onSearch={setQuery}
          loadMore={loadMore}
          intervene={data.permissions.has('work.intervene') ? portalApi.intervene : undefined}
          state={state}
          memberId={session.user.memberId}
          memberName={data.member}
          onEditWork={onEditWork}
          onCopyWork={onCopyWork}
          loadContext={loadContext}
          canViewCost={data.permissions.has('cost.view')}
          pendingIds={pending.map((t) => t.workId)}
          onInspectDetail={syncBrowserUrl ? showDetailUrl : undefined}
          getDecision={getDecision}
          openTodos={openTodos}
          {...(canCreate && data.repos.length ? { onCreateWork: startWizard ?? (() => navigate('/works/new')) } : {})}
          headerAction={
            !data.repos.length && (
              <Button size="sm" variant="primary" onClick={openRepos}>
                前往仓库
              </Button>
            )
          }
          actions={{ onOpenWorkDetail: openWork }}
        />
      </div>
      {path === '/works/detail' && !work && (
        <SlideOverDrawer title="工作详情" onClose={() => navigate('/works')}>
          {!detailId || !canView || lookup?.id === detailId ? (
            <p role="alert">找不到该工作或无权查看。</p>
          ) : (
            <p role="status">正在加载工作详情…</p>
          )}
        </SlideOverDrawer>
      )}
      {work && (
        <div hidden={!!draft?.edit}>
          <WorkInspector
            notify={notify}
            key={work.id}
            onEditWork={onEditWork}
            onCopyWork={onCopyWork}
            work={work}
            close={() => navigate('/works')}
            loadContext={loadContext}
            onInspectDetail={syncBrowserUrl ? showDetailUrl : undefined}
            editRevision={editRevision}
            initialTab={workTab}
            initialRunId={query.get('run') ?? (query.has('tab') ? '' : undefined)}
            canViewCost={data.permissions.has('cost.view')}
            decision={getDecision(work.id)}
            todos={pending.some((t) => t.workId === work.id) ? openTodos : undefined}
          />
        </div>
      )}
      {editing && (
        <ComposerModal name={editing.copy ? '复制并新建工作' : '编辑工作'} close={closeDraft}>
          <div className="wc-message">
            {editError || '正在读取工作…'}
            <Button onClick={closeDraft}>关闭</Button>
          </div>
        </ComposerModal>
      )}
      {(draft || creating) && renderDraft()}
      {discard && (
        <ConfirmDialog
          title="未保存草稿"
          confirmLabel="放弃并离开"
          onClose={() => setDiscard(false)}
          onConfirm={closeDraft}
        >
          离开后将丢弃尚未保存的更改。
        </ConfirmDialog>
      )}
    </>
  );
}

function Activity({ id, tab = '活动' }: { id: string; tab?: string }) {
  const [result, setResult] = useState<WorkContext>();
  const [failed, setFailed] = useState(false);
  const [revision, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void portalApi
      .workContext(id, controller.signal)
      .then((r) => {
        if (r?.id !== id || !Array.isArray(r.steps) || !Array.isArray(r.runs) || !Array.isArray(r.layers))
          throw new Error('工作不匹配');
        if (!controller.signal.aborted) setResult(r);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [id, revision]);
  if (failed)
    return (
      <p role="alert">
        工作上下文加载失败{' '}
        <Button size="sm" onClick={() => retry((n) => n + 1)}>
          重试
        </Button>
      </p>
    );
  if (result?.id !== id) return <p role="status">正在读取工作记录…</p>;
  const log = tab === '活动' ? result.auditEvents : undefined;
  const events = [
    ...result.steps.map((s) => ({
      id: s.stepId,
      at: s.updatedAt,
      kind: '计划',
      label: s.stepId + ' · ' + s.catalogKey,
      status: s.status,
    })),
    ...result.runs.map((r) => ({
      id: r.id,
      at: r.updatedAt,
      kind: '执行',
      label: r.executionCode ?? '第 ' + r.attemptNumber + ' 次执行',
      status: r.status,
    })),
  ]
    .filter((e) => tab === '活动' || e.kind === tab)
    .sort((a, b) => b.at.localeCompare(a.at));
  const layers = result.layers.filter((l) => tab === '规格' || tab === '活动' || (tab === '评审' && l.prUrl));
  const empty =
    tab === '评审'
      ? {
          Icon: GitPullRequest,
          title: '尚未生成规格 PR 或代码 PR',
          desc: '规格草案或代码提交生成 PR 后，可在这里查看评审状态。',
        }
      : tab === '执行'
        ? { Icon: Terminal, title: '尚未发起任何执行', desc: '确认需求或规格基线并发起执行后，可在这里查看执行记录。' }
        : {
            Icon: Inbox,
            title: tab === '活动' ? '暂无活动与审计记录' : '暂无' + tab + '记录',
            desc: tab === '活动' ? '工作计划、执行与规格变更记录会显示在这里。' : '',
          };
  return (
    <div style={{ display: 'grid', gap: 10, overflowWrap: 'anywhere' }}>
      {!layers.length && !events.length && !log?.length && (
        <section
          style={{
            textAlign: 'center',
            background: 'var(--fasrun-bg-surface)',
            border: '1px solid var(--fasrun-border-default)',
            borderRadius: 12,
            display: 'grid',
            justifyItems: 'center',
            gap: 10,
            padding: '38px 20px',
          }}
        >
          <span
            style={{
              width: 56,
              height: 56,
              display: 'grid',
              placeItems: 'center',
              borderRadius: 16,
              border: '1px solid var(--fasrun-border-default)',
              background: tab === '执行' ? 'var(--fasrun-brand-50)' : 'var(--fasrun-bg-canvas)',
              color: tab === '执行' ? 'var(--fasrun-brand-500)' : 'var(--fasrun-color-text-muted)',
            }}
          >
            <empty.Icon size={24} aria-hidden="true" />
          </span>
          <strong>{empty.title}</strong>
          {empty.desc && (
            <span style={{ fontSize: 13, maxWidth: 420, color: 'var(--fasrun-color-text-muted)' }}>{empty.desc}</span>
          )}
        </section>
      )}
      {log && log.length > 0 && (
        <details>
          <summary>审计日志（{log.length}）</summary>
          {log.map((entry) => (
            <div key={entry.id}>
              {new Date(entry.createdAt).toLocaleString('zh-CN')} · {entry.action}
            </div>
          ))}
        </details>
      )}
      {layers.map((l) => (
        <div key={l.id}>
          <strong>
            {l.layer} · v{l.version}
          </strong>{' '}
          · {l.status}{' '}
          {l.prUrl && (
            <a href={l.prUrl} target="_blank" rel="noreferrer">
              查看 PR ↗
            </a>
          )}
        </div>
      ))}
      {events.map((e) => (
        <div key={e.kind + e.id} style={{ borderBottom: '1px solid var(--fasrun-border-default)', paddingBlock: 10 }}>
          <strong>{e.label}</strong> · {e.status}
          <br />
          <small>
            {new Date(e.at).toLocaleString('zh-CN')} · {e.kind === '执行' ? e.label : e.id}
          </small>
        </div>
      ))}
    </div>
  );
}

const drawerDecisions = [
  'waiting_input',
  'needs_human',
  'spec_review',
  'acceptance',
  'merge_approval',
  'code_review',
] as const;
function isDrawerDecision(kind: string): kind is (typeof drawerDecisions)[number] {
  return drawerDecisions.some((value) => value === kind);
}
