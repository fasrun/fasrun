import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, Copy, X } from '@fasrun/ui';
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
    return () => el.close();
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
function Command({ text }: { text: string }) {
  const [label, set] = useState('复制');
  return (
    <div className="cmd-block">
      <code>{text}</code>
      <button
        className="cmd-copy-btn"
        aria-live="polite"
        onClick={() => {
          void Promise.resolve()
            .then(() => navigator.clipboard.writeText(text))
            .then(
              () => set('已复制'),
              () => set('请手动复制'),
            );
        }}
      >
        <Copy size={13} />
        {label}
      </button>
    </div>
  );
}
export function Join({ options, close }: { options: Options; close: () => void }) {
  return (
    <Dialog title="接入一台新机器" close={close}>
      <header className="drawer-header">
        <div className="drawer-header-top">
          <div>
            <div className="drawer-sub-row">
              <span className="pill pill-blue">新增执行节点</span>
              <span className="pill pill-neutral">{options.orgName}</span>
            </div>
            <h2 className="drawer-title">接入一台新机器</h2>
          </div>
          <Close close={close} />
        </div>
      </header>
      <div className="drawer-body">
        <section className="d-card">
          <h3 className="d-card-title">方式一 · 交给本机助手</h3>在目标机器打开助手，复制以下指令。
          <Command text="请按 Fasrun 的 JOIN.md 帮我接入这台执行节点。先核对控制平面、服务团队、调用方式和本机执行器，只生成接入计划，等我确认。" />
        </section>
        <section className="d-card">
          <h3 className="d-card-title">方式二 · 本地节点快速注册命令</h3>安装 Fasrun CLI
          后，将下方示例地址、机器名和标签替换为真实配置。在目标机器终端检查计划。
          <Command text="fasrun node join --control-plane https://fasrun.example.com --name dev-workstation --labels team=product-eng,os=darwin --call-mode personal_subscription --plan-only" />
          确认计划后按 JOIN.md 完成一次性授权与 mTLS 注册。注册后刷新列表核实心跳。
        </section>
        <div className="info-callout">请勿把一次性接入令牌粘贴到助手对话。节点不得直接连接数据库。</div>
      </div>
      <footer className="drawer-footer">
        <button className="btn btn-secondary" onClick={close}>
          关闭
        </button>
        {options.onRefresh && (
          <button
            className="btn btn-primary"
            onClick={() => {
              options.onRefresh?.();
              close();
            }}
          >
            刷新节点列表
          </button>
        )}
      </footer>
    </Dialog>
  );
}
function Runs({ load, id }: { load: Options['onRuns']; id: string }) {
  const [runs, set] = useState<MachineRun[]>(),
    [failed, error] = useState(false),
    [retry, again] = useState(0);
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    void load(id, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) set(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) error(true);
      });
    return () => controller.abort();
  }, [load, id, retry]);
  return (
    <section className="d-card">
      <h3 className="d-card-title">最近执行记录（最多 30 条）</h3>
      {!load ? (
        '尚未接入执行记录'
      ) : failed ? (
        <button
          className="btn btn-secondary"
          onClick={() => {
            error(false);
            again(retry + 1);
          }}
        >
          加载失败，重新加载
        </button>
      ) : !runs ? (
        '正在加载…'
      ) : !runs.length ? (
        '暂无可见执行记录'
      ) : (
        <div className="exec-list">
          {runs.map((r) => (
            <div key={r.id} className="exec-row">
              <div className="exec-row-left">
                <strong className="exec-id mono">{r.workId}</strong>
                <div className="exec-desc">
                  {r.executor} · {r.callMode === 'team_api' ? '团队 API' : '个人订阅'}
                </div>
              </div>
              <div className="exec-row-right">
                {(
                  {
                    queued: '排队中',
                    preparing: '准备中',
                    running: '执行中',
                    waiting_input: '等待输入',
                    completed: '已完成',
                    failed: '失败',
                    cancelled: '已取消',
                    taken_over: '已接管',
                  } as Record<string, string>
                )[r.status] ?? r.status}
                <div className="exec-time">{new Date(r.createdAt).toLocaleString('zh-CN')}</div>
              </div>
            </div>
          ))}
        </div>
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
  const [tab, select] = useState(selection.tab ?? 0),
    [editing, edit] = useState(!!selection.edit),
    [modal, confirm] = useState<'discard' | 'remove'>(),
    [busy, wait] = useState(false),
    [error, setError] = useState('');
  const initial = n.teamIds ?? n.servedTeams;
  const [teams, setTeams] = useState([...initial]),
    [modes, setModes] = useState([...n.enabledCallModes]);
  const dirty = JSON.stringify([teams, modes]) !== JSON.stringify([initial, n.enabledCallModes]);
  const all = options.teamOptions ?? options.availableTeams.map((name) => ({ teamId: name, name }));
  const revision = n.revision ?? 0;
  const [returnToDetail, back] = useState(false);
  function exit() {
    if (busy) return;
    if (returnToDetail) {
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
  async function submit(remove: boolean) {
    if (busy) return;
    wait(true);
    setError('');
    try {
      if (remove && options.onRemove) await options.onRemove(n.nodeId, revision);
      else if (!remove && options.onSave)
        await options.onSave(n.nodeId, { teamIds: teams, enabledCallModes: modes, revision });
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
  const policy = options.policy,
    detail = [
      ['机器主人', n.ownerName],
      ['系统架构', n.osArch],
      ['服务团队', n.orgShared ? '组织共享' : n.servedTeams.join('、')],
      ['最近心跳', n.lastSeenAt && new Date(n.lastSeenAt).toLocaleString('zh-CN')],
      ['执行中 / 最大并发', n.maxConcurrency ? n.activeRuns + ' / ' + n.maxConcurrency : undefined],
      ['本机执行器', n.executors?.join('、')],
      ['证书到期', n.mtlsCertExpiresAt],
    ];
  return (
    <Dialog title={n.hostname} close={cancel}>
      <header className="drawer-header">
        <div className="drawer-header-top">
          <div>
            <div className="drawer-sub-row">
              <span className="pill pill-blue">
                {editing ? '配置执行节点' : n.owned === false ? '团队共享 · 只读' : '我的机器'}
              </span>
              <span className="pill pill-neutral mono">节点 {n.version}</span>
            </div>
            <h2 className="drawer-title mono">{n.hostname}</h2>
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
            {['节点概览', '执行记录', '版本与升级'].map((v, i) => (
              <button
                key={v}
                aria-pressed={tab === i}
                className={'drawer-tab' + (tab === i ? ' active' : '')}
                onClick={() => select(i)}
              >
                {v}
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="drawer-body">
        {editing || tab === 0 ? (
          <>
            <section className="d-card">
              <h3 className="d-card-title">节点信息</h3>
              <div className="kv-grid">
                {detail.map(([key, value]) => (
                  <div className="kv-item" key={key}>
                    <div className="kv-label">{key}</div>
                    <div className="kv-val">{value || '—'}</div>
                  </div>
                ))}
              </div>
            </section>
            {editing && (
              <section className="d-card">
                <h3 className="d-card-title">服务的团队</h3>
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
                    <span className="model-mode-left">
                      <span className="model-mode-title">{i ? '团队 API' : '本机个人订阅'}</span>
                      <span className="model-mode-desc">{i ? '计入团队预算' : '个人订阅配额（不计金额）'}</span>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={modes.includes(mode)}
                      disabled={!editing || busy || n.canConfigure === false}
                      onChange={(e) => setModes(e.target.checked ? [...modes, mode] : modes.filter((v) => v !== mode))}
                    />
                  </label>
                ))}
              </div>
              {editing && (!teams.length || !modes.length) && (
                <span role="alert">请至少选择一个团队和一种调用方式。</span>
              )}
            </section>
          </>
        ) : tab === 1 ? (
          <Runs id={n.nodeId} load={options.onRuns} />
        ) : (
          <section className="d-card">
            <h3 className="d-card-title">节点版本 {n.version}</h3>
            {policy && (
              <div>
                支持版本 · {policy.minSupportedVersion} 至 {policy.maxSupportedVersion ?? '不限'}
              </div>
            )}
            {n.upgradeHint && <div className="warn-callout">{n.upgradeHint}</div>}
            <div className="info-callout">
              请机器主人在本机完成正在执行的任务，安装兼容版本并重新连接，随后刷新列表核实版本。
            </div>
          </section>
        )}
        {error && (
          <div className="k-error" role="alert">
            {error}
          </div>
        )}
      </div>
      <footer className="drawer-footer">
        <span>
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
              disabled={busy || !dirty || !teams.length || !modes.length || n.canConfigure === false}
              onClick={() => void submit(false)}
            >
              <Check size={14} />
              保存配置
            </button>
          ) : (
            editAllowed && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  edit(true);
                  back(true);
                }}
              >
                配置节点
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
              : '未保存的团队和调用方式将丢失。'}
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
