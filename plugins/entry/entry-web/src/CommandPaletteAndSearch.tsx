import searchCss from './Search.module.css';
import {
  PageHeader,
  Button,
  Input,
  Dialog,
  overflowTooltip,
  ExecutionSpinner,
  ArrowLeft,
  Search,
  XCircle,
  Plus,
  WORK_STATUS_META,
  EXECUTION_STATUS_META,
} from '@fasrun/ui';
// B18 Command Palette (⌘K) and Full Search Results Page (SF-7 T008, D-5, D-8, R-entry-005, 1.6 Figma 搜索).
import { type ReactNode, useEffect, useId, useRef, useMemo, useState } from 'react';
import { SEARCH_ENTITY_TYPES, type SearchEntityType } from '@fasrun/plugin-entry-common';
import type { WorkbenchActions, WorkbenchSearchCorpusItem, WorkbenchStateSnapshot } from './types.js';

function useSearch(state: WorkbenchStateSnapshot, q: string) {
  const { searchRemote, loadRecent } = state;
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState<{
    query: string;
    revision: number;
    failed?: boolean;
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
              if (!signal.aborted) setResult({ query: q, revision, rows, scope: searchRemote });
            })
            .catch(() => {
              if (!signal.aborted) setResult({ query: q, revision, rows: [], scope: searchRemote, failed: true });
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
  }, [q, searchRemote, loadRecent, revision]);
  const current =
    result && result.scope === searchRemote && result.query === q && result.revision === revision ? result : undefined;
  return {
    retry: () => refresh((n) => n + 1),
    loading: !!searchRemote && !!q && !current,
    failed: !!current?.failed,
    rows: searchRemote ? (current?.rows ?? []) : q ? filterCorpus(state.searchCorpus, q) : state.searchCorpus,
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

function recentTerms(history: WorkbenchStateSnapshot['recentSearch']) {
  return [
    ...new Set(history.recentQueries.map((row) => row.queryText?.trim()).filter((text): text is string => !!text)),
  ];
}
function RecentSearchTags({
  terms,
  select,
  palette,
}: {
  terms: string[];
  select: (term: string) => void;
  palette?: {
    id: string;
    start: number;
    active: number;
    highlight: (index: number) => void;
  };
}) {
  if (!terms.length) return null;
  const label = '最近搜索（仅本人可见）';
  return (
    <div className={['fr-recent-search', searchCss['recent']].join(' ')} role="group" aria-label={label}>
      <div className="fr-command-title" aria-hidden="true">
        {label}
      </div>
      <div className="fr-recent-tags">
        {terms.map((term, n) => {
          const index = (palette?.start ?? 0) + n;
          return (
            <Button
              variant="rimless"
              embedded
              key={term}
              type="button"
              {...(palette && {
                id: palette.id + '-' + index,
                role: 'option',
                tabIndex: -1,
                'aria-selected': index === palette.active,
                onMouseMove: () => palette.highlight(index),
              })}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => select(term)}
            >
              <span ref={overflowTooltip}>{term}</span>
            </Button>
          );
        })}
      </div>
    </div>
  );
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
  const terms = q ? [] : recentTerms(history);
  const count = rows.length + terms.length;
  const active = Math.min(selected, count - 1);
  return (
    <Dialog
      large
      layout="panel"
      title="全局命令面板与统一搜索"
      className="fr-palette"
      testId="command-palette-modal"
      onClose={onClose}
    >
      <section
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.target !== input.current || !count) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            const row = rows[active];
            if (row) execute(row);
            else {
              const term = terms[active - rows.length];
              if (term) update(term);
            }
            return;
          }
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + count) % count;
          setSelected(next);
          list.current?.querySelectorAll('[role=option]')[next]?.scrollIntoView?.({ block: 'nearest' });
        }}
      >
        <header>
          <Search size={16} strokeWidth={1.75} />
          <Input
            variant="embedded"
            ref={input}
            data-initial-focus=""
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
          <Button
            variant="rimless"
            embedded
            type="button"
            className="kbd-cap"
            aria-label="ESC 关闭命令面板"
            onClick={onClose}
          >
            ESC
          </Button>
        </header>
        <div id={id} ref={list} role="listbox" aria-label="命令与结果">
          {rows.map((row, i) => (
            <div role="presentation" key={i}>
              {(!i || rows[i - 1]?.section !== row.section) && (
                <div aria-hidden="true" className="fr-command-title">
                  {row.section ?? '切换团队与快捷操作'}
                </div>
              )}
              <Button
                variant="rimless"
                embedded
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
              </Button>
            </div>
          ))}
          <RecentSearchTags
            terms={terms}
            select={update}
            palette={{ id, start: rows.length, active, highlight: setSelected }}
          />
        </div>
        <footer>
          <span>↑↓ 选择 · Enter 执行</span>
          <span>共 {count} 项</span>
        </footer>
      </section>
    </Dialog>
  );
}

export interface SearchResultsPageProps {
  readonly state: WorkbenchStateSnapshot;
  readonly actions: WorkbenchActions;
  readonly initialQuery?: string;
  readonly onNavigate: (path: string) => void;
  readonly onBack?: (() => void) | undefined;
}

const categories = [
  ['工作管理', ['work', 'execution', 'todo', 'observation', 'proposal']],
  ['知识库管理', ['spec', 'repo', 'drift']],
  ['执行环境', ['node', 'connector', 'template', 'review']],
  ['工作台', ['member', 'page']],
] as const satisfies readonly (readonly [string, readonly SearchEntityType[]])[];

const statusLabels = new Map(
  [...Object.values(WORK_STATUS_META), ...Object.values(EXECUTION_STATUS_META)].map(({ code, label }) => [code, label]),
);
function resultStatus(item: WorkbenchSearchCorpusItem) {
  return item.entityType === 'work' || item.entityType === 'execution'
    ? (statusLabels.get(item.status) ?? item.status)
    : item.status;
}

function highlight(text: string, query: string) {
  if (!query) return text;
  const parts: ReactNode[] = [];
  let start = 0;
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  for (const match of text.matchAll(pattern)) {
    parts.push(text.slice(start, match.index), <mark key={match.index}>{match[0]}</mark>);
    start = match.index + match[0].length;
  }
  return (
    <>
      {parts}
      {text.slice(start)}
    </>
  );
}

export function SearchResultsPage({ state, actions, initialQuery = '', onNavigate, onBack }: SearchResultsPageProps) {
  const [query, setQuery] = useState(initialQuery);
  const [selectedType, setSelectedType] = useState<SearchEntityType | 'all'>('all');
  const input = useRef<HTMLInputElement>(null);
  const effectiveQuery = query.trim();
  const { rows, recent, loading, failed, retry } = useSearch(state, effectiveQuery);
  const groups = useMemo(() => (effectiveQuery ? groupByType(rows) : []), [effectiveQuery, rows]);
  const shown = groups.filter((group) => selectedType === 'all' || group.entityType === selectedType);
  function update(value: string) {
    setQuery(value);
    setSelectedType('all');
  }
  function clear() {
    update('');
    input.current?.focus();
  }
  function filter(type: SearchEntityType | 'all') {
    const count =
      type === 'all'
        ? effectiveQuery
          ? rows.length
          : 0
        : (groups.find((g) => g.entityType === type)?.items.length ?? 0);
    return (
      <Button
        variant="rimless"
        embedded
        key={type}
        type="button"
        data-testid={'search-filter-' + type}
        aria-pressed={selectedType === type}
        onClick={() => setSelectedType(type)}
      >
        {type === 'all' ? '全部类型' : SEARCH_TYPE_LABELS[type]}
        <span>{loading || failed ? '—' : count}</span>
      </Button>
    );
  }
  return (
    <section
      className={['fr-advanced-search', searchCss['page']].join(' ')}
      data-testid="page-search-results"
      aria-label="高级搜索"
    >
      <header>
        <PageHeader.Title>
          <Button
            variant="rimless"
            embedded
            className="as-back"
            type="button"
            aria-label="返回上一页"
            onClick={onBack ?? (() => onNavigate('/'))}
          >
            <ArrowLeft size={16} strokeWidth={2.5} />
          </Button>
          高级搜索
        </PageHeader.Title>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (!effectiveQuery) return input.current?.focus();
            actions.recordSearchQuery(effectiveQuery);
            if (state.searchRemote && !loading) retry();
          }}
        >
          <div className="as-input field-frame">
            <Search size={17} aria-hidden="true" />
            <Input
              variant="embedded"
              ref={input}
              type="search"
              aria-label="跨领域搜索输入框"
              data-testid="search-page-input"
              placeholder="搜索工作、规格、仓库或成员"
              value={query}
              onChange={(e) => update(e.target.value)}
            />
            {query && (
              <Button variant="rimless" embedded type="button" aria-label="清空搜索" onClick={clear}>
                <XCircle size={16} />
              </Button>
            )}
          </div>
          <Button variant="primary" embedded type="submit">
            搜索
          </Button>
        </form>
      </header>
      <div className="as-body">
        <nav aria-label="按类型筛选">
          {filter('all')}
          {categories.map(([name, types]) => (
            <div key={name}>
              <h2>{name}</h2>
              {types.map(filter)}
            </div>
          ))}
        </nav>
        <div className="as-results" key={JSON.stringify([effectiveQuery, selectedType])} aria-busy={loading}>
          {!shown.length ? (
            <div className="as-empty" role="status">
              <Search size={38} strokeWidth={1.5} aria-hidden="true" />
              {loading ? (
                <strong>正在搜索…</strong>
              ) : failed ? (
                <>
                  <strong>搜索失败</strong>
                  <p>请检查网络连接后重试。</p>
                  <Button variant="rimless" embedded type="button" onClick={retry}>
                    重新搜索
                  </Button>
                </>
              ) : !effectiveQuery ? (
                <>
                  <strong>输入关键词开始搜索</strong>
                  <p>可以按编号或名称查找工作、规格和仓库。</p>
                  <RecentSearchTags terms={recentTerms(recent)} select={update} />
                </>
              ) : groups.length ? (
                <>
                  <strong>当前分类没有匹配结果</strong>
                  <p>其他分类中有 {rows.length} 条匹配结果。</p>
                  <Button variant="rimless" embedded type="button" onClick={() => setSelectedType('all')}>
                    查看全部结果
                  </Button>
                </>
              ) : (
                <>
                  <strong>未找到匹配结果</strong>
                  <p>请检查关键词，或尝试更短的编号或名称。</p>
                  <Button variant="rimless" embedded type="button" onClick={clear}>
                    清空关键词
                  </Button>
                </>
              )}
            </div>
          ) : (
            shown.map((group) => (
              <ul
                key={group.entityType}
                aria-label={SEARCH_TYPE_LABELS[group.entityType]}
                data-testid={'search-results-group-' + group.entityType}
              >
                {group.items.map((item) => (
                  <li key={item.entityId}>
                    <Button
                      variant="rimless"
                      embedded
                      type="button"
                      onClick={() => {
                        actions.recordEntityVisit(item.entityType, item.entityId, item.code + ' ' + item.title);
                        onNavigate(item.path ?? '/');
                      }}
                    >
                      <strong>{highlight(item.title || item.code, effectiveQuery)}</strong>
                      {item.code && item.code !== item.title && (
                        <span>
                          {SEARCH_TYPE_LABELS[item.entityType]}编号：{highlight(item.code, effectiveQuery)}
                        </span>
                      )}
                      <small>
                        {[SEARCH_TYPE_LABELS[item.entityType], item.repo, item.capability].filter(Boolean).join(' · ')}
                        {item.status && (
                          <>
                            {' '}
                            ·{' '}
                            {((item.entityType === 'work' && item.status === 'executing') ||
                              (item.entityType === 'execution' && item.status === 'running')) && (
                              <ExecutionSpinner inline />
                            )}
                            {resultStatus(item)}
                          </>
                        )}
                      </small>
                    </Button>
                  </li>
                ))}
              </ul>
            ))
          )}
          {shown.length > 0 && (
            <p className="as-results-end">
              {selectedType === 'all' ? '已展示本次返回的全部搜索结果' : '已展示当前分类的搜索结果'}
              ，部分内容可能因权限限制未显示。
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
