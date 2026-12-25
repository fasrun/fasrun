import { repositoryAddress } from '@fasrun/plugin-knowledge-web';
import { personName } from './member-display.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TodoInboxPage } from '@fasrun/plugin-entry-web';
import {
  CreateWorkPage,
  WorkInspector,
  WorkListPage,
  type WorkDetailTabKey,
  type DetailedWorkModel,
  type OrchestrationActions,
} from '@fasrun/plugin-orchestration-web';
import { Button, ConfirmDialog, GitPullRequest, Inbox, SlideOverDrawer, Terminal } from '@fasrun/ui';
import type { PortalAuthSession } from '../auth.js';
import { portalApi, type WorkContext, type TenantData, type Work } from './api/portal-api.js';
import { statusOf } from './TenantHome.js';

interface Props {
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
  refresh: () => void;
  run: (task: () => Promise<string | void>) => void;
}
// Preserve the mounted list (filters, scroll, focus) while exposing a reloadable detail URL.
function showDetailUrl(id: string) {
  const from = window.location.href;
  const next = new URL(from);
  next.pathname = '/works/detail';
  next.searchParams.set('work', id);
  window.history.replaceState(window.history.state, '', next);
  return () => {
    if (window.location.href === next.href) window.history.replaceState(window.history.state, '', from);
  };
}

export function TenantWorks({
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
  run,
  onDirtyChange,
}: Props) {
  function intakeGoal(todos: TenantData['todos'], id: string) {
    const text = todos.find((t) => t.workId === id && t.gateId === 'intake:' + id)?.decisionCard.blockingReason?.trim();
    return text === '请确认工作目标与受理信息。' ? undefined : text;
  }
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
  const loadContext = useCallback(
    async (id: string, signal: AbortSignal) => {
      const context = await portalApi.workContext(id, signal);
      // During a rolling upgrade the work summary may already include the node code
      // while the detail endpoint still omits the machine. Match only the exact attempt.
      const summary = detail?.id === id ? detail : data.workList.find((w) => w.id === id);
      const latestId = summary?.latestExecutionId ?? summary?.latestRun?.id;
      const codeFor = (run: WorkContext['runs'][number]) =>
        run.nodeCode ?? (run.id === latestId ? summary?.nodeCode : undefined);
      const machines = context.runs.some(
        (run) =>
          codeFor(run) && (!run.machine || (run.executorKey && !run.executorVersion && run.ownMachine !== false)),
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
              repairPr: async () => {
                await portalApi.repairPr(id);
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
        canObserve: data.permissions.has('observe.view'),
        loadLogs: (runId: string, signal: AbortSignal) => portalApi.runLogs(id, runId, signal),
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
          return { ...r, nodeCode, ...machineInfo(info), ...(installedVersion ? { installedVersion } : {}) };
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
    [data.member, data.permissions, detail, data.workList, data.todos, data.providers, session.user.memberId, refresh],
  );
  // Keep retries idempotent only for the lifetime of the route draft.
  const routeDraftKey = useRef<string | null>(null);
  useEffect(() => {
    routeDraftKey.current = null;
  }, [path]);
  const [draft, setDraft] = useState<{
    title: string;
    key: string;
    dirty: boolean;
    edit?: { id: string; version: number; workKey: string; description: string; repo: string };
  } | null>(null);
  const onEditWork = data.permissions.has('work.intervene')
    ? (id: string) => {
        const item = detail?.id === id ? detail : data.workList.find((w) => w.id === id);
        if (!item || item.version == null) {
          refresh();
          return;
        }
        setDraft({
          title: item.title,
          key: crypto.randomUUID(),
          dirty: false,
          edit: {
            id,
            version: item.version,
            workKey: item.workKey ?? item.progress?.workKey ?? '编号待同步',
            repo: item.repo,
            description: item.description ?? intakeGoal(data.todos, id) ?? '',
          },
        });
      }
    : undefined;
  const [discard, setDiscard] = useState(false);
  function closeDraft() {
    if (path === '/works/new') {
      // Route drafts use the shell's unsaved-changes guard.
      navigate('/works');
      return;
    }
    onDirtyChange(false);
    setDiscard(false);
    setDraft(null);
  }
  const teamName = session.teamName ?? '全部团队';
  const canCreate = data.permissions.has('work.create');
  const openRepos = () => navigate('/repos');
  const renderDraft = (initialTitle: string, close: () => void) => {
    const edit = draft?.edit;
    if (!edit && !canCreate)
      return (
        <SlideOverDrawer title="发起工作" onClose={close}>
          <p>当前账号无发起工作权限。</p>
        </SlideOverDrawer>
      );
    if (!edit && !data.repos.length)
      return (
        <SlideOverDrawer title="发起工作" onClose={close}>
          <p>还没有接入仓库</p>
          <Button onClick={openRepos}>前往仓库</Button>
        </SlideOverDrawer>
      );
    return (
      <SlideOverDrawer
        title={edit ? '编辑工作' : '发起工作'}
        size="lg"
        onClose={() => {
          if (!busy) close();
        }}
        heading={
          <div className="wc-heading">
            {edit ? (
              <>
                <span className="wc-edit-label">编辑工作</span>
                <h2>{initialTitle}</h2>
              </>
            ) : (
              <>
                <h2>发起工作</h2>
                <p>回答五个问题：从哪来、在哪执行、由谁执行、做什么、怎么结束。Fasrun 会先澄清与分级，再按规格执行。</p>
              </>
            )}
          </div>
        }
      >
        <CreateWorkPage
          inDrawer
          memberName={data.member}
          key={JSON.stringify([session.orgId, session.teamId, draft?.key ?? path])}
          loadOptions={portalApi.workCreateOptions}
          onDraftChange={(dirty = true) => {
            if (draft && draft.dirty !== dirty) setDraft({ ...draft, dirty });
            onDirtyChange(dirty);
          }}
          initialTitle={initialTitle}
          {...(edit
            ? {
                edit: {
                  ...edit,
                  save: (values: { title: string; description: string }) => {
                    run(async () => {
                      await portalApi.editWork(edit.id, { version: edit.version, ...values });
                      closeDraft();
                      return '工作已更新';
                    });
                  },
                },
              }
            : {})}
          orgName={session.orgName}
          orgMaxAutonomyLevel={data.orgMaxAutonomyLevel ?? 'L2'}
          defaultTeamId={session.teamId}
          busy={busy}
          teams={data.teams
            .filter((t) => data.repos.some((r) => r.teamId === t.teamId))
            .map((t) => ({ teamId: t.teamId, teamName: t.name }))}
          repos={data.repos.map((r) => ({
            teamId: r.teamId,
            repo: r.repo,
            defaultProcessKey: r.defaultProcessTemplateId ?? '',
            defaultAutonomyLevel: r.autonomyLevel === 'L3' || r.autonomyLevel === 'L2' ? r.autonomyLevel : 'L1',
          }))}
          processOptions={[
            { key: '', label: '自动匹配工作流' },
            ...data.processes.map((p) => ({ key: p.id, label: p.name })),
          ]}
          onCancel={close}
          onSubmit={({ teamId, repo, title, goal, workType, callMode, maxReplans, processTemplateKey, launch }) => {
            if (edit) return;
            const target = data.repos.find((r) => r.repo === repo && r.teamId === teamId);
            if (!target) return;
            run(async () => {
              const result = await portalApi.create(
                {
                  teamId,
                  repo,
                  projectId: target.id,
                  title,
                  goal,
                  workType,
                  callMode,
                  maxReplans,
                  launch,
                  processTemplateId: processTemplateKey || null,
                },
                draft?.key ?? (routeDraftKey.current ??= crypto.randomUUID()),
              );
              onDirtyChange(false);
              setDraft(null);
              openWork(result.work.id);
              return '工作已创建';
            });
          }}
        />
      </SlideOverDrawer>
    );
  };
  const works = data.workList;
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
    const sourceChannel = w.externalUrl ? 'GitHub Issue' : w.source === 'workbench' ? '工作台' : w.source;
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
      triggerMemberId: w.triggerMemberId,
      triggerMemberName: w.triggerMemberName ?? '—',
      authorizationRecordId: w.authorizationRecordId,
      externalUrl: w.externalUrl,
      externalTicketKey: w.externalTicketKey,
      externalTicketLabel: w.externalTicketLabel,
      externalTicketProvider: w.externalTicketProvider,
      status: ['completed', 'cancelled', 'failed'].includes(w.status)
        ? statusOf(w.status)
        : (gateStatus ??
          (w.status === 'front_running'
            ? w.progress?.activeKey?.includes('spec')
              ? 'specifying'
              : 'clarifying'
            : statusOf(w.status))),
      autonomyLevel: level === 'L1' || level === 'L2' || level === 'L3' ? level : null,
      lastExecutionFailed: w.latestRun?.status === 'failed',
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
      <div className="wl-slot" inert={!!work || !!draft || creating} data-editing={!!draft?.edit}>
        <WorkListPage
          state={state}
          memberId={session.user.memberId}
          memberName={data.member}
          onEditWork={onEditWork}
          loadContext={loadContext}
          canViewCost={data.permissions.has('cost.view')}
          pendingIds={pending.map((t) => t.workId)}
          onInspectDetail={syncBrowserUrl ? showDetailUrl : undefined}
          getDecision={getDecision}
          openTodos={openTodos}
          {...(canCreate && data.repos.length
            ? { onCreateWork: (title: string) => setDraft({ title, key: crypto.randomUUID(), dirty: false }) }
            : {})}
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
            key={work.id}
            onEditWork={onEditWork}
            work={work}
            close={() => navigate('/works')}
            loadContext={loadContext}
            initialTab={workTab}
            initialRunId={new URLSearchParams(window.location.search).get('run') ?? undefined}
            canViewCost={data.permissions.has('cost.view')}
            decision={getDecision(work.id)}
            todos={pending.some((t) => t.workId === work.id) ? openTodos : undefined}
          />
        </div>
      )}
      {(draft || creating) && renderDraft(draft?.title ?? '', () => (draft?.dirty ? setDiscard(true) : closeDraft()))}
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
