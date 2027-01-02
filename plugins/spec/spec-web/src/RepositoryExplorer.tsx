import {
  FormError,
  TabBar,
  Progress,
  Button,
  DataTable,
  Input,
  ListPageHeader,
  ChevronDown,
  Search,
  Select,
} from '@fasrun/ui';
import { WorkLink } from './Lifecycle.js';
import { SpecPager, useSpecPagination } from './SpecPager.js';
import { useLayoutEffect, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SpecRepoSummary, SpecSearchHit } from '@fasrun/plugin-spec-common';
import type { CatalogSource, RepositorySpecsProps, SpecWebStateSnapshot } from './types.js';
import type { CurrentSpecsPageProps } from './CurrentSpecsPage.js';

type Detail = Awaited<ReturnType<CatalogSource['load']>>;
function toState(
  { catalog, drifts }: Detail,
  summary: SpecRepoSummary,
  orgId: string,
  orgName: string,
): SpecWebStateSnapshot {
  return {
    orgId,
    orgName,
    repo: catalog.repo,
    branch: catalog.branch,
    preConfirmCapabilities: catalog.preConfirmCapabilities,
    mainline: catalog.mainline,
    lifecycle: catalog.lifecycle,
    traceVerified: catalog.traceVerified === true,
    requirements: catalog.capabilities.flatMap((c) =>
      c.requirements.map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        repo: catalog.repo,
        specPath: c.specPath,
        capability: c.capability,
        capabilityLabel: c.capability,
        updatedAt: summary.lastSyncedAt ?? '',
        status:
          catalog.traceVerified && r.scenarios.length && r.scenarios.every((sc) => sc.traceStatus === 'covered')
            ? 'verified'
            : 'synced',
        scenarios: r.scenarios.map((sc) => ({
          id: sc.id,
          title: sc.title,
          body: sc.body,
          given: '',
          when: '',
          then: '',
          traceStatus: catalog.traceVerified ? sc.traceStatus : 'unchecked',
          testFiles: sc.testFiles,
          tracedTestIds: sc.testCaseIds ?? [],
        })),
      })),
    ),
    drifts: drifts.map((d) => ({
      ...d,
      requirementId: d.requirementId ?? undefined,
      fixWorkId: d.linkedWorkId,
      affectedPath:
        typeof d.evidence.specPath === 'string'
          ? d.evidence.specPath
          : typeof d.evidence.file === 'string'
            ? d.evidence.file
            : d.capability,
    })),
  };
}
function message(e: unknown) {
  return e instanceof Error ? e.message : '请求失败，请重试。';
}

const unavailable = 'spec.trace_unavailable';
function failure(e: unknown) {
  return e && typeof e === 'object' && 'code' in e && e.code === unavailable ? unavailable : message(e);
}

type PickRepo = (repo: string, target?: SpecSearchHit) => void;
function Switcher({ rows, active, pick }: { rows: readonly SpecRepoSummary[]; active: string; pick: PickRepo }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const anchor = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    setFilter('');
  }
  return (
    <div
      className="repo-switch"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          close();
          anchor.current?.focus();
        }
      }}
    >
      <Button
        variant="rimless"
        embedded
        className="btn btn-outline"
        ref={anchor}
        aria-label={'切换仓库 · ' + (active || '全部仓库概览')}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {active || '全部仓库概览'} <ChevronDown size={14} />
      </Button>
      {open && (
        <div className="repo-picker">
          <div className="spec-search field-frame field-search">
            <Search size={15} />
            <Input
              variant="embedded"
              aria-label="搜索并切换仓库"
              placeholder="搜索仓库"
              ref={(node) => {
                node?.focus();
              }}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <div className="repo-options">
            <Button
              variant="rimless"
              embedded
              onClick={() => {
                pick('');
                close();
              }}
            >
              全部仓库概览
            </Button>
            {rows
              .filter((r) => r.repo.toLowerCase().includes(filter.trim().toLowerCase()))
              .map((r) => (
                <Button
                  variant="rimless"
                  embedded
                  key={r.repo}
                  aria-pressed={active === r.repo}
                  onClick={() => {
                    pick(r.repo);
                    close();
                  }}
                >
                  {r.repo}
                </Button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
function Coverage({ covered, total, compact = false }: { covered: number; total: number; compact?: boolean }) {
  if (!total) return <span className="muted">—</span>;
  return (
    <span className="spec-meter">
      <Progress aria-label="追溯覆盖率" max={total} value={covered} />
      <strong>{Math.round((100 * covered) / total)}%</strong> {!compact && '(' + covered + '/' + total + ')'}
    </span>
  );
}
const checks = ['全部', '有待处理漂移', '未完成追溯核对', '主干有失败'];
function Overview({
  teamFilter,
  heading,
  switcher,
  controls,
  orgName,
  rows,
  teams,
  onOpenRepo,
  pick,
}: {
  teamFilter?: ReactNode;
  heading: ReactNode;
  switcher: ReactNode;
  controls: ReactNode;
  rows: readonly SpecRepoSummary[];
  orgName: string;
  teams: RepositorySpecsProps['teamNames'];
  onOpenRepo: RepositorySpecsProps['onOpenRepo'];
  pick: PickRepo;
}) {
  const [term, setTerm] = useState('');
  const [sort, setSort] = useState('drifts');
  const [team, setTeam] = useState('');
  const [filter, setFilter] = useState(() =>
    new URLSearchParams(window.location.search).get('tab') === 'drifts' ? 1 : 0,
  );
  const verified = rows.filter((r) => r.traceVerified);
  const sum = (
    key: 'scenarioCount' | 'requirementCount' | 'openDriftCount' | 'highDriftCount' | 'coveredScenarioCount',
    data = rows,
  ) => data.reduce((n, r) => n + (r[key] ?? 0), 0);
  const teamIds = [...new Set(rows.map((r) => r.teamId ?? '-'))];

  const pagination = useSpecPagination();
  const { page, setPage, size } = pagination;
  const filtered = rows
    .filter(
      (r) =>
        (!team || (r.teamId ?? '-') === team) &&
        [true, r.openDriftCount > 0, !r.traceVerified, r.mainlineFailed][filter],
    )
    .filter((r) =>
      [r.repo, teams.get(r.teamId ?? '') ?? ''].some((text) => text.toLowerCase().includes(term.trim().toLowerCase())),
    )
    .sort((a, b) => {
      const diff =
        sort === 'drifts'
          ? b.openDriftCount - a.openDriftCount
          : sort === 'synced'
            ? (b.lastSyncedAt ?? '').localeCompare(a.lastSyncedAt ?? '')
            : 0;
      return diff || a.repo.localeCompare(b.repo);
    });
  const start = page * size;
  return (
    <>
      <ListPageHeader
        caption={heading}
        tabs={
          <TabBar label="仓库视图" className="page-tabs-nav" variant="page" selectionMode="toggle">
            {checks.map((name, index) => (
              <TabBar.Item
                key={name}
                className={'df-pill' + (filter === index ? ' active' : '')}
                selected={filter === index}
                onClick={() => {
                  setPage(0);
                  setFilter(index);
                }}
              >
                {name}
              </TabBar.Item>
            ))}
          </TabBar>
        }
        actions={switcher}
        total={<>共 {filtered.length} 个仓库</>}
      >
        {controls}
      </ListPageHeader>
      <section className="repo-overview">
        <div className="health-cards fr-list-stats">
          <article>
            <header>
              接入规格仓库<span className="pill pill-muted">{orgName}</span>
            </header>
            <div>
              <strong>{rows.length}</strong> {verified.length} 个已完成追溯核对 ·{' '}
              {Math.round((100 * verified.length) / (rows.length || 1))}%
            </div>
          </article>
          <article>
            <header>
              现行需求与 BDD 场景<span className="pill pill-blue">Living Specs</span>
            </header>
            <div>
              <strong>{sum('requirementCount')}</strong> 需求 · {sum('scenarioCount')} 个场景
            </div>
          </article>
          <article>
            <header>
              整体测试用例追溯率
              <span className="pill pill-muted">
                {sum('coveredScenarioCount')}/{sum('scenarioCount')}
              </span>
            </header>
            <Coverage compact covered={sum('coveredScenarioCount')} total={sum('scenarioCount')} />
          </article>
          <article>
            <header>
              待处理规格漂移
              <span className="pill pill-red">
                高危 {rows.every((r) => r.highDriftCount !== undefined) ? sum('highDriftCount') : '—'}
              </span>
            </header>
            <div>
              <strong>{sum('openDriftCount')}</strong> 条需人工确认
            </div>
          </article>
        </div>
        <div className="spec-toolbar">
          <h2>全部仓库概览</h2>
          {teamFilter ?? (
            <Select
              aria-label="所属团队"
              value={team}
              onValueChange={(val) => {
                setTeam(val);
                setPage(0);
              }}
            >
              <option value="">全部团队</option>
              {teamIds.map((t) => (
                <option key={t} value={t}>
                  {t === '-' ? '未绑定团队' : (teams.get(t) ?? t)}
                </option>
              ))}
            </Select>
          )}
          <div className="spec-search field-frame field-search">
            <Search size={15} />
            <Input
              variant="embedded"
              aria-label="搜索仓库"
              placeholder="搜索仓库名称或团队"
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                setPage(0);
              }}
            />
          </div>
          <Select
            aria-label="仓库排序"
            value={sort}
            onValueChange={(value) => {
              setSort(value);
              setPage(0);
            }}
          >
            <option value="drifts">有漂移优先</option>
            <option value="synced">最近同步</option>
            <option value="name">名称</option>
          </Select>
        </div>
        <div
          className="repo-table"

          key={JSON.stringify([page, size, sort, term])}
          tabIndex={0}
          role="region"
          aria-label="仓库摘要"
        >
          <DataTable>
            <thead>
              <tr>
                {['仓库', '所属团队', '能力域', '需求 / 场景', '追溯覆盖率', '待处理漂移', '最近同步'].map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.slice(start, start + size).map((r) => (
                <tr key={r.repo} onClick={() => pick(r.repo)}>
                  <td>
                    <Button variant="rimless" embedded className="locate-link">
                      {r.repo}
                    </Button>
                  </td>
                  <td>{r.teamId ? (teams.get(r.teamId) ?? r.teamId) : '未绑定团队'}</td>
                  <td>{r.capabilityCount}</td>
                  <td>
                    {r.requirementCount} / {r.scenarioCount}
                  </td>
                  <td>
                    {r.traceVerified ? (
                      <Coverage covered={r.coveredScenarioCount} total={r.scenarioCount} />
                    ) : (
                      <span className="muted" title="进入仓库执行漂移核对，采集测试追溯">
                        尚未核对
                        {onOpenRepo && (
                          <Button
                            variant="rimless"
                            embedded
                            className="locate-link"
                            onClick={(event) => {
                              event.stopPropagation();
                              onOpenRepo(r.repo);
                            }}
                          >
                            前往仓库同步 ↗
                          </Button>
                        )}
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={r.openDriftCount ? 'pill pill-warn' : 'pill pill-muted'}>
                      {!r.traceVerified && !r.openDriftCount ? '—' : r.openDriftCount}
                    </span>
                  </td>
                  <td>{r.lastSyncedAt ? new Date(r.lastSyncedAt).toLocaleString('zh-CN', { hour12: false }) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          {!filtered.length && <div className="empty">没有匹配的仓库</div>}
        </div>
        <SpecPager {...pagination} total={filtered.length} unit="个仓库" />
      </section>
    </>
  );
}
function SearchResults({ source, q, pick }: { source: CatalogSource; q: string; pick: PickRepo }) {
  const pagination = useSpecPagination();
  const { page, size } = pagination;
  const offset = page * size;
  const [result, setResult] = useState<Awaited<ReturnType<CatalogSource['search']>>>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void source.search(q, offset, controller.signal, size).then(
        (data) => {
          if (!controller.signal.aborted) setResult(data);
        },
        (e: unknown) => {
          if (!controller.signal.aborted) setError(message(e));
        },
      );
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [source, q, offset, size]);
  if (error) return <FormError as="div">{error}</FormError>;
  if (!result) return <div role="status">正在检索全部仓库…</div>;
  return (
    <section className="repo-overview">
      <div className="spec-toolbar">
        <h2>找到 {result.total} 条需求</h2>
      </div>
      <div className="spec-results">
        {result.items.map((hit) => (
          <Button
            variant="rimless"
            embedded
            className="spec-hit"
            key={JSON.stringify([hit.repo, hit.specPath, hit.requirementId])}
            onClick={() => pick(hit.repo, hit)}
          >
            <span className="pill pill-info">{hit.repo}</span>{' '}
            <strong>
              {hit.requirementId} · {hit.title}
            </strong>
            <div>
              {hit.capability} · {hit.snippet}
            </div>
          </Button>
        ))}
      </div>
      <SpecPager
        {...pagination}
        total={result.total}
        setPage={(n) => {
          pagination.setPage(n);
          setResult(undefined);
        }}
      />
    </section>
  );
}

export function RepositoryExplorer({
  teamFilter,
  orgId,
  orgName,
  source,
  onExecuteTask,
  summaries,
  teamNames,
  canCreateFixWork,
  heading,
  renderDetail,
  onOpenRepo,
}: RepositorySpecsProps & { heading: ReactNode; renderDetail: (props: CurrentSpecsPageProps) => ReactNode }) {
  const [rows, setRows] = useState(summaries);
  const [repo, setRepo] = useState(
    () =>
      summaries.find((s) => s.repo === new URLSearchParams(window.location.search).get('repo'))?.repo ??
      (summaries.length === 1 ? summaries[0]!.repo : ''),
  );
  const [target, setTarget] = useState<SpecSearchHit>();
  const [all, setAll] = useState(!repo);
  const [term, setTerm] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<ReactNode>();
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const row = rows.find((r) => r.repo === repo);
  const state = useMemo(
    () => (detail && row && detail.catalog.repo === row.repo ? toState(detail, row, orgId, orgName) : undefined),
    [detail, row, orgId, orgName],
  );
  const pending = useRef(false);
  const controller = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const current = new AbortController();
    controller.current = current;
    if (repo)
      void source.load(repo, current.signal).then(
        (data) => {
          if (!current.signal.aborted) setDetail(data);
        },
        (e: unknown) => {
          if (!current.signal.aborted) setError(failure(e));
        },
      );
    return () => current.abort();
  }, [repo, source, version]);
  function pick(next: string, hit?: SpecSearchHit) {
    if (pending.current) return;
    if (next !== repo) setDetail(undefined);
    setNotice('');
    setRepo(next);
    setTarget(hit);
    setTerm('');
    setAll(!next);
    setError('');
  }
  async function update(action: () => Promise<unknown>) {
    const signal = controller.current?.signal;
    if (!signal || signal.aborted || pending.current || !canCreateFixWork) return;
    pending.current = true;
    setNotice('');
    setBusy(true);
    setError('');
    let saved = false;
    try {
      await action();
      saved = true;
      const [fresh, summary] = await Promise.all([source.load(repo, signal), source.summary(signal)]);
      if (!signal.aborted) {
        setDetail(fresh);
        setRows(summary.items);
      }
    } catch (e) {
      if (!signal.aborted) setError(saved ? '操作已完成，请重新加载最新核对结果。' : failure(e));
      if (!saved) throw e;
    } finally {
      pending.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }
  const switcher = rows.length > 1 ? <Switcher rows={rows} active={repo} pick={pick} /> : null;
  const searchRef = useRef<HTMLInputElement>(null);
  const resumeTyping = useRef(false);
  useLayoutEffect(() => {
    if (resumeTyping.current) searchRef.current?.focus();
    resumeTyping.current = false;
  }, [term]);
  const controls = (
    <div className="fr-list-fields repo-controls">
      {repo || (all && term.trim()) ? teamFilter : null}
      {rows.length > 1 && (
        <div className="seg-density">
          {['当前仓库', '全部仓库'].map((label, index) => (
            <Button
              variant="rimless"
              embedded
              key={label}
              className={'seg-d-btn' + (all === !!index ? ' active' : '')}
              aria-pressed={all === !!index}
              disabled={!repo && !index}
              onClick={() => setAll(!!index)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
      <div className="search-wrap field-search">
        <Search size={15} />
        <Input
          variant="decorated"
          className="field-input"
          type="search"
          aria-label="搜索规格"
          aria-keyshortcuts="/"
          placeholder="搜索编号、标题、TC-* 或单测…"
          maxLength={256}
          value={term}
          ref={searchRef}
          onChange={(e) => {
            resumeTyping.current = true;
            setTerm(e.target.value);
          }}
        />
        {!term && (
          <kbd aria-hidden="true" className="kbd-cap">
            /
          </kbd>
        )}
      </div>
    </div>
  );
  const browsing = state && !(all && term.trim());
  return (
    <>
      {!browsing && (repo || (all && term.trim())) && (
        <ListPageHeader
          caption={heading}
          tabs={
            <div>
              <strong>{all && term.trim() ? '跨仓库搜索' : '现行规格'}</strong>
            </div>
          }
          actions={switcher}
          total={<>共 {rows.length} 个仓库</>}
        >
          {controls}
        </ListPageHeader>
      )}
      {error && (
        <FormError as="div">
          {error === unavailable ? (
            <>
              尚未采集完整测试追溯，请重新同步仓库后再核对。
              {onOpenRepo && (
                <Button variant="rimless" embedded className="locate-link" onClick={() => onOpenRepo(repo)}>
                  前往仓库同步 ↗
                </Button>
              )}
            </>
          ) : (
            error
          )}{' '}
          <Button
            variant="rimless"
            embedded
            className="btn btn-outline"
            onClick={() => {
              setError('');
              setVersion(version + 1);
            }}
          >
            重新加载
          </Button>
        </FormError>
      )}
      {notice && <div role="status">{notice}</div>}
      {busy && <div role="status">正在更新规格…</div>}
      {all && term.trim() ? (
        <SearchResults key={term} source={source} q={term.trim()} pick={pick} />
      ) : !repo ? (
        <Overview
          teamFilter={teamFilter}
          heading={heading}
          switcher={switcher}
          controls={controls}
          onOpenRepo={onOpenRepo}
          orgName={orgName}
          rows={rows}
          teams={teamNames}
          pick={pick}
        />
      ) : state ? (
        renderDetail({
          ...(onOpenRepo ? { onOpenRepo } : {}),
          state,
          controls,
          switcher,
          repositories: rows,
          pickRepo: pick,
          canCreateFixWork,
          target,
          localQuery: term,
          clearQuery: () => setTerm(''),
          actions: {
            ...(canCreateFixWork && row?.teamId && onExecuteTask
              ? { executeTask: (dir, task) => onExecuteTask(repo, row.teamId!, dir, task) }
              : {}),
            ...(canCreateFixWork && row?.teamId && source.archiveChange
              ? { archiveChange: (dir) => source.archiveChange!(repo, dir) }
              : {}),
            submit:
              source.submit && canCreateFixWork && row?.teamId && state.lifecycle?.revision
                ? (input) =>
                    update(async () => {
                      const saved = await source.submit!(input);
                      setNotice(
                        <>
                          规格变更已提交 <WorkLink workKey={saved.workKey} />
                          ，审批合并并同步后生效。
                        </>,
                      );
                    })
                : undefined,
            busy,
            scan: () => {
              void update(() => source.scan(repo)).catch(() => undefined);
            },
            ...(source.archivedDesigns ? { archivedDesigns: source.archivedDesigns } : {}),
            ...(source.dismissDrift
              ? { dismissDrift: (id, input) => update(() => source.dismissDrift!(id, input)) }
              : {}),
            ...(source.reopenDrift ? { reopenDrift: (id) => update(() => source.reopenDrift!(id)) } : {}),
            createDriftFixWork: (d, input) => update(() => source.createDriftFixWork(d.id, input)),
          },
        })
      ) : (
        !error && <div role="status">正在加载规格目录…</div>
      )}
    </>
  );
}
