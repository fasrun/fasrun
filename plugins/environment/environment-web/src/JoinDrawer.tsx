import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_CLI_PACKAGE, isPrivateIPv4 } from '@fasrun/plugin-environment-common';
import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  Info,
  KeyRound,
  RefreshCw,
  Select,
  Sparkles,
  Terminal,
  Users,
  X,
} from '@fasrun/ui';
import { validAddress } from './UpgradeGuide.js';
import type { MemberMachinesPageProps as Options, MemberMachineItem as Node } from './MemberMachinesPage.js';

function Guide({ url, viaPortal, close }: { url: string; viaPortal: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('正在加载 JOIN.md…');
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const source = viaPortal ? '/api/environment/v1/cli/JOIN.md' : url;
    void fetch(source, {
      credentials: viaPortal ? 'same-origin' : 'omit',
      signal: controller.signal,
      referrerPolicy: 'no-referrer',
    })
      .then((response) => {
        if (!response.ok || !response.headers.get('content-type')?.includes('text/markdown')) throw new Error();
        return response.text();
      })
      .then((content) => {
        if (!controller.signal.aborted) setText(content);
      })
      .catch(() => {
        if (!controller.signal.aborted) setText('无法读取接入文档，请点击上方链接查看原文。');
      });
    return () => controller.abort();
  }, [url, viaPortal]);
  return (
    <dialog
      ref={dialog}
      className="join-doc"
      aria-label="JOIN.md 预览"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <header className="modal-header">
        <strong>JOIN.md 预览</strong>
        <a href={url} className="badge badge-neutral" target="_blank" rel="noreferrer">
          {url}
        </a>
        <button className="icon-btn" aria-label="关闭预览" onClick={close}>
          <X size={16} />
        </button>
      </header>
      <div className="modal-body" tabIndex={0}>
        {text}
      </div>
    </dialog>
  );
}
const installs = ['一键脚本 (macOS / Linux)', 'npm (Node 24+)', '已安装 CLI'];
const helpers = [
  '需要 Node.js 24 或更高版本，安装后按终端提示配置 PATH。',
  '需本机已安装 Node.js 24+，全局安装后即可使用 fasrun 命令。',
  '本机已有可用 CLI，直接进入令牌生成与接入步骤。',
];
export function JoinContent({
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
  const lan = validAddress(options.lanAddress);
  const lanHost = lan?.startsWith('https://') && isPrivateIPv4(new URL(lan).hostname) ? new URL(lan).host : undefined;
  const [install, setInstall] = useState(lanHost ? 1 : 0);
  const guide = address && address + '/join/JOIN.md';
  const npm = options.npm;
  const installCommand =
    install === 0
      ? 'curl -fsSL ' + address + '/install.sh | sh'
      : 'npm install -g ' +
        (npm?.package ?? DEFAULT_CLI_PACKAGE) +
        (npm?.registry ? ' --registry ' + npm.registry : '');
  const scope = team?.name ?? (teams.length ? '我有权限服务的全部团队' : '');
  const local = address && /^https?:\/\/(?:127\.[\d.]+|localhost|\[::1\])(?:[:/]|$)/i.test(address);
  const [online, setOnline] = useState<Node>();
  const [remaining, setRemaining] = useState(0);
  const known = useRef(new Set<string>());
  const [grant, setGrant] = useState<{ token: string; expiresAt: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const enabled = !!options.onIssueToken && teams.length > 0 && !!address;
  const { pollMachines } = options;
  const [manual, setManual] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [preview, setPreview] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState('');
  const [notice, setNotice] = useState<{ text: string; failed: boolean }>();
  const sequence = useRef(0);
  const refreshRequest = useRef<AbortController | null>(null);
  useEffect(() => () => refreshRequest.current?.abort(), []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 2200);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(''), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  function notify(text: string, failed = false) {
    setNotice({ text, failed });
  }
  function resetCopy() {
    sequence.current++;
    setCopied('');
  }
  async function copy(label: string, text: string) {
    const id = ++sequence.current;
    try {
      await navigator.clipboard.writeText(text);
      if (sequence.current !== id) return;
      setCopied(label);
      notify(label === 'Agent 提示词' ? '已复制 Agent 提示词' : '已复制' + label);
    } catch {
      if (sequence.current !== id) return;
      setCopied('');
      notify('复制失败，请手动复制' + label, true);
    }
  }
  async function refresh() {
    if (refreshRequest.current) return;
    const controller = new AbortController();
    refreshRequest.current = controller;
    setRefreshing(true);
    try {
      const items = await pollMachines?.(controller.signal);
      if (controller.signal.aborted) return;
      options.onRefresh?.();
      notify(
        items
          ? '节点列表已刷新（共 ' +
              items.filter((n) => n.status === 'online' || n.status === 'busy').length +
              ' 台在线）'
          : '已请求刷新节点列表',
      );
    } catch {
      if (!controller.signal.aborted) notify('刷新失败，请重试', true);
    } finally {
      refreshRequest.current = null;
      if (!controller.signal.aborted) setRefreshing(false);
    }
  }
  useEffect(() => {
    if (!grant || online || !enabled) return;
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
      if (busy || refreshRequest.current || !pollMachines || Date.parse(grant.expiresAt) <= Date.now()) return;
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
  }, [grant, online, pollMachines, team?.teamId, enabled]);
  async function issue() {
    if (!enabled || pending || !options.onIssueToken) return;
    known.current = new Set(options.machines.map((n) => n.nodeId));
    setOnline(undefined);
    setPending(true);
    setGrant(undefined);
    setError('');
    resetCopy();
    setRevealed(false);
    try {
      setGrant(await options.onIssueToken(team?.teamId ?? null));
      notify('已生成新的一次性接入令牌');
    } catch (e) {
      setError(e instanceof Error ? e.message : '签发失败，请重试。');
    } finally {
      setPending(false);
    }
  }
  const command = address
    ? 'fasrun node join --control-plane ' +
      (lanHost ?? address) +
      (enabled ? ' --token-stdin --confirm' : ' --plan-only')
    : '';
  const promptStart = '请阅读 ';
  const promptMid = '，将这台机器接入 Fasrun' + (scope ? '，服务团队 ' : '');
  const promptEnd = '。未安装 CLI 时先按文档安装。先给出计划并等我确认，令牌由我在本机终端输入。';
  function block(label: string, text: string, content?: ReactNode) {
    const done = copied === label;
    return (
      <div className="code-box">
        <div className="code-box-header">
          <span className="code-box-label">
            <Terminal size={15} />
            {content ? 'Agent 提示词（已自动同步所选服务团队）' : 'bash'}
          </span>
          <div className="code-box-actions">
            {content && (
              <button className="code-action-btn" onClick={() => setPreview(true)}>
                查看 JOIN.md <ArrowRight size={13} style={{ transform: 'rotate(-45deg)' }} />
              </button>
            )}
            <button
              className={'code-action-btn cmd-copy-btn' + (done ? ' is-copied' : '')}
              aria-label={'复制' + label}
              onClick={() => void copy(label, text)}
            >
              {done ? <Check size={14} /> : <Copy size={14} />}
              {done ? '已复制' : '复制'}
            </button>
          </div>
        </div>
        <div className={'code-box-body ' + (content ? 'is-prompt' : 'is-mono')} tabIndex={content ? undefined : 0}>
          {!content && (
            <span className="cmd-prompt-sign" aria-hidden="true">
              $
            </span>
          )}
          <code>{content ?? text}</code>
        </div>
      </div>
    );
  }
  const tokenPanel = enabled ? (
    <div className={'token-panel' + (grant ? ' has-token' : '')}>
      <div className="token-top">
        <div className="token-meta">
          <KeyRound size={14} />
          <strong>一次性接入令牌{!manual && '（Agent 提示输入时粘贴）'}</strong>
          {grant ? (
            <span className="token-timer">
              {String(Math.floor(remaining / 60)).padStart(2, '0')}:{String(remaining % 60).padStart(2, '0')} 后失效
            </span>
          ) : (
            <span className="token-help">单次有效 · 终端内手动粘贴</span>
          )}
        </div>
        <button
          type="button"
          className={'btn btn-sm ' + (grant ? 'btn-secondary' : 'btn-primary')}
          disabled={pending}
          onClick={() => void issue()}
        >
          <RefreshCw size={14} className={pending ? 'spin' : ''} />
          {pending ? '生成中…' : grant ? '重新生成' : '生成一次性令牌'}
        </button>
      </div>
      {grant && (
        <div className="token-value-row">
          <span className="token-code">{revealed ? grant.token : '••••••••••••••••'}</span>
          <button
            type="button"
            className="icon-btn"
            aria-label={revealed ? '隐藏令牌' : '显示明文'}
            aria-pressed={revealed}
            onClick={() => setRevealed(!revealed)}
          >
            <Eye size={14} />
            {revealed && <span className="eye-slash" />}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => void copy('一次性令牌', grant.token)}
          >
            {copied === '一次性令牌' ? (
              <>
                <Check size={14} />
                已复制
              </>
            ) : (
              <>
                <Copy size={14} />
                复制令牌
              </>
            )}
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  ) : (
    <p className="callout-info">当前仅可预览接入计划。</p>
  );
  return (
    <>
      <header tabIndex={-1} className="drawer-header join-header">
        <div>
          <div className="drawer-badges">
            <span className="badge badge-brand">新增执行节点</span>
            <span className="badge badge-neutral">组织 {options.orgSlug || options.orgName}</span>
          </div>
          <h2 className="drawer-title">接入一台新机器</h2>
          <p className="drawer-subtitle">配置默认服务团队后，选择 AI Agent 自动接入或手动终端接入。</p>
        </div>
        <button className="icon-btn fr-drawer-close" aria-label="关闭" onClick={close}>
          <X size={16} />
        </button>
      </header>
      <div className="drawer-body join-body">
        <section className="d-card">
          <h3 className="d-card-title">上线后自动探测与安全承诺</h3>
          系统会探测操作系统、架构、执行器版本及可用模型。只上报订阅登录状态，不读取或上传本机凭据。个人订阅仅用于签发人本人发起的工作，其他成员只能使用团队
          API。
        </section>
        {online && (
          <div className="callout-success" role="status">
            <Check size={16} />
            <span>节点 {online.hostname} 已上线，已开始上报心跳</span>
            <button className="btn btn-sm btn-secondary" onClick={() => showNode(online)}>
              查看节点
            </button>
          </div>
        )}
        <section className="config-bar" aria-label="默认服务团队">
          <div className="config-bar-info">
            <div className="config-bar-label">
              <Users size={14} />
              默认服务团队
            </div>
            <div className="config-bar-desc">
              {team
                ? '接入后默认只服务所选团队，可在节点详情中随时修改'
                : teams.length
                  ? '接入后服务当前有权配置的全部团队，可在节点详情中随时修改'
                  : '当前没有可配置的团队。'}
            </div>
          </div>
          <div className="select-wrap">
            <Select
              className="select-control join-team"
              aria-label="默认服务团队"
              value={team?.teamId ?? ''}
              disabled={!teams.length || pending}
              onValueChange={(id) => {
                resetCopy();
                setGrant(undefined);
                setRevealed(false);
                setError('');
                setOnline(undefined);
                select(id);
                notify('已切换默认服务团队至' + (teams.find((t) => t.teamId === id)?.name ?? '全部团队'));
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
        </section>
        {!teams.length && (
          <p className="callout-info">
            当前组织尚未创建团队，请由组织管理员<a href="/admin/members?tab=teams&action=create">新建团队</a>
            后再接入节点。
          </p>
        )}
        {address?.startsWith('http://') && !local && (
          <p className="callout-info">HTTP 连接未加密，请仅在可信的本地环境使用，生产环境请使用 HTTPS。</p>
        )}
        {!options.controlPlane && (
          <label className="join-address">
            后端连接地址
            <input
              className="input"
              type="url"
              disabled={pending}
              placeholder="请输入控制平面地址"
              value={manualAddress}
              onChange={(e) => {
                resetCopy();
                setGrant(undefined);
                setRevealed(false);
                setManualAddress(e.target.value);
              }}
            />
          </label>
        )}
        <section>
          <div className="section-eyebrow">选择接入方式</div>
          <div className="method-tabs" role="group" aria-label="选择接入方式">
            <button
              className={'method-tab' + (!manual ? ' is-active' : '')}
              aria-pressed={!manual}
              onClick={() => {
                setManual(false);
                setRevealed(false);
              }}
            >
              <span className="method-tab-top">
                <span className="method-tab-title">
                  <Sparkles size={15} />
                  编码 Agent 接入
                </span>
                <span className="badge-recommend">推荐</span>
              </span>
              <span className="method-tab-desc">发送一句话提示词，自动安装 CLI 并引导确认接入</span>
            </button>
            <button
              className={'method-tab' + (manual ? ' is-active' : '')}
              aria-pressed={manual}
              onClick={() => {
                setManual(true);
                setRevealed(false);
              }}
            >
              <span className="method-tab-top">
                <span className="method-tab-title">
                  <Terminal size={15} />
                  手动终端接入
                </span>
              </span>
              <span className="method-tab-desc">自行复制脚本或 npm 命令在终端分步执行</span>
            </button>
          </div>
        </section>
        {!guide ? (
          <p role="status">请输入有效的 HTTP 或 HTTPS 后端地址以生成接入命令。</p>
        ) : !manual ? (
          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h3>让你的编码 Agent 读取 JOIN.md 并自动完成接入</h3>
                <p>
                  将下方提示词发给本机编码 Agent（如 Claude Code / Cursor /
                  Codex），它会自动检查环境并给出接入计划，执行前会等待你确认。
                </p>
              </div>
            </div>
            {block(
              'Agent 提示词',
              promptStart + guide + promptMid + scope + promptEnd,
              <>
                {promptStart}
                <span className="prompt-highlight">{guide}</span>
                {promptMid}
                {scope && <span className="prompt-highlight">{scope}</span>}
                {promptEnd}
              </>,
            )}
            {tokenPanel}
            <div className="callout-info">
              <Info size={14} />
              <span>
                令牌不会写入提示词。请在 Agent 调起本机终端并请求凭据时，手动粘贴一次性令牌。
                {local &&
                  (lanHost
                    ? '其他机器请选择手动终端接入，CLI 会自动验证局域网连接。'
                    : '当前控制面地址仅限后端所在机器使用。')}
              </span>
            </div>
          </section>
        ) : (
          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h3>在目标机器终端手动安装并接入</h3>
                <p>按步骤在目标机器执行命令，macOS 与 Linux 接入后默认启用用户级后台服务。</p>
              </div>
            </div>
            <div>
              <div className="segment-group join-environments" role="group" aria-label="安装方式">
                {installs.map((label, i) => (
                  <button
                    key={label}
                    className={'segment-btn' + (install === i ? ' is-active' : '')}
                    aria-pressed={install === i}
                    onClick={() => {
                      setInstall(i);
                      resetCopy();
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="stepper">
              <div className="step-item">
                <div className={'step-num' + (install === 2 ? ' is-done' : '')}>
                  {install === 2 ? <Check size={14} /> : 1}
                </div>
                <div className="step-content">
                  <div className="step-header">
                    <span className="step-title">{install === 2 ? '已跳过 CLI 安装' : '安装 Fasrun CLI'}</span>
                    {install === 2 && <span className="badge badge-success">本机已就绪</span>}
                  </div>
                  <p className="step-desc">{helpers[install]}</p>
                  {install !== 2 && block('安装命令', installCommand)}
                </div>
              </div>
              <div className="step-item">
                <div className="step-num">{install === 2 ? 1 : 2}</div>
                <div className="step-content">
                  <div className="step-header">
                    <span className="step-title">{enabled ? '生成一次性令牌并执行接入' : '预览接入计划'}</span>
                  </div>
                  {enabled && (
                    <p className="step-desc">
                      先生成一次性令牌，再运行下方接入命令，按终端提示粘贴令牌完成绑定（默认归属{' '}
                      <strong>{scope}</strong>）。
                    </p>
                  )}
                  {tokenPanel}
                  <div className="join-connect">{block('接入命令', command)}</div>
                </div>
              </div>
            </div>
            {lanHost ? (
              <div className="callout-info">
                <Info size={14} />
                <span>
                  局域网接入由 CLI 自动验证证书并建立加密连接。
                  {install === 0 && local && '安装脚本仅限本机，其他机器请使用 npm 安装。'}
                </span>
              </div>
            ) : (
              local && (
                <div className="callout-info">
                  <Info size={14} />
                  <span>
                    当前控制面地址 <code>{address}</code> 仅限后端所在机器使用。
                  </span>
                </div>
              )
            )}
          </section>
        )}
      </div>
      <footer className="drawer-footer join-footer">
        <div className="heartbeat-status">
          <span className="pulse-dot" />
          <span>{grant && options.pollMachines ? '正在等待新节点上报心跳' : '节点接入后自动上报心跳'}</span>
        </div>
        <div className="k-row">
          <button className="btn btn-secondary btn-sm" onClick={close}>
            关闭
          </button>
          {options.onRefresh && (
            <button className="btn btn-primary btn-sm" disabled={refreshing} onClick={() => void refresh()}>
              <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
              {refreshing ? '刷新中…' : '刷新节点列表'}
            </button>
          )}
        </div>
      </footer>
      <div role="status" className={'join-notices toast' + (notice ? ' is-show' : '')}>
        {notice && !notice.failed && <Check size={15} />}
        {notice?.text}
      </div>
      {preview && guide && <Guide viaPortal={!!options.controlPlane} url={guide} close={() => setPreview(false)} />}
    </>
  );
}
