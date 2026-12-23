import { useFasrunLocale, ProviderLogo } from '@fasrun/ui';
import { repositoryMessages } from './repository-messages.js';
import { platforms, platformName } from './repository-address.js';
import { RepositoryIllustration } from './RepositoryIllustration.js';
import { Select } from '@fasrun/ui';
// B10 Repositories & Project Parameters Page with org autonomy ceiling enforcement (SF-8 T010, D-9, R-knowledge-001, TC-UI-005).
import { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  X,
  Plus,
  GitBranch,
  FolderGit2,
  Activity,
  ShieldAlert,
  RefreshCw,
  Button,
  ConfirmDialog,
  Zap,
  Book,
  CircleAlert,
  ArrowRight,
} from '@fasrun/ui';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot, RepositoryManagement, RepoSettingView } from './types.js';

import { compareAutonomyLevels } from '@fasrun/plugin-knowledge-common';
import { RepositoryEditor } from './RepositoryEditor.js';
import { repositoryStyles } from './repository-styles.js';
export interface RepositoriesPageProps {
  readonly onSpecs?: () => void;
  readonly onPolicy?: () => void;
  readonly management?: RepositoryManagement;
  readonly credentials?: () => void;
  readonly tools?: React.ReactNode;
  readonly repoActions?: (repo: string) => React.ReactNode;
  readonly state: KnowledgeWebStateSnapshot;
  readonly actions: KnowledgeWebActions;
  readonly canEditRepoSettings?: boolean;
}
const pageSize = 10;
const filters = { all: '全部', l3: '自主 L3', active: '进行中' };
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
function matchesScope(r: RepoSettingView, scope: Scope) {
  return scope === 'all' || (scope === 'l3' ? r.autonomyLevel === 'L3' : r.activeWorksCount > 0);
}
export function RepositoriesPage(props: RepositoriesPageProps) {
  return <RepositoryContent key={props.state.orgId} {...props} />;
}

function RepositoryContent({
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
  const [platform, setPlatform] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('');
  const [sort, setSort] = useState('active');
  const [page, setPage] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  function goToPage(next: number) {
    setPage(next);
    if (scroller.current) scroller.current.scrollTop = 0;
  }
  const [initialTab, setInitialTab] = useState<'overview' | 'config'>('overview');
  const [editing, setEditing] = useState('');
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
  const synced = (r: RepoSettingView) => Date.parse(files.get(r.repo)?.syncedAt ?? '') || 0;
  const canEdit = canEditRepoSettings && (!!management || !!actions.updateRepoSetting);
  const connect = (label: string) =>
    management &&
    canEdit && (
      <Button variant="primary" disabled={management.busy} onClick={() => setEditing('new')}>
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
        matchesScope(r, scope) &&
        (!platform || (r.provider ?? 'github') === platform) &&
        (!level || r.autonomyLevel === level) &&
        [
          platformName(r.provider ?? 'github', msg),
          r.repo,
          r.teamName,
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
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const offset = (currentPage - 1) * pageSize;
  const visible = filtered.slice(offset, offset + pageSize);
  const counts = {
    all: repos.length,
    l3: repos.filter((r) => matchesScope(r, 'l3')).length,
    active: repos.filter((r) => matchesScope(r, 'active')).length,
  };
  function reset(next: Scope = 'all') {
    goToPage(1);
    setPlatform('');
    setScope(next);
    setLevel('');
    setQuery('');
    setSort('active');
  }
  const metrics = [
    {
      id: 'all',
      title: msg('已接入仓库'),
      value: counts.all,
      desc: repos.length ? msg('当前范围内的仓库') : msg('暂无已接入仓库'),
    },
    { id: 'l3', title: msg('自主等级 L3'), value: counts.l3, desc: msg('自主等级设为 L3 的仓库') },
    { id: null, title: msg('CI 运行异常'), value: '—', desc: msg('暂无数据') },
    {
      id: 'active',
      title: msg('进行中工作'),
      value: repos.reduce((sum, r) => sum + r.activeWorksCount, 0),
      desc: msg('分布在 ') + counts.active + msg(' 个仓库'),
    },
  ] as const;
  const icons = [Book, Zap, CircleAlert, Activity] as const;
  const sync = (repo: string) => {
    if (!management || management.busy || syncing) return;
    setSyncing(repo);
    management.sync(repo, () => setSyncing(''));
  };
  return (
    <div className="repo-page" data-testid="page-repositories">
      <style>{repositoryStyles}</style>
      <header className="repo-heading">
        <div className="repo-title">
          <span className="repo-page-icon" aria-hidden="true">
            <FolderGit2 size={20} />
          </span>
          <div>
            <h1>{msg('仓库')}</h1>
            <p>{msg('查看仓库的默认流程、执行环境和自主等级')}</p>
          </div>
        </div>
        <div className="repo-actions">
          <span tabIndex={0} className="cap" aria-describedby="repo-limit-info">
            <ShieldAlert size={14} />
            <span>
              {msg('组织自主等级上限')} <strong>{state.orgMaxAutonomyLevel}</strong>
            </span>
            <span role="tooltip" id="repo-limit-info">
              {msg('仓库自主等级不能超过组织上限')} {state.orgMaxAutonomyLevel}
              {locale === 'en' ? '.' : '。'}
              {onPolicy ? msg('可提交变更提案，须由另一位安全管理员确认。') : msg('如需提升请联系组织管理员。')}
            </span>
          </span>
          {connect(msg('添加仓库'))}
        </div>
      </header>
      {tools}
      {saved && (
        <p role="status" data-testid="repo-setting-saved">
          {msg('已更新仓库')} {saved} {msg('的默认项目参数。')}
        </p>
      )}
      <section className="kpi-grid" aria-label={msg('仓库核心指标')}>
        {metrics.map(({ id, title, value, desc }, i) => {
          const Icon = icons[i] ?? Book;
          const content = (
            <>
              <span className="kpi-top">
                {title}
                <span className="repo-icon">
                  <Icon size={16} />
                </span>
              </span>
              <strong className="kpi-val">
                {value}
                {id === 'l3' && counts.l3 > 0 && state.orgMaxAutonomyLevel !== 'L3' && (
                  <small>
                    {msg('受')} {state.orgMaxAutonomyLevel} {msg('上限约束')}
                  </small>
                )}
              </strong>
              <span>{desc}</span>
            </>
          );
          return id ? (
            <button
              key={id}
              className="kpi-card"
              aria-pressed={!!repos.length && scope === id}
              type="button"
              onClick={() => reset(id)}
            >
              {content}
            </button>
          ) : (
            <div key={title} className="kpi-card">
              {content}
            </div>
          );
        })}
      </section>
      <section className="repo-panel" aria-label={msg('仓库列表')}>
        <div className="repo-toolbar" data-fasrun-form="">
          <div className="repo-tabs">
            {(Object.keys(filters) as Scope[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={scope === k}
                onClick={() => {
                  goToPage(1);
                  setScope(k);
                }}
              >
                {msg(filters[k])}
                <span>{counts[k]}</span>
              </button>
            ))}
            <button type="button" disabled title={msg('暂未接入 CI 状态')}>
              {msg('CI 异常')}
              <span>{repos.length ? '—' : 0}</span>
            </button>
          </div>
          <div className="repo-search">
            <div className="repo-query field-search">
              <Search size={15} />
              <input
                className="field-input"
                aria-label={msg('搜索仓库')}
                placeholder={msg('搜索仓库、平台、团队、流程或环境...')}
                value={query}
                onChange={(e) => {
                  goToPage(1);
                  setQuery(e.target.value);
                }}
              />
              {query && (
                <button
                  type="button"
                  aria-label={msg('清除搜索')}
                  onClick={(e) => {
                    goToPage(1);
                    setQuery('');
                    e.currentTarget.parentElement?.querySelector('input')?.focus();
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <Select
              aria-label={msg('代码平台')}
              className="field-select"
              value={platform}
              onValueChange={(value) => {
                goToPage(1);
                setPlatform(value);
              }}
            >
              <option value="">{msg('全部平台')}</option>
              {platforms.map((p) => (
                <option key={p} value={p}>
                  {platformName(p, msg)}
                </option>
              ))}
            </Select>
            <Select
              className="field-select"
              aria-label={msg('按自主等级筛选')}
              value={level}
              onValueChange={(value) => {
                goToPage(1);
                setLevel(value);
              }}
            >
              <option value="">{msg('全部等级')}</option>
              <option value="L1">{msg('L1 辅助')}</option>
              <option value="L2">{msg('L2 协作')}</option>
              <option value="L3">{msg('L3 全自主')}</option>
            </Select>
            <Select
              className="field-select"
              aria-label={msg('仓库排序')}
              value={sort}
              onValueChange={(value) => {
                goToPage(1);
                setSort(value);
              }}
            >
              <option value="active">{msg('按进行中优先')}</option>
              <option value="name">{msg('按名称排序')}</option>
              <option value="recent">{msg('按最近同步')}</option>
            </Select>
          </div>
        </div>
        {!repos.length ? (
          <div className="empty" role="status">
            <RepositoryIllustration />
            <h2>{msg('暂无已接入的代码仓库')}</h2>
            <p>
              {msg('当前支持接入 ')}
              <strong>{platforms.map((p) => platformName(p, msg)).join(locale === 'en' ? ', ' : '、')}</strong>
              {msg(' 仓库。请先在管理控制台')}
              <button
                type="button"
                className="repo-guide"
                aria-label={credentials ? msg('前往连接器') : msg('查看「连接器」凭据说明')}
                onClick={credentials ?? (() => setExplain(true))}
              >
                {msg('「连接器」')}
              </button>
              {msg('中配置仓库授权范围和凭据。接入后，Fasrun 将从默认分支同步 ')}
              <code>Fasfile</code>
              {msg(' 与现行规格，并按配置的流程、环境及自主等级推进工作。')}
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
            <div ref={scroller} className="repo-scroll" role="region" aria-label={msg('仓库参数')} tabIndex={0}>
              <table className="repo-table" aria-label={msg('仓库列表')}>
                <thead>
                  <tr>
                    {[
                      msg('仓库与规格'),
                      msg('默认团队'),
                      msg('处理流程与执行环境'),
                      msg('自主等级'),
                      msg('CI 状态'),
                      msg('进行中工作'),
                      msg('操作'),
                    ].map((t) => (
                      <th scope="col" key={t}>
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r, index) => {
                    const file = files.get(r.repo);
                    const platform = r.provider ?? 'github';
                    const slash = r.repo.indexOf('/');
                    const hasHost = platform !== 'github' && slash > 0 && r.repo.slice(0, slash).includes('.');
                    const host = hasHost ? r.repo.slice(0, slash) : platform === 'custom' ? '' : platform + '.com';
                    const path = hasHost ? r.repo.slice(slash + 1) : r.repo;
                    const aboveLimit = compareAutonomyLevels(r.autonomyLevel, state.orgMaxAutonomyLevel) > 0;
                    const flow = flows.get(r.defaultProcessTemplateKey) ?? r.defaultProcessTemplateKey;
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
                          <button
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
                          </button>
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
                          <span className="repo-ci" title={msg('暂未接入 CI 状态')}>
                            {msg('暂无数据')}
                          </span>
                        </td>
                        <td>
                          <span className={r.activeWorksCount ? 'repo-count' : 'repo-zero'}>{r.activeWorksCount}</span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="repo-actions">
                            {canEdit ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={msg('同步 Fasfile 与规格 ') + r.repo}
                                  disabled={!management || management.busy || !!syncing}
                                  onClick={() => sync(r.repo)}
                                >
                                  <RefreshCw size={13} className={syncing === r.repo ? 'syncing' : ''} />
                                  {syncing === r.repo ? msg('同步中') : msg('同步')}
                                </Button>
                                <Button
                                  size="sm"
                                  aria-haspopup="dialog"
                                  data-testid={'repo-edit-btn-' + r.repo}
                                  disabled={management?.busy}
                                  onClick={() => inspect(r.repo, 'config')}
                                >
                                  {msg('配置')}
                                </Button>
                                <span title={msg('当前不支持移除仓库')}>
                                  <Button size="sm" variant="ghost" disabled aria-label={msg('当前不支持移除仓库')}>
                                    {msg('移除')}
                                  </Button>
                                </span>
                              </>
                            ) : (
                              <Button size="sm" aria-haspopup="dialog" onClick={() => inspect(r.repo)}>
                                {msg('详情')} <ArrowRight size={13} />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <footer className="repo-foot">
              <span aria-live="polite">
                {msg('显示')} {pageCount > 1 ? offset + 1 + '–' + (offset + visible.length) : visible.length}{' '}
                {msg('/ 共')} {filtered.length} {msg('个仓库')}
              </span>
              <span className="repo-sync-note">{msg('同步仅从默认分支读取 Fasfile 和现行规格')}</span>
              <nav className="repo-pagination" aria-label={msg('仓库分页')}>
                <button
                  type="button"
                  aria-label={msg('上一页')}
                  title={msg('上一页')}
                  disabled={currentPage === 1}
                  onClick={() => goToPage(currentPage - 1)}
                >
                  <ChevronLeft size={15} />
                </button>
                <span>
                  {currentPage} / {pageCount}
                </span>
                <button
                  type="button"
                  aria-label={msg('下一页')}
                  title={msg('下一页')}
                  disabled={currentPage === pageCount}
                  onClick={() => goToPage(currentPage + 1)}
                >
                  <ChevronRight size={15} />
                </button>
              </nav>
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
                  '请有连接器管理权限的管理员进入「管理控制台 → 连接器」，填写 owner/repo 和凭据。使用 GitHub App 时填写 App ID、Installation ID 和 PEM 私钥，使用 PAT 时填写访问令牌。',
                )}
              </p>
            </li>
            <li>
              <strong>{msg('添加仓库')}</strong>
              <p>
                {msg(
                  '回到「仓库 → 添加仓库」，填写相同的 owner/repo，选择默认团队、流程、环境和自主等级。保存后自动同步默认分支的 Fasfile 和现行规格。',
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
          onSpecs={onSpecs}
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
    </div>
  );
}
