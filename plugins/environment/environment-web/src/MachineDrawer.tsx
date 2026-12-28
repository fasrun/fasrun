import { ExecutionSpinner, WorkDetailLink } from '@fasrun/ui';
import {
  DEFAULT_CONCURRENCY_LIMITS,
  MemberLabelsSchema,
  isLocalCredentialPath,
  personalExecutorReady,
} from '@fasrun/plugin-environment-common';
import {
  executorHealthLabel,
  cooling,
  Cooldown,
  executorNames as shortNames,
  useMachineTime,
} from './MachinePresentation.js';
import { JoinContent } from './JoinDrawer.js';
import { UpgradeGuide, VerifyUpgrade, versionWarning } from './UpgradeGuide.js';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MachineIcon, systemName, machineStatus, Heartbeat } from './MachinePresentation.js';
import {
  ArrowRight,
  AlertTriangle,
  PenLine,
  Pause,
  Play,
  Info,
  MessageSquare,
  animateDrawerExit,
  ArrowLeft,
  Check,
  Copy,
  ProviderLogo,
  Select,
  X,
} from '@fasrun/ui';
import type {
  MemberMachinesPageProps as Options,
  MemberMachineItem as Node,
  MachineRun,
} from './MemberMachinesPage.js';
export interface Selection {
  node: Node;
  tab?: number;
  edit?: boolean;
}
export function Dialog({
  title,
  close,
  small = false,
  join = false,
  children,
}: {
  title: string;
  close: () => void;
  small?: boolean;
  join?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector<HTMLElement>('.drawer-header')?.focus({ preventScroll: true });
    return () => {
      if (el.classList.contains('fr-drawer-motion')) animateDrawerExit(el);
      el.close();
    };
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={small ? 'k-modal' : 'k-drawer fr-drawer-motion' + (join ? ' join-drawer' : '')}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) close();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
        }
      }}
    >
      {children}
    </dialog>
  );
}
function Close({ close }: { close: () => void }) {
  return (
    <button className="btn btn-ghost fr-drawer-close" aria-label="关闭" onClick={close}>
      <X size={16} />
    </button>
  );
}
function Command({ text, copied, onCopy }: { text: string; copied: boolean; onCopy: () => void }) {
  return (
    <div className="cmd-block">
      <code>{text}</code>
      <button type="button" className="cmd-copy-btn" onClick={onCopy}>
        {copied ? <Check size={13} strokeWidth={2.4} /> : <Copy size={12} />}
        <span>{copied ? '已复制' : '复制'}</span>
      </button>
    </div>
  );
}

export function Join(props: Parameters<typeof JoinContent>[0]) {
  return (
    <Dialog join title="接入一台新机器" close={props.close}>
      <JoinContent {...props} />
    </Dialog>
  );
}
const states: Record<string, string> = {
  queued: '排队中',
  preparing: '准备中',
  running: '执行中',
  waiting_input: '等待输入',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
  taken_over: '已接管',
};
function Runs({ load, node, showAll }: { load: Options['onRuns']; node: Node; showAll?: (() => void) | undefined }) {
  const [rows, set] = useState<MachineRun[]>(),
    [failed, error] = useState(false),
    [retry, again] = useState(0);
  const now = useMachineTime();
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    void load(node.nodeId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) set(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) error(true);
      });
    return () => controller.abort();
  }, [load, node.nodeId, node.activeRuns, retry]);
  const active = (r: MachineRun) => ['preparing', 'running', 'queued'].includes(r.status);
  const current = rows?.filter(active) ?? [],
    recent = rows?.filter((r) => !active(r)) ?? [];
  function list(items: MachineRun[]) {
    if (!load) return '尚未接入执行记录';
    if (failed)
      return (
        <button
          className="btn btn-secondary"
          onClick={() => {
            error(false);
            again(retry + 1);
          }}
        >
          加载失败，重新加载
        </button>
      );
    if (!rows) return '正在加载…';
    if (!items.length) return <span className="join-hint">暂无可见执行记录</span>;
    return (
      <div className="exec-list">
        {items.map((r) => {
          const personal = r.callMode === 'personal_subscription';
          const seconds = Math.max(0, Math.floor((now - Date.parse(r.startedAt ?? r.createdAt)) / 1000));
          const time = active(r)
            ? Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒'
            : new Date(r.finishedAt ?? r.createdAt).toLocaleTimeString('zh-CN', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              });
          const tone = active(r)
            ? 'purple'
            : r.status === 'waiting_input'
              ? 'orange'
              : r.status === 'completed'
                ? 'green'
                : r.status === 'failed'
                  ? 'red'
                  : 'neutral';
          return (
            <div key={r.id} className="exec-row">
              <div className="exec-row-left">
                <strong className="exec-id mono" title={r.id}>
                  {r.executionCode ? (
                    <WorkDetailLink workId={r.workId} runId={r.id}>
                      {r.executionCode}
                    </WorkDetailLink>
                  ) : (
                    '—'
                  )}
                </strong>
                <span className="exec-desc">
                  <span className="mono" title={r.workId}>
                    {r.workKey ? (
                      <WorkDetailLink workId={r.workId} runId={r.id}>
                        {r.workKey}
                      </WorkDetailLink>
                    ) : (
                      '—'
                    )}
                  </span>{' '}
                  · {r.title || r.executor}
                  {r.model && ' · ' + r.model}
                  {!!r.infraRetryCount && ' · 基础设施故障重派 ' + r.infraRetryCount + ' 次'}
                  {r.modelTier && ' · ' + r.modelTier}
                  {r.branch && ' · ' + r.branch}
                  {(r.attemptNumber ?? 0) > 1 && ' · 第 ' + r.attemptNumber + ' 次派工'}
                </span>
                <span className={'pill ' + (personal ? 'pill-purple' : 'pill-neutral')}>
                  {personal ? '个人订阅' : '团队 API'}
                </span>
              </div>
              <div className="exec-row-right">
                <span className={'pill pill-round pill-' + tone}>
                  {r.status === 'running' || r.status === 'preparing' ? (
                    <ExecutionSpinner size={11} />
                  ) : active(r) ? (
                    <Play size={11} />
                  ) : r.status === 'waiting_input' ? (
                    <MessageSquare size={11} />
                  ) : null}
                  {states[r.status] ?? r.status}
                </span>
                <span className="exec-time">{time}</span>
              </div>
              {r.status === 'failed' && r.failureSummary && <div className="k-error">失败摘要 {r.failureSummary}</div>}
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <>
      <section className="d-card">
        <div className="d-card-head">
          <h3 className="d-card-title">当前执行 {node.activeRuns ?? current.length}</h3>
          {showAll ? (
            <button className="node-link" onClick={showAll}>
              查看全部执行记录 <ArrowRight size={13} />
            </button>
          ) : (
            <span className="join-hint">最大并发 {node.maxConcurrency ?? '—'}</span>
          )}
        </div>
        {list(current)}
      </section>
      {!showAll && (
        <section className="d-card">
          <h3 className="d-card-title">最近执行 {rows ? '(' + recent.length + ')' : ''}</h3>
          {list(recent)}
        </section>
      )}
    </>
  );
}
const executorNames = { codex: 'Codex', 'claude-code': 'Claude Code', agy: 'Google Antigravity' };

function InstalledExecutors({ entries, counts }: { entries: Node['executors']; counts: Node['executorModelCounts'] }) {
  if (!entries?.length) return '—';
  return (
    <span className="machine-executors" role="list" aria-label="本机执行器">
      {entries.map((entry) => {
        const [id, ...parts] = entry.trim().split(/\s+/);
        const product = id === 'codex' || id === 'claude-code' || id === 'agy' ? id : undefined;
        return (
          <span key={entry} role="listitem">
            <span className="executor-product">
              {product && <ProviderLogo platform={product === 'agy' ? 'google-antigravity' : product} size={16} />}
              {product ? executorNames[product] : id}
            </span>
            {parts.length > 0 && <span className="pill pill-neutral mono">{parts.join(' ')}</span>}
            {product && counts?.[product] != null && <small>{counts[product]} 个模型</small>}
          </span>
        );
      })}
    </span>
  );
}

function Version({ node: n, policy, address }: { node: Node; policy: Options['policy']; address: string | undefined }) {
  const [notice, setNotice] = useState<'ok' | 'error'>();
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(undefined), 1600);
    return () => clearTimeout(t);
  }, [notice]);
  const needsUpgrade = versionWarning(n, policy?.recommendedVersion);
  const command = 'fasrun node service restart';
  const expiry = n.mtlsCertExpiresAt;
  const expiryText =
    expiry && expiry.includes('T') && Number.isFinite(Date.parse(expiry))
      ? new Date(expiry).toLocaleString('zh-CN', { hour12: false })
      : expiry;
  const mac = systemName(n.osArch).startsWith('macOS');
  const info: [string, ReactNode][] = [
    ['节点名称', n.hostname],
    ['系统与架构', systemName(n.osArch)],
    ['当前节点版本', n.version],
    ['最近心跳', <Heartbeat value={n.lastSeenAt} />],
    ['最大并发任务数', n.maxConcurrency],
    ['凭据隔离策略', 'API key 仅网关持有，执行器只拿短时令'],
    [
      '运行时能力',
      Object.entries(n.runtimeLabels ?? {})
        .map(([key, value]) => key + ' · ' + value)
        .join('，') || '未上报',
    ],
    ['本机执行器', <InstalledExecutors entries={n.executors} counts={n.executorModelCounts} />],
    ['证书到期', expiryText || '—'],
    ...(n.owned === false
      ? []
      : ([
          ['证书指纹摘要', n.certFingerprint ?? '未上报'],
          ['最近确认序号', n.lastAckSeq ?? '未上报'],
          ['离线待补发', n.offlineSpoolPendingCount ?? '未上报'],
        ] as [string, ReactNode][])),
  ];
  return (
    <>
      <section className="d-card">
        <h3 className="d-card-title">节点运行与环境参数</h3>
        <div className="kv-grid">
          {info.map(([key, value], i) => (
            <div className="kv-item" key={key}>
              <span className="kv-label">{key}</span>
              <span className={'kv-val' + (i < 3 ? ' mono' : '')}>{value ?? '—'}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="d-card">
        <div className="d-card-head">
          <h3 className="d-card-title">节点升级与重启</h3>
          {policy && (
            <span className={'pill ' + (needsUpgrade ? 'pill-orange' : 'pill-green')}>
              {needsUpgrade || '版本兼容'}
            </span>
          )}
        </div>
        {n.upgradeHint && <div className="warn-callout">{n.upgradeHint}</div>}
        <span className="join-hint">
          {policy && '支持版本 ' + policy.minSupportedVersion + ' 至 ' + (policy.maxSupportedVersion ?? '不限') + '。'}
          请先完成当前任务，再由签发人安装兼容版本。
          {!needsUpgrade && (mac ? '使用默认配置目录的 macOS 节点可执行下方命令重启服务。' : '安装后重新连接节点。')}
        </span>
        {needsUpgrade ? (
          <UpgradeGuide address={address} />
        ) : (
          mac &&
          n.owned !== false && (
            <Command
              text={command}
              copied={notice === 'ok'}
              onCopy={() =>
                void navigator.clipboard.writeText(command).then(
                  () => setNotice('ok'),
                  () => setNotice('error'),
                )
              }
            />
          )
        )}
        {notice && (
          <div className="join-notices" role="status">
            <div className="join-notice">
              {notice === 'ok' ? (
                <>
                  <Check size={13} />
                  已复制重启命令
                </>
              ) : (
                '复制失败，请手动复制'
              )}
            </div>
          </div>
        )}
      </section>
    </>
  );
}
function Catalog({ node: n }: { node: Node }) {
  const now = useMachineTime();
  return (
    <section className="d-card">
      <h3 className="d-card-title">已装执行器与实时模型目录</h3>
      {cooling(n, now) && (
        <div className="warn-callout">
          <Cooldown node={n} now={now} />
        </div>
      )}
      {n.executorDetails?.length ? (
        n.executorDetails.map((e) => (
          <article key={e.executor} className="machine-executor">
            <div className="pool-line">
              <strong>
                {shortNames[e.executor]} · {e.version}
              </strong>
              <span
                className={
                  'pill ' +
                  (personalExecutorReady(e, now) && e.availability !== 'network_blocked'
                    ? 'pill-green'
                    : 'pill-neutral')
                }
              >
                {executorHealthLabel(e, now)}
              </span>
            </div>
            {e.models?.length ? (
              e.models.map((model) => (
                <div key={model.id} className="pool-line">
                  <span>
                    <code>{model.id}</code> {model.label !== model.id && model.label}
                  </span>
                  <div className="pool-tags">
                    {(model.supportedEfforts ?? (model.defaultEffort ? [model.defaultEffort] : [])).map((value) => (
                      <span
                        key={value}
                        className={'pill ' + (value === model.defaultEffort ? 'pill-blue' : 'pill-neutral')}
                      >
                        {value}
                        {value === model.defaultEffort ? ' · 默认' : ''}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <small>尚未上报模型目录</small>
            )}
          </article>
        ))
      ) : (
        <InstalledExecutors entries={n.executors} counts={n.executorModelCounts} />
      )}
      <h4>节点能力标签</h4>
      <div className="pool-tags">
        {Object.entries(n.labels ?? n.runtimeLabels ?? {}).map(([key, value]) => (
          <code className="pill pill-neutral" key={key}>
            {key}={value}
          </code>
        ))}
      </div>
      {n.owned !== false && (
        <>
          <h4>本地预热仓库缓存</h4>
          <div className="pool-tags">
            {n.cachedRepos?.length ? n.cachedRepos.map((repo) => <code key={repo}>{repo}</code>) : '暂无缓存记录'}
          </div>
        </>
      )}
    </section>
  );
}
export function MachineDrawer({
  selection,
  close,
  options,
  editAllowed,
}: {
  selection: Selection;
  close: () => void;
  options: Options;
  editAllowed: boolean;
}) {
  const n = selection.node;
  const target = options.policy?.recommendedVersion;
  const warning = versionWarning(n, target);
  const [tab, select] = useState(selection.tab ?? 0),
    [editing, edit] = useState(!!selection.edit),
    [modal, confirm] = useState<'discard' | 'remove'>(),
    [busy, wait] = useState(false),
    [error, setError] = useState('');
  const [base] = useState(n);
  const initial = base.teamIds ?? base.servedTeams;
  const [reason, setReason] = useState('');
  const invalidReason = isLocalCredentialPath(reason);
  const active = !!n.activeRuns || n.status === 'busy';
  const caps = options.concurrencyLimits ?? DEFAULT_CONCURRENCY_LIMITS;
  const initialLabels = Object.entries(base.labels ?? {}).filter(
    ([key]) => base.customLabelKeys?.includes(key) ?? !['os', 'arch'].includes(key),
  );
  const lockedLabels = Object.entries(base.labels ?? {}).filter(([key]) => !initialLabels.some(([k]) => k === key));
  const [labels, setLabels] = useState(initialLabels);
  const labelPatch = Object.fromEntries(labels);
  const labelsDirty = JSON.stringify(labels) !== JSON.stringify(initialLabels);
  const validLabels =
    MemberLabelsSchema.safeParse(labelPatch).success &&
    Object.keys(labelPatch).length === labels.length &&
    !lockedLabels.some(([k]) => Object.hasOwn(labelPatch, k));

  const [teams, setTeams] = useState([...initial]),
    [modes, setModes] = useState([...n.enabledCallModes]);
  const [name, rename] = useState(n.hostname),
    [limit, setLimit] = useState(n.maxConcurrency ?? 2);
  const [budget, setBudget] = useState<string>();
  const loadBudget = options.onBudget;
  useEffect(() => {
    setBudget(undefined);
    if (!loadBudget || !n.teamIds?.length) return;
    const abort = new AbortController();
    void loadBudget(abort.signal)
      .then((row) => {
        if (!row || abort.signal.aborted || !n.teamIds?.includes(row.teamId)) return;
        const team = options.teamOptions?.find((t) => t.teamId === row.teamId);
        if (team) setBudget(team.name + '本月 ' + row.usage);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [loadBudget, n.teamIds, options.teamOptions]);
  const dirty =
    labelsDirty ||
    name.trim() !== base.hostname ||
    limit !== (base.maxConcurrency ?? 2) ||
    JSON.stringify([teams, modes]) !== JSON.stringify([initial, base.enabledCallModes]);
  const all = options.teamOptions ?? options.availableTeams.map((name) => ({ teamId: name, name }));
  const revision = base.revision ?? 0;
  const [returnToDetail, back] = useState(false);
  function exit() {
    if (busy) return;
    if (returnToDetail) {
      setLabels(initialLabels);
      rename(base.hostname);
      setLimit(base.maxConcurrency ?? 2);
      setTeams([...initial]);
      setModes([...base.enabledCallModes]);
      edit(false);
      back(false);
      confirm(undefined);
      setError('');
    } else close();
  }
  function cancel() {
    if (!busy) {
      if (editing && dirty) confirm('discard');
      else exit();
    }
  }
  async function submit(remove: boolean, paused?: boolean) {
    if (busy) return;
    wait(true);
    setError('');
    try {
      if (remove && options.onRemove) await options.onRemove(n.nodeId, revision, reason.trim());
      else if (!remove && options.onSave)
        await options.onSave(n.nodeId, {
          teamIds: paused === undefined ? teams : [...initial],
          enabledCallModes: paused === undefined ? modes : [...base.enabledCallModes],
          ...(paused === undefined && labelsDirty ? { labels: labelPatch } : {}),
          revision,
          ...(paused === undefined && name.trim() !== base.hostname ? { name: name.trim() } : {}),
          ...(paused === undefined && limit !== (base.maxConcurrency ?? 2) ? { maxConcurrency: limit } : {}),
          ...(paused === undefined ? {} : { paused }),
        });
      else if (!remove && options.onUpdateMachine)
        options.onUpdateMachine(n.nodeId, { servedTeams: teams, enabledCallModes: modes });
      else throw Error('操作不可用');
      close();
    } catch (e) {
      confirm(undefined);
      setError(
        e instanceof Error && (('status' in e && e.status === 409) || e.message.includes('409'))
          ? '节点配置或执行状态已变更，请刷新后重试。'
          : e instanceof Error
            ? e.message
            : '提交失败，请重试',
      );
      wait(false);
    }
  }
  const status = machineStatus(n);
  const startEditing = () => {
    edit(true);
    back(true);
  };
  return (
    <Dialog title={n.hostname} close={cancel}>
      <header tabIndex={-1} className="drawer-header machine-header">
        <div className="drawer-header-top">
          <div>
            <div className="drawer-sub-row">
              {editing ? (
                <span className="pill pill-orange">编辑节点配置</span>
              ) : (
                <>
                  <span className={'pill pill-' + status.tone}>● {status.label}</span>
                  <span className="pill pill-neutral">
                    {n.owned === false ? '团队共享 · 只读' : '机器签发：' + n.ownerName}
                  </span>
                </>
              )}
              <span className="pill pill-neutral mono">{systemName(n.osArch)}</span>
              {!editing && (
                <span className={'pill mono ' + (warning ? 'pill-amber' : 'pill-blue')}>节点 {n.version}</span>
              )}
            </div>
            <div className="drawer-title-row">
              {!editing && <MachineIcon node={n} />}
              <h2 className="drawer-title mono">
                {n.hostname} <code title={n.nodeId}>{n.nodeCode}</code>
              </h2>
            </div>
          </div>
          <div className="k-row">
            {editing && !selection.edit && (
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  back(true);
                  if (dirty) confirm('discard');
                  else edit(false);
                }}
              >
                <ArrowLeft size={14} />
                返回详情
              </button>
            )}
            <Close close={cancel} />
          </div>
        </div>
        {!editing && (
          <div className="drawer-tabs">
            {['概览与执行器模型', '当前与最近执行', '版本、mTLS 与安全边界'].map((v, i) => (
              <button
                key={v}
                aria-pressed={tab === i}
                className={'drawer-tab' + (tab === i ? ' active' : '')}
                onClick={() => select(i)}
              >
                {v}
                {i === 2 && warning && <span className="dot-warn" aria-label={warning} />}
                {i === 1 && (
                  <span className={'pill tabular ' + (n.activeRuns ? 'pill-purple' : 'pill-neutral')}>
                    {n.activeRuns ?? 0}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="drawer-body">
        {editing || tab === 0 ? (
          <>
            {!editing && warning && (
              <section className="warn-callout version-callout">
                <strong>
                  <AlertTriangle size={14} />
                  节点版本 {n.version} · {warning}
                </strong>
                <span>
                  {n.status === 'incompatible' && '当前版本无法接收新的执行任务。'}请在本机终端升级至
                  {target ? '推荐版本 ' + target : '兼容版本'}。
                </span>
                <div className="upgrade-actions">
                  <button className="btn btn-xs btn-secondary" onClick={() => select(2)}>
                    查看升级命令
                  </button>
                  <VerifyUpgrade node={n} options={options} />
                </div>
              </section>
            )}
            {!editing && <Catalog node={n} />}
            {editing && options.onSave && (
              <section className="d-card">
                <h3 className="d-card-title">节点能力标签</h3>
                <div className="pool-tags">
                  {lockedLabels.map(([key, value]) => (
                    <code key={key} className="pill pill-neutral">
                      {key}={value} · 只读
                    </code>
                  ))}
                </div>
                {labels.map(([key, value], i) => (
                  <div className="pool-line" key={i}>
                    <input
                      className="input"
                      aria-label={'标签键 ' + (i + 1)}
                      value={key}
                      placeholder="gpu"
                      onChange={(e) => setLabels(labels.map((pair, j) => (i === j ? [e.target.value, value] : pair)))}
                    />
                    <input
                      className="input"
                      aria-label={'标签值 ' + (i + 1)}
                      value={value}
                      placeholder="m4"
                      onChange={(e) => setLabels(labels.map((pair, j) => (i === j ? [key, e.target.value] : pair)))}
                    />
                    <button
                      className="btn btn-secondary btn-xs"
                      onClick={() => setLabels(labels.filter((_, j) => i !== j))}
                    >
                      删除
                    </button>
                  </div>
                ))}
                <button className="btn btn-secondary btn-xs" onClick={() => setLabels([...labels, ['', '']])}>
                  添加标签
                </button>
                {!validLabels && (
                  <p role="alert">
                    请填写唯一的非保留键和标签值。键限小写字母、数字、点、下划线及连字符，禁止填写凭据。
                  </p>
                )}
              </section>
            )}
            {editing && (
              <section className="d-card">
                <h3 className="d-card-title">基础标识与并发</h3>
                <div className="kv-grid node-fields">
                  <label>
                    机器名称
                    <input
                      className="input mono"
                      value={name}
                      maxLength={120}
                      disabled={busy || !options.onSave}
                      onChange={(e) => rename(e.target.value)}
                    />
                  </label>
                  <div>
                    <span>最大并发执行数</span>
                    <small>
                      本机 {limit} · 团队上限 {caps.teamMaxConcurrency} · 组织上限 {caps.orgMaxConcurrency}
                    </small>
                    <Select
                      className="select"
                      aria-label="最大并发执行数"
                      value={String(limit)}
                      disabled={busy || !options.onSave}
                      onValueChange={(v) => setLimit(Number(v))}
                    >
                      {[...new Set([1, 2, 3, 4, 6, 8, n.maxConcurrency ?? 2])]
                        .sort((a, b) => a - b)
                        .map((count) => (
                          <option value={String(count)} key={count}>
                            {count} 个并发任务
                          </option>
                        ))}
                    </Select>
                  </div>
                </div>
                {!name.trim() && <span role="alert">请输入机器名称。</span>}
              </section>
            )}
            {!editing ? (
              <section className="d-card">
                <div className="d-card-head">
                  <h3 className="d-card-title">服务的团队</h3>
                  {editAllowed && (
                    <div className="k-row">
                      <button className="node-link" onClick={startEditing}>
                        修改
                      </button>
                      <span className="join-hint">签发人可改</span>
                    </div>
                  )}
                </div>
                <div className="team-select-grid">
                  {n.orgShared
                    ? '组织共享'
                    : n.servedTeams.length
                      ? n.servedTeams.map((t, i) => (
                          <span className="served-team" key={i}>
                            {t}
                          </span>
                        ))
                      : '—'}
                </div>
              </section>
            ) : (
              <section className="d-card">
                <div className="d-card-head">
                  <h3 className="d-card-title">服务的团队</h3>
                  <span className="join-hint">签发人可修改，可同时服务多个团队</span>
                </div>
                {n.canConfigure === false ? (
                  '当前范围不能修改全部关联团队。'
                ) : (
                  <div className="team-select-grid">
                    {all.map((t) => (
                      <label
                        key={t.teamId}
                        className={'team-check-chip' + (teams.includes(t.teamId) ? ' checked' : '')}
                      >
                        <input
                          type="checkbox"
                          checked={teams.includes(t.teamId)}
                          disabled={busy}
                          onChange={(e) =>
                            setTeams(e.target.checked ? [...teams, t.teamId] : teams.filter((id) => id !== t.teamId))
                          }
                        />
                        {t.name}
                      </label>
                    ))}
                  </div>
                )}
              </section>
            )}
            <section className="d-card">
              <h3 className="d-card-title">模型调用方式</h3>
              <div className="model-mode-group">
                {(['personal_subscription', 'team_api'] as const).map((mode, i) => (
                  <label key={mode} className="model-mode-row">
                    <input
                      type="checkbox"
                      role="switch"
                      checked={modes.includes(mode)}
                      aria-label={i ? '团队 API' : '个人订阅（本机）'}
                      disabled={!editAllowed || busy || n.canConfigure === false}
                      onChange={(e) => {
                        if (!editing) startEditing();
                        setModes(e.target.checked ? [...modes, mode] : modes.filter((v) => v !== mode));
                      }}
                    />
                    <span className="mode-description">
                      <span className="model-mode-title">{i ? '团队 API' : '个人订阅（本机）'}</span>
                      <span className="model-mode-desc">
                        {i
                          ? editing
                            ? '经模型网关调用，API key 由网关持有，执行器只拿短时令'
                            : '经模型网关调用，计入团队预算；API key 由网关持有，执行器只拿短时令'
                          : editing
                            ? '凭据只在本机，Fasrun 不读取；仅用于你本人发起的工作'
                            : '用你在本机登录的订阅；凭据只在本机，Fasrun 不读取；不计入金额预算'}
                      </span>
                    </span>
                    {!editing && i === 1 && budget && <span className="mode-usage">{budget}</span>}
                  </label>
                ))}
              </div>
              {!editing && (
                <div className="info-callout">
                  <Info size={14} />
                  个人订阅只用于你本人发起的工作；别人发起的工作在这台机器上运行时只能使用团队
                  API。不读取或上传本机凭据。
                </div>
              )}
              {editing && (!teams.length || !modes.length) && (
                <span role="alert">请至少选择一个团队和一种调用方式。</span>
              )}
            </section>
            {!editing && <Runs node={n} load={options.onRuns} showAll={() => select(1)} />}
          </>
        ) : tab === 1 ? (
          <Runs node={n} load={options.onRuns} />
        ) : (
          <>
            {!!n.offlineSpoolPendingCount && (
              <div role="alert" className="warn-callout">
                离线待补发 {n.offlineSpoolPendingCount} 条，连接恢复后自动补发。
              </div>
            )}
            <Version node={n} policy={options.policy} address={options.controlPlane} />
          </>
        )}
        {error && (
          <div className="k-error" role="alert">
            {error}
          </div>
        )}
      </div>
      <footer className="drawer-footer">
        <span>
          {!editing && editAllowed && options.onSave && n.canConfigure !== false && (
            <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void submit(false, !n.paused)}>
              {n.paused && <span>{active ? '排空中 · ' : '已暂停接单 · '}</span>}
              {n.paused ? <Play size={14} /> : <Pause size={14} />}
              {n.paused ? '恢复接收新执行' : '暂停接收新执行'}
            </button>
          )}
          {editing && options.onRemove && (
            <button className="btn btn-danger-soft btn-sm" disabled={busy} onClick={() => confirm('remove')}>
              解绑并移除
            </button>
          )}
        </span>
        <div className="k-row">
          <button disabled={busy} className="btn btn-secondary btn-sm" onClick={cancel}>
            {editing ? '取消' : '关闭'}
          </button>
          {editing ? (
            <button
              className="btn btn-primary btn-sm"
              disabled={
                busy ||
                !validLabels ||
                !name.trim() ||
                !dirty ||
                !teams.length ||
                !modes.length ||
                n.canConfigure === false
              }
              onClick={() => void submit(false)}
            >
              <Check size={14} />
              保存配置
            </button>
          ) : (
            editAllowed && (
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={startEditing}>
                <PenLine size={14} />
                编辑配置
              </button>
            )
          )}
        </div>
      </footer>
      {modal && (
        <Dialog
          small
          title={modal === 'remove' ? '解绑并移除' : '放弃修改'}
          close={() => {
            if (!busy) confirm(undefined);
          }}
        >
          <h2 tabIndex={-1} className="drawer-header">
            {modal === 'remove' ? '确认解绑并移除 ' + n.hostname + '？' : '放弃未保存的配置？'}
          </h2>
          <div className="drawer-body">
            {modal === 'remove' ? (
              active ? (
                <p role="alert">
                  当前仍有活跃执行，无法解绑。
                  {n.paused ? '正在排空，请等待执行结束。' : '请先暂停接单，等待当前执行结束。'}
                </p>
              ) : (
                <>
                  <span>
                    证书指纹摘要 <code>{n.certFingerprint ?? '未上报'}</code>
                  </span>
                  <strong>证书吊销不可逆，重新接入需要再次授权。历史执行记录将保留。</strong>
                  <label>
                    吊销原因（必填，1–500 字）
                    <textarea
                      className="textarea"
                      maxLength={500}
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <div className="pool-tags">
                    {invalidReason && <span role="alert">请勿填写本机凭据路径。</span>}
                    {['设备退役', '人员交接', '证书轮换', '设备丢失'].map((value) => (
                      <button key={value} className="btn btn-secondary btn-xs" onClick={() => setReason(value)}>
                        {value}
                      </button>
                    ))}
                  </div>
                </>
              )
            ) : (
              '未保存的节点配置将丢失。'
            )}
          </div>
          <footer className="drawer-footer">
            <button className="btn btn-secondary" disabled={busy} onClick={() => confirm(undefined)}>
              取消
            </button>
            {modal === 'remove' && active && !n.paused && options.onSave && (
              <button
                disabled={busy || n.canConfigure === false}
                className="btn btn-primary"
                onClick={() => void submit(false, true)}
              >
                先暂停排空 (Drain)
              </button>
            )}
            <button
              className="btn btn-danger-soft"
              disabled={busy || (modal === 'remove' && (active || !reason.trim() || invalidReason))}
              onClick={() => (modal === 'remove' ? void submit(true) : exit())}
            >
              {modal === 'remove' ? '确认解绑移除' : '放弃修改'}
            </button>
          </footer>
        </Dialog>
      )}
    </Dialog>
  );
}
