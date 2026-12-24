import { DEFAULT_CLI_PACKAGE, belowRecommended } from '@fasrun/plugin-environment-common';
import { UpgradeGuide, validAddress } from './UpgradeGuide.js';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MachineIcon, systemName, machineStatus, heartbeat } from './MachinePresentation.js';
import {
  ArrowRight,
  PenLine,
  Pause,
  Play,
  Info,
  MessageSquare,
  animateDrawerExit,
  ArrowLeft,
  Check,
  Copy,
  RefreshCw,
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
function Dialog({
  title,
  close,
  small = false,
  children,
}: {
  title: string;
  close: () => void;
  small?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    if (!small) el.querySelector<HTMLElement>('.drawer-header')?.focus({ preventScroll: true });
    return () => {
      if (el.classList.contains('fr-drawer-motion')) animateDrawerExit(el);
      el.close();
    };
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={small ? 'k-modal' : 'k-drawer fr-drawer-motion'}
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
type CopyLabel = '安装命令' | '接入指令' | '终端命令' | '接入令牌';
interface CopyNotice {
  id: number;
  label: CopyLabel;
  success: boolean;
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

export function Join({
  options,
  close,
  showNode,
}: {
  showNode: (node: Node) => void;
  options: Options;
  close: () => void;
}) {
  const teams = options.teamOptions ?? [];
  const [selected, select] = useState(options.currentTeamId);
  const team = teams.find((t) => t.teamId === selected);
  const [manualAddress, setManualAddress] = useState('');
  const base = options.controlPlane || manualAddress.trim().replace(/\/+$/, '');
  // Only include a plain base URL in the shell command.
  const address = validAddress(base);
  const [install, setInstall] = useState(0);
  const guide = address && address + '/join/JOIN.md';
  const npm = options.npm;
  const installCommand =
    install === 0
      ? 'curl -fsSL ' + address + '/install.sh | sh'
      : 'npm install -g ' +
        (npm?.package ?? DEFAULT_CLI_PACKAGE) +
        (npm?.registry ? ' --registry ' + npm.registry : '');
  const scope = team ? '团队' + team.name : teams.length ? '我有权限服务的全部团队' : '';
  const local = address && /^https?:\/\/(?:127\.[\d.]+|localhost|\[::1\])(?:[:/]|$)/i.test(address);
  const prompt =
    '请阅读 ' +
    guide +
    '，将这台机器接入 Fasrun' +
    (scope ? '，服务' + scope : '') +
    '。未安装 CLI 时先按文档安装。先给出计划并等我确认，令牌由我在本机终端输入。';
  const [online, setOnline] = useState<Node>();
  const [remaining, setRemaining] = useState(0);
  const known = useRef(new Set<string>());
  const [grant, setGrant] = useState<{ token: string; expiresAt: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const enabled =
    !!options.onIssueToken &&
    !!options.controlPlane &&
    teams.length > 0 &&
    !!address &&
    (address.startsWith('https://') || local);
  const { pollMachines } = options;
  useEffect(() => {
    if (!grant || online) return;
    const controller = new AbortController();
    let busy = false;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((Date.parse(grant.expiresAt) - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) {
        setGrant(undefined);
        setError('令牌已过期，请重新生成。');
      }
    };
    tick();
    const clock = window.setInterval(tick, 1000);
    const poll = window.setInterval(() => {
      if (busy || !pollMachines || Date.parse(grant.expiresAt) <= Date.now()) return;
      busy = true;
      void pollMachines(controller.signal)
        .then((items) => {
          if (controller.signal.aborted) return;
          const node = items.find(
            (n) =>
              n.owned &&
              !known.current.has(n.nodeId) &&
              (!team || n.teamIds?.includes(team.teamId)) &&
              (n.status === 'online' || n.status === 'busy'),
          );
          setError('');
          if (node) {
            setOnline(node);
            setGrant(undefined);
            options.onRefresh?.();
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setError('暂时无法检测节点，将自动重试。');
        })
        .finally(() => {
          busy = false;
        });
    }, 3000);
    return () => {
      controller.abort();
      window.clearInterval(clock);
      window.clearInterval(poll);
    };
  }, [grant, online, pollMachines, team?.teamId]);
  async function issue() {
    if (!enabled || pending || !options.onIssueToken) return;
    known.current = new Set(options.machines.map((n) => n.nodeId));
    setOnline(undefined);
    setPending(true);
    setGrant(undefined);
    setError('');
    setCopied(undefined);
    try {
      setGrant(await options.onIssueToken(team?.teamId ?? null));
    } catch (e) {
      setError(e instanceof Error ? e.message : '签发失败，请重试。');
    } finally {
      setPending(false);
    }
  }
  const command = address
    ? 'fasrun node join --control-plane ' + address + (enabled ? ' --token-stdin --confirm' : ' --plan-only')
    : '';
  const [copied, setCopied] = useState<CopyNotice>();
  const [notices, setNotices] = useState<CopyNotice[]>([]);
  const sequence = useRef(0);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(undefined), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  async function copy(label: CopyLabel, text: string) {
    const id = ++sequence.current;
    let success = false;
    try {
      await navigator.clipboard.writeText(text);
      success = true;
    } catch {
      // The browser may deny clipboard access, including on non-secure origins.
    }
    if (sequence.current !== id) return;
    const notice = { id, label, success };
    setCopied(success ? notice : undefined);
    setNotices((prev) => [...prev, notice]);
  }
  function block(label: CopyLabel, text: string) {
    return <Command text={text} copied={copied?.label === label} onCopy={() => void copy(label, text)} />;
  }
  return (
    <Dialog title="接入一台新机器" close={close}>
      <header tabIndex={-1} className="drawer-header join-header">
        <div className="drawer-header-top">
          <div>
            <div className="drawer-sub-row">
              <span className="pill pill-blue">新增执行节点</span>
              <span className="pill pill-neutral mono">组织 {options.orgSlug || options.orgName}</span>
            </div>
            <h2 className="drawer-title">接入一台新机器</h2>
          </div>
          <Close close={close} />
        </div>
      </header>
      <div className="drawer-body join-body">
        <section className="d-card">
          <div className="join-method">
            <span className="pill pill-blue">方式 一</span>
            <h3 className="d-card-title">让你的编码 agent 读取 JOIN.md 并照做</h3>
          </div>
          <p>把下面这句话交给本机的编码 agent，它会安装节点并完成接入，过程中需要你确认一次</p>
          {guide && (
            <>
              <a className="btn btn-xs btn-secondary" href={guide} target="_blank" rel="noreferrer">
                查看 JOIN.md ↗
              </a>
              {block('接入指令', prompt)}
            </>
          )}
        </section>
        <section className="d-card">
          <div className="join-method">
            <span className="pill pill-blue">方式 二</span>
            <h3 className="d-card-title">手动终端接入</h3>
          </div>
          <div className="join-environments" role="group" aria-label="安装方式">
            {['一键脚本（macOS / Linux）', 'npm（Node 24+）', '已安装 CLI'].map((label, i) => (
              <button
                key={label}
                className="btn btn-xs btn-secondary"
                aria-pressed={install === i}
                onClick={() => {
                  setInstall(i);
                  setCopied(undefined);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {!options.controlPlane && (
            <label className="join-address">
              后端连接地址
              <input
                type="url"
                className="input"
                placeholder="请输入控制平面地址"
                value={manualAddress}
                onChange={(event) => {
                  sequence.current++;
                  setCopied(undefined);
                  setManualAddress(event.target.value);
                }}
              />
            </label>
          )}
          {command ? (
            <>
              {install !== 2 && (
                <>
                  <h4>步骤 1 · 新电脑安装 CLI</h4>
                  <p>需要 Node.js 24 或更高版本。安装后按提示设置 PATH。</p>
                  {block('安装命令', installCommand)}
                </>
              )}
              <div className="d-card-head">
                <h4 className="join-method">步骤 2 · 生成令牌并接入</h4>
                <button
                  type="button"
                  className="btn btn-xs btn-secondary"
                  disabled={!enabled || pending}
                  onClick={() => void issue()}
                  title={enabled ? '生成新令牌后旧令牌立即失效' : '当前控制平面未开放令牌刷新'}
                >
                  <RefreshCw size={12} />
                  {pending ? '生成中…' : grant ? '刷新令牌' : '生成令牌'}
                </button>
              </div>
              <p>
                {enabled
                  ? '执行命令后按提示粘贴一次性令牌。macOS 和 Linux 默认启用用户级后台服务。'
                  : '当前仅可预览接入计划。'}
                {local && '当前地址仅限后端所在机器使用。'}
              </p>
              <div className="join-connect">{block('终端命令', command)}</div>
              {online && (
                <div className="d-card-head" role="status">
                  <span className="pill pill-green">✓ 节点 {online.hostname} 已上线</span>
                  <button className="btn btn-xs btn-secondary" onClick={() => showNode(online)}>
                    查看节点
                  </button>
                </div>
              )}
              {error && <p role="alert">{error}</p>}
              {grant && enabled && (
                <div className="d-card-head">
                  <span className="join-hint">
                    一次性令牌 · {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} 后到期 ·
                    等待节点上线
                  </span>
                  <button
                    className="btn btn-xs btn-secondary"
                    type="button"
                    onClick={() => void copy('接入令牌', grant.token)}
                  >
                    {copied?.label === '接入令牌' ? (
                      <>
                        <Check size={13} />
                        已复制
                      </>
                    ) : (
                      <>
                        <Copy size={12} />
                        复制令牌
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          ) : (
            <p>请输入有效的 HTTP 或 HTTPS 后端地址以生成接入命令。</p>
          )}
        </section>
        <section className="d-card">
          <div className="d-card-head">
            <h3 className="d-card-title">默认服务团队</h3>
            <Select
              className="select join-team"
              aria-label="默认服务团队"
              value={team?.teamId ?? ''}
              disabled={!teams.length || pending}
              onValueChange={(id) => {
                sequence.current++;
                setCopied(undefined);
                setGrant(undefined);
                setError('');
                setOnline(undefined);
                select(id);
              }}
            >
              <option value="">{teams.length ? '全部团队' : '暂无可用团队'}</option>
              {teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          <span className="join-hint">
            {enabled
              ? team
                ? '接入后默认只服务所选团队，可在详情中修改。'
                : '接入后服务当前有权配置的全部团队，可在详情中修改。'
              : team
                ? '接入计划使用所选团队标签，注册后可在节点详情中修改服务团队。'
                : teams.length
                  ? '全部团队包含你有权配置的团队。接入计划不指定单个团队，注册后请在节点详情中确认服务范围。'
                  : '当前没有可配置的团队。'}
          </span>
        </section>
      </div>
      <footer className="drawer-footer join-footer">
        <span className="join-hint">节点接入后自动上报心跳</span>
        <div className="join-actions">
          <button className="btn btn-sm btn-secondary" onClick={close}>
            关闭
          </button>
          {options.onRefresh && (
            <button
              className="btn btn-sm btn-primary"
              onClick={() => {
                options.onRefresh?.();
                close();
              }}
            >
              刷新节点列表
            </button>
          )}
        </div>
      </footer>
      <div className="join-notices" role="status" aria-live="polite">
        {notices.map((n) => (
          <div
            className="join-notice"
            key={n.id}
            onAnimationEnd={(e) => {
              if (e.animationName === 'joinNoticeOut') setNotices((prev) => prev.filter((item) => item.id !== n.id));
            }}
          >
            {n.success && <Check size={13} strokeWidth={2.4} />}
            {n.success ? '已复制' : '复制失败，请手动复制'}
            {n.label}
          </div>
        ))}
      </div>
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
  const [now, tick] = useState(Date.now);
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
  }, [load, node.nodeId, retry]);
  const active = (r: MachineRun) => ['preparing', 'running', 'queued'].includes(r.status);
  const current = rows?.filter(active) ?? [],
    recent = rows?.filter((r) => !active(r)) ?? [];
  useEffect(() => {
    if (!current.length) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [current.length]);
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
                <strong className="exec-id mono" title={r.workId}>
                  {r.workId.startsWith('wrk_') ? r.workId.slice(-8) : r.workId}
                </strong>
                <span className="exec-desc">
                  {r.attemptNumber ? '执行 #' + r.attemptNumber + ' · ' : ''}
                  {r.title || r.executor}
                </span>
                <span className={'pill ' + (personal ? 'pill-purple' : 'pill-neutral')}>
                  {personal ? '个人订阅' : '团队 API'}
                </span>
              </div>
              <div className="exec-row-right">
                <span className={'pill pill-round pill-' + tone}>
                  {active(r) ? <Play size={11} /> : r.status === 'waiting_input' ? <MessageSquare size={11} /> : null}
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

function InstalledExecutors({ entries }: { entries: Node['executors'] }) {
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
  const needsUpgrade =
    n.status === 'incompatible' || !!n.upgradeHint || belowRecommended(n.version, policy?.recommendedVersion);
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
    ['最近心跳', heartbeat(n.lastSeenAt)],
    ['最大并发任务数', n.maxConcurrency],
    ['凭据隔离策略', 'API key 仅网关持有，执行器只拿短时令'],
    ['本机执行器', <InstalledExecutors entries={n.executors} />],
    ['证书到期', expiryText || '—'],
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
              {needsUpgrade ? '建议升级' : '版本兼容'}
            </span>
          )}
        </div>
        {n.upgradeHint && <div className="warn-callout">{n.upgradeHint}</div>}
        <span className="join-hint">
          {policy && '支持版本 ' + policy.minSupportedVersion + ' 至 ' + (policy.maxSupportedVersion ?? '不限') + '。'}
          请先完成当前任务，再由机器主人安装兼容版本。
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
  const [tab, select] = useState(selection.tab ?? 0),
    [editing, edit] = useState(!!selection.edit),
    [modal, confirm] = useState<'discard' | 'remove'>(),
    [busy, wait] = useState(false),
    [error, setError] = useState('');
  const initial = n.teamIds ?? n.servedTeams;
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
    name.trim() !== n.hostname ||
    limit !== (n.maxConcurrency ?? 2) ||
    JSON.stringify([teams, modes]) !== JSON.stringify([initial, n.enabledCallModes]);
  const all = options.teamOptions ?? options.availableTeams.map((name) => ({ teamId: name, name }));
  const revision = n.revision ?? 0;
  const [returnToDetail, back] = useState(false);
  function exit() {
    if (busy) return;
    if (returnToDetail) {
      rename(n.hostname);
      setLimit(n.maxConcurrency ?? 2);
      setTeams([...initial]);
      setModes([...n.enabledCallModes]);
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
      if (remove && options.onRemove) await options.onRemove(n.nodeId, revision);
      else if (!remove && options.onSave)
        await options.onSave(n.nodeId, {
          teamIds: teams,
          enabledCallModes: modes,
          revision,
          ...(name.trim() !== n.hostname ? { name: name.trim() } : {}),
          ...(limit !== (n.maxConcurrency ?? 2) ? { maxConcurrency: limit } : {}),
          ...(paused === undefined ? {} : { paused }),
        });
      else if (!remove && options.onUpdateMachine)
        options.onUpdateMachine(n.nodeId, { servedTeams: teams, enabledCallModes: modes });
      else throw Error('操作不可用');
      close();
    } catch (e) {
      confirm(undefined);
      setError(e instanceof Error ? e.message : '提交失败，请重试');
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
                    {n.owned === false ? '团队共享 · 只读' : '机器主人 ' + n.ownerName}
                  </span>
                </>
              )}
              <span className="pill pill-neutral mono">{systemName(n.osArch)}</span>
              {!editing && <span className="pill pill-blue mono">节点 {n.version}</span>}
            </div>
            <div className="drawer-title-row">
              {!editing && <MachineIcon node={n} />}
              <h2 className="drawer-title mono">{n.hostname}</h2>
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
            {['概览与模型调用', '当前与最近执行', '版本与安全边界'].map((v, i) => (
              <button
                key={v}
                aria-pressed={tab === i}
                className={'drawer-tab' + (tab === i ? ' active' : '')}
                onClick={() => select(i)}
              >
                {v}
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
                      <span className="join-hint">机器主人可改</span>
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
                  <span className="join-hint">机器主人可修改，可同时服务多个团队</span>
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
                  个人订阅只用于你本人发起的工作；别人发起的工作在这台机器上运行时只能使用团队 API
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
          <Version node={n} policy={options.policy} address={options.controlPlane} />
        )}
        {error && (
          <div className="k-error" role="alert">
            {error}
          </div>
        )}
      </div>
      <footer className="drawer-footer">
        <span>
          {!editing && editAllowed && options.onSave && n.canConfigure !== false && teams.length > 0 && (
            <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void submit(false, !n.paused)}>
              {n.paused ? <Play size={14} /> : <Pause size={14} />}
              {n.paused ? '恢复接收新执行' : '暂停接收新执行'}
            </button>
          )}
          {editing && options.onRemove && (
            <button
              className="btn btn-danger-soft btn-sm"
              disabled={busy || !!n.activeRuns || n.status === 'busy'}
              onClick={() => confirm('remove')}
            >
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
              disabled={busy || !name.trim() || !dirty || !teams.length || !modes.length || n.canConfigure === false}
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
          <h2 className="drawer-header">
            {modal === 'remove' ? '确认解绑并移除 ' + n.hostname + '？' : '放弃未保存的配置？'}
          </h2>
          <div className="drawer-body">
            {modal === 'remove'
              ? '原节点证书将被吊销，重新接入需要再次授权。历史执行记录将保留。'
              : '未保存的节点配置将丢失。'}
          </div>
          <footer className="drawer-footer">
            <button className="btn btn-secondary" disabled={busy} onClick={() => confirm(undefined)}>
              取消
            </button>
            <button
              className="btn btn-danger-soft"
              disabled={busy}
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
