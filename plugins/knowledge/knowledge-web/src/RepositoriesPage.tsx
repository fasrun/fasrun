import repositoriesCss from './Repositories.module.css';
import {
  DataTable,
  Input,
  ListPageHeader,
  PageCreateAction,
  WorkNavigation,
  useFasrunLocale,
  ProviderLogo,
  Select,
  TablePagination,
  usePagedRows,
  Search,
  X,
  Plus,
  GitBranch,
  ShieldAlert,
  RefreshCw,
  Button,
  ConfirmDialog,
  ArrowRight,
} from '@fasrun/ui';
import { repositoryMessages } from './repository-messages.js';
import { platforms, platformName } from './repository-address.js';
import { RepositoryIllustration } from './RepositoryIllustration.js';
// B10 Repositories & Project Parameters Page with org autonomy ceiling enforcement (SF-8 T010, D-9, R-knowledge-001, TC-UI-005).
import { useState, useEffect, useRef } from 'react';
import type {
  KnowledgeWebActions,
  KnowledgeWebStateSnapshot,
  RepositoryManagement,
  RepoSettingView,
  RepositoryTools,
} from './types.js';

import { compareAutonomyLevels } from '@fasrun/plugin-knowledge-common';
import { RepositoryDialog, connectionLabel, mainline, hasFasfile } from './RepositoryHealth.js';
import { RepositoryEditor } from './RepositoryEditor.js';
export interface RepositoriesPageProps {
  readonly teamFilter?: React.ReactNode;
  readonly onOpenWork?: (workId: string) => void;
  readonly operations?: RepositoryTools;
  readonly onSpecs?: (repo: string) => void;
  readonly onPolicy?: () => void;
  readonly management?: RepositoryManagement;
  readonly credentials?: () => void;
  readonly tools?: React.ReactNode;
  readonly repoActions?: (repo: string) => React.ReactNode;
  readonly state: KnowledgeWebStateSnapshot;
  readonly actions: KnowledgeWebActions;
  readonly canEditRepoSettings?: boolean;
}

const filters = {
  all: '全部仓库',
  legacy: '存量待接入',
  issues: '主干/连接异常',
  l3: '自主等级 L3',
  active: '进行中工作',
};
function lastSync(timestamp: string, locale: string, msg: (key: string) => string) {
  const when = Date.parse(timestamp);
  if (!Number.isFinite(when)) return msg('已同步');
  const minutes = Math.max(0, Math.floor((Date.now() - when) / 60000));
  if (!minutes) return msg('刚刚同步');
  return (
    msg('已同步') +
    ' ' +
    new Intl.RelativeTimeFormat(locale).format(
      minutes < 60 ? -minutes : minutes < 1440 ? -Math.floor(minutes / 60) : -Math.floor(minutes / 1440),
      minutes < 60 ? 'minute' : minutes < 1440 ? 'hour' : 'day',
    )
  );
}
type Scope = keyof typeof filters;
function matchesScope(r: RepoSettingView, scope: Scope, configured: boolean) {
  if (scope === 'legacy') return !configured;
  if (scope === 'issues')
    return mainline(r).failed || ['degraded', 'disabled', 'failed', 'error'].includes(r.connector?.healthStatus ?? '');
  return scope === 'all' || (scope === 'l3' ? r.autonomyLevel === 'L3' : r.activeWorksCount > 0);
}
export function RepositoriesPage(props: RepositoriesPageProps) {
  return (
    <WorkNavigation.Provider value={props.onOpenWork}>
      <RepositoryContent key={props.state.orgId} {...props} />
    </WorkNavigation.Provider>
  );
}

function RepositoryContent({
  teamFilter,
  operations,
  onSpecs,
  onPolicy,
  management,
  credentials,
  repoActions,
  tools,
  state,
  actions,
  canEditRepoSettings = true,
}: RepositoriesPageProps) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const [dialog, setDialog] = useState<{ repo: string; kind: 'onboard' | 'unbind' }>();
  const [team, setTeam] = useState('');
  const [platform, setPlatform] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (
        event.key === '/' &&
        !event.defaultPrevented &&
        !event.isComposing &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !(
          event.target instanceof Element &&
          event.target.closest('input,textarea,select,[contenteditable=true],[role=combobox],[role=textbox]')
        ) &&
        !document.querySelector('[role="dialog"][aria-modal="true"]') &&
        search.current
      ) {
        event.preventDefault();
        event.stopPropagation();
        search.current.focus();
      }
    }
    window.addEventListener('keydown', focus, true);
    return () => window.removeEventListener('keydown', focus, true);
  }, []);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('');
  const [sort, setSort] = useState('active');
  const [initialTab, setInitialTab] = useState<'overview' | 'config'>('overview');
  const [editing, setEditing] = useState(
    () =>
      state.repoSettings.find((r) => r.repo === new URLSearchParams(window.location.search).get('repo'))?.repo ?? '',
  );
  const [saved, setSaved] = useState('');
  const [explain, setExplain] = useState(false);
  const [syncing, setSyncing] = useState('');
  function inspect(repo: string, tab: 'overview' | 'config' = 'overview') {
    setSaved('');
    setInitialTab(tab);
    setEditing(repo);
  }
  const repos = state.repoSettings;
  const files = new Map(state.fasfiles.map((f) => [f.repo, f]));
  const target = repos.find((r) => r.repo === dialog?.repo);
  const matches = (r: RepoSettingView, key: Scope) => matchesScope(r, key, hasFasfile(files.get(r.repo)));
  const synced = (r: RepoSettingView) => Date.parse(files.get(r.repo)?.syncedAt ?? '') || 0;
  const canEdit = canEditRepoSettings && (!!management || !!actions.updateRepoSetting);
  const addRepo = () => setEditing('new');
  const connect = (label: string) =>
    management &&
    canEdit && (
      <Button variant="primary" className={repositoriesCss['create']} disabled={management.busy} onClick={addRepo}>
        <Plus size={16} />
        {label}
      </Button>
    );
  const update = canEditRepoSettings ? actions.updateRepoSetting : undefined;
  const editingItem = repos.find((r) => r.repo === editing);
  const flows = new Map(state.processTemplates.map((t) => [t.templateKey, t.name]));
  const term = query.trim().toLowerCase();
  const filtered = repos
    .filter(
      (r) =>
        matches(r, scope) &&
        (!team || (r.teamId ?? r.teamName) === team) &&
        (!platform || (r.provider ?? 'github') === platform) &&
        (!level || r.autonomyLevel === level) &&
        [
          platformName(r.provider ?? 'github', msg),
          r.repo,
          r.teamName,
          r.connector?.connectorCode,
          r.connector?.name,
          r.defaultProcessTemplateKey,
          flows.get(r.defaultProcessTemplateKey),
          r.defaultEnvTemplateName,
        ]
          .join(' ')
          .toLowerCase()
          .includes(term),
    )
    .sort((a, b) =>
      sort === 'recent'
        ? synced(b) - synced(a)
        : sort === 'active'
          ? b.activeWorksCount - a.activeWorksCount
          : a.repo.localeCompare(b.repo),
    );
  const {
    rows: visible,
    scroll: scroller,
    offset,
    pages: pageCount,
    reset: resetPage,
    pagination,
  } = usePagedRows(filtered);
  const counts = {
    all: repos.length,
    legacy: repos.filter((r) => matches(r, 'legacy')).length,
    issues: repos.filter((r) => matches(r, 'issues')).length,
    l3: repos.filter((r) => matches(r, 'l3')).length,
    active: repos.filter((r) => matches(r, 'active')).length,
  };
  function reset() {
    resetPage();
    setPlatform('');
    setTeam('');
    setScope('all');
    setLevel('');
    setQuery('');
    setSort('active');
  }
  const failures = repos.filter((r) => mainline(r).failed).length;
  const healthy = repos.filter((r) => mainline(r).healthy).length;
  const shares = Map.groupBy(repos, (r) => r.connector?.connectorCode);
  const connectors = [
    ...new Map(
      repos.flatMap((r) =>
        r.connector ? [[r.connector.connectorCode ?? r.connector.name, r.connector] as const] : [],
      ),
    ).values(),
  ];
  const online = connectors.filter((i) => i.healthStatus === 'healthy').length;
  const degraded = connectors.filter((i) =>
    ['disabled', 'degraded', 'failed', 'error'].includes(i.healthStatus),
  ).length;
  const activeTotal = repos.reduce((sum, r) => sum + r.activeWorksCount, 0);
  const sync = (repo: string) => {
    if (!management || management.busy || syncing) return;
    setSyncing(repo);
    management.sync(repo, () => setSyncing(''));
  };
  return (
    <div className={['repo-page fr-list-page', repositoriesCss['page']].join(' ')} data-testid="page-repositories">
      <ListPageHeader
        className="repo-heading"
        caption={
          <div className="repo-title">
            <span className="repo-page-icon" aria-hidden="true">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
                <circle cx="14.5" cy="14.5" r="1.5" />
                <circle cx="10.5" cy="11.5" r="1.5" />
                <path d="M10.5 13v2a1 1 0 0 0 1 1h1.5" />
              </svg>
            </span>
            <div>
              <h1>{msg('仓库')}</h1>
              <p>{msg('查看仓库的工作流匹配方式、执行环境和自主等级')}</p>
            </div>
          </div>
        }
        tabs={
          <div role="group" aria-label={msg('仓库筛选')} className="repo-tabs">
            {(['all', 'legacy', 'issues', 'l3', 'active'] as const).map((k) => (
              <Button
                variant="rimless"
                embedded
                key={k}
                type="button"
                data-scope={k}
                aria-pressed={scope === k}
                onClick={() => {
                  resetPage();
                  setScope(k);
                }}
              >
                {msg(filters[k])}
                <span className={k === 'l3' && counts.l3 ? 'has-l3' : undefined}>
                  {k === 'active' ? activeTotal : counts[k]}
                </span>
              </Button>
            ))}
          </div>
        }
        actions={
          <div className="repo-actions">
            <span tabIndex={0} className="cap" aria-describedby="repo-limit-info">
              <ShieldAlert size={15} />
              <span>
                {msg('组织自主等级上限')} <strong>{state.orgMaxAutonomyLevel}</strong>
              </span>
              <span role="tooltip" id="repo-limit-info">
                {msg('仓库自主等级不能超过组织上限')} {state.orgMaxAutonomyLevel}
                {locale === 'en' ? '.' : '。'}
                {onPolicy ? msg('可提交变更提案，须由另一位安全管理员确认。') : msg('如需提升请联系组织管理员。')}
              </span>
            </span>
          </div>
        }
        create={
          <>
            {management && canEdit && (
              <PageCreateAction label={msg('添加仓库')} disabled={management.busy} onClick={addRepo} />
            )}
            {connect(msg('添加仓库'))}
          </>
        }
        total={
          <>
            {msg('共')} {filtered.length} {msg('个仓库')}
          </>
        }
      >
        <div className="repo-search fr-list-fields" data-fasrun-form="">
          {teamFilter ?? (
            <Select
              className="field-select"
              aria-label="按默认团队筛选"
              value={team}
              onValueChange={(v) => {
                resetPage();
                setTeam(v);
              }}
            >
              <option value="">全部团队</option>
              {[...new Map(repos.map((r) => [r.teamId ?? r.teamName, r.teamName]))].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          )}
          <Select
            className="field-select"
            aria-label={msg('按自主等级筛选')}
            value={level}
            onValueChange={(value) => {
              resetPage();
              setLevel(value);
            }}
          >
            <option value="">{msg('全部等级')}</option>
            <option value="L1">{msg('L1 辅助')}</option>
            <option value="L2">{msg('L2 协作')}</option>
            <option value="L3">{msg('L3 全自主')}</option>
          </Select>
          <span className="fr-list-sort">
            {msg('排序')}
            <Select
              className="field-select repo-sort"
              aria-label={msg('仓库排序')}
              value={sort}
              onValueChange={(value) => {
                resetPage();
                setSort(value);
              }}
            >
              <option value="active">{msg('按进行中优先')}</option>
              <option value="name">{msg('按名称排序')}</option>
              <option value="recent">{msg('按最近同步')}</option>
            </Select>
          </span>
          <span className="fr-list-sort">
            {msg('筛选')}
            <Select
              className="field-select repo-platform-filter"
              aria-label={msg('代码平台')}
              value={platform}
              onValueChange={(value) => {
                resetPage();
                setPlatform(value);
              }}
            >
              <option value="">
                {msg('全部平台')} {repos.length}
              </option>
              {platforms.map((value) => (
                <option key={value} value={value}>
                  {platformName(value, msg)} {repos.filter((r) => (r.provider ?? 'github') === value).length}
                </option>
              ))}
            </Select>
          </span>
          <div className="repo-query field-search">
            <Search size={15} />
            <Input
              variant="decorated"
              className="field-input"
              ref={search}
              aria-keyshortcuts="/"
              aria-label={msg('搜索仓库')}
              placeholder={msg('搜索仓库、平台、团队、连接器、工作流或环境...')}
              value={query}
              onChange={(e) => {
                resetPage();
                setQuery(e.target.value);
              }}
            />
            {!query && (
              <kbd className="kbd-cap" aria-hidden="true">
                /
              </kbd>
            )}
            {query && (
              <Button
                variant="rimless"
                embedded
                type="button"
                aria-label={msg('清除搜索')}
                onClick={(e) => {
                  resetPage();
                  setQuery('');
                  e.currentTarget.parentElement?.querySelector('input')?.focus();
                }}
              >
                <X size={14} />
              </Button>
            )}
          </div>
        </div>
      </ListPageHeader>
      <section className="repo-kpis fr-list-stats" aria-label="仓库健康总览">
        <article>
          <header>
            已接入代码仓库<small>{platforms.length} 大平台</small>
          </header>
          <div>
            <strong>{repos.length}</strong>
            {repos.length - counts.legacy} 已配 Fasfile · {counts.legacy} 待存量接入
          </div>
        </article>
        <article>
          <header>
            主干规格健康<small className={failures ? 'rp-bad' : healthy ? 'rp-ok' : ''}>{failures} 仓有失败</small>
          </header>
          <div>
            <strong>{healthy}</strong> 健康 · <span className={failures ? 'rp-bad' : ''}>{failures} 失败</span> ·{' '}
            {repos.length - healthy - failures} 待核对
          </div>
        </article>
        <article>
          <header>
            代码连接器状态
            <small className={degraded ? 'rp-warn' : online && online === connectors.length ? 'rp-ok' : ''}>
              {degraded
                ? degraded + ' 降级或停用'
                : !connectors.length
                  ? '未绑定'
                  : online === connectors.length
                    ? '全部在线'
                    : '待核对'}
            </small>
          </header>
          <div>
            <strong>
              {online}/{connectors.length}
            </strong>{' '}
            连接器在线 · 租户自助凭据
          </div>
        </article>
        <article>
          <header>
            仓库在途工作<small className="rp-live">实时汇总</small>
          </header>
          <div className="repo-header-stats">
            <strong>{activeTotal}</strong>
            {activeTotal ? (
              <>
                {msg(' 项进行中工作（分布在 ')}
                {counts.active}
                {msg(' 个仓库）')}
              </>
            ) : (
              msg('当前无进行中工作')
            )}
          </div>
        </article>
      </section>
      {tools}
      {saved && (
        <p role="status" data-testid="repo-setting-saved">
          {msg('已更新仓库')} {saved} {msg('的默认项目参数。')}
        </p>
      )}
      <section className="repo-panel" aria-label={msg('仓库列表')}>
        {!repos.length ? (
          <div className="empty" role="status">
            <RepositoryIllustration />
            <h2>{msg('暂无已接入的代码仓库')}</h2>
            <p>
              {msg('当前支持接入 ')}
              <strong>{platforms.map((p) => platformName(p, msg)).join(locale === 'en' ? ', ' : '、')}</strong>
              {msg(' 仓库。请先在配置中心')}
              <Button
                variant="rimless"
                embedded
                type="button"
                className="repo-guide"
                aria-label={credentials ? msg('前往系统集成') : msg('查看「系统集成」凭据说明')}
                onClick={credentials ?? (() => setExplain(true))}
              >
                {msg('「系统集成」')}
              </Button>
              {msg('中配置仓库授权范围和凭据。接入后，Fasrun 将从默认分支同步 ')}
              <code>Fasfile</code>
              {msg(' 与现行规格，并按配置的工作流、环境及自主等级推进工作。')}
            </p>
            {management && canEdit ? connect(msg('接入首个仓库')) : <p>{msg('请联系仓库管理员添加仓库。')}</p>}
          </div>
        ) : !visible.length ? (
          <div className="empty" role="status">
            <Search size={30} />
            <h2>{msg('没有符合当前筛选条件的仓库')}</h2>
            <p>{msg('请尝试调整搜索关键词、自主等级或状态标签。')}</p>
            <Button onClick={() => reset()}>{msg('重置筛选条件')}</Button>
          </div>
        ) : (
          <>
            <div className="repo-scroll" role="region" aria-label={msg('仓库参数')} tabIndex={0}>
              <DataTable className="repo-table" aria-label={msg('仓库列表')}>
                <thead>
                  <tr>
                    {[
                      msg('仓库与规格'),
                      msg('默认团队'),
                      msg('工作流与执行环境'),
                      msg('自主等级'),
                      msg('主干与连接状态'),
                      msg('进行中工作'),
                      msg('操作'),
                    ].map((t) => (
                      <th scope="col" key={t}>
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody ref={scroller}>
                  {visible.map((r, index) => {
                    const file = files.get(r.repo);
                    const platform = r.provider ?? 'github';
                    const slash = r.repo.indexOf('/');
                    const hasHost = platform !== 'github' && slash > 0 && r.repo.slice(0, slash).includes('.');
                    const host = hasHost ? r.repo.slice(0, slash) : platform === 'custom' ? '' : platform + '.com';
                    const path = hasHost ? r.repo.slice(slash + 1) : r.repo;
                    const aboveLimit = compareAutonomyLevels(r.autonomyLevel, state.orgMaxAutonomyLevel) > 0;
                    const flow = r.defaultProcessTemplateKey
                      ? msg('兜底工作流') +
                        ' · ' +
                        (flows.get(r.defaultProcessTemplateKey) ?? r.defaultProcessTemplateKey)
                      : msg('自动匹配');
                    return (
                      <tr
                        key={r.repo}
                        data-testid={'repo-card-' + r.repo}
                        className={editingItem === r ? 'selected' : ''}
                        onClick={() => {
                          inspect(r.repo);
                        }}
                      >
                        <td>
                          <Button
                            variant="rimless"
                            embedded
                            type="button"
                            className="repo-name"
                            aria-haspopup="dialog"
                            aria-expanded={editingItem === r}
                            onKeyDown={(e) => {
                              if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
                              e.preventDefault();
                              const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length;
                              const item = visible[next];
                              if (item) {
                                e.currentTarget.closest('tbody')?.rows[next]?.querySelector('button')?.focus();
                              }
                            }}
                          >
                            <span className={'repo-icon ' + platform}>
                              <ProviderLogo platform={platform} />
                            </span>
                            <span>
                              <span className="repo-id">
                                <b>{path}</b>
                                <span className={'repo-tag ' + platform}>{platformName(platform, msg)}</span>
                              </span>
                              <span className="repo-stamp">
                                {host && (
                                  <>
                                    <span className="repo-host">{host}</span>
                                    <span>·</span>
                                  </>
                                )}
                                {file?.branch && (
                                  <>
                                    <span className="repo-branch">
                                      <GitBranch size={11} />
                                      {file.branch}
                                    </span>
                                    <span>·</span>
                                  </>
                                )}
                                {file ? (
                                  <time dateTime={file.syncedAt} title={new Date(file.syncedAt).toLocaleString(locale)}>
                                    {lastSync(file.syncedAt, locale, msg)}
                                  </time>
                                ) : (
                                  msg('Fasfile 暂无同步数据')
                                )}
                              </span>
                            </span>
                          </Button>
                        </td>
                        <td>
                          <span className="repo-tag">{r.teamName}</span>
                        </td>
                        <td>
                          <span className="repo-flow">{flow}</span>
                          <span className="repo-env">{r.defaultEnvTemplateName}</span>
                        </td>
                        <td>
                          <span className="repo-level">
                            <span className={'repo-tag lvl-' + r.autonomyLevel}>{r.autonomyLevel}</span>
                            {aboveLimit && (
                              <span className="repo-cap-hint">
                                {msg('上限')} {state.orgMaxAutonomyLevel}
                              </span>
                            )}
                          </span>
                        </td>
                        <td>
                          <span className={'repo-ci ' + (r.connector?.healthStatus ?? '')}>
                            {r.connector?.connectorCode} {connectionLabel(r.connector?.healthStatus)}
                          </span>
                          {r.connector?.connectorCode && (shares.get(r.connector.connectorCode)?.length ?? 0) > 1 && (
                            <span className="repo-env">
                              组织连接器 · 共享 {shares.get(r.connector.connectorCode)?.length} 仓
                            </span>
                          )}
                          <span className={'repo-env ' + (mainline(r).failed ? 'rp-bad' : '')}>
                            {!hasFasfile(file) ? '○ 缺 Fasfile' : mainline(r).label}
                          </span>
                        </td>
                        <td>
                          <span className={r.activeWorksCount ? 'repo-count' : 'repo-zero'}>{r.activeWorksCount}</span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="repo-actions">
                            {!hasFasfile(file) && operations?.onboard && (
                              <Button
                                size="sm"
                                className={repositoriesCss['rowAction']}
                                variant="primary"
                                onClick={() => setDialog({ repo: r.repo, kind: 'onboard' })}
                              >
                                存量接入
                              </Button>
                            )}
                            {canEdit ? (
                              <>
                                {(hasFasfile(file) || !operations?.onboard) && management && (
                                  <Button
                                    size="sm"
                                    className={repositoriesCss['rowAction']}
                                    variant="ghost"
                                    aria-label={msg('同步 Fasfile 与规格 ') + r.repo}
                                    disabled={!management || management.busy || !!syncing}
                                    onClick={() => sync(r.repo)}
                                  >
                                    <RefreshCw size={12} className={syncing === r.repo ? 'syncing' : ''} />
                                    {syncing === r.repo ? msg('同步中') : msg('同步')}
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  className={repositoriesCss['rowAction']}
                                  aria-haspopup="dialog"
                                  data-testid={'repo-edit-btn-' + r.repo}
                                  disabled={management?.busy}
                                  onClick={() => inspect(r.repo, 'config')}
                                >
                                  {msg('配置')}
                                </Button>
                                {operations?.unbind && (
                                  <Button
                                    size="sm"
                                    className={repositoriesCss['rowAction']}
                                    variant="ghost"
                                    onClick={() => setDialog({ repo: r.repo, kind: 'unbind' })}
                                  >
                                    解绑
                                  </Button>
                                )}
                              </>
                            ) : (
                              <Button
                                size="sm"
                                className={repositoriesCss['rowAction']}
                                aria-haspopup="dialog"
                                onClick={() => inspect(r.repo)}
                              >
                                {msg('详情')} <ArrowRight size={12} />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTable>
            </div>
            <footer className="repo-foot">
              <span aria-live="polite">
                {msg('显示')} {pageCount > 1 ? offset + 1 + '–' + (offset + visible.length) : visible.length}{' '}
                {msg('/ 共')} {filtered.length} {msg('个仓库')}
              </span>
              <span className="repo-sync-note">{msg('同步仅从默认分支读取 Fasfile 和现行规格')}</span>
              <TablePagination {...pagination} label={msg('仓库分页')} />
            </footer>
          </>
        )}
      </section>
      {explain && (
        <ConfirmDialog
          title={msg('需要连接器管理权限')}
          confirmLabel={msg('知道了')}
          onClose={() => setExplain(false)}
          onConfirm={() => setExplain(false)}
        >
          <p>{msg('你没有管理连接器的权限。请联系组织管理员登记仓库凭据。')}</p>
          <p>
            {msg(
              'GitLab、Gitee 和自建 Git 使用 HTTPS 用户名和只读令牌。自建实例须先由网关管理员允许其主机名。仅 GitHub 支持同步 Issue。',
            )}
          </p>
          <ol className="repo-instructions">
            <li>
              <strong>{msg('授权目标仓库')}</strong>
              <p>
                {msg(
                  '在 GitHub 安装 GitHub App 并选中目标仓库，或为该仓库创建 Fine-grained PAT。授予 Contents 读取权限，需要同步 Issue 时再授予 Issues 读取权限。',
                )}
              </p>
            </li>
            <li>
              <strong>{msg('创建并接入')}</strong>
              <p>
                {msg(
                  '请有连接器管理权限的管理员进入「组织管理 → 系统集成」，填写 owner/repo 和凭据。使用 GitHub App 时填写 App ID、Installation ID 和 PEM 私钥，使用 PAT 时填写访问令牌。',
                )}
              </p>
            </li>
            <li>
              <strong>{msg('添加仓库')}</strong>
              <p>
                {msg(
                  '回到「仓库 → 添加仓库」，填写相同的 owner/repo，选择默认团队、环境和自主等级。保存后自动同步默认分支的 Fasfile 和现行规格。',
                )}
              </p>
            </li>
            <li>
              <strong>{msg('同步 Issue（可选）')}</strong>
              <p>
                {msg(
                  '无公网地址时，在仓库详情中点击「同步仓库 Issue」。需要自动推送时，在连接器登记 Webhook 密钥，按登记后的提示配置 GitHub。',
                )}
              </p>
            </li>
          </ol>
        </ConfirmDialog>
      )}
      {(editingItem || (canEdit && editing === 'new')) && (
        <RepositoryEditor
          key={editing}
          initialTab={initialTab}
          extra={editingItem ? repoActions?.(editingItem.repo) : null}
          operations={operations}
          showDialog={(kind) => setDialog({ repo: editing, kind })}
          onSpecs={onSpecs ? () => onSpecs(editing) : undefined}
          editable={canEdit}
          item={editingItem}
          onPolicy={onPolicy}
          management={management}
          state={state}
          credentials={credentials}
          explain={() => setExplain(true)}
          close={() => setEditing('')}
          save={
            update
              ? (next) => {
                  update(next);
                  setSaved(next.repo);
                }
              : undefined
          }
        />
      )}
      {dialog && target && operations && (
        <RepositoryDialog
          key={dialog.repo}
          item={target}
          file={files.get(target.repo)}
          operations={operations}
          kind={dialog.kind}
          close={() => setDialog(undefined)}
          removed={() => {
            setDialog(undefined);
            setEditing('');
          }}
        />
      )}
    </div>
  );
}
