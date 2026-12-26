import { useState, useEffect } from 'react';
import { List, Search, Select, SlideOverDrawer } from '@fasrun/ui';
import type { WorkCreateOptions, WorkExecutor, WorkLaunch } from '@fasrun/plugin-orchestration-common';
import type { CreateWorkPageProps } from './CreateWorkPage.js';

type NodeItem = WorkCreateOptions['nodes'][number];
type Details = NonNullable<CreateWorkPageProps['loadMachineDetails']>;
const names: Record<WorkExecutor, string> = { 'claude-code': 'Claude Code', codex: 'Codex', agy: 'AGY' };
export function missingExecutorWarning(selected: NodeItem | undefined, required: readonly WorkExecutor[]) {
  const missing = selected?.executors
    ? required.filter((key) => !selected.executors?.some((e) => e.executorKey === key))
    : [];
  return missing.length
    ? '所选节点缺少所需执行器（' + missing.map((k) => names[k]).join('、') + '），请切换回自动调度或更换节点。'
    : '';
}
const executorOrder = Object.keys(names) as WorkExecutor[];
const selectable = (n: NodeItem) => n.online && (n.teamApi || n.personal);
const available = (n: NodeItem) => selectable(n) && n.active < n.capacity;
const rank = (n: NodeItem) => (available(n) ? 0 : n.online ? 1 : 2);
const owner = (n: NodeItem) => (n.owned ? '我的机器' : '团队共享节点');
const free = (n: NodeItem) => n.capacity - n.active;

type Scope = NonNullable<WorkLaunch['poolScope']>;
const scopes = { all: '全部可用池', personal: '优先我的机器', team: '仅团队共享节点' } as const;
export function PoolScope({
  scope,
  change,
  personal,
}: {
  scope: Scope;
  change: (next: Scope) => void;
  personal: boolean;
}) {
  return (
    <div className="wc-scope" role="group" aria-label="自动池范围偏好">
      <strong>自动池范围偏好：</strong>
      <div>
        {(Object.keys(scopes) as Scope[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={scope === k}
            disabled={k === 'team' && personal}
            title={k === 'team' && personal ? '个人订阅仅能使用自己的机器，请先切换到团队 API。' : undefined}
            onClick={() => change(k)}
          >
            {scopes[k]}
          </button>
        ))}
      </div>
    </div>
  );
}
function platform(value?: string) {
  if (!value) return '';
  const [os, arch] = value.split('/');
  if (!os || !arch) return value;
  const label = ({ darwin: 'macOS', linux: 'Linux', win32: 'Windows' } as Record<string, string>)[os] ?? os;
  return label + ' ' + (arch === 'x64' ? 'x86_64' : arch);
}
export function ComposerNodes({
  nodes,
  selected,
  choose,
  required,
  load,
  scope,
  change,
  personal,
}: {
  nodes: readonly NodeItem[];
  selected: NodeItem | undefined;
  choose: (node?: NodeItem) => void;
  required: WorkExecutor[];
  load: Details | undefined;
  scope: Scope;
  change: (next: Scope) => void;
  personal: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const specific = picking || !!selected;
  const [lastId, setLastId] = useState<string>();
  const candidates = nodes.filter(
    (n) =>
      available(n) &&
      (personal ? n.personal : n.teamApi) &&
      required.every(
        (key) =>
          !n.executors ||
          n.executors.some((e) => e.executorKey === key && (!personal || e.personalSubscriptionLoggedIn)),
      ),
  );
  const preview =
    selected ?? candidates.find((n) => n.id === lastId) ?? candidates.find((n) => n.owned) ?? candidates[0];
  const online = nodes.filter((n) => n.online);
  const status = online.length + '/' + nodes.length + ' 在线';
  const slots = nodes.filter(available).reduce((s, n) => s + free(n), 0);
  const summary = status + ' · ' + slots + ' 空闲槽位';
  return (
    <div className="wc-placement">
      <div className="wc-stats">
        <strong>执行机器与调度模式</strong>
        <span>{summary}</span>
      </div>
      <div className="wc-placement-options">
        <button
          type="button"
          className="wc-placement-mode"
          aria-pressed={!specific}
          data-testid="create-work-node-auto"
          onClick={() => {
            if (selected) setLastId(selected.id);
            choose();
            setPicking(false);
          }}
        >
          <span>
            自动调度（推荐）<small data-tone={online.length ? 'ready' : 'missing'}>{status}</small>
          </span>
          按团队策略与实时负载自动路由至健康节点。
        </button>
        <button
          type="button"
          className="wc-placement-mode"
          aria-pressed={specific}
          onClick={() => {
            setPicking(true);
            if (!selected && preview) choose(preview);
          }}
        >
          <span>
            指定执行节点<small>{nodes.length} 台</small>
          </span>
          {preview ? (
            <>
              <strong>{preview.name}</strong> · {owner(preview)}
            </>
          ) : (
            '未选'
          )}
        </button>
      </div>
      {specific ? (
        <NodePicker
          nodes={nodes}
          selected={selected}
          choose={choose}
          required={required}
          load={load}
          summary={summary}
          poolStatus={online.length + ' 在线 · ' + slots + ' 空闲槽位'}
        />
      ) : (
        <PoolScope scope={scope} change={change} personal={personal} />
      )}
    </div>
  );
}

function NodePicker({
  nodes,
  selected,
  choose,
  load,
  required,
  summary,
  poolStatus,
}: Omit<Parameters<typeof ComposerNodes>[0], 'scope' | 'personal' | 'change'> & {
  summary: string;
  poolStatus: string;
}) {
  const [drawer, setDrawer] = useState(false);
  const [meta, setMeta] = useState<Map<string, Awaited<ReturnType<Details>>[number]>>();
  useEffect(() => {
    if (!load || !nodes.length) return;
    const controller = new AbortController();
    void load(controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        const ids = new Set(nodes.map((n) => n.id));
        setMeta(new Map(items.filter((m) => ids.has(m.nodeId)).map((m) => [m.nodeId, m])));
      })
      .catch(() => {
        /* Machine details are optional. Only work-create-options controls eligibility. */
      });
    return () => controller.abort();
  }, [load, nodes]);
  const warning = missingExecutorWarning(selected, required);
  return (
    <>
      <NodePanel
        nodes={nodes}
        selected={selected}
        choose={choose}
        required={required}
        meta={meta}
        poolStatus={poolStatus}
        open={() => setDrawer(true)}
      />
      {drawer && (
        <div className="wc-pool-drawer" onKeyDown={(e) => e.stopPropagation()}>
          <SlideOverDrawer
            title={'执行节点全览（' + nodes.length + ' 台）'}
            subtitle={summary + ' · 点击在线节点即回填第 2 步'}
            layout="panel"
            onClose={() => setDrawer(false)}
          >
            <NodePanel
              nodes={nodes}
              selected={selected}
              choose={choose}
              required={required}
              meta={meta}
              poolStatus={poolStatus}
              drawer
            />
            <div className="wc-stats">
              <span aria-live="polite">
                当前已选：<strong>{selected?.name ?? '自动调度'}</strong>
              </span>
              <button type="button" onClick={() => setDrawer(false)}>
                完成选择
              </button>
            </div>
          </SlideOverDrawer>
        </div>
      )}
      {warning && (
        <div className="wc-node-warning" role="alert" tabIndex={-1}>
          {warning}
        </div>
      )}
    </>
  );
}

// Keep the inline list mounted so its filters, focus target and scroll position survive the drawer.
function NodePanel({
  nodes,
  selected,
  choose,
  required,
  meta,
  poolStatus,
  drawer = false,
  open,
}: Pick<Parameters<typeof ComposerNodes>[0], 'nodes' | 'selected' | 'choose' | 'required'> & {
  meta: Map<string, Awaited<ReturnType<Details>>[number]> | undefined;
  poolStatus: string;
  drawer?: boolean;
  open?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('全部');
  const [idle, setIdle] = useState(false);
  const [cards, setCards] = useState(false);
  const [arch, setArch] = useState('');
  const [executor, setExecutor] = useState('');
  const [sort, setSort] = useState('smart');
  const architectures = [
    ...new Set(nodes.map((n) => platform(meta?.get(n.id)?.osArch)).filter((s): s is string => !!s)),
  ];
  const shown = nodes
    .filter((n) => {
      if (idle && !available(n)) return false;
      if (scope !== '全部' && !owner(n).startsWith(scope)) return false;
      const info = meta?.get(n.id);
      if (drawer && arch && platform(info?.osArch) !== arch) return false;
      if (drawer && executor && !n.executors?.some((e) => e.executorKey === executor)) return false;
      return [
        n.name,
        owner(n),
        info?.osArch,
        platform(info?.osArch),
        info?.version,
        ...(n.executors ?? []).map((e) => e.executorKey + ' ' + names[e.executorKey]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim());
    })
    .sort((a, b) =>
      drawer && sort === 'name' ? a.name.localeCompare(b.name) : rank(a) - rank(b) || free(b) - free(a),
    );
  return (
    <div className="wc-pool">
      <div className="wc-pool-tools">
        <div>
          <label className="wc-pool-search">
            <Search size={14} aria-hidden />
            <input
              aria-label="搜索执行节点"
              placeholder="按主机名、架构或执行器搜索..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.preventDefault();
              }}
            />
          </label>
          {drawer ? (
            <Select aria-label="节点排序" value={sort} onValueChange={setSort}>
              <option value="smart">智能排序（空闲优先）</option>
              <option value="name">按主机名 A-Z</option>
            </Select>
          ) : (
            <div className="wc-pool-actions">
              <div className="wc-pool-tabs">
                <button type="button" aria-pressed={!cards} aria-label="列表视图" onClick={() => setCards(false)}>
                  <List size={14} />
                </button>
                <button type="button" aria-pressed={cards} aria-label="卡片视图" onClick={() => setCards(true)}>
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
                    {[1, 9].flatMap((x) =>
                      [1, 9].map((y) => <rect key={x + '-' + y} x={x} y={y} width={6} height={6} rx="1" />),
                    )}
                  </svg>
                </button>
              </div>
              <button type="button" className="wc-pool-expand" onClick={open}>
                在抽屉中全览 ↗
              </button>
            </div>
          )}
        </div>
        <div className="wc-pool-filters">
          {!drawer && (
            <div className="wc-pool-tabs">
              {['全部', '我的机器', '团队共享'].map((v) => (
                <button key={v} type="button" aria-pressed={scope === v} onClick={() => setScope(v)}>
                  {v === '全部' ? '全部 (' + nodes.length + ')' : v}
                </button>
              ))}
            </div>
          )}
          {drawer && (
            <>
              <Select aria-label="架构" value={arch} onValueChange={setArch}>
                <option value="">全部架构</option>
                {architectures.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </Select>
              <Select aria-label="按执行器筛选" value={executor} onValueChange={setExecutor}>
                <option value="">全部执行器</option>
                {Object.entries(names).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </>
          )}
          <button className="wc-pool-idle" type="button" aria-pressed={idle} onClick={() => setIdle(!idle)}>
            仅看可调度{!drawer && ' (' + nodes.filter(available).length + ')'}
          </button>
          {drawer && (
            <span role="status">
              匹配 <strong>{shown.length}</strong> 台
            </span>
          )}
        </div>
      </div>
      <div className="wc-pool-scroll" role="group" aria-label="执行机器">
        {!shown.length && <p>未找到符合条件的节点</p>}
        {[true, false].map((owned) => {
          const group = shown.filter((n) => n.owned === owned);
          if (!group.length) return null;
          return (
            <section key={String(owned)}>
              <div className="wc-pool-group">
                {owned ? '我的机器' : '团队共享节点'}
                <span>
                  {group.filter((n) => n.online).length}/{group.length} 在线
                </span>
              </div>
              <div className={cards && !drawer ? 'wc-pool-cards' : ''}>
                {group.map((n) => {
                  const info = meta?.get(n.id);
                  const keys = n.executors?.map((e) => e.executorKey);
                  const installed = executorOrder.filter((key) => keys?.includes(key));
                  const full = n.online && free(n) <= 0;
                  const sub = [platform(info?.osArch), info?.version?.replace(/^v?/, 'v')].filter(Boolean).join(' · ');
                  return (
                    <button
                      className="wc-pool-node"
                      type="button"
                      key={n.id}
                      aria-pressed={selected?.id === n.id}
                      disabled={!selectable(n)}
                      data-full={full}
                      data-testid={(drawer ? 'drawer-node-' : 'create-work-node-') + n.id}
                      onClick={() => {
                        choose(n);
                      }}
                    >
                      <span className="wc-ring" aria-hidden />
                      <span className="wc-pool-identity">
                        <span>
                          <b className="wc-pool-name" title={n.name}>
                            {n.name}
                          </b>
                          {full && <small data-tone="full">满载</small>}
                        </span>
                        {sub && <span>{sub}</span>}
                      </span>
                      <span className="wc-pool-badges">
                        {keys &&
                          [...installed, ...required.filter((key) => !installed.includes(key))].map((k) => (
                            <small
                              key={k}
                              data-tone={!installed.includes(k) ? 'missing' : required.includes(k) ? 'ready' : 'normal'}
                            >
                              {!installed.includes(k) && '缺 '}
                              {names[k]}
                            </small>
                          ))}
                      </span>
                      <span className="wc-pool-load">
                        {!n.online ? (
                          '离线'
                        ) : !selectable(n) ? (
                          '不可用'
                        ) : (
                          <>
                            {n.active}/{n.capacity}
                            <span>
                              <i style={{ width: Math.min(100, (100 * n.active) / Math.max(n.capacity, 1)) + '%' }} />
                            </span>
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {!drawer && (
        <div className="wc-pool-foot">
          <span>
            显示 {shown.length} / {nodes.length} 台节点 · {poolStatus}
          </span>
          <span>在线空闲排前 · 离线沉底</span>
        </div>
      )}
    </div>
  );
}
export const nodeStyles = `
.composer-surface .wc-form[data-fasrun-form] .wc-step-body .wc-scope{
 display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;border:1px solid var(--line);border-radius:8px;background:var(--fasrun-bg-canvas);padding:9px 11px;font-size:12px;color:var(--fasrun-color-text-primary);
 &>div{display:flex;gap:6px;flex-wrap:wrap}
 & button{padding:4px 10px;color:var(--wizard-secondary,var(--muted));background:var(--surface);border:1px solid var(--line);border-radius:99px;font:400 11.5px/16px var(--composer-font)}
 & button[aria-pressed=true]{background:var(--fasrun-brand-50);border-color:var(--fasrun-brand-600);color:var(--fasrun-brand-600);font-weight:600}
}

.composer-wizard .wc-form[data-fasrun-form] .wc-placement{
 --ok:var(--fasrun-color-success);--bad:var(--fasrun-color-danger);--warn:var(--fasrun-color-warning);
 --ink:var(--fasrun-color-text-primary);--blue:var(--fasrun-brand-600);--soft:var(--fasrun-brand-50);--paper:var(--fasrun-bg-canvas);
 --info:var(--wizard-secondary);--hint:var(--wizard-hint);
 font:400 12px/1.5 var(--composer-font);font-variant-numeric:tabular-nums;
 & button{background:none;border:none;font:inherit;color:inherit;padding:0}
 & button:hover:not(:disabled):not([aria-pressed=true]){background:var(--fasrun-bg-hover)}
 & button:disabled{opacity:.58;cursor:not-allowed}
 & button[aria-pressed=true]{color:var(--blue);background:var(--soft);border-color:var(--blue)}
 &>.wc-stats{margin-bottom:6px;font-weight:600}
 &>.wc-stats span{font-size:11px;color:var(--hint)}
 & .wc-placement-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
 & .wc-placement-mode{min-width:0;text-align:left;min-height:64px;padding:10px 11px;border-radius:8px;border:1px solid var(--line);color:var(--info);font-size:11.5px}
 & .wc-placement-mode[aria-pressed=true]{box-shadow:0 0 0 1px var(--blue);color:var(--info)}
 & .wc-placement-mode>span{display:flex;justify-content:space-between;align-items:center;gap:4px;font-weight:600;font-size:12.5px;margin-bottom:4px;color:var(--ink)}
 & .wc-placement-mode strong{font-family:var(--wizard-mono);color:var(--ink)}
 & small{font-size:11px;font-weight:500;padding:2px 7px;border-radius:6px;background:var(--soft);color:var(--blue);border:1px solid var(--fasrun-brand-100);white-space:nowrap}
 & small[data-tone=ready]{color:var(--ok);background:var(--fasrun-color-success-bg);border-color:transparent}
 & small[data-tone=missing]{color:var(--bad);background:var(--fasrun-color-danger-bg);border-color:transparent}
 & small[data-tone=full]{color:var(--warn);background:var(--fasrun-color-warning-bg);border-color:transparent}
 & .wc-route,& .wc-pool{margin-top:10px}
 & .wc-pool{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--surface);color:var(--info)}
 & .wc-pool-tools,& .wc-pool-group,& .wc-pool-foot{background:var(--paper);border-bottom:1px solid var(--line)}
 & .wc-pool-tools{padding:9px 11px;display:grid;gap:7px;grid-template-columns:minmax(0,1fr)}
 & .wc-pool-tools>div,& .wc-pool-group,& .wc-pool-foot{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}
 & .wc-pool-search{position:relative;flex:1;min-width:min(100%,190px)}
 & .wc-pool-search svg{position:absolute;left:9px;top:8px;color:var(--hint)}
 & .wc-pool-search input,& .wc-pool-tools button.fr-select[role=combobox]{width:100%;height:29px;min-height:0;padding:0 8px 0 29px;font:400 12px var(--composer-font);background:var(--surface);border:1px solid var(--line);color:var(--ink);border-radius:7px}
 & .wc-pool-tools button.fr-select[role=combobox]{width:auto;padding-inline:8px;max-width:100%;gap:6px}
 & .wc-pool-actions,& .wc-pool-tabs{display:flex;align-items:center;gap:6px}
 & .wc-pool-tabs{border:1px solid var(--line);border-radius:8px;padding:3px;gap:2px;flex-wrap:wrap}
 & .wc-pool-tabs button{padding:4px 10px;font:500 12px/normal var(--composer-font);border-radius:6px;display:flex}
 & .wc-pool-tabs button[aria-pressed=true]{background:var(--surface);box-shadow:var(--fasrun-shadow-xs);font-weight:600}
 & .wc-pool-actions .wc-pool-tabs{padding:2px}
 & .wc-pool-actions .wc-pool-tabs button{padding:3px 6px}
 & .wc-pool-expand,& .wc-pool-idle{border:1px solid var(--line);border-radius:6px;padding:1px 8px;font-size:11.5px;background:var(--surface);color:var(--ink);font-weight:600;min-height:23px}
 & .wc-pool-idle{font-weight:400;border-radius:20px;padding:3px 10px;color:var(--info)}
 & .wc-pool-scroll{max-height:280px;overflow:auto;overscroll-behavior:contain;background:var(--surface);scroll-padding-top:26px}
 & .wc-pool-scroll>p{text-align:center;padding:20px}
 & .wc-pool-group{position:sticky;top:0;z-index:1;padding:4px 11px;font-size:11px;color:var(--hint);font-weight:600}
 & .wc-pool-group span,& .wc-pool-identity,& .wc-pool-load{font:400 11px/normal var(--wizard-mono)}
 & .wc-pool-node{width:100%;padding:8px 11px;display:grid;grid-template-columns:16px minmax(0,1fr) auto 86px;align-items:center;gap:9px;text-align:left;line-height:normal}
 & .wc-pool-node:not(:last-child){border-bottom:1px solid var(--line)}
 & .wc-pool-node:focus-visible{outline-offset:-3px}
 & .wc-pool-node[aria-pressed=true]{color:var(--info);background:var(--soft)}
 & .wc-pool-node:disabled{opacity:.52;background:var(--paper)}
 & .wc-pool-scroll>section+section{border-top:1px solid var(--line)}
 & .wc-ring{height:14px;width:14px;display:grid;place-items:center;border:1.5px solid var(--fasrun-border-strong);border-radius:50%}
 & [aria-pressed=true]>.wc-ring{border-color:var(--blue)}
 & [aria-pressed=true]>.wc-ring:before{content:"";height:6px;width:6px;border-radius:50%;background:var(--blue)}
 & .wc-pool-identity{color:var(--hint);min-width:0}
 & .wc-pool-identity small[data-tone=full]{font-family:var(--composer-font);line-height:1.5}
 [data-theme=light] & .wc-pool{--ok:#059669;--warn:#d97706;--fasrun-color-success-bg:#ecfdf5;--fasrun-color-warning-bg:#fffbeb;--fasrun-border-strong:#d1d5db}
 & .wc-pool-identity>span{display:flex;align-items:center;gap:6px}
 & .wc-pool-identity>span:first-child:before{content:"";width:7px;height:7px;flex:none;border-radius:50%;background:var(--ok)}
 & .wc-pool-name{color:var(--ink);font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 & .wc-pool-badges{display:flex;gap:4px;flex-wrap:wrap}
 & .wc-pool-badges small{font-size:10px;line-height:normal;border-radius:4px;padding:1px 5px}
 & small[data-tone=normal]{background:var(--paper);border-color:var(--line);color:var(--info)}
 & .wc-pool-load{display:grid;justify-items:end;gap:3px}
 & .wc-pool-load span{width:58px;height:4px;border-radius:8px;background:var(--tint)}
 & .wc-pool-load i{display:block;height:100%;border-radius:inherit;background:var(--blue)}
 & [data-full=true] .wc-pool-load i{background:var(--warn)}
 & [data-full=true] .wc-pool-identity>span:first-child:before{background:var(--warn)}
 & :disabled .wc-pool-identity>span:first-child:before{background:var(--fasrun-border-strong)}
 & .wc-pool-foot{padding:7px 11px;border-top:1px solid var(--line);border-bottom:none;color:var(--hint);font-size:11px}
 & .wc-pool-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:9px 11px}
 & .wc-pool-cards .wc-pool-node{grid-template-columns:16px minmax(0,1fr);border-radius:8px;border:1px solid var(--line)}
 & .wc-pool-cards .wc-pool-node[aria-pressed=true]{border-color:var(--blue)}
 & .wc-pool-cards .wc-pool-badges{grid-column:1/-1}
 & .wc-pool-cards .wc-pool-load{display:flex;grid-column:1/-1;align-items:center}
 & .wc-pool-drawer .fr-drawer{width:min(640px,100vw);max-width:100vw}
 & .wc-pool-drawer .fr-drawer>header:has(.fr-drawer-heading){padding:12px 15px;min-height:66px;box-sizing:border-box;gap:10px;border-bottom:1px solid var(--line)}
 & .wc-pool-drawer .fr-drawer-heading strong{font:600 15px/21px var(--composer-font)}
 & .wc-pool-drawer .fr-drawer-heading p{margin:2px 0 0;font:400 12px/18px var(--composer-font);color:var(--hint)}
 & .wc-pool-drawer .wc-pool-tools{padding:12px 15px}
 & .wc-pool-drawer .wc-pool-filters{justify-content:flex-start;gap:6px}
 & .wc-pool-drawer .wc-pool-filters button.fr-select[role=combobox]{height:25px;font-size:11.5px}
 & .wc-pool-drawer .wc-pool-filters>[role=status]{margin-left:auto;color:var(--hint)}
 & .wc-pool-group span{font-weight:600}
 & .wc-pool-drawer .wc-stats{background:var(--paper);border-top:1px solid var(--line);color:var(--hint);flex:none}
 & .wc-pool-drawer .wc-stats strong{font:600 12px var(--wizard-mono);color:var(--ink)}
 & .wc-placement-mode{overflow-wrap:anywhere}
 & .wc-placement-mode small{line-height:15px}
 & .wc-scope{margin-top:9px}

 & .wc-pool-drawer .wc-pool{margin:0;border:0;border-radius:0;flex:1}
 & .wc-pool-drawer .wc-pool-scroll{max-height:none;flex:1}
 & .wc-pool-drawer .wc-stats{padding:10px 15px}
 & .wc-pool-drawer .wc-stats button{background:var(--blue);border-radius:7px;color:white;padding:5px 10px;flex:none;font-weight:600}
 @container(max-width:940px){
  & .wc-pool-node{grid-template-columns:16px minmax(0,1fr) 64px}
  & .wc-pool-badges{grid-row:2;grid-column:2/-1}
 }
 @media(max-width:720px){
  & .wc-placement-options,& .wc-pool-cards{grid-template-columns:minmax(0,1fr)}
  & .wc-pool-node{grid-template-columns:16px minmax(0,1fr) 64px}
  & .wc-pool-badges{grid-row:2;grid-column:2/-1}
  & .wc-pool-tools>.wc-pool-tabs button{padding-inline:6px}
 }
}
`;
