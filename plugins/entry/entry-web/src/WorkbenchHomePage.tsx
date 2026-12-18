import { useState } from 'react';
import {
  CheckCircle2,
  CircleHelp,
  Server,
  Wallet,
  Layers,
  LayoutDashboard,
  MessageCircleQuestion,
  Play,
  XCircle,
  SlideOverDrawer,
  WorkStatusBadge,
  formatDurationChinese,
} from '@fasrun/ui';
import type { WorkbenchActions, WorkbenchStateSnapshot } from './types.js';
import { HomeInbox } from './HomeInbox.js';
import { homeStyles } from './home-styles.js';

export interface OptionalWorkbenchCardConfig {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}
export const OPTIONAL_WORKBENCH_CARDS: readonly OptionalWorkbenchCardConfig[] = [
  { id: 'running', title: '执行中', description: '正在执行的工作与耗时' },
  { id: 'machines', title: '我的执行机器', description: '当前范围内的执行节点和版本' },
  { id: 'completed', title: '最近完成', description: '当前范围的已完成工作' },
  { id: 'cost', title: '本周成本', description: '前往成本页查看授权范围内的用量' },
  { id: 'reviews', title: '评审队列', description: '待评审工作' },
  { id: 'specs', title: '规格待确认', description: '等待评审的规格' },
  { id: 'knowledge', title: '知识库更新', description: '查看知识与流程' },
  { id: 'activity', title: '团队动态', description: '查看近期活动' },
  { id: 'recent_works', title: '近期工作进展', description: '工作状态和耗时' },
  { id: 'connected_repos', title: '关联代码仓健康度', description: '托管仓库和活跃工作' },
  { id: 'pending_limit', title: '团队待决定水位', description: '当前未处理待办与上限' },
  { id: 'metrics', title: '更多指标', description: '活跃工作、未读通知和在线节点' },
];
type Layout = readonly { id: string; wide: boolean }[];
const defaults: Layout = ['running', 'machines', 'completed', 'cost'].map((id) => ({ id, wide: false }));
export interface WorkbenchHomePageProps {
  readonly state: WorkbenchStateSnapshot;
  readonly actions: WorkbenchActions;
  readonly onNavigate: (path: string) => void;
  readonly memberName?: string;
  readonly onDirtyChange?: ((dirty: boolean) => void) | undefined;
  readonly initialLayout?: Layout | undefined;
  readonly saveLayout?: (layout: Layout) => void;
}

function Metrics({ state, onNavigate }: WorkbenchHomePageProps) {
  const [info, setInfo] = useState('');
  const items = [
    {
      id: 'pending-todos',
      title: '待我处理',
      icon: MessageCircleQuestion,
      count: state.todos.filter((t) => t.status === 'pending').length,
      description: '当前范围内未处理的待办，与侧栏计数一致。',
      tone: 'warning',
    },
    {
      id: 'running',
      title: '执行中',
      icon: Play,
      count: state.works.filter((w) => w.status === 'executing').length,
      description: '工作状态为执行中。',
      tone: 'accent',
    },
    {
      id: 'failed',
      title: '最近执行失败',
      icon: XCircle,
      count: state.works.filter((w) => w.lastExecutionFailed).length,
      description: '最近一次执行失败的工作，包含后续已转人工的工作。',
      tone: 'danger',
    },
    {
      id: 'completed',
      title: '已完成',
      icon: CheckCircle2,
      count: state.works.filter((w) => w.status === 'completed').length,
      description: '当前范围内已完成的工作，不限完成时间。',
      tone: 'success',
    },
  ];
  return (
    <div className="hb-kpis">
      {items.map(({ id, title, icon: Icon, count, description, tone }) => (
        <div
          className="hb-kpi"
          key={id}
          data-testid={'kpi-' + id}
          style={{
            borderColor:
              tone === 'accent' ? undefined : `color-mix(in srgb,var(--fasrun-color-${tone}) 42%,var(--hb-surface))`,
          }}
        >
          <div className="hb-row">
            <button
              type="button"
              className="hb-metric"
              onClick={() => onNavigate(id === 'pending-todos' ? '/todos' : '/works')}
            >
              <span className="hb-row">
                <Icon size={14} style={{ color: `var(--fasrun-color-${tone})` }} />
                {title}
              </span>
            </button>
            <button
              type="button"
              className="hb-info"
              aria-label={title + '统计口径'}
              aria-expanded={info === id}
              onBlur={() => setInfo('')}
              onClick={() => setInfo(info === id ? '' : id)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setInfo('');
              }}
            >
              <CircleHelp size={14} />
            </button>
          </div>{' '}
          <strong data-testid={'kpi-' + id + '-value'}>{count}</strong>
          <small>{state.teamName} · 当前范围</small>
          {info === id && <span className="hb-tip">{description}</span>}
        </div>
      ))}
    </div>
  );
}

function Content({ id, state, onNavigate }: { id: string } & Pick<WorkbenchHomePageProps, 'state' | 'onNavigate'>) {
  const link = (path: string, label: string) => (
    <button type="button" className="hb-link" onClick={() => onNavigate(path)}>
      {label} →
    </button>
  );
  const empty = <small>当前范围暂无数据</small>;
  switch (id) {
    case 'cost':
      return (
        <>
          <small>个人订阅仅统计用量，团队 API 用量按授权范围展示。</small>
          {link('/insights/costs', '查看成本与用量')}
        </>
      );
    case 'activity':
      return link('/insights/activity', '查看团队动态');
    case 'knowledge':
      return link('/knowledge', '查看知识与流程');
    case 'pending_limit': {
      const pending = state.todos.filter((t) => t.status === 'pending').length;
      return (
        <>
          {pending} / 20
          <progress aria-label="团队待决定水位" value={pending} max={20} />
          <small>达到上限时仅暂停主动或定时工作，人工发起不受限。</small>
        </>
      );
    }
    case 'metrics':
      return (
        <>
          <div data-testid="kpi-active-works">
            活跃工作 {state.works.filter((w) => !['completed', 'cancelled'].includes(w.status)).length}
          </div>
          <div data-testid="kpi-unread-notifications">
            未读通知 {state.notifications.filter((n) => !n.readAt).length}
          </div>
          <div data-testid="kpi-online-nodes">
            执行节点在线 {state.nodes.filter((n) => n.status !== 'offline').length}/{state.nodes.length}
          </div>
        </>
      );
    case 'machines':
      return (
        <>
          {state.nodes.length
            ? state.nodes.map((n) => (
                <div key={n.id} className="hb-line">
                  <b>{n.hostname}</b>
                  <small>
                    {n.ownerName} · 节点 {n.version}
                  </small>
                  <span className="hb-end">{{ online: '在线', busy: '忙碌', offline: '离线' }[n.status]}</span>
                </div>
              ))
            : empty}
          {link('/machines', '查看执行机器')}
        </>
      );
    case 'connected_repos':
      return (
        <>
          {state.repos.map((r) => (
            <div className="hb-line" key={r.id}>
              {r.name}
              <small>
                {r.integrationName} · 活跃 {r.activeWorksCount}
              </small>
              <span className="hb-end">{r.healthStatus === 'healthy' ? '健康' : '异常'}</span>
            </div>
          ))}
          {link('/repos', '查看仓库')}
        </>
      );
    default: {
      const status: Record<string, string> = {
        running: 'executing',
        completed: 'completed',
        reviews: 'pending_review',
        specs: 'spec_review',
      };
      const works = state.works.filter((w) => id === 'recent_works' || w.status === status[id]);
      return (
        <>
          {works.length
            ? works.map((w) => (
                <div className="hb-line" key={w.id}>
                  <b>{w.key}</b>
                  {w.title}
                  <small>
                    {w.teamName} · {w.repository} · {w.triggerMemberName}{' '}
                    {w.activeDurationMs ? formatDurationChinese(w.activeDurationMs) : ''}{' '}
                    {w.lastExecutionFailed ? '最近一次执行失败' : ''}
                  </small>
                  <span className="hb-end">
                    <WorkStatusBadge status={w.status} />
                  </span>
                </div>
              ))
            : empty}
          {link('/works', '查看工作列表')}
        </>
      );
    }
  }
}

export function WorkbenchHomePage(props: WorkbenchHomePageProps) {
  const { state, memberName, onDirtyChange, initialLayout, saveLayout, onNavigate } = props;
  const [saved, setSaved] = useState(initialLayout ?? defaults);
  const [draft, setDraft] = useState<Layout | null>(null);
  const [catalog, setCatalog] = useState(false);
  const [drag, setDrag] = useState('');
  const layout = draft ?? saved;
  const editing = draft !== null;
  const update = (next: Layout) => {
    setDraft(next);
    onDirtyChange?.(JSON.stringify(next) !== JSON.stringify(saved));
  };
  const finish = (save: boolean) => {
    if (save) {
      setSaved(layout);
      saveLayout?.(layout);
    }
    setDraft(null);
    setCatalog(false);
    onDirtyChange?.(false);
  };
  const toggle = (id: string) =>
    update(layout.some((c) => c.id === id) ? layout.filter((c) => c.id !== id) : [...layout, { id, wide: false }]);
  const move = (from: number, to: number) => {
    const card = layout[from];
    if (!card || !layout[to] || from === to) return;
    const next = [...layout];
    next.splice(from, 1);
    next.splice(to, 0, card);
    update(next);
  };
  const now = new Date();
  const greeting = now.getHours() < 12 ? '上午好' : now.getHours() < 18 ? '下午好' : '晚上好';
  return (
    <div className="hb-home" data-testid="page-workbench-home">
      <style>{homeStyles}</style>
      <header className="hb-row hb-heading">
        <div>
          <h1 className="hb-title">{memberName ? greeting + '，' + memberName : '工作台'}</h1>
          <div data-testid="workbench-count-definition">
            {state.teamName} · {now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })} ·
            口径：{state.orgName} · 当前范围
          </div>
        </div>
        <div className="hb-end hb-row">
          {editing && (
            <>
              <button type="button" onClick={() => finish(false)}>
                取消
              </button>
              <button type="button" onClick={() => update(defaults)}>
                恢复默认
              </button>
              <button type="button" onClick={() => setCatalog(true)}>
                添加卡片
              </button>
            </>
          )}
          <button
            type="button"
            className={editing ? 'hb-primary' : ''}
            data-testid="workbench-edit-toggle"
            onClick={() => (editing ? finish(true) : setDraft(saved))}
          >
            <LayoutDashboard size={14} />
            {editing ? '完成编辑' : '编辑卡片'}
          </button>
        </div>
      </header>
      {editing && (
        <div className="hb-tipline" data-testid="workbench-edit-panel">
          拖动手柄或使用左右方向键调整顺序，可调整宽度或移除卡片。「需要你处理」与计数卡固定显示。
        </div>
      )}
      <Metrics {...props} />
      <HomeInbox {...props} editing={editing} />
      <div className="hb-grid">
        {layout.map(({ id, wide }, index) => {
          const Icon =
            ({ running: Play, machines: Server, completed: CheckCircle2, cost: Wallet } as Record<string, typeof Play>)[
              id
            ] ?? Layers;
          const count =
            id === 'machines'
              ? state.nodes.length
              : id === 'running' || id === 'completed'
                ? state.works.filter((w) => w.status === (id === 'running' ? 'executing' : 'completed')).length
                : undefined;
          const title = OPTIONAL_WORKBENCH_CARDS.find((c) => c.id === id)?.title;
          return (
            <section
              key={id}
              className="hb-card"
              data-testid={'workbench-card-' + id}
              data-wide={wide}
              data-editing={editing}
              data-dragging={drag === id}
              onDragOver={(e) => {
                if (editing && drag) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (editing)
                  move(
                    layout.findIndex((c) => c.id === drag),
                    index,
                  );
                setDrag('');
              }}
            >
              <div className="hb-row">
                {editing && (
                  <button
                    type="button"
                    draggable
                    aria-label={'移动' + title}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', id);
                      setDrag(id);
                    }}
                    onDragEnd={() => setDrag('')}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                        e.preventDefault();
                        move(index, index + (e.key === 'ArrowLeft' ? -1 : 1));
                      }
                    }}
                  >
                    ⠿
                  </button>
                )}
                <Icon size={16} />
                <strong>{title}</strong>
                {count !== undefined && <small>{count}</small>}
                {editing && (
                  <div className="hb-end hb-row">
                    <button
                      type="button"
                      onClick={() => update(layout.map((c) => (c.id === id ? { id, wide: !wide } : c)))}
                    >
                      {wide ? '半宽' : '全宽'}
                    </button>
                    <button type="button" onClick={() => toggle(id)}>
                      移除
                    </button>
                  </div>
                )}
              </div>
              <Content id={id} state={state} onNavigate={onNavigate} />
            </section>
          );
        })}
      </div>
      {catalog && (
        <SlideOverDrawer title="添加卡片" onClose={() => setCatalog(false)}>
          <div className="hb-list">
            {OPTIONAL_WORKBENCH_CARDS.map((c) => {
              const enabled = layout.some((item) => item.id === c.id);
              return (
                <button
                  type="button"
                  key={c.id}
                  className="hb-catalog"
                  data-testid={'toggle-card-' + c.id}
                  aria-pressed={enabled}
                  onClick={() => toggle(c.id)}
                >
                  {enabled ? '✓' : '＋'} {c.title}
                  <small>{c.description}</small>
                </button>
              );
            })}
          </div>
        </SlideOverDrawer>
      )}
    </div>
  );
}
