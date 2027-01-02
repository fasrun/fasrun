import {
  PageHeader,
  FormError,
  Textarea,
  SectionCard,
  Button,
  Dialog,
  ConfirmDialog,
  Loading,
  Drawer,
} from '@fasrun/ui';
import workStyles from './TenantWorks.module.css';
import { SafeFilterBar } from '@fasrun/frontend-app';
import { governanceShortcuts } from './config-window.js';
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
import { TodoInboxPage, ownSecurityProposal, type DecideGovernanceProposal } from '@fasrun/plugin-entry-web';
import {
  inboxObservation,
  CreateWorkPage,
  type CreateWorkPageProps,
  isArchivedWork,
  WorkInspector,
  WorkListPage,
  type WorkDetailTabKey,
  type WorkListPageProps,
  type DetailedWorkModel,
  type OrchestrationActions,
  type ProactiveObservationRecord,
} from '@fasrun/plugin-orchestration-web';
import type { PortalAuthSession } from '../auth.js';
import {
  TodoConflict,
  WorkArchived,
  profileApi,
  type WorkContext,
  type TenantData,
  type Work,
} from './api/portal-api.js';
import { gateStatus, statusOf } from './TenantHome.js';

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

import type { ExecutionScope, ExecutionRuntime } from './ExecutionScope.js';
import { ExecutionViews, tracePath } from './ExecutionViews.js';
interface Props {
  scope: ExecutionScope;
  exec: ExecutionRuntime;
  notify?: (message: string, tone: 'success' | 'error', action?: { label: string; run: () => void }) => void;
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
  assistantRevision?: number;
  destinationQuery?: string;
  destinationRevision?: number;
  renderWorkTabs?: WorkListPageProps['renderWorkTabs'];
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
  portalApi: ExecutionScope['api'],
) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<{ scope: string; ast: string }>();
  const scopeKey = JSON.stringify([session.orgId, session.teamId, session.user.memberId]);
  const filterAst = view?.scope === scopeKey ? view.ast : '';
  const setFilter = (ast: string) => setView({ scope: scopeKey, ast });

  const [result, setResult] = useState<{
    data: TenantData;
    query: string;
    filterAst: string;
    items: Work[];
    next: string | null;
    signal: AbortSignal;
    loading?: boolean;
  }>();
  const enabled =
    path === '/works' && (!!filterAst || (!!query && !!data.workCursor)) && data.permissions.has('work.view');
  const current =
    enabled && result?.data === data && result.query === query && result.filterAst === filterAst ? result : undefined;
  useEffect(() => {
    if (!enabled) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      void portalApi
        .moreWorks(session, data.member, null, signal, query, filterAst)
        .then((page) => {
          if (signal.aborted) return;
          if (page.workScopeVersion !== data.workScopeVersion) {
            setResult(undefined);
            return;
          }
          setResult({ data, query, filterAst, items: page.workList, next: page.workCursor, signal });
        })
        .catch(() => {
          if (!signal.aborted) notify?.('搜索工作失败，请刷新后重试。', 'error');
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, session, data, query, notify, filterAst, portalApi]);
  async function moreMatches() {
    if (!current?.next || current.loading || current.signal.aborted) return;
    const { signal, next } = current;
    setResult({ ...current, loading: true });
    try {
      const page = await portalApi.moreWorks(session, data.member, next, signal, query, filterAst);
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
    if (filterAst) return current?.items ?? [];
    if (!current) return data.workList;
    const unique = new Map(data.workList.map((row) => [row.id, row]));
    for (const item of current.items) unique.set(item.id, item);
    return [...unique.values()];
  }, [current, data.workList, filterAst]);
  return {
    works,
    filterAst,
    setFilter,
    setQuery,
    loadMore: enabled ? (current?.next ? moreMatches : undefined) : data.workCursor ? loadMoreWorks : undefined,
  };
}

function useProactiveTriage({
  scope,
  data,
  session,
  notify,
  refresh,
  openWork,
  navigate,
  busy,
}: Pick<Props, 'scope' | 'data' | 'session' | 'notify' | 'refresh' | 'openWork' | 'navigate' | 'busy'>) {
  const portalApi = scope.api;
  // Apply the server receipt immediately while refreshing both lists.
  const [receipts, setReceipts] = useState<ReadonlyMap<string, ProactiveObservationRecord>>(() => new Map());
  function remember(row: ProactiveObservationRecord) {
    setReceipts((prev) => new Map(prev).set(row.id, row));
  }
  const observations = (data.proactiveObservations ?? []).map((o) =>
    o.status === 'pending' ? (receipts.get(o.id) ?? o) : o,
  );
  const canManageProactive = data.permissions.has('automation.manage');
  const pending = observations.filter((o) => o.status === 'pending');
  const [ignoring, setIgnoring] = useState<string>();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const { onOpenProactiveRules } = governanceShortcuts(session, data.permissions, navigate);
  const actions = {
    ...(onOpenProactiveRules ? { onOpenProactiveRules } : {}),
    onConvertObservation: (id: string) => {
      void decide(id);
    },
    onIgnoreObservation: (id: string) => {
      setReason('');
      setIgnoring(id);
    },
  };
  async function decide(id: string, note?: string) {
    if (!canManageProactive || saving || busy || !pending.some((o) => o.id === id)) return;
    setSaving(true);
    try {
      if (note !== undefined) {
        if (!note.trim()) return;
        const { observation } = await portalApi.ignoreProactiveObservation(id, { reason: note.trim() });
        remember(observation);
        setIgnoring(undefined);
        notify?.('已忽略线索', 'success');
      } else {
        const { work, observation } = await portalApi.convertProactiveObservation(id, { workType: 'feature' });
        remember({ ...observation, convertedWorkKey: work.workKey });
        notify?.('已转为工作 · ' + work.workKey, 'success', { label: '打开工作', run: () => openWork(work.id) });
      }
      refresh();
    } catch {
      notify?.('线索处理失败，请刷新后重试。', 'error');
    } finally {
      setSaving(false);
    }
  }
  const target = pending.find((o) => o.id === ignoring);
  const close = () => {
    if (!saving) setIgnoring(undefined);
  };
  return {
    list: data.permissions.has('work.view')
      ? {
          observations,
          flows: data.processes,
          canManageProactive,
          busy: saving || busy,
          ...(canManageProactive ? actions : {}),
        }
      : undefined,
    inbox: canManageProactive
      ? { ...actions, proactiveObservations: pending.map(inboxObservation), observationBusy: saving || busy }
      : {},
    dialog: canManageProactive && target && (
      <Dialog
        title="忽略线索"
        onClose={close}
        footer={
          <>
            <Button disabled={saving} onClick={close}>
              取消
            </Button>
            <Button
              variant="primary"
              disabled={saving || busy || !reason.trim()}
              onClick={() => void decide(target.id, reason)}
            >
              确认忽略
            </Button>
          </>
        }
      >
        <div className="fr-form-stack" data-fasrun-form="">
          <p>{target.title}</p>
          <label>
            忽略原因
            <Textarea
              showCount={false}
              className="field-input"
              required
              maxLength={500}
              rows={3}
              value={reason}
              placeholder="请填写忽略原因"
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        </div>
      </Dialog>
    ),
  };
}

export function TenantWorks({
  scope,
  exec,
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
  assistantRevision = 0,
  destinationQuery,
  destinationRevision,
  renderWorkTabs,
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
  const portalApi = scope.api;
  const canTrace = data.permissions.has('observe.view');
  function intakeGoal(todos: TenantData['todos'], id: string) {
    const text = todos.find((t) => t.workId === id && t.gateId === 'intake:' + id)?.decisionCard.blockingReason?.trim();
    return text === '请确认工作目标与受理信息。' ? undefined : text;
  }
  const { works, setQuery, loadMore, filterAst, setFilter } = useWorkSearch(
    data,
    scope.session,
    path,
    loadMoreWorks,
    notify,
    portalApi,
  );
  const detailId = path === '/works/detail' ? workId : null;
  const listed = detailId ? data.workList.find((w) => w.id === detailId || w.workKey === detailId) : undefined;
  const [lookup, setLookup] = useState<{ id: string; item?: Work }>();
  const governanceForTeam = (teamId?: string | null) => ({
    ...governanceShortcuts(session, data.permissions, navigate, teamId || session.teamId),
    ...(canTrace
      ? {
          onOpenTraces: (id: string, trace?: string | null) =>
            navigate(
              tracePath(id, trace ?? data.workList.find((w) => w.id === id)?.latestTraceId, teamId || scope.token),
            ),
        }
      : {}),
  });
  const [decided, markDecided] = useState<Set<string>>(() => new Set());
  const governanceProposals = (data.governanceProposals ?? []).filter(
    (item) => !decided.has(item.kind + '/' + item.id),
  );
  const decideGovernance: DecideGovernanceProposal = async (item, decision, reason) => {
    const policy = item.kind === 'security_policy';
    if (
      !governanceProposals.includes(item) ||
      !data.permissions.has(
        item.plugin
          ? item.plugin.review
            ? 'plugin.security_review'
            : 'plugin.approve'
          : policy
            ? 'policy.confirm'
            : 'knowledge.edit',
      ) ||
      ownSecurityProposal(item, session.user.memberId, data.member)
    )
      throw Object.assign(Error('无权审批该提议'), { status: 403 });
    try {
      if (item.plugin) await portalApi.decidePlugin(item.id, item.plugin, decision, reason);
      else if (policy) {
        if (decision === 'approve') await portalApi.confirmSecurityPolicyProposal(item.id, reason);
        else await portalApi.rejectSecurityPolicyProposal(item.id, reason);
      } else await portalApi.reviewProposal(item.id, decision, reason ?? '');
    } catch (error) {
      if (error && typeof error === 'object' && 'status' in error && error.status === 409) {
        notify?.('提议状态已变更，正在刷新收件箱。', 'error');
        refresh();
      }
      throw error;
    }
    markDecided((old) => new Set(old).add(item.kind + '/' + item.id));
    notify?.(
      decision === 'reject'
        ? '已驳回提议'
        : item.plugin
          ? item.plugin.review
            ? '已通过安全审查'
            : '插件申请已批准'
          : policy
            ? '安全策略已生效'
            : '已采纳知识变更',
      'success',
    );
    refresh();
  };
  const canView = data.permissions.has('work.view');
  const triage = useProactiveTriage({
    scope,
    data,
    session,
    ...(notify ? { notify } : {}),
    refresh,
    openWork,
    navigate,
    busy,
  });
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
  const { onOpenTraces, onOpenMergeRules } = governanceForTeam(detail?.teamId ?? session.teamId);
  const query = new URLSearchParams(!syncBrowserUrl && destinationQuery ? destinationQuery : window.location.search);
  const [previewError, setPreviewError] = useState('');
  useEffect(() => {
    if (path !== '/works/new') setPreviewError('');
  }, [path]);
  const [editRevision, refreshInspector] = useState(0);
  const loadContext = useCallback(
    async (id: string, signal: AbortSignal) => {
      const experiment = portalApi.getWorkExperiment(id, signal).catch(() => undefined);
      const context = await portalApi.workContext(id, signal);
      const oauth =
        context.reviewPrs?.some((p) => p.reviewDecision === 'REVIEW_REQUIRED') ||
        context.prChain?.some(
          (p) => p.kind === 'spec' && p.status === 'pending_review' && p.reviewDecision === 'REVIEW_REQUIRED',
        )
          ? await profileApi.oauthStatus(signal).catch(() => undefined)
          : undefined;
      // During a rolling upgrade the work summary may already include the node code
      // while the detail endpoint still omits the machine. Match only the exact attempt.
      const summary = detail?.id === id ? detail : works.find((w) => w.id === id);
      const experimentReady = experiment.then<Awaited<NonNullable<WorkContext['experimentReady']>>>((result) => {
        if (result === undefined) return { experimentError: true };
        if (
          !result?.run ||
          !Array.isArray(result.attempts) ||
          result.run.workId !== id ||
          (summary?.teamId && result.run.teamId !== summary.teamId)
        )
          return { experiment: null };
        const key = result.run.id;
        const after = async (request: Promise<void>) => {
          await request;
          refreshInspector((n) => n + 1);
          refresh();
        };
        return {
          experiment: result,
          experimentActions: {
            canIntervene: data.permissions.has('work.intervene') || summary?.triggerMemberId === session.user.memberId,
            onCommand: (command) => after(portalApi.sendExperimentCommand(key, command)),
            onPromoteReview: (note) => after(portalApi.promoteExperimentReview(key, note)),
            onInjectGuidance: (slot, text) => after(portalApi.injectExperimentGuidance(key, slot, text)),
            onLoadAttemptDetail: (no) => portalApi.getExperimentAttemptDetail(key, no),
          },
        };
      });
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
        experimentReady,
        openExperimentTodo: () => navigate('/todos'),
        teamId: context.teamId ?? summary?.teamId ?? null,
        ...(oauth?.enabled && summary?.triggerMemberId !== session.user.memberId
          ? { githubOAuth: { authorized: oauth.authorized, start: profileApi.authorizeGithub } }
          : {}),
        ...(context.runs.some((r) => r.canSteer)
          ? { steer: (runId: string, text: string) => portalApi.steer(id, runId, text) }
          : {}),
        triggerMemberName:
          summary?.triggerMemberId === session.user.memberId
            ? (personName(data.member) ?? '我')
            : (personName(context.triggerMemberName === '—' ? undefined : context.triggerMemberName) ??
              personName(summary?.triggerMemberName) ??
              '—'),
        ...(context.specDirectory && summary && data.permissions.has('work.create')
          ? {
              splitTask: (taskId: string, text: string) =>
                run(async () => {
                  const binding = data.repos.find((r) => r.repo === summary.repo && r.teamId === summary.teamId);
                  if (!binding) throw Error('请先确认仓库与团队绑定');
                  const specChangeDir = context.specDirectory!.slice('fasrun/changes/'.length);
                  const child = await portalApi.create(
                    {
                      teamId: summary.teamId,
                      projectId: binding.id,
                      repo: summary.repo,
                      specChangeDir,
                      targetTaskId: taskId,
                      title: (taskId + ' ' + text).slice(0, 500),
                      goal: '按已合入规格 ' + specChangeDir + ' 执行 ' + taskId,
                      callMode: summary.callMode,
                      processTemplateId: summary.processTemplateId,
                      workType: summary.workType,
                    },
                    'task.' + id + '.' + taskId,
                  );
                  refresh();
                  navigate('/works/detail?work=' + encodeURIComponent(child.work.id));
                  return '子工作已创建';
                }),
            }
          : {}),
        ...(data.permissions.has('work.create') || data.permissions.has('work.intervene')
          ? {
              ...(context.taskContinuation
                ? {
                    continueTask: (taskId: string) =>
                      run(async () => {
                        await portalApi.continueTask(id, taskId);
                        refreshInspector((n) => n + 1);
                        refresh();
                        return '已提交续跑请求';
                      }),
                  }
                : {}),
              reviewPr: async () => {
                await portalApi.reviewPr(id);
              },
              loadRepairNodes: async (signal: AbortSignal) => {
                return (await portalApi.repairOptions(id, signal)).nodes;
              },
              repairPr: async (override?: Parameters<typeof portalApi.repairPr>[1], reason?: string) => {
                await portalApi.repairPr(id, override, reason);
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
    [
      portalApi,
      data.member,
      data.permissions,
      detail,
      works,
      data.todos,
      data.providers,
      data.repos,
      run,
      navigate,
      session.teamId,
      session.user.memberId,
      refresh,
    ],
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
    const props = optionsFor(data, session, portalApi);
    if (draft) {
      const { edit, stage, seed } = draft;
      if (draft.rejected)
        return (
          <Dialog title="工作已封存" onClose={cancelEdit} footer={<Button onClick={cancelEdit}>关闭</Button>}>
            {' '}
            <p>编辑期间工作已结束。以下文字未保存，可复制后再离开。</p>
            <p>{draft.rejected.title}</p>
            <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{draft.rejected.description}</p>
          </Dialog>
        );
      const repos = props.repos.filter((r) => r.repo === edit.repo && (!edit.teamId || r.teamId === edit.teamId));
      return (
        <ComposerModal wide name="编辑工作" close={cancelEdit}>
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
              executing: stage === 'locked' && edit.status === 'executing',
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
        <SectionCard className={workStyles['unavailable']}>
          <PageHeader.Title>新建工作</PageHeader.Title>
          {canCreate ? (
            <>
              <p>还没有接入仓库</p>
              <Button onClick={openRepos}>前往仓库</Button>
            </>
          ) : (
            <p>当前账号无发起工作权限。</p>
          )}
          <Button onClick={() => navigate('/works')}>返回我的工作</Button>
        </SectionCard>
      );
    return (
      <WorkWizard
        previewError={previewError}
        onPreviewStart={() => setPreviewError('')}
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
        onCancel={() => {
          setPreviewError('');
          navigate('/works');
        }}
        submit={(values, key) =>
          run(async () => {
            setPreviewError('');
            const result = await createFromDraft(data, values, key, portalApi).catch((err: unknown) => {
              if (err instanceof Error && err.message.includes('试跑预览')) setPreviewError(err.message);
              throw err;
            });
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
      ...(w.autopilotSummary ? { autopilotSummary: w.autopilotSummary } : {}),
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
          : (gateStatus(w, gate?.kind) ??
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
    (t) =>
      t.status === 'pending' &&
      (t.assigneeMemberIds.includes(session.user.memberId) || t.escalatedToMemberIds?.includes(session.user.memberId)),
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
      <>
        <TodoInboxPage
          teamFilter={
            <>
              {scope.filter}
              {exec.error && (
                <FormError as="span">
                  {exec.error}
                  <Button onClick={exec.refresh}>重试</Button>
                </FormError>
              )}
            </>
          }
          {...(data.permissions.has('budget.release')
            ? {
                releases: exec.runtime?.budgetReleases?.filter((r) => r.canDecide) ?? [],
                initialRelease: query.get('filter') === 'budget_release' ? (query.get('release') ?? '') : null,
                onRelease: async (id: string, decision: 'approved' | 'rejected', reason: string) => {
                  await portalApi.decideBudgetRelease(id, decision, reason);
                  exec.refresh();
                  refresh();
                  notify?.(decision === 'approved' ? '已批准放行' : '已拒绝放行', 'success');
                },
              }
            : {})}
          proposalTarget={query.get('proposal')}
          governanceProposals={governanceProposals}
          actorName={data.member}
          onDecideGovernanceProposal={decideGovernance}
          governanceForTeam={governanceForTeam}
          {...triage.inbox}
          todoTarget={query.get('todo')}
          onDirtyChange={onDirtyChange}
          onNavigate={navigate}
          key={JSON.stringify([session.orgId, session.teamId, session.user.memberId])}
          state={state}
          memberId={session.user.memberId}
          canDecide={canAnswer}
          onOpenWork={openWork}
          teamPendingCapacity={data.teamPendingCapacity}
          loadWorkContext={canView ? portalApi.workContext : undefined}
          onNotifications={openConnections}
          onReload={refresh}
          actions={{
            async resolveTodo(input) {
              const todo = pending.find((item) => item.id === input.todoId);
              if (!todo || !canAnswer) throw Error('当前待办不可操作');
              const option = todo.decisionCard.options.find((o) => o.id === input.selectedOptionId);
              try {
                const result = await portalApi.resolve(
                  todo.id,
                  option?.id,
                  input.decision ?? option?.value ?? 'answer',
                  input.freeTextAnswer,
                  input.confirmedRisk,
                  input.formData,
                  input.additionalContext,
                  input.targetNodeId,
                );
                notify?.('待办已处理', 'success');
                refresh();
                return result ?? {};
              } catch (error) {
                if (!(error instanceof TodoConflict)) throw error;
                refresh();
                return { conflict: { resolvedByName: error.resolvedByName, resolvedChannel: error.resolvedChannel } };
              }
            },
          }}
        />
        {triage.dialog}
      </>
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
  // The initial list reads the browser URL itself. Detail tabs belong to the inspector.
  const tab = query.get('tab');
  const special = path === '/works' && (tab === 'queue' || (canTrace && tab === 'traces')) ? tab : '';
  const extra = {
    active: special,
    count: exec.runtime?.dispatchQueue.length,
    canTrace,
    open: (tab: string) => navigate(scope.href('/works?tab=' + tab)),
  };
  const listDestination =
    path === '/works' && !(syncBrowserUrl && destinationRevision === 0) ? destinationQuery : undefined;
  return (
    <>
      <div
        className="wl-slot"
        hidden={creating}
        style={creating ? { display: 'none' } : undefined}
        inert={!!work || !!editing || !!draft || creating}
        data-editing={!!draft?.edit}
      >
        {special ? (
          <>
            {renderWorkTabs?.(false, (discovery) => extra.open(discovery ? 'proactive' : 'all'), extra)}
            <ExecutionViews
              key={special + query.toString()}
              scope={scope}
              exec={exec}
              tab={special}
              permissions={data.permissions}
              query={query}
              navigate={navigate}
              openWork={openWork}
            />
          </>
        ) : (
          <WorkListPage
            scanning={!!filterAst && !!loadMore}
            viewFilter={
              <SafeFilterBar
                target="works"
                teamId={scope.session.teamId ?? undefined}
                request={portalApi.operations}
                canShare={data.permissions.has('automation.manage') || data.permissions.has('team.manage')}
                onApply={(ast) => setFilter(ast ? JSON.stringify(ast) : '')}
              />
            }
            teamFilter={scope.filter}
            governanceForTeam={governanceForTeam}
            destinationRevision={destinationRevision}
            proactive={triage.list}
            renderWorkTabs={renderWorkTabs && ((active, select) => renderWorkTabs(active, select, extra))}
            destinationQuery={listDestination}
            notify={notify}
            editRevision={editRevision + assistantRevision}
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
        )}
      </div>
      {triage.dialog}
      {path === '/works/detail' && !work && (
        <Drawer mask footer={null} size="md" title="工作详情" onClose={() => navigate('/works')}>
          {!detailId || !canView || lookup?.id === detailId ? (
            <FormError as="p">找不到该工作或无权查看。</FormError>
          ) : (
            <Loading direction="vertical" size={32} label="正在加载工作详情…" />
          )}
        </Drawer>
      )}
      {work && (
        <div hidden={!!draft?.edit}>
          <WorkInspector
            onOpenMergeRules={onOpenMergeRules}
            onOpenTraces={onOpenTraces}
            notify={notify}
            key={work.id}
            onEditWork={onEditWork}
            onCopyWork={onCopyWork}
            work={work}
            close={() => navigate('/works')}
            loadContext={loadContext}
            onInspectDetail={syncBrowserUrl ? showDetailUrl : undefined}
            editRevision={editRevision + assistantRevision}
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
