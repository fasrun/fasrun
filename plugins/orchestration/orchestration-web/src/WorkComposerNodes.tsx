import { useState, useEffect } from 'react';
import { List, Search, SlideOverDrawer } from '@fasrun/ui';
import type { WorkCreateOptions, WorkExecutor } from '@fasrun/plugin-orchestration-common';
import type { CreateWorkPageProps } from './CreateWorkPage.js';

type NodeItem = WorkCreateOptions['nodes'][number];
type Details = NonNullable<CreateWorkPageProps['loadMachineDetails']>;
const names: Record<WorkExecutor, string> = { 'claude-code': 'Claude Code', codex: 'Codex', agy: 'AGY' };
const selectable = (n: NodeItem) => n.online && (n.teamApi || n.personal);
const available = (n: NodeItem) => selectable(n) && n.active < n.capacity;
const rank = (n: NodeItem) => (available(n) ? 0 : n.online ? 1 : 2);
const owner = (n: NodeItem) => (n.owned ? '我的机器' : '团队共享节点');
const free = (n: NodeItem) => n.capacity - n.active;

export function ComposerNodes({
  nodes,
  selected,
  choose,
  required,
  load,
}: {
  nodes: readonly NodeItem[];
  selected: NodeItem | undefined;
  choose: (node?: NodeItem) => void;
  required: WorkExecutor[];
  load: Details | undefined;
}) {
  const [picking, setPicking] = useState(false);
  const specific = picking || !!selected;
  const online = nodes.filter((n) => n.online);
  const status = online.length + '/' + nodes.length + ' 在线';
  const slots = nodes.filter(available).reduce((s, n) => s + free(n), 0);
  const summary = status + ' · ' + slots + ' 空闲槽位';
  return (
    <div className="wc-placement">
      <div className="wc-stats">
        <strong>执行机器与调度模式</strong>
        <small>{summary}</small>
      </div>
      <div className="wc-placement-options">
        <button
          type="button"
          className="wc-placement-mode"
          aria-pressed={!specific}
          data-testid="create-work-node-auto"
          onClick={() => {
            choose();
            setPicking(false);
          }}
        >
          <span>
            自动调度（推荐）<small data-tone={online.length ? 'ready' : 'missing'}>{status}</small>
          </span>
          按团队策略与实时负载自动路由至健康节点。
        </button>
        <button type="button" className="wc-placement-mode" aria-pressed={specific} onClick={() => setPicking(true)}>
          <span>
            指定执行节点<small>{nodes.length} 台</small>
          </span>
          {selected ? (
            <>
              <strong>{selected.name}</strong> · {owner(selected)}
            </>
          ) : (
            '选择后生效，未选时自动调度'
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
        <div className="wc-route">自动池范围由团队策略决定，暂不支持指定个人或共享节点池。</div>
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
}: Parameters<typeof ComposerNodes>[0] & { summary: string; poolStatus: string }) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('全部');
  const [idle, setIdle] = useState(false);
  const [cards, setCards] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [panelHeight, setPanelHeight] = useState(0);
  const [arch, setArch] = useState('');
  const [executor, setExecutor] = useState('');
  const [sort, setSort] = useState('smart');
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
  const architectures = [...new Set(nodes.map((n) => meta?.get(n.id)?.osArch).filter((s): s is string => !!s))];
  const shown = nodes
    .filter((n) => {
      if (idle && !available(n)) return false;
      if (scope !== '全部' && !owner(n).startsWith(scope)) return false;
      const info = meta?.get(n.id);
      if (drawer && arch && info?.osArch !== arch) return false;
      if (drawer && executor && !n.executors?.some((e) => e.executorKey === executor)) return false;
      return [
        n.name,
        owner(n),
        info?.osArch,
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
  const missing = selected?.executors
    ? required.filter((key) => !selected.executors?.some((e) => e.executorKey === key))
    : [];
  const panel = (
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
            <select aria-label="节点排序" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="smart">智能排序（空闲优先）</option>
              <option value="name">按主机名 A-Z</option>
            </select>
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
              <button
                type="button"
                className="wc-pool-expand"
                onClick={(e) => {
                  setPanelHeight(e.currentTarget.closest('.wc-pool')?.getBoundingClientRect().height ?? 0);
                  setDrawer(true);
                }}
              >
                在抽屉中全览 ↗
              </button>
            </div>
          )}
        </div>
        <div>
          <div className="wc-pool-tabs">
            {['全部', '我的机器', '团队共享'].map((v) => (
              <button key={v} type="button" aria-pressed={scope === v} onClick={() => setScope(v)}>
                {v === '全部' ? '全部 (' + nodes.length + ')' : v}
              </button>
            ))}
          </div>
          <button className="wc-pool-idle" type="button" aria-pressed={idle} onClick={() => setIdle(!idle)}>
            仅看可调度 ({nodes.filter(available).length})
          </button>
        </div>
        {drawer && (
          <div>
            <select aria-label="架构" value={arch} onChange={(e) => setArch(e.target.value)}>
              <option value="">全部架构</option>
              {architectures.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <select aria-label="按执行器筛选" value={executor} onChange={(e) => setExecutor(e.target.value)}>
              <option value="">全部执行器</option>
              {Object.entries(names).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
            匹配 {shown.length} 台
          </div>
        )}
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
                  const full = n.online && free(n) <= 0;
                  const sub = [info?.osArch, info?.version?.replace(/^v?/, 'v')].filter(Boolean).join(' · ');
                  return (
                    <button
                      className="wc-pool-node"
                      type="button"
                      key={n.id}
                      aria-pressed={selected?.id === n.id}
                      disabled={!selectable(n)}
                      data-full={full}
                      data-testid={'create-work-node-' + n.id}
                      onClick={() => {
                        setDrawer(false);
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
                          [...new Set([...keys, ...required])].map((k) => (
                            <small
                              key={k}
                              data-tone={!keys.includes(k) ? 'missing' : required.includes(k) ? 'ready' : 'normal'}
                            >
                              {!keys.includes(k) && '缺 '}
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
      <div className="wc-pool-foot">
        <span>
          显示 {shown.length} / {nodes.length} 台节点 · {poolStatus}
        </span>
        {!drawer && <span>在线空闲排前 · 离线沉底</span>}
      </div>
    </div>
  );
  return (
    <>
      {drawer ? (
        <div
          className="wc-pool-drawer"
          style={{ height: panelHeight, marginTop: 10 }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <SlideOverDrawer
            title={'执行节点全览（' + nodes.length + ' 台）'}
            subtitle={summary + ' · 点击在线节点即回填第 2 步'}
            layout="panel"
            onClose={() => setDrawer(false)}
          >
            {panel}
            <div className="wc-stats">
              当前已选：{selected?.name ?? '自动调度'}
              <button type="button" onClick={() => setDrawer(false)}>
                完成选择
              </button>
            </div>
          </SlideOverDrawer>
        </div>
      ) : (
        panel
      )}
      {missing.length > 0 && (
        <div className="wc-route" role="status">
          所选节点缺少所需执行器：{missing.map((key) => names[key]).join('、')}。可切换回自动调度。
        </div>
      )}
    </>
  );
}

export const nodeStyles = `
.composer-wizard .wc-form[data-fasrun-form] .wc-placement{
 --ok:var(--fasrun-color-success);--bad:var(--fasrun-color-danger);--warn:var(--fasrun-color-warning);
 --ink:var(--fasrun-color-text-primary);--blue:var(--fasrun-brand-600);--soft:var(--fasrun-brand-50);--paper:var(--fasrun-bg-canvas);
 --info:var(--wizard-secondary);--hint:var(--wizard-hint);
 font:400 12px/1.5 var(--composer-font);font-variant-numeric:tabular-nums;
 & button{background:none;border:none;font:inherit;color:inherit;padding:0}
 & button:hover:not(:disabled){background:var(--fasrun-bg-hover)}
 & button:disabled{opacity:.58;cursor:not-allowed}
 & button[aria-pressed=true]{color:var(--blue);background:var(--soft);border-color:var(--blue)}
 &>.wc-stats{margin-bottom:6px;font-weight:600}
 &>.wc-stats small{font-size:11px;color:var(--hint)}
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
 & .wc-pool-search input,& .wc-pool-tools select{width:100%;height:29px;min-height:0;padding:0 8px 0 29px;font:400 12px var(--composer-font);background:var(--surface);border:1px solid var(--line);color:var(--ink);border-radius:7px}
 & .wc-pool-tools select{width:auto;padding-left:7px;max-width:100%}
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
 & .wc-pool-node[aria-pressed=true]{color:var(--info)}
 & .wc-ring{height:14px;width:14px;display:grid;place-items:center;border:1.5px solid var(--fasrun-border-strong);border-radius:50%}
 & [aria-pressed=true]>.wc-ring{border-color:var(--blue)}
 & [aria-pressed=true]>.wc-ring:before{content:"";height:6px;width:6px;border-radius:50%;background:var(--blue)}
 & .wc-pool-identity{color:var(--hint);min-width:0}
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
 & :disabled .wc-pool-identity>span:first-child:before{background:var(--hint)}
 & .wc-pool-foot{padding:7px 11px;border-top:1px solid var(--line);border-bottom:none;color:var(--hint);font-size:11px}
 & .wc-pool-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:9px 11px}
 & .wc-pool-cards .wc-pool-node{grid-template-columns:16px minmax(0,1fr);border-radius:8px;border:1px solid var(--line)}
 & .wc-pool-cards .wc-pool-node[aria-pressed=true]{border-color:var(--blue)}
 & .wc-pool-cards .wc-pool-badges{grid-column:1/-1}
 & .wc-pool-cards .wc-pool-load{display:flex;grid-column:1/-1;align-items:center}
 & .wc-pool-drawer .fr-drawer{width:min(640px,100vw)}
 & .wc-pool-drawer .wc-pool{margin:0;border:0;border-radius:0;flex:1}
 & .wc-pool-drawer .wc-pool-scroll{max-height:none;flex:1}
 & .wc-pool-drawer .wc-stats{padding:14px 16px}
 & .wc-pool-drawer .wc-stats button{background:var(--blue);border-radius:7px;color:var(--surface);padding:6px 12px;flex:none}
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
