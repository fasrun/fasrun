import { SpecPager, useSpecPagination } from './SpecPager.js';
import { useLayoutEffect, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SpecRepoSummary, SpecSearchHit } from '@fasrun/plugin-spec-common';
import { ChevronDown, Search, Select } from '@fasrun/ui';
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
      <button
        className="btn btn-outline"
        ref={anchor}
        aria-label={'切换仓库 · ' + (active || '全部仓库概览')}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {active || '全部仓库概览'} <ChevronDown size={14} />
      </button>
      {open && (
        <div className="repo-picker">
          <div className="spec-search">
            <Search size={15} />
            <input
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
            <button
              onClick={() => {
                pick('');
                close();
              }}
            >
              全部仓库概览
            </button>
            {rows
              .filter((r) => r.repo.toLowerCase().includes(filter.trim().toLowerCase()))
              .map((r) => (
                <button
                  key={r.repo}
                  aria-pressed={active === r.repo}
                  onClick={() => {
                    pick(r.repo);
                    close();
                  }}
                >
                  {r.repo}
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
function Overview({
  rows,
  teams,
  pick,
}: {
  rows: readonly SpecRepoSummary[];
  teams: RepositorySpecsProps['teamNames'];
  pick: PickRepo;
}) {
  const [team, setTeam] = useState('');
  const [term, setTerm] = useState('');
  const [sort, setSort] = useState('drifts');
  const pagination = useSpecPagination();
  const { page, setPage, size } = pagination;
  const filtered = rows
    .filter((r) => (!team || team === (r.teamId ?? '-')) && r.repo.toLowerCase().includes(term.trim().toLowerCase()))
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
    <section className="repo-overview">
      <div className="spec-toolbar">
        <h2>全部仓库概览</h2>
        <div className="spec-search">
          <Search size={15} />
          <input
            aria-label="搜索仓库"
            placeholder="搜索仓库名称"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <Select
          aria-label="所属团队"
          value={team}
          onValueChange={(value) => {
            setTeam(value);
            setPage(0);
          }}
        >
          <option value="">全部团队</option>
          {[...new Set(rows.map((r) => r.teamId))].map((id) => (
            <option key={id ?? '-'} value={id ?? '-'}>
              {id ? (teams.get(id) ?? id) : '未绑定团队'}
            </option>
          ))}
        </Select>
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
        key={JSON.stringify([page, size, sort, team, term])}
        tabIndex={0}
        role="region"
        aria-label="仓库摘要"
      >
        <table>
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
                  <button className="locate-link">{r.repo}</button>
                </td>
                <td>{r.teamId ? (teams.get(r.teamId) ?? r.teamId) : '未绑定团队'}</td>
                <td>{r.capabilityCount}</td>
                <td>
                  {r.requirementCount} / {r.scenarioCount}
                </td>
                <td>
                  {!r.traceVerified
                    ? '未核对（—）'
                    : r.scenarioCount
                      ? Math.round((100 * r.coveredScenarioCount) / r.scenarioCount) + '%'
                      : '—'}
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
        </table>
        {!filtered.length && <div className="empty">没有匹配的仓库</div>}
      </div>
      <SpecPager {...pagination} total={filtered.length} unit="个仓库" />
    </section>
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
  if (error) return <div role="alert">{error}</div>;
  if (!result) return <div role="status">正在检索全部仓库…</div>;
  return (
    <section className="repo-overview">
      <div className="spec-toolbar">
        <h2>找到 {result.total} 条需求</h2>
      </div>
      <div className="spec-results">
        {result.items.map((hit) => (
          <button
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
          </button>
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
  orgId,
  orgName,
  source,
  summaries,
  teamNames,
  canCreateFixWork,
  heading,
  renderDetail,
}: RepositorySpecsProps & { heading: ReactNode; renderDetail: (props: CurrentSpecsPageProps) => ReactNode }) {
  const [rows, setRows] = useState(summaries);
  const [repo, setRepo] = useState(summaries.length === 1 ? summaries[0]!.repo : '');
  const [target, setTarget] = useState<SpecSearchHit>();
  const [all, setAll] = useState(!repo);
  const [term, setTerm] = useState('');
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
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
          if (!current.signal.aborted) setError(message(e));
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
      if (!signal.aborted) setError(saved ? '操作已完成，请重新加载最新核对结果。' : message(e));
      if (!saved) throw e;
    } finally {
      pending.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }
  const switcher = rows.length > 1 ? <Switcher rows={rows} active={repo} pick={pick} /> : null;
  const searchRef = useRef<HTMLInputElement>(null);
  const resumeTyping = useRef(false);
  useEffect(() => {
    function focusSearch(e: KeyboardEvent) {
      const input = searchRef.current;
      if (
        !input ||
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.shiftKey ||
        !(e.ctrlKey || e.metaKey) ||
        e.key.toLowerCase() !== 'k' ||
        document.querySelector('dialog[open],[role="dialog"],[aria-modal="true"]')
      )
        return;
      e.preventDefault();
      input.focus();
      input.select();
    }
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, []);
  useLayoutEffect(() => {
    if (resumeTyping.current) searchRef.current?.focus();
    resumeTyping.current = false;
  }, [term]);
  const controls = (
    <div className="spec-toolbar repo-controls">
      <div className="search-wrap">
        <Search size={15} />
        <input
          className="input"
          type="search"
          aria-label="搜索规格"
          aria-keyshortcuts="Meta+K Control+K"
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
          <kbd aria-hidden="true" className="kbd">
            ⌘K
          </kbd>
        )}
      </div>
      {rows.length > 1 && (
        <div className="seg-density">
          {['当前仓库', '全部仓库'].map((label, index) => (
            <button
              key={label}
              className={'seg-d-btn' + (all === !!index ? ' active' : '')}
              aria-pressed={all === !!index}
              disabled={!repo && !index}
              onClick={() => setAll(!!index)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
  const browsing = state && !(all && term.trim());
  return (
    <>
      {!browsing && (
        <>
          {heading}
          <div className="spec-toolbar">
            {switcher}
            {controls}
          </div>
        </>
      )}
      {error && (
        <div role="alert">
          {error}{' '}
          <button
            className="btn btn-outline"
            onClick={() => {
              setError('');
              setVersion(version + 1);
            }}
          >
            重新加载
          </button>
        </div>
      )}
      {notice && <div role="status">{notice}</div>}
      {busy && <div role="status">正在更新规格…</div>}
      {all && term.trim() ? (
        <SearchResults key={term} source={source} q={term.trim()} pick={pick} />
      ) : !repo ? (
        <Overview rows={rows} teams={teamNames} pick={pick} />
      ) : state ? (
        renderDetail({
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
            submit:
              source.submit && canCreateFixWork && row?.teamId && state.lifecycle?.revision
                ? (input) =>
                    update(async () => {
                      const saved = await source.submit!(input);
                      setNotice('规格变更已提交，工作 ' + saved.workId + '。审批合并并同步后生效。');
                    })
                : undefined,
            busy,
            scan: () => {
              void update(() => source.scan(repo)).catch(() => undefined);
            },
            createDriftFixWork: (d) => update(() => source.createDriftFixWork(d.id)),
          },
        })
      ) : (
        !error && <div role="status">正在加载规格目录…</div>
      )}
    </>
  );
}
