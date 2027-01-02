import { Button, Input, List, Search, Select, Drawer } from '@fasrun/ui';
import poolStyles from './ComposerNodes.module.css';
import { useState, useEffect } from 'react';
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
    <div className={['wc-scope', poolStyles['scope']].join(' ')} role="group" aria-label="自动池范围偏好">
      <strong>自动池范围偏好：</strong>
      <div>
        {(Object.keys(scopes) as Scope[]).map((k) => (
          <Button
            variant="rimless"
            embedded
            key={k}
            type="button"
            aria-pressed={scope === k}
            disabled={k === 'team' && personal}
            title={k === 'team' && personal ? '个人订阅仅能使用自己的机器，请先切换到团队 API。' : undefined}
            onClick={() => change(k)}
          >
            {scopes[k]}
          </Button>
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
    <div className={['wc-placement', poolStyles['placement']].join(' ')}>
      <div className="wc-stats">
        <strong>执行机器与调度模式</strong>
        <span>{summary}</span>
      </div>
      <div className="wc-placement-options">
        <Button
          variant="rimless"
          embedded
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
        </Button>
        <Button
          variant="rimless"
          embedded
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
        </Button>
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
          <Drawer
            mask
            footer={null}
            size="md"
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
              <Button variant="rimless" embedded type="button" onClick={() => setDrawer(false)}>
                完成选择
              </Button>
            </div>
          </Drawer>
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
            <Input
              variant="decorated"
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
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  aria-pressed={!cards}
                  aria-label="列表视图"
                  onClick={() => setCards(false)}
                >
                  <List size={14} />
                </Button>
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  aria-pressed={cards}
                  aria-label="卡片视图"
                  onClick={() => setCards(true)}
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
                    {[1, 9].flatMap((x) =>
                      [1, 9].map((y) => <rect key={x + '-' + y} x={x} y={y} width={6} height={6} rx="1" />),
                    )}
                  </svg>
                </Button>
              </div>
              <Button variant="rimless" embedded type="button" className="wc-pool-expand" onClick={open}>
                在抽屉中全览 ↗
              </Button>
            </div>
          )}
        </div>
        <div className="wc-pool-filters">
          {!drawer && (
            <div className="wc-pool-tabs">
              {['全部', '我的机器', '团队共享'].map((v) => (
                <Button
                  variant="rimless"
                  embedded
                  key={v}
                  type="button"
                  aria-pressed={scope === v}
                  onClick={() => setScope(v)}
                >
                  {v === '全部' ? '全部 (' + nodes.length + ')' : v}
                </Button>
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
          <Button
            variant="rimless"
            embedded
            className="wc-pool-idle"
            type="button"
            aria-pressed={idle}
            onClick={() => setIdle(!idle)}
          >
            仅看可调度{!drawer && ' (' + nodes.filter(available).length + ')'}
          </Button>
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
                    <Button
                      variant="rimless"
                      embedded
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
                    </Button>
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
