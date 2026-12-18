// B10 Repositories & Project Parameters Page with org autonomy ceiling enforcement (SF-8 T010, D-9, R-knowledge-001, TC-UI-005).
import { useState } from 'react';
import { FolderGit2, Search, ShieldCheck, X } from '@fasrun/ui';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot, RepoSettingView } from './types.js';

import { RepositoryEditor } from './RepositoryEditor.js';
import { repositoryStyles } from './repository-styles.js';
export interface RepositoriesPageProps {
  readonly state: KnowledgeWebStateSnapshot;
  readonly actions: KnowledgeWebActions;
  readonly canEditRepoSettings?: boolean;
}
const filters = { all: '全部', l3: '自主 L3', active: '进行中' };
const levels = { L1: '只规划', L2: '人工合并', L3: '规则放行' };
type Scope = keyof typeof filters;
function matchesScope(r: RepoSettingView, scope: Scope) {
  return scope === 'all' || (scope === 'l3' ? r.autonomyLevel === 'L3' : r.activeWorksCount > 0);
}
function Inspector({
  item,
  state,
  edit,
}: {
  item: RepoSettingView;
  state: KnowledgeWebStateSnapshot;
  edit: (() => void) | undefined;
}) {
  const [runs, setRuns] = useState(false);
  const flow = state.processTemplates.find((t) => t.templateKey === item.defaultProcessTemplateKey);
  const file = state.fasfiles.find((f) => f.repo === item.repo);
  return (
    <aside className="inspector-card" aria-label="仓库详情">
      <div className="ins-head">
        <div className="ins-head-top">
          <div>
            <h2 className="ins-title">
              <FolderGit2 size={16} />
              {item.repo}
            </h2>
            <p className="rt-sub">
              {file?.branch && file.branch + ' · '}
              {item.teamName}
            </p>
          </div>
          {edit ? (
            <button className="btn btn-outline btn-xs" data-testid={'repo-edit-btn-' + item.repo} onClick={edit}>
              配置参数
            </button>
          ) : (
            <span className="pill pill-muted">只读</span>
          )}
        </div>
        <p className="ins-perm-bar">
          <ShieldCheck size={13} />
          {edit ? '可编辑仓库设置' : '当前仅可查看'} · 组织自主等级上限 {state.orgMaxAutonomyLevel}
        </p>
      </div>
      <div className="ins-tabs">
        {['治理配置', '运行与检查 (' + item.activeWorksCount + ')'].map((label, i) => (
          <button
            key={i}
            aria-pressed={runs === Boolean(i)}
            className={'ins-tab' + (runs === Boolean(i) ? ' active' : '')}
            onClick={() => setRuns(Boolean(i))}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="ins-body" key={item.repo + String(runs)}>
        {runs ? (
          <>
            <section className="ins-sec">
              <h3 className="ins-k">进行中工作</h3>
              <strong>{item.activeWorksCount} 项</strong>
            </section>
            {['最近 CI 状态', 'GitHub App 连通性'].map((name) => (
              <section className="ins-sec" key={name}>
                <h3 className="ins-k">{name}</h3>
                <p>暂无数据</p>
              </section>
            ))}
          </>
        ) : (
          <>
            <section className="ins-sec">
              <h3 className="ins-k">自主等级与风险分级合并</h3>
              <div className={'ladder-box' + (item.autonomyLevel === 'L3' ? ' is-l3' : '')}>
                <div className="ladder-steps">
                  {Object.entries(levels).map(([key, label]) => (
                    <span key={key} className={'ladder-step' + (key === item.autonomyLevel ? ' active' : '')}>
                      {key} {label}
                    </span>
                  ))}
                </div>
                <strong>
                  {item.autonomyLevel} · {levels[item.autonomyLevel]}
                </strong>
              </div>
            </section>
            <section className="ins-sec">
              <h3 className="ins-k">默认处理流程</h3>
              <strong>{flow ? flow.name + ' v' + flow.templateVersion : item.defaultProcessTemplateKey}</strong>
              <span className="rt-sub mono">{item.defaultProcessTemplateKey}</span>
            </section>
            <section className="ins-sec">
              <h3 className="ins-k">执行环境模板</h3>
              <strong className="env">{item.defaultEnvTemplateName}</strong>
            </section>
            <section className="ins-sec">
              <h3 className="ins-k">主分支 Fasfile</h3>
              <span className="mono">{file ? file.branch + '@' + file.commitSha.slice(0, 7) : '暂无同步数据'}</span>
            </section>
            <section className="ins-sec">
              <h3 className="ins-k">GitHub App 授权</h3>暂无数据
            </section>
          </>
        )}
      </div>
      <div className="ins-foot">
        <span className="rt-sub">更新于 {new Date(item.updatedAt).toLocaleString('zh-CN', { hour12: false })}</span>
        {edit && (
          <button className="btn btn-primary btn-sm" onClick={edit}>
            编辑仓库设置
          </button>
        )}
      </div>
    </aside>
  );
}
export function RepositoriesPage(props: RepositoriesPageProps) {
  return <RepositoryContent key={props.state.orgId} {...props} />;
}

function RepositoryContent({ state, actions, canEditRepoSettings = true }: RepositoriesPageProps) {
  const [scope, setScope] = useState<Scope>('all');
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('');
  const [sort, setSort] = useState('active');
  const [selection, setSelection] = useState('');
  const [editing, setEditing] = useState('');
  const [saved, setSaved] = useState('');
  const repos = state.repoSettings;
  const update = canEditRepoSettings ? actions.updateRepoSetting : undefined;
  const editingItem = repos.find((r) => r.repo === editing);
  const flows = new Map(state.processTemplates.map((t) => [t.templateKey, t.name]));
  const term = query.trim().toLowerCase();
  const visible = repos
    .filter(
      (r) =>
        matchesScope(r, scope) &&
        (!level || r.autonomyLevel === level) &&
        [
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
    .sort((a, b) => (sort === 'active' ? b.activeWorksCount - a.activeWorksCount : a.repo.localeCompare(b.repo)));
  const selected = visible.find((r) => r.repo === selection) ?? visible[0];
  const counts = {
    all: repos.length,
    l3: repos.filter((r) => matchesScope(r, 'l3')).length,
    active: repos.filter((r) => matchesScope(r, 'active')).length,
  };
  function reset(next: Scope = 'all') {
    setScope(next);
    setLevel('');
    setQuery('');
    setSort('active');
  }
  const metrics = [
    { id: 'all', title: '已接入仓库', value: counts.all, desc: '当前范围内的仓库' },
    { id: 'l3', title: '自主等级 L3', value: counts.l3, desc: '自主等级设为 L3 的仓库' },
    { id: null, title: 'CI 运行异常', value: '—', desc: '暂无数据' },
    {
      id: 'active',
      title: '进行中工作',
      value: repos.reduce((sum, r) => sum + r.activeWorksCount, 0),
      desc: '分布在 ' + counts.active + ' 个仓库',
    },
  ] as const;
  return (
    <div className="repo-page" data-testid="page-repositories">
      <style>{repositoryStyles}</style>
      <header className="page-header">
        <div>
          <div className="ph-title-row">
            <h1 className="ph-h1">仓库</h1>
            <span className="pill pill-brand">{state.orgName}</span>
          </div>
          <p className="ph-sub">
            {update ? '查看仓库并配置默认流程、执行环境和自主等级' : '查看仓库的默认流程、执行环境和自主等级'}
          </p>
        </div>
        <span className="pill pill-muted">组织自主等级上限 {state.orgMaxAutonomyLevel}</span>
      </header>
      {saved && (
        <p className="saved" role="status" data-testid="repo-setting-saved">
          已更新仓库 {saved} 的默认项目参数。
        </p>
      )}
      <section className="kpi-grid">
        {metrics.map(({ id, title, value, desc }) => {
          const content = (
            <>
              <span className="kpi-top">{title}</span>
              <strong className="kpi-val tabular">{value}</strong>
              <span className="kpi-sub">{desc}</span>
            </>
          );
          return id ? (
            <button key={id} className="kpi-card" onClick={() => reset(id)}>
              {content}
            </button>
          ) : (
            <div key={title} className="kpi-card">
              {content}
            </div>
          );
        })}
      </section>
      <div className="toolbar">
        <div className="seg-strip">
          {(Object.keys(filters) as Scope[]).map((k) => (
            <button
              className={'seg-btn' + (scope === k ? ' active' : '')}
              key={k}
              aria-pressed={scope === k}
              onClick={() => setScope(k)}
            >
              {filters[k]} <span className="seg-cnt">{counts[k]}</span>
            </button>
          ))}
        </div>
        <div className="tb-right">
          <div className="search-box">
            <Search size={14} />
            <input
              aria-label="搜索仓库"
              placeholder="搜索仓库、团队、流程或环境…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button className="icon-btn" aria-label="清空搜索" onClick={() => setQuery('')}>
                <X size={14} />
              </button>
            )}
          </div>
          <select
            aria-label="自主等级筛选"
            className="filter-select"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            <option value="">全部等级</option>
            {Object.keys(levels).map((k) => (
              <option key={k} value={k}>
                自主 {k}
              </option>
            ))}
          </select>
          <select
            aria-label="仓库排序"
            className="filter-select"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="active">按进行中优先</option>
            <option value="name">按名称排序</option>
          </select>
        </div>
      </div>
      {selected ? (
        <div className="md-grid">
          <div className="table-card">
            <table className="repo-table" aria-label="仓库列表">
              <thead>
                <tr>
                  {['仓库', '团队 · 默认流程', '执行环境', 'CI 状态', '进行中'].map((t) => (
                    <th scope="col" key={t}>
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r, index) => (
                  <tr
                    key={r.repo}
                    data-testid={'repo-card-' + r.repo}
                    className={selected === r ? 'selected' : ''}
                    onClick={() => setSelection(r.repo)}
                  >
                    <td>
                      <button
                        className="rt-name"
                        aria-pressed={selected === r}
                        onKeyDown={(e) => {
                          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                          e.preventDefault();
                          const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length;
                          const item = visible[next];
                          if (item) {
                            setSelection(item.repo);
                            e.currentTarget.closest('tbody')?.rows[next]?.querySelector('button')?.focus();
                          }
                        }}
                      >
                        {r.repo}
                      </button>
                      <span className="rt-sub">
                        <span className={'lvl-badge lvl-' + r.autonomyLevel}>自主等级 {r.autonomyLevel}</span>
                      </span>
                    </td>
                    <td>
                      {r.teamName}
                      <span
                        className="rt-sub process-name"
                        title={flows.get(r.defaultProcessTemplateKey) ?? r.defaultProcessTemplateKey}
                      >
                        {flows.get(r.defaultProcessTemplateKey) ?? r.defaultProcessTemplateKey}
                      </span>
                    </td>
                    <td>{r.defaultEnvTemplateName}</td>
                    <td>暂无数据</td>
                    <td className="tabular">
                      <strong>{r.activeWorksCount}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="table-foot">
              <span>共展示 {visible.length} 个仓库</span>
              <span>↑ ↓ 切换仓库</span>
            </div>
          </div>
          <Inspector
            item={selected}
            state={state}
            edit={
              update
                ? () => {
                    setSaved('');
                    setEditing(selected.repo);
                  }
                : undefined
            }
          />
        </div>
      ) : (
        <div className="table-card empty" role="status">
          <p>{repos.length ? '当前筛选条件下暂无仓库' : '暂无仓库'}</p>
          {repos.length > 0 && (
            <button className="btn btn-outline btn-sm" onClick={() => reset()}>
              重置筛选条件
            </button>
          )}
        </div>
      )}
      {editingItem && update && (
        <RepositoryEditor
          item={editingItem}
          state={state}
          close={() => setEditing('')}
          save={(next) => {
            update(next);
            setEditing('');
            setSaved(next.repo);
          }}
        />
      )}
    </div>
  );
}
