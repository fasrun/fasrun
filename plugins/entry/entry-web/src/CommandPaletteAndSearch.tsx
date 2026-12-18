// B18 Command Palette (⌘K) and Full Search Results Page (SF-7 T008, D-5, D-8, R-entry-005, 1.6 Figma 搜索).
import { useMemo, useState } from 'react';
import { SEARCH_ENTITY_TYPES, type SearchEntityType } from '@fasrun/plugin-entry-common';
import { Button, Card, Search, TabularNumber, X } from '@fasrun/ui';
import type { WorkbenchActions, WorkbenchSearchCorpusItem, WorkbenchStateSnapshot } from './types.js';

export const SEARCH_TYPE_LABELS: Readonly<Record<SearchEntityType, string>> = {
  work: '工作',
  execution: '执行',
  spec: '规格条目',
  repo: '仓库',
  member: '成员',
  page: '页面与命令',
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

export interface CommandPaletteModalProps {
  readonly commands?: readonly { label: string; run: () => void }[];
  readonly open: boolean;
  readonly state: WorkbenchStateSnapshot;
  readonly actions: WorkbenchActions;
  readonly canCreateWork: boolean;
  readonly onClose: () => void;
  readonly onNavigate: (path: string) => void;
  readonly onSubmitFullSearch: (query: string) => void;
  readonly onCreateWork?: () => void;
}

export function CommandPaletteModal({
  open,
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

  const grouped = useMemo(() => groupByType(filterCorpus(state.searchCorpus, query)), [state.searchCorpus, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="全局命令面板与统一搜索"
      data-testid="command-palette-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
          return;
        }
        if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
        const options = Array.from(
          e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled):not([aria-label="关闭命令面板"])'),
        );
        if (!options.length) return;
        e.preventDefault();
        const current = options.indexOf(e.target as HTMLElement);
        const next = e.key === 'ArrowDown' ? current + 1 : current <= 0 ? options.length - 1 : current - 1;
        options[next % options.length]?.focus();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1100,
        backgroundColor: 'rgba(15, 23, 42, 0.5)',
        display: 'grid',
        placeItems: 'start center',
        paddingTop: '10vh',
        paddingInline: '16px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '640px',
          borderRadius: 'var(--fasrun-radius-lg)',
          border: '1px solid var(--fasrun-color-border)',
          backgroundColor: 'var(--fasrun-color-surface)',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
          overflow: 'hidden',
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = query.trim();
            if (trimmed) {
              actions.recordSearchQuery(trimmed);
              onSubmitFullSearch(trimmed);
              onClose();
            }
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 14px',
            borderBottom: '1px solid var(--fasrun-color-border)',
          }}
        >
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            autoFocus
            aria-label="搜索工作、规格、执行、仓库、成员或命令"
            data-testid="command-palette-input"
            placeholder="搜索编号或中文标题（如 SF-1051、脱敏、R-entry-005）… 回车进入结果页"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              backgroundColor: 'transparent',
              color: 'var(--fasrun-color-text-primary)',
              fontSize: '14px',
            }}
          />
          <Button variant="ghost" aria-label="关闭命令面板" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </Button>
        </form>
        <div
          style={{ display: 'flex', flexWrap: 'wrap', gap: 4, maxHeight: '20vh', overflowY: 'auto', paddingInline: 12 }}
        >
          {commands
            .filter((c) => c.label.includes(query.trim()))
            .map((c) => (
              <Button
                key={c.label}
                variant="ghost"
                onClick={() => {
                  onClose();
                  c.run();
                }}
              >
                {c.label}
              </Button>
            ))}
        </div>

        <div
          style={{
            maxHeight: '420px',
            overflowY: 'auto',
            padding: 'var(--fasrun-space-3)',
            display: 'grid',
            gap: 'var(--fasrun-space-3)',
          }}
        >
          {query.trim().length === 0 ? (
            <>
              {canCreateWork ? (
                <div style={{ display: 'grid', gap: '6px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--fasrun-color-text-muted)' }}>
                    快捷命令
                  </div>
                  <button
                    type="button"
                    data-testid="cmd-create-work"
                    onClick={() => {
                      onCreateWork?.();
                      onClose();
                    }}
                    style={paletteRowStyle}
                  >
                    <span>+ 发起工作</span>
                    <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>work.create</span>
                  </button>
                </div>
              ) : null}

              <div style={{ display: 'grid', gap: '6px' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--fasrun-color-text-muted)' }}>
                  最近搜索（仅本人可见）
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {state.recentSearch.recentQueries.map((rq) => (
                    <button
                      key={rq.id}
                      type="button"
                      onClick={() => setQuery(rq.queryText ?? '')}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        border: '1px solid var(--fasrun-color-border)',
                        backgroundColor: 'var(--fasrun-color-surface-elevated)',
                        color: 'var(--fasrun-color-text-primary)',
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      {rq.queryText}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gap: '6px' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--fasrun-color-text-muted)' }}>
                  最近访问
                </div>
                {state.recentSearch.recentVisits.map((rv) => (
                  <button
                    key={rv.id}
                    type="button"
                    onClick={() => {
                      onNavigate('/todos');
                      onClose();
                    }}
                    style={paletteRowStyle}
                  >
                    <span>{rv.entityTitle}</span>
                    <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                      {rv.entityType ? SEARCH_TYPE_LABELS[rv.entityType] : ''}
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : grouped.length === 0 ? (
            <div
              style={{
                padding: '16px',
                textAlign: 'center',
                fontSize: '13px',
                color: 'var(--fasrun-color-text-muted)',
              }}
            >
              未在当前授权范围找到「{query}」的元数据匹配结果。
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.entityType} data-search-group={group.entityType} style={{ display: 'grid', gap: '4px' }}>
                <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--fasrun-color-text-muted)' }}>
                  {SEARCH_TYPE_LABELS[group.entityType]}（<TabularNumber value={group.items.length} />）
                </div>
                {group.items.map((item) => (
                  <button
                    key={`${item.entityType}:${item.entityId}`}
                    type="button"
                    onClick={() => {
                      actions.recordEntityVisit(item.entityType, item.entityId, `${item.code} ${item.title}`);
                      onNavigate(item.path ?? '/search');
                      onClose();
                    }}
                    style={paletteRowStyle}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                      <TabularNumber value={item.code} />
                      <span>{item.title}</span>
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>{item.status}</span>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>

        <div
          style={{
            padding: '8px 14px',
            borderTop: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface-elevated)',
            fontSize: '11px',
            color: 'var(--fasrun-color-text-muted)',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>仅索引元数据（编号、标题、状态），严禁索引工单正文与源代码</span>
          <span>按 Enter 查看全部结果</span>
        </div>
      </div>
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
  const matched = useMemo(
    () =>
      effectiveQuery
        ? filterCorpus(state.searchCorpus, effectiveQuery, selectedType === 'all' ? undefined : [selectedType])
        : state.searchCorpus.filter((i) => (selectedType === 'all' ? true : i.entityType === selectedType)),
    [state.searchCorpus, effectiveQuery, selectedType],
  );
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
              data-testid={`search-results-group-${group.entityType}`}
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
