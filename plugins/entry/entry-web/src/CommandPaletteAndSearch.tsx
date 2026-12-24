// B18 Command Palette (⌘K) and Full Search Results Page (SF-7 T008, D-5, D-8, R-entry-005, 1.6 Figma 搜索).
import { type ReactNode, useEffect, useId, useRef, useMemo, useState } from 'react';
import { SEARCH_ENTITY_TYPES, type SearchEntityType } from '@fasrun/plugin-entry-common';
import { Button, Card, Search, TabularNumber, Plus } from '@fasrun/ui';
import type { WorkbenchActions, WorkbenchSearchCorpusItem, WorkbenchStateSnapshot } from './types.js';

function useSearch(state: WorkbenchStateSnapshot, q: string) {
  const { searchRemote, loadRecent } = state;
  const [result, setResult] = useState<{
    query: string;
    rows: readonly WorkbenchSearchCorpusItem[];
    scope: typeof searchRemote;
  }>();
  const [history, setHistory] = useState<{
    scope: typeof loadRecent;
    recent: WorkbenchStateSnapshot['recentSearch'] & { targets?: readonly WorkbenchSearchCorpusItem[] };
  }>();
  useEffect(() => {
    if (!searchRemote) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(
      () => {
        if (q)
          void searchRemote(q, signal)
            .then((rows) => {
              if (!signal.aborted) setResult({ query: q, rows, scope: searchRemote });
            })
            .catch(() => {
              if (!signal.aborted) setResult(undefined);
            });
        else if (loadRecent)
          void loadRecent(signal)
            .then((recent) => {
              if (!signal.aborted) setHistory({ scope: loadRecent, recent });
            })
            .catch(() => {
              if (!signal.aborted) setHistory(undefined);
            });
      },
      q ? 180 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, searchRemote, loadRecent]);
  return {
    rows: searchRemote
      ? result?.scope === searchRemote && result.query === q
        ? result.rows
        : []
      : q
        ? filterCorpus(state.searchCorpus, q)
        : state.searchCorpus,
    recent: history && history.scope === loadRecent ? history.recent : state.recentSearch,
    targets: history && history.scope === loadRecent ? history.recent.targets : undefined,
  };
}

export const SEARCH_TYPE_LABELS: Readonly<Record<SearchEntityType, string>> = {
  work: '工作',
  execution: '执行',
  spec: '规格条目',
  repo: '仓库',
  member: '成员',
  page: '页面与命令',
  node: '节点',
  connector: '连接器',
  template: '环境模板',
  drift: '规格漂移',
  todo: '待办',
  observation: '主动发现',
  proposal: '提议',
  review: '适配器审查',
};

function filterCorpus(
  items: readonly WorkbenchSearchCorpusItem[],
  query: string,
  entityTypes?: readonly SearchEntityType[],
): readonly WorkbenchSearchCorpusItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const typeSet = entityTypes && entityTypes.length > 0 ? new Set(entityTypes) : null;
  return items.filter((item) => {
    if (typeSet && !typeSet.has(item.entityType)) return false;
    return item.code.toLowerCase().includes(q) || item.title.toLowerCase().includes(q);
  });
}

function groupByType(
  items: readonly WorkbenchSearchCorpusItem[],
): ReadonlyArray<{ readonly entityType: SearchEntityType; readonly items: readonly WorkbenchSearchCorpusItem[] }> {
  const groups: Array<{ entityType: SearchEntityType; items: WorkbenchSearchCorpusItem[] }> = [];
  for (const entityType of SEARCH_ENTITY_TYPES) {
    const matched = items.filter((i) => i.entityType === entityType);
    if (matched.length > 0) groups.push({ entityType, items: matched });
  }
  return groups;
}

interface PaletteCommand {
  label: string;
  run: () => void;
  section?: string;
  hint?: string;
  icon?: ReactNode;
  testId?: string;
  keepOpen?: boolean;
}
export interface CommandPaletteModalProps {
  readonly commands?: readonly PaletteCommand[];
  readonly open: boolean;
  readonly state: WorkbenchStateSnapshot;
  readonly actions: WorkbenchActions;
  readonly canCreateWork: boolean;
  readonly onClose: () => void;
  readonly onNavigate: (path: string) => void;
  readonly onSubmitFullSearch: (query: string) => void;
  readonly onCreateWork?: () => void;
}

export function CommandPaletteModal(props: CommandPaletteModalProps) {
  return props.open ? <Palette {...props} /> : null;
}
function Palette({
  state,
  actions,
  canCreateWork,
  onClose,
  onNavigate,
  onSubmitFullSearch,
  onCreateWork,
  commands = [],
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');

  const [selected, setSelected] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const q = query.trim();
  const { rows: results, recent: history, targets } = useSearch(state, q);
  const rows: PaletteCommand[] = commands.filter(
    (c) => (q || c.section !== '其他页面') && c.label.toLowerCase().includes(q.toLowerCase()),
  );
  if (canCreateWork && '发起新工作'.includes(q))
    rows.push({
      label: '发起新工作',
      testId: 'cmd-create-work',
      hint: '新建',
      icon: <Plus size={16} />,
      run: () => onCreateWork?.(),
    });
  if (!q) {
    for (const visit of history.recentVisits) {
      const match = (targets ?? state.searchCorpus).find(
        (item) => item.entityId === visit.entityId && item.entityType === visit.entityType,
      );
      if (match)
        rows.push({
          section: '最近访问',
          label: visit.entityTitle ?? match.title,
          hint: SEARCH_TYPE_LABELS[match.entityType],
          run: () => onNavigate(match.path ?? '/search'),
        });
    }
    for (const recent of history.recentQueries) {
      const text = recent.queryText;
      if (text) rows.push({ section: '最近搜索（仅本人可见）', label: text, keepOpen: true, run: () => update(text) });
    }
  } else {
    for (const group of groupByType(results)) {
      for (const item of group.items) {
        const label = item.code + ' ' + item.title;
        rows.push({
          section: SEARCH_TYPE_LABELS[item.entityType],
          label,
          hint: item.status ?? '',
          run: () => {
            actions.recordEntityVisit(item.entityType, item.entityId, label);
            onNavigate(item.path ?? '/search');
          },
        });
      }
    }
    rows.push({
      section: '统一搜索',
      label: '查看全部结果「' + q + '」',
      run: () => {
        actions.recordSearchQuery(q);
        onSubmitFullSearch(q);
      },
    });
  }
  function update(value: string) {
    setQuery(value);
    setSelected(0);
    if (list.current) list.current.scrollTop = 0;
    input.current?.focus();
  }
  function execute(row: PaletteCommand) {
    if (!row.keepOpen) onClose();
    row.run();
  }
  useEffect(() => {
    const previous = document.activeElement;
    input.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);
  const active = Math.min(selected, rows.length - 1);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="全局命令面板与统一搜索"
      data-testid="command-palette-modal"
      className="fr-palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          onClose();
          return;
        }
        if (e.key === 'Tab') {
          e.preventDefault();
          (e.target === input.current ? e.currentTarget.querySelector('button') : input.current)?.focus();
          return;
        }
        if (e.target !== input.current || !rows.length) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          const row = rows[active];
          if (row) execute(row);
          return;
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
        setSelected(next);
        list.current?.querySelectorAll('[role=option]')[next]?.scrollIntoView?.({ block: 'nearest' });
      }}
    >
      <section>
        <header>
          <Search size={16} strokeWidth={1.75} />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={active >= 0 ? id + '-' + active : undefined}
            aria-label="搜索工作、规格、执行、仓库、成员或命令"
            data-testid="command-palette-input"
            placeholder="搜索工作、规格、执行或输入命令..."
            value={query}
            onChange={(e) => update(e.target.value)}
          />
          <button type="button" className="kbd-cap" aria-label="ESC 关闭命令面板" onClick={onClose}>
            ESC
          </button>
        </header>
        <div id={id} ref={list} role="listbox" aria-label="命令与结果">
          {rows.map((row, i) => (
            <div role="presentation" key={i}>
              {(!i || rows[i - 1]?.section !== row.section) && (
                <div aria-hidden="true" className="fr-command-title">
                  {row.section ?? '切换团队与快捷操作'}
                </div>
              )}
              <button
                type="button"
                tabIndex={-1}
                role="option"
                id={id + '-' + i}
                data-testid={row.testId}
                aria-selected={i === active}
                onMouseMove={() => setSelected(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execute(row)}
              >
                {row.icon ?? <Search size={16} />}
                <span>{row.label}</span>
                <small>{row.hint}</small>
              </button>
            </div>
          ))}
        </div>
        <footer>
          <span>↑↓ 选择 · Enter 执行</span>
          <span>共 {rows.length} 项</span>
        </footer>
      </section>
    </div>
  );
}

export interface SearchResultsPageProps {
  readonly state: WorkbenchStateSnapshot;
  readonly actions: WorkbenchActions;
  readonly initialQuery?: string;
  readonly onNavigate: (path: string) => void;
}

export function SearchResultsPage({ state, actions, initialQuery = '', onNavigate }: SearchResultsPageProps) {
  const [query, setQuery] = useState(initialQuery);
  const [selectedType, setSelectedType] = useState<SearchEntityType | 'all'>('all');

  const effectiveQuery = query.trim();
  const { rows: results, recent } = useSearch(state, effectiveQuery);
  const matched = selectedType === 'all' ? results : results.filter((i) => i.entityType === selectedType);
  const grouped = useMemo(() => groupByType(matched), [matched]);

  return (
    <div data-testid="page-search-results" style={{ display: 'grid', gap: 'var(--fasrun-space-4)', maxWidth: '960px' }}>
      <header style={{ display: 'grid', gap: '4px' }}>
        <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
          统一搜索
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
          当前范围：{state.orgName} · {state.teamName}；基于 PostgreSQL pg_trgm
          元数据索引，仅展示有权查看且不在内容排除范围内的对象
        </p>
      </header>

      {!effectiveQuery && state.searchRemote && recent.recentQueries.length > 0 && (
        <div>
          最近搜索{' '}
          {recent.recentQueries.map((item) => (
            <Button key={item.id} variant="ghost" onClick={() => setQuery(item.queryText ?? '')}>
              {item.queryText}
            </Button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (effectiveQuery) actions.recordSearchQuery(effectiveQuery);
        }}
        style={{ display: 'flex', gap: '8px' }}
      >
        <input
          type="search"
          aria-label="跨领域搜索输入框"
          data-testid="search-page-input"
          placeholder="输入工作编号（SF-1051）、规格编号（R-entry-005）或中文标题关键词..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{
            flex: 1,
            padding: '9px 12px',
            borderRadius: 'var(--fasrun-radius-md)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
            color: 'var(--fasrun-color-text-primary)',
            fontSize: '14px',
          }}
        />
        <Button type="submit" variant="primary">
          <Search size={14} aria-hidden="true" />
          <span>搜索</span>
        </Button>
      </form>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }} role="group" aria-label="按类型筛选">
        <button
          type="button"
          data-testid="search-filter-all"
          aria-pressed={selectedType === 'all'}
          onClick={() => setSelectedType('all')}
          style={filterChipStyle(selectedType === 'all')}
        >
          全部类型（
          <TabularNumber value={matched.length} />）
        </button>
        {SEARCH_ENTITY_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            data-testid={`search-filter-${type}`}
            aria-pressed={selectedType === type}
            onClick={() => setSelectedType(type)}
            style={filterChipStyle(selectedType === type)}
          >
            {SEARCH_TYPE_LABELS[type]}
          </button>
        ))}
      </div>

      {grouped.length === 0 ? (
        <Card title="未找到匹配结果">
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
            请尝试调整关键词或切换组织/团队范围。受内容排除或无权查看的对象不会出现在结果中。
          </p>
        </Card>
      ) : (
        <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
          {grouped.map((group) => (
            <Card
              key={group.entityType}
              title={`${SEARCH_TYPE_LABELS[group.entityType]}（${group.items.length}）`}
              testId={`search-results-group-${group.entityType}`}
            >
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
                {group.items.map((item) => (
                  <li key={`${item.entityType}:${item.entityId}`}>
                    <button
                      type="button"
                      onClick={() => {
                        actions.recordEntityVisit(item.entityType, item.entityId, `${item.code} ${item.title}`);
                        onNavigate(item.path ?? '/');
                      }}
                      style={paletteRowStyle}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <TabularNumber value={item.code} />
                        <span style={{ fontWeight: 500 }}>{item.title}</span>
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>{item.status}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

const paletteRowStyle: React.CSSProperties = {
  width: '100%',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '12px',
  padding: '8px 10px',
  borderRadius: 'var(--fasrun-radius-md)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
  cursor: 'pointer',
  textAlign: 'left',
};

function filterChipStyle(active: boolean): React.CSSProperties {
  return {
    padding: '5px 12px',
    borderRadius: 'var(--fasrun-radius-full)',
    border: '1px solid var(--fasrun-color-border)',
    backgroundColor: active ? 'var(--fasrun-color-accent)' : 'var(--fasrun-color-surface)',
    color: active ? 'var(--fasrun-color-accent-contrast)' : 'var(--fasrun-color-text-primary)',
    fontSize: '12px',
    fontWeight: active ? 600 : 400,
    cursor: 'pointer',
  };
}
