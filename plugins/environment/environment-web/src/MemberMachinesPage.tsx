import machinesCss from './Machines.module.css';
import {
  PageHeader,
  FormError,
  TabBar,
  Button,
  DataTable,
  ConfirmDialog,
  Input,
  ExecutionSpinner,
  ListPageHeader,
  PageCreateAction,
  WorkNavigation,
  Select,
  Server,
  Plus,
  ShieldAlert,
  AlertTriangle,
  ChevronDown,
  Search,
  Users,
  User,
  Layers,
  TablePagination,
  usePagedRows,
} from '@fasrun/ui';
import { DispatchSimulator } from './DispatchSimulator.js';
import { Capacity, Executors, Slots, useMachineTime } from './MachinePresentation.js';
import type {
  CliManifest,
  InstalledExecutor,
  ActiveConcurrencySnapshot,
  ConcurrencyLimits,
} from '@fasrun/plugin-environment-common';
import { VerifyUpgrade, versionWarning } from './UpgradeGuide.js';
import { useEffect, useState, useRef } from 'react';
import { MachineIcon, systemName, machineStatus, Heartbeat, HeartbeatClock } from './MachinePresentation.js';
import { MachineDrawer, Join, type Selection } from './MachineDrawer.js';
export interface MachineRun {
  branch?: string;
  infraRetryCount?: number;
  modelTier?: string | null;
  model?: string | null;
  id: string;
  workId: string;
  executionCode?: string;
  workKey?: string;
  attemptNumber?: number;
  startedAt?: string | null;
  title?: string;
  failureSummary?: string;
  status: string;
  executor: string;
  callMode: string;
  createdAt: string;
  finishedAt: string | null;
}
export interface MachineList {
  canAuditNodes?: boolean;
  concurrencyLimits?: ConcurrencyLimits &
    ActiveConcurrencySnapshot & { teamMaxConcurrencyByTeam?: Record<string, number> };
  canEnroll?: boolean;
  lanAddress?: string;
  npm?: CliManifest['channels']['npm'];
  items: MemberMachineItem[];
  teams: { teamId: string; name: string }[];
  versionPolicy: { minSupportedVersion: string; maxSupportedVersion?: string; recommendedVersion?: string };
}
import type { ManagedNodeItem } from './types.js';

export interface MemberMachineItem {
  canDrain?: boolean;
  canRevoke?: boolean;
  certRevokedAt?: string | null;
  originalTeams?: readonly string[];
  originalTeamIds?: readonly string[];
  compatible?: boolean;
  readonly nodeId: string;
  executorDetails?: readonly InstalledExecutor[];
  personalQuotaCooldownUntil?: string | null;
  cachedRepos?: readonly string[];
  labels?: Readonly<Record<string, string>>;
  customLabelKeys?: readonly string[];
  certFingerprint?: string;
  lastAckSeq?: number | null;
  offlineSpoolPendingCount?: number | null;
  readonly deviceType?: string;
  readonly paused?: boolean;
  readonly tasks?: string[];
  readonly nodeCode?: string;
  readonly hostname: string;
  readonly ownerName: string;
  readonly upgradeHint?: string;
  readonly osArch: string;
  readonly status: ManagedNodeItem['status'];
  readonly version: string;
  readonly servedTeams: readonly string[];
  readonly enabledCallModes: readonly ('personal_subscription' | 'team_api')[];
  readonly mtlsCertExpiresAt?: string;
  readonly owned?: boolean;
  readonly activeRuns?: number;
  readonly maxConcurrency?: number;
  readonly lastSeenAt?: string;
  readonly runtimeLabels?: Readonly<Record<string, string>>;
  readonly executors?: readonly string[];
  readonly executorModelCounts?: Readonly<Record<string, number>>;
  readonly teamIds?: readonly string[];
  readonly revision?: number;
  readonly canConfigure?: boolean;
  readonly orgShared?: boolean;
}

export interface MemberMachinesPageProps {
  readonly onOpenNodeGovernance?: () => void;
  readonly nodeTarget?: string | null;
  readonly onOpenWork?: (workId: string, tab?: 'executions', runId?: string) => void;
  concurrencyLimits?: MachineList['concurrencyLimits'];
  teamFilter?: React.ReactNode;
  canSimulate?: boolean;
  canAuditNodes?: boolean;
  onAdminAction?: (id: string, action: 'pause' | 'resume' | 'revoke', reason?: string) => Promise<void>;
  pollPool?: (signal: AbortSignal, includeRevoked?: boolean) => Promise<MachineList>;
  readonly statusSummary?: string;
  readonly teamOptions?: MachineList['teams'];
  readonly policy?: MachineList['versionPolicy'];
  readonly onIssueToken?: ((teamId: string | null) => Promise<{ token: string; expiresAt: string }>) | undefined;
  readonly npm?: MachineList['npm'];
  readonly lanAddress?: MachineList['lanAddress'];
  readonly pollMachines?: (signal: AbortSignal) => Promise<readonly MemberMachineItem[]>;
  readonly onRefresh?: () => void;
  readonly onBudget?: ((signal: AbortSignal) => Promise<{ teamId: string; usage: string } | undefined>) | undefined;
  readonly onRuns?: (id: string, signal: AbortSignal) => Promise<MachineRun[]>;
  readonly onSave?: (
    id: string,
    patch: {
      teamIds: string[];
      enabledCallModes: string[];
      revision: number;
      name?: string;
      maxConcurrency?: number;
      paused?: boolean;
      labels?: Record<string, string>;
    },
  ) => Promise<void>;
  readonly onRemove?: (id: string, revision: number, reason: string) => Promise<void>;
  readonly orgName: string;
  readonly orgSlug?: string | undefined;
  readonly currentTeamId?: string | null | undefined;
  readonly controlPlane?: string | undefined;
  readonly memberDisplayName: string;
  readonly availableTeams: readonly string[];
  readonly machines: readonly MemberMachineItem[];
  readonly onUpdateMachine?: (
    nodeId: string,
    patch: {
      readonly servedTeams: readonly string[];
      readonly enabledCallModes: readonly ('personal_subscription' | 'team_api')[];
    },
  ) => void;
}

// Core already restricts the pool to visible nodes. Keep initial load and polling on the same team filter.
export function machineInScope(node: MemberMachineItem, teamId?: string | null) {
  return node.status !== 'revoked' && (!teamId || node.orgShared === true || node.teamIds?.includes(teamId) === true);
}

export const XINGHE_MEMBER_OWNED_MACHINES: readonly MemberMachineItem[] = [
  {
    nodeId: 'mch_01J0XINGHE0000000000000010',
    hostname: 'zhou-mbp-m4.local',
    ownerName: '周景行',
    osArch: 'darwin/arm64',
    status: 'online',
    version: '0.1.0',
    servedTeams: ['平台研发组', '业务研发组'],
    enabledCallModes: ['personal_subscription', 'team_api'],
    mtlsCertExpiresAt: '2027-06-15',
  },
  {
    nodeId: 'mch_01J0XINGHE0000000000000011',
    hostname: 'gu-dev-mbp.local',
    ownerName: '顾星辰',
    osArch: 'darwin/arm64',
    status: 'online',
    version: '0.1.0',
    servedTeams: ['业务研发组'],
    enabledCallModes: ['personal_subscription'],
    mtlsCertExpiresAt: '2027-05-20',
  },
  {
    nodeId: 'mch_01J0XINGHE0000000000000012',
    hostname: 'chen-admin-mac.local',
    ownerName: '陈明远',
    osArch: 'darwin/arm64',
    status: 'online',
    version: '0.1.0',
    servedTeams: ['平台研发组'],
    enabledCallModes: ['team_api'],
    mtlsCertExpiresAt: '2027-06-01',
  },
];

const online = (m: MemberMachineItem) => m.status === 'online' || m.status === 'busy';

const running = (m: MemberMachineItem) => !!m.activeRuns || m.status === 'busy';
export function MemberMachinesPage(props: MemberMachinesPageProps) {
  return (
    <WorkNavigation.Provider value={props.onOpenWork}>
      <HeartbeatClock>
        <MachinePool {...props} />
      </HeartbeatClock>
    </WorkNavigation.Provider>
  );
}
function MachinePool(props: MemberMachinesPageProps) {
  const now = useMachineTime();
  const [simulate, setSimulate] = useState(false);
  const target = props.policy?.recommendedVersion;
  const warning = (m: MemberMachineItem) => !!versionWarning(m, target);
  const [group, setGroup] = useState(0),
    [team, setTeam] = useState<string>(),
    [filter, setFilter] = useState(() =>
      new URLSearchParams(window.location.search).get('filter') === 'abnormal' ? 3 : 0,
    ),
    [q, query] = useState(''),
    [sort, order] = useState('load'),
    [alerts, toggle] = useState(true);
  const [drawer, open] = useState<Selection | 'join' | undefined>();
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.isComposing &&
        !document.querySelector('[role=dialog][aria-modal=true]') &&
        !(e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable],[role=combobox]'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        search.current?.focus();
      }
    }
    window.addEventListener('keydown', focus, true);
    return () => window.removeEventListener('keydown', focus, true);
  }, []);
  // Legacy consumers pass an unscoped directory. Only show peers explicitly marked as visible by the server.
  const { machines, pollMachines, pollPool } = props;
  const history = filter === 5 && props.canAuditNodes;
  const [revoke, confirmRevoke] = useState<MemberMachineItem>();
  const [pendingAction, acting] = useState(false);
  const [operationError, fail] = useState('');
  const [pollError, setError] = useState(false);
  async function change(n: MemberMachineItem, action: 'pause' | 'resume' | 'revoke') {
    if (!props.onAdminAction || pendingAction || n.status === 'revoked') return;
    acting(true);
    fail('');
    try {
      await props.onAdminAction(n.nodeId, action, action === 'revoke' ? '管理员确认强制吊销证书' : undefined);
      confirmRevoke(undefined);
    } catch {
      fail('节点操作失败，请刷新后重试。');
    } finally {
      acting(false);
    }
  }
  const joining = drawer === 'join';
  const [snapshot, setSnapshot] = useState<{
    source: typeof machines;
    limits?: MachineList['concurrencyLimits'];
    byId: Map<string, MemberMachineItem>;
  }>();
  useEffect(() => {
    if ((!pollMachines && !pollPool) || joining) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (document.hidden || pending || (!pollMachines && !pollPool)) return;
      pending = true;
      try {
        const pool = await pollPool?.(controller.signal, !!history);
        const rows = pool?.items ?? (await pollMachines!(controller.signal));
        if (!controller.signal.aborted) setError(false);
        if (!controller.signal.aborted)
          setSnapshot({
            source: machines,
            limits: pool?.concurrencyLimits,
            byId: new Map(rows.map((row) => [row.nodeId, row])),
          });
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        pending = false;
      }
    }
    const update = () => void refresh();
    if (history) update();
    const timer = setInterval(update, 10000);
    document.addEventListener('visibilitychange', update);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [machines, pollMachines, pollPool, joining, history]);
  const live = snapshot?.source === machines ? snapshot : undefined;
  const limits = live?.limits ?? props.concurrencyLimits;
  const pool = live && pollPool ? [...live.byId.values()] : machines.map((n) => live?.byId.get(n.nodeId) ?? n);
  const nodes = pool
    .filter((node) => machineInScope(node, props.currentTeamId))
    .map((m) => (m.owned ? { ...m, ownerName: props.memberDisplayName } : m))
    .filter((m) => m.owned !== undefined || m.ownerName === props.memberDisplayName);
  const targetId =
    props.nodeTarget === undefined ? new URLSearchParams(window.location.search).get('node') : props.nodeTarget;
  const linkedNode = nodes.find((n) => n.nodeId === targetId || n.nodeCode === targetId);
  const opened = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (linkedNode && opened.current !== linkedNode.nodeId) open({ node: linkedNode });
    opened.current = linkedNode?.nodeId;
  }, [linkedNode]);
  const groups = [nodes, nodes.filter((m) => m.owned !== false), nodes.filter((m) => m.owned === false)];
  const names = ['全部节点', '我的机器', '团队共享节点'];
  const alertsList = nodes.filter(warning);
  const teamList = props.teamOptions ?? props.availableTeams.map((name) => ({ teamId: name, name }));
  function inTeam(n: MemberMachineItem, id: string) {
    if (n.status === 'revoked') return !!(n.teamIds?.includes(id) || n.originalTeamIds?.includes(id));
    return n.orgShared || (n.teamIds?.includes(id) ?? n.servedTeams.includes(id));
  }
  function select(i: number, id?: string) {
    setTeam(id);
    setGroup(i);
    reset();
    setFilter(0);
  }
  const matches = groups[group]!.filter(
    (n) =>
      (!team || inTeam(n, team)) &&
      [
        n.nodeId,
        n.nodeCode ?? '',
        n.hostname,
        n.ownerName,
        n.osArch,
        systemName(n.osArch),
        n.version,
        ...n.servedTeams,
        ...Object.entries(n.labels ?? n.runtimeLabels ?? {}).map(([key, value]) => key + '=' + value),
        ...(n.executors ?? []),
        ...(n.executorDetails?.flatMap((e) => [e.executor, e.version, ...(e.models?.map((model) => model.id) ?? [])]) ??
          []),
        ...(n.tasks ?? []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const filters = [
    matches,
    matches.filter(online),
    matches.filter(running),
    matches.filter((n) => !online(n)),
    matches.filter((n) => n.paused),
    pool.filter(
      (n) =>
        n.status === 'revoked' &&
        (!props.currentTeamId || inTeam(n, props.currentTeamId)) &&
        (!group || (group === 1 ? !!n.owned : !n.owned)) &&
        (!team || inTeam(n, team)) &&
        [n.nodeCode, n.hostname, n.ownerName, n.certFingerprint]
          .join(' ')
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    ),
  ];
  const visible = filters[filter]!.sort((a, b) =>
    sort === 'name'
      ? a.hostname.localeCompare(b.hostname)
      : sort === 'warn'
        ? Number(online(a) && !warning(a)) - Number(online(b) && !warning(b))
        : Number(online(b)) - Number(online(a)) || (b.activeRuns ?? 0) - (a.activeRuns ?? 0),
  );
  const { rows, offset, scroll, reset, pagination } = usePagedRows(visible);
  const startJoin = () => open('join');
  const canEdit = (n: MemberMachineItem) => n.owned !== false && !!(props.onSave || props.onUpdateMachine);
  return (
    <div className={['machines-page fr-list-page', machinesCss['page']].join(' ')} data-testid="page-member-machines">
      <ListPageHeader
        caption={
          <>
            <div className="page-header-left">
              <span className="page-icon-badge">
                <Server size={19} />
              </span>
              <div>
                <PageHeader.Title className="page-title">执行节点</PageHeader.Title>
                <p className="page-subtitle">
                  账号下的机器节点，以及团队共享的执行节点。机器归属成员，可同时服务多个团队。
                </p>
              </div>
            </div>
            <div className="page-tabs-meta">
              共 {groups[1]!.length} 台个人、{groups[2]!.length} 台团队共享
              <span className="meta-divider" />
              {['在线', '执行中', '离线/预警'].map((v, i) => (
                <span key={v} className="status-inline">
                  <i className={'st-dot ' + ['online', 'run', 'paused'][i]} />
                  {v} {nodes.filter([online, running, (m: MemberMachineItem) => !online(m) || warning(m)][i]!).length}
                </span>
              ))}
            </div>
          </>
        }
        tabs={
          <TabBar label="节点类型" className="page-tabs-nav" variant="page" selectionMode="toggle">
            {names.map((name, i) => (
              <TabBar.Item
                key={name}
                selected={group === i}
                className={'page-tab-btn' + (group === i ? ' active' : '')}
                onClick={() => select(i)}
              >
                {name}
                <span>{groups[i]!.length}</span>
              </TabBar.Item>
            ))}
          </TabBar>
        }
        actions={
          <>
            {props.onOpenNodeGovernance && (
              <Button
                variant="rimless"
                embedded
                type="button"
                className="btn btn-secondary"
                onClick={props.onOpenNodeGovernance}
              >
                节点准入与版本策略 ↗
              </Button>
            )}
            {props.canSimulate !== false && (
              <Button variant="rimless" embedded className="btn btn-secondary" onClick={() => setSimulate(true)}>
                调度匹配预检
              </Button>
            )}
            {alertsList.length > 0 && (
              <Button
                variant="rimless"
                embedded
                className="btn btn-secondary"
                aria-expanded={alerts}
                onClick={() => toggle(!alerts)}
              >
                <ShieldAlert size={14} />
                版本到期提醒 {alertsList.length} 条
              </Button>
            )}
          </>
        }
        create={
          <>
            {props.onIssueToken && <PageCreateAction label="接入节点" onClick={startJoin} />}
            <Button variant="primary" embedded className="btn btn-primary" onClick={startJoin}>
              <Plus size={14} />
              接入节点
            </Button>
          </>
        }
        total={<>共 {visible.length} 台</>}
      >
        <span className="fr-list-sort">
          排序
          <Select
            aria-label="排序方式"
            className="select toolbar-select"
            value={sort}
            onValueChange={(value) => {
              order(value);
              reset();
            }}
          >
            <option value="load">按负载活跃优先</option>
            <option value="warn">按离线预警优先</option>
            <option value="name">按节点名称</option>
          </Select>
        </span>
        <label className="search-wrap field-search">
          <Search size={14} />
          <Input
            variant="decorated"
            ref={search}
            type="search"
            className="field-input"
            aria-keyshortcuts="/"
            aria-label="搜索节点"
            placeholder="搜索节点、标签、模型或团队"
            value={q}
            onChange={(e) => {
              query(e.target.value);
              reset();
            }}
          />
          {!q && (
            <kbd aria-hidden="true" className="kbd-cap">
              /
            </kbd>
          )}
        </label>
      </ListPageHeader>
      {revoke && (
        <ConfirmDialog
          title="强制吊销证书"
          danger
          confirmLabel="确认吊销"
          closeDisabled={pendingAction}
          onClose={() => confirmRevoke(undefined)}
          onConfirm={() => void change(revoke, 'revoke')}
        >
          确认吊销 {revoke.hostname} 的证书？吊销后无法恢复，需重新签发证书并接入。
          {operationError && <FormError as="p">{operationError}</FormError>}
        </ConfirmDialog>
      )}
      {pollError && <FormError as="p">节点列表更新失败，请重试。</FormError>}
      {operationError && !revoke && <FormError as="p">{operationError}</FormError>}
      <Capacity nodes={nodes} limits={limits} now={now} team={team ?? props.currentTeamId} />
      {simulate && (
        <DispatchSimulator
          nodes={nodes}
          teams={teamList}
          current={team ?? props.currentTeamId}
          policy={props.policy}
          limits={limits}
          now={now}
          close={() => setSimulate(false)}
        />
      )}
      {alertsList.length > 0 && (
        <section className="alert-strip">
          <div className="alert-strip-head">
            <strong className="alert-strip-title">
              <AlertTriangle size={14} />
              节点版本到期提醒 {alertsList.length} 条
            </strong>
            <span className="alert-strip-note">旧版本节点到期后将不再接收新的执行任务，请及时在本机升级节点版本</span>
            <Button
              variant="rimless"
              embedded
              className="btn btn-ghost btn-xs"
              aria-expanded={alerts}
              onClick={() => toggle(!alerts)}
            >
              {alerts ? '收起' : '展开'}
              <ChevronDown size={12} style={{ transform: alerts ? 'rotate(180deg)' : undefined }} />
            </Button>
          </div>
          {alerts && (
            <div className="alert-strip-body">
              {alertsList.map((n) => (
                <div className="alert-item-row" key={n.nodeId}>
                  <div className="alert-item-left">
                    <span className="pill pill-amber mono">节点 {n.version}</span>
                    <b className="alert-item-msg">
                      {n.hostname} · {versionWarning(n, target)}
                    </b>
                    <span className="alert-item-meta">
                      {systemName(n.osArch)} · {target && '最新版本 ' + target + ' · '}
                      <Heartbeat value={n.lastSeenAt} prefix="心跳 " />
                    </span>
                  </div>
                  <div className="upgrade-actions">
                    <Button
                      variant="rimless"
                      embedded
                      className="btn btn-xs btn-secondary"
                      onClick={() => open({ node: n, tab: 2 })}
                    >
                      查看升级指引
                    </Button>
                    <VerifyUpgrade node={n} options={props} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      <section className="main-card">
        <aside className="tree-pane">
          <div className="tree-pane-head">
            归属 → 服务团队
            <span className="tree-total">{nodes.length} 台机器</span>
          </div>
          <div className="tree-pane-body">
            <Button
              variant="rimless"
              embedded
              className={'tree-nav-btn top-level' + (group === 0 ? ' active' : '')}
              aria-pressed={group === 0}
              onClick={() => select(0)}
            >
              <span className="tree-nav-left">
                <Layers size={13} />
                全部执行机器
              </span>
              {nodes.length}
            </Button>
            {[1, 2].map((i) => {
              const groupRows = groups[i]!;
              return (
                <div className="tree-group" key={i}>
                  <Button variant="rimless" embedded className="tree-group-head" onClick={() => select(i)}>
                    <span className="tree-group-left">
                      {i === 1 ? <User size={13} /> : <Users size={13} />}
                      {names[i]}
                      {i === 1 ? '（' + props.memberDisplayName + '）' : <span className="tag-readonly">只读</span>}
                    </span>
                    <span className="tree-count">{groupRows.length}</span>
                  </Button>
                  {i === 1 && (
                    <Button
                      variant="rimless"
                      embedded
                      className={'tree-nav-btn' + (group === i && !team ? ' active' : '')}
                      aria-pressed={group === i && !team}
                      onClick={() => select(i)}
                    >
                      全部<span>{groupRows.length}</span>
                    </Button>
                  )}
                  {teamList.map((t) => {
                    const count = groupRows.filter((n) => inTeam(n, t.teamId)).length;
                    const active = group === i && team === t.teamId;
                    return count > 0 ? (
                      <Button
                        variant="rimless"
                        embedded
                        className={'tree-nav-btn' + (active ? ' active' : '')}
                        key={t.teamId}
                        aria-pressed={active}
                        onClick={() => select(i, t.teamId)}
                      >
                        <span className="tree-nav-left truncate">{t.name}</span>
                        <span>{count}</span>
                      </Button>
                    ) : null;
                  })}
                </div>
              );
            })}
          </div>
          <div className="tree-pane-foot">机器归属成员，可同时服务多个团队。管理操作按团队授权显示。</div>
        </aside>
        <div className="table-pane">
          <div className="table-toolbar fr-list-filter-row">
            {props.teamFilter}
            {props.teamFilter && (
              <Select
                native
                aria-label="节点归属"
                value={group}
                onChange={(e) => {
                  setGroup(Number(e.target.value));
                  setTeam(undefined);
                  reset();
                }}
              >
                <option value={0}>全部</option>
                <option value={1}>我的</option>
                <option value={2}>团队共享</option>
              </Select>
            )}
            <TabBar label="执行节点状态筛选" className="fr-list-filter-tabs" variant="page" selectionMode="toggle">
              {['全部', '在线', '执行中', '离线', '已暂停排空', '已吊销证书'].map((v, i) =>
                i === 5 && !props.canAuditNodes ? null : (
                  <TabBar.Item
                    key={v}
                    selected={i === filter}
                    onClick={() => {
                      setFilter(i);
                      reset();
                    }}
                  >
                    {v}
                    {(i !== 5 || history) && <span>{filters[i]!.length}</span>}
                  </TabBar.Item>
                ),
              )}
            </TabBar>
          </div>
          <div className="table-scroll">
            {history ? (
              <DataTable className="node-table" aria-label="已吊销证书">
                <thead>
                  <tr>
                    <th>节点</th>
                    <th>原归属</th>
                    <th>吊销时间</th>
                    <th>证书指纹</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((n) => (
                    <tr key={n.nodeId}>
                      <td>
                        {n.nodeCode} {n.hostname}
                      </td>
                      <td>
                        {n.ownerName} · {(n.originalTeams ?? n.servedTeams).join('、') || '—'}
                      </td>
                      <td>{n.certRevokedAt ? new Date(n.certRevokedAt).toLocaleString() : '—'}</td>
                      <td>{n.certFingerprint ?? '—'}</td>
                      <td>已吊销</td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            ) : (
              <DataTable className="node-table">
                <thead>
                  <tr>
                    {['节点与归属', '服务的团队', '版本与心跳', '状态', '调用方式与当前负载', '操作'].map((name, i) => (
                      <th key={name} style={{ width: [27, 17, 18, 10, 17, 11][i] + '%' }}>
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody ref={scroll}>
                  {rows.map((n) => (
                    <tr key={n.nodeId} className={warning(n) ? 'has-warn' : ''} onClick={() => open({ node: n })}>
                      <td>
                        <div className="node-cell">
                          <span
                            className={'node-icon-circle ' + (warning(n) ? 'warn' : online(n) ? 'online' : 'offline')}
                          >
                            <MachineIcon node={n} />
                          </span>
                          <div className="node-main-text">
                            <div className="node-line-1">
                              <strong className="node-name mono" title={n.hostname}>
                                {n.hostname} <code title={n.nodeId}>{n.nodeCode}</code>
                              </strong>
                              <span className="node-arch mono">{systemName(n.osArch)}</span>
                            </div>
                            <div className="node-line-2">
                              {n.owned === false ? (
                                <span className="tag-readonly">团队共享 · 只读</span>
                              ) : (
                                '机器签发：' + n.ownerName
                              )}
                            </div>
                            <Executors node={n} now={now} />
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="team-chips-cell">
                          {!n.orgShared && (n.teamIds?.length ?? n.servedTeams.length) > 1 && (
                            <span className="team-badge">共享 {n.teamIds?.length ?? n.servedTeams.length} 个团队</span>
                          )}
                          {n.orgShared ? (
                            <span className="team-badge">组织共享 · 仅团队 API</span>
                          ) : n.servedTeams.length ? (
                            n.servedTeams.map((t, i) => (
                              <span className="team-badge" key={i}>
                                {t}
                              </span>
                            ))
                          ) : (
                            '—'
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="ver-cell">
                          <strong className={'ver-main mono' + (warning(n) ? ' warn' : '')}>
                            节点 {n.version || '—'} {n.compatible === false ? '需升级' : n.compatible ? '兼容' : ''}{' '}
                            {n.upgradeHint}
                          </strong>
                          <span className={'ver-sub' + (warning(n) ? ' warn' : '')} title={n.lastSeenAt}>
                            {warning(n) ? (
                              <>
                                <AlertTriangle size={10} />
                                {versionWarning(n, target)}
                              </>
                            ) : n.lastSeenAt ? (
                              <Heartbeat value={n.lastSeenAt} prefix="心跳 " />
                            ) : (
                              '未采集心跳'
                            )}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="status-inline">
                          <i
                            className={
                              'st-dot ' + (n.paused || warning(n) ? 'paused' : online(n) ? 'online' : 'offline')
                            }
                          />
                          {machineStatus(n).label}
                        </span>
                      </td>
                      <td>
                        <div className="load-cell">
                          {n.offlineSpoolPendingCount != null && <small>离线待补报 {n.offlineSpoolPendingCount}</small>}
                          <Slots used={n.activeRuns ?? 0} total={n.maxConcurrency ?? 0} />
                          <span className={running(n) ? 'load-active' : 'ver-sub'}>
                            {running(n) && <ExecutionSpinner inline />}
                            {running(n)
                              ? '执行中 ' + (n.activeRuns ?? '')
                              : n.activeRuns === 0 && online(n)
                                ? '空闲'
                                : '—'}
                          </span>
                          <span
                            className={
                              'pill ' +
                              (n.enabledCallModes.includes('personal_subscription') ? 'pill-purple' : 'pill-neutral')
                            }
                          >
                            {n.enabledCallModes.length === 2
                              ? '个人订阅 + 团队 API'
                              : n.enabledCallModes.includes('personal_subscription')
                                ? '仅个人订阅'
                                : n.enabledCallModes.length
                                  ? '仅团队 API'
                                  : '—'}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="row-actions-cell">
                          {n.canDrain && props.onAdminAction && (
                            <Button
                              variant="rimless"
                              embedded
                              className="text-action-btn"
                              disabled={pendingAction}
                              onClick={(e) => {
                                e.stopPropagation();
                                void change(n, n.paused ? 'resume' : 'pause');
                              }}
                            >
                              {n.paused ? '恢复派单' : '排空'}
                            </Button>
                          )}
                          {n.canRevoke && props.onAdminAction && (
                            <Button
                              variant="rimless"
                              embedded
                              className="text-action-btn"
                              disabled={pendingAction}
                              onClick={(e) => {
                                e.stopPropagation();
                                fail('');
                                confirmRevoke(n);
                              }}
                            >
                              强制吊销证书
                            </Button>
                          )}
                          {canEdit(n) && (
                            <Button
                              variant="rimless"
                              embedded
                              className="text-action-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                open({ node: n, edit: true });
                              }}
                            >
                              配置
                            </Button>
                          )}
                          <Button
                            variant="rimless"
                            embedded
                            className="btn btn-xs btn-secondary"
                            onClick={(e) => {
                              e.stopPropagation();
                              open({ node: n });
                            }}
                          >
                            详情
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}
            {!visible.length && (
              <p className="k-empty" data-testid="member-machines-empty">
                {history ? '暂无已吊销证书' : nodes.length ? '没有匹配的节点' : '暂无可见节点，请接入一台新机器。'}
              </p>
            )}
          </div>
          <div className="table-footer">
            <span>
              显示 {visible.length ? offset + 1 : 0}–{offset + rows.length} / 当前范围共 {visible.length} 台机器（
              {names[group]}）
            </span>
            <TablePagination {...pagination} label="执行节点分页" />
          </div>
        </div>
      </section>
      {drawer === 'join' ? (
        <Join showNode={(node) => open({ node })} options={props} close={() => open(undefined)} />
      ) : (
        drawer &&
        (!live || nodes.some((n) => n.nodeId === drawer.node.nodeId)) && (
          <MachineDrawer
            key={drawer.node.nodeId}
            selection={{ ...drawer, node: nodes.find((n) => n.nodeId === drawer.node.nodeId) ?? drawer.node }}
            options={{ ...props, concurrencyLimits: limits }}
            editAllowed={canEdit(drawer.node)}
            close={() => open(undefined)}
          />
        )
      )}
    </div>
  );
}
