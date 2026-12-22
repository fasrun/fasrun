import { useEffect, useState, type FormEvent } from 'react';
import type { PortalAuthSession } from '../auth.js';
import { portalApi, type TenantData, type WorkbenchSummary } from './api/portal-api.js';

import { TenantHome } from './TenantHome.js';
interface Props {
  onDirtyChange: (dirty: boolean) => void;
  session: PortalAuthSession;
  path: string;
  workId: string | null;
  navigate: (path: string) => void;
  openWork: (id: string) => void;
  onSummary: (summary: WorkbenchSummary | undefined) => void;
  onHomeReady: (empty: boolean) => void;
  onUnread: (count: number) => void;
}
const titles: Record<string, string> = {
  '/': '工作台',
  '/works': '工作列表',
  '/works/detail': '工作详情',
  '/works/new': '发起工作',
  '/knowledge': '知识与流程',
  '/repos': '仓库',
  '/specs': '现行规格',
  '/todos': '待我处理',
  '/notifications': '通知中心',
  '/machines': '执行机器',
  '/insights/analytics': '个人分析',
  '/insights/costs': '个人成本',
  '/insights/activity': '近期活动',
  '/admin/integrations': '外部接入',
};
const statuses: Record<string, string> = {
  front_running: '前置流程中',
  pending: '待处理',
  executing: '执行中',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
  waiting_human_gate: '等待确认',
  needs_human: '需要人工处理',
};
const enc = encodeURIComponent;
type Run = (task: () => Promise<string | void>) => void;
function fields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(
    [...new FormData(event.currentTarget)]
      .map(([key, value]) => [key, typeof value === 'string' ? value.trim() : ''])
      .filter(([, value]) => value),
  ) as Record<string, string>;
}
function GithubForm({ run }: { run: Run }) {
  const [app, setApp] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        const payload = fields(event);
        const form = event.currentTarget;
        run(async () => {
          await portalApi.register(payload);
          form.reset();
          setApp(false);
          return '已验证并登记凭据。请由仓库管理员在仓库页完成接入。';
        });
      }}
    >
      <h2>接入 GitHub 仓库</h2>
      <label>
        仓库
        <input required name="repo" placeholder="owner/repo" />
      </label>
      <label>
        授权方式
        <select value={app ? 'app' : 'pat'} onChange={(e) => setApp(e.target.value === 'app')}>
          <option value="pat">Fine-grained PAT</option>
          <option value="app">GitHub App</option>
        </select>
      </label>
      {app ? (
        <>
          <label>
            App ID
            <input required name="appId" inputMode="numeric" />
          </label>
          <label>
            Installation ID
            <input required name="installationId" inputMode="numeric" />
          </label>
          <label>
            应用私钥（PEM）
            <textarea name="privateKey" required autoComplete="off" spellCheck={false} />
          </label>
        </>
      ) : (
        <label>
          访问令牌
          <input required type="password" name="token" autoComplete="new-password" />
        </label>
      )}
      <label>
        Webhook 密钥（选填）
        <input type="password" name="webhookSecret" autoComplete="new-password" />
      </label>
      <button className="primary">验证并登记</button>
    </form>
  );
}

function RepositoryPanel({ data, run, session, path, navigate }: Props & { data: TenantData; run: Run }) {
  const manage = data.permissions.has('integration.manage'),
    edit = data.permissions.has('repo.settings');
  const [repo, setRepo] = useState('');
  const matched = data.connections.filter(
    (item) => item.provider === 'github' && !item.disabledAt && item.scope.includes(repo.trim().toLowerCase()),
  );
  const pull = (id: string, repo: string) => (
    <button
      type="button"
      onClick={() =>
        run(async () => {
          const stats = await portalApi.pull(id, repo);
          return `新增 ${stats.accepted} 项工作，跳过 ${stats.duplicates} 项，${stats.pending} 项待确认。${stats.pending ? '请检查提交者的 GitHub 账号关联及工作权限。' : ''}`;
        })
      }
    >
      同步仓库 Issue
    </button>
  );
  return (
    <>
      {manage && path === '/admin/integrations' && (
        <>
          <GithubForm run={run} />
          <h2>已登记的接入</h2>
          {!data.connections.length && <p>暂无外部接入。</p>}
          {data.connections.map((item) => (
            <article key={item.id}>
              <h3>{item.name}</h3>
              <p>{item.healthStatus}</p>
              {item.provider === 'github' && !item.disabledAt && (
                <>
                  <div className="tenant-actions">
                    <button
                      type="button"
                      onClick={() =>
                        run(async () => {
                          await portalApi.verify(item.id);
                          return 'GitHub 连接正常。';
                        })
                      }
                    >
                      验证连接
                    </button>
                    {item.scope.map((repo) => (
                      <span key={repo}>{pull(item.id, repo)}</span>
                    ))}
                    {edit && (
                      <button type="button" onClick={() => navigate('/repos')}>
                        接入 GitHub 仓库
                      </button>
                    )}
                  </div>
                  <p>在接入网关地址后添加以下路径以接收 GitHub Issues 事件</p>
                  <code>
                    /webhooks/github?orgId={enc(session.orgId)}&amp;integrationId={enc(item.id)}
                  </code>
                </>
              )}
            </article>
          ))}
        </>
      )}
      {path === '/repos' && (
        <>
          {manage && (
            <button type="button" onClick={() => navigate('/admin/integrations')}>
              登记 GitHub 凭据
            </button>
          )}
          {!data.repos.length && !edit && <h2>还没有接入仓库</h2>}
          {edit ? (
            <form
              onSubmit={(event) => {
                const payload = fields(event);
                run(async () => {
                  const result = await portalApi.connect(payload);
                  setRepo('');
                  return `仓库已接入，已同步 ${result.specCount} 份规格。`;
                });
              }}
            >
              <h2>接入 GitHub 仓库</h2>
              <p>请先由平台管理员在「外部接入」登记该仓库凭据。同步仅从默认分支读取 Fasfile 和现行规格。</p>
              <label>
                仓库
                <input
                  required
                  name="repo"
                  value={repo}
                  placeholder="owner/repo"
                  onChange={(e) => setRepo(e.target.value)}
                />
              </label>
              {matched.length > 0 && (
                <label>
                  已登记的接入
                  <select name="integrationId">
                    {matched.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} · {i.id.slice(-6)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                默认团队
                <select required name="teamId" defaultValue={session.teamId ?? ''}>
                  {data.teams
                    .filter((t) => !session.teamId || session.teamId === t.teamId)
                    .map((t) => (
                      <option key={t.teamId} value={t.teamId}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                处理流程
                <select name="defaultProcessTemplateId">
                  <option value="">仓库默认流程</option>
                  {data.processes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                执行环境
                <select name="defaultEnvTemplateId">
                  <option value="">默认环境</option>
                  {data.envs.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                自主等级
                <select name="autonomyLevel">
                  {['L1', 'L2', 'L3'].map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
              <button className="primary">接入 GitHub 仓库</button>
            </form>
          ) : (
            <p>请联系仓库管理员接入 GitHub 仓库。</p>
          )}
          {data.repos.map((r) => (
            <article key={r.id}>
              <h2>{r.repo}</h2>
              <p>
                {data.teams.find((t) => t.teamId === r.teamId)?.name} ·{' '}
                {data.processes.find((p) => p.id === r.defaultProcessTemplateId)?.name} ·{' '}
                {data.envs.find((e) => e.id === r.defaultEnvTemplateId)?.name} · {r.autonomyLevel}
              </p>
              <div className="tenant-actions">
                {edit && (
                  <button
                    type="button"
                    onClick={() =>
                      run(async () => {
                        const result = await portalApi.sync(r.repo);
                        return `已同步 Fasfile 与 ${result.specCount} 份规格。`;
                      })
                    }
                  >
                    同步 Fasfile 与规格
                  </button>
                )}
                {data.bindings[r.repo] &&
                  (manage || data.permissions.has('work.create')) &&
                  pull(data.bindings[r.repo]!, r.repo)}
                <button type="button" onClick={() => navigate('/specs')}>
                  查看现行规格
                </button>
              </div>
            </article>
          ))}
        </>
      )}
    </>
  );
}
function WorkForm({ data, run, openWork }: Pick<Props, 'openWork'> & { data: TenantData; run: Run }) {
  const [id, setId] = useState(data.repos[0]?.id);
  const repo = data.repos.find((item) => item.id === id);
  const [key] = useState(() => crypto.randomUUID());
  if (!repo) return null;
  return (
    <form
      onSubmit={(event) => {
        const payload = fields(event);
        run(async () => {
          const result = await portalApi.create(
            { ...payload, teamId: repo.teamId, projectId: repo.id, repo: repo.repo },
            key,
          );
          openWork(result.work.id);
        });
      }}
    >
      <label>
        目标仓库
        <select value={id} onChange={(event) => setId(event.target.value)}>
          {data.repos.map((r) => (
            <option key={r.id} value={r.id}>
              {r.repo}
            </option>
          ))}
        </select>
      </label>
      <label>
        工作标题
        <input name="title" required maxLength={500} />
      </label>
      <label>
        目标与验收要求
        <textarea rows={4} maxLength={4000} name="goal" />
      </label>
      <label>
        工作类型
        <select name="workType">
          <option value="feature">功能开发</option>
          <option value="bug">缺陷修复</option>
          <option value="maintenance">维护</option>
          <option value="exploration">探索</option>
        </select>
      </label>
      <label>
        处理流程
        <select key={id} name="processTemplateId" defaultValue={repo.defaultProcessTemplateId ?? ''}>
          <option value="">仓库默认流程</option>
          {data.processes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <p>执行环境 · {data.envs.find((e) => e.id === repo.defaultEnvTemplateId)?.name ?? '仓库默认环境'}</p>
      <button className="primary">发起工作</button>
    </form>
  );
}

export function TenantPage(props: Props) {
  const { session, path, workId, navigate, openWork, onUnread, onSummary, onHomeReady } = props;
  const [data, setData] = useState<TenantData>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void portalApi
      .load(session, path, workId, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setData(next);
        onSummary(next.summary);
        if (path === '/' && next.permissions.has('work.view')) onHomeReady(!next.repos.length && !next.workList.length);
        onUnread(next.notifications.filter((n) => !n.readAt).length);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) {
          setData(undefined);
          onSummary(undefined);
          setError(err.message);
        }
      });
    return () => controller.abort();
  }, [session, path, workId, revision, onUnread, onSummary, onHomeReady]);
  const run: Run = (task) => {
    setBusy(true);
    setError('');
    setNotice('');
    void task()
      .then((message) => {
        setNotice(message ?? '已更新');
        setRevision((n) => n + 1);
      })
      .catch((err: Error) => {
        setError(err.message);
        if (path === '/admin/integrations') setRevision((n) => n + 1);
      })
      .finally(() => setBusy(false));
  };
  const work = data?.work;
  const empty = (
    <article>
      <h2>还没有接入仓库</h2>
      <button type="button" className="primary" onClick={() => navigate('/repos')}>
        前往仓库
      </button>
    </article>
  );
  const refresh = () => {
    setError('');
    setNotice('');
    setRevision((n) => n + 1);
  };
  if (path === '/' && data)
    return (
      <>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <TenantHome
          session={session}
          data={data}
          navigate={navigate}
          openWork={openWork}
          onDirtyChange={props.onDirtyChange}
          busy={busy}
          resolve={(todoId, optionId, value) =>
            run(async () => {
              await portalApi.resolve(todoId, optionId, value);
              return '待办已处理';
            })
          }
        />
      </>
    );
  const todoList = data?.todos.filter((todo) => todo.status === 'pending');
  return (
    <section className="tenant-page" data-fasrun-form="">
      <div className="tenant-heading">
        <h1>{titles[path]}</h1>
        <button type="button" onClick={refresh}>
          刷新
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">正在加载…</p>}
      {data && (
        <fieldset disabled={busy} aria-label={titles[path]}>
          {['/repos', '/admin/integrations'].includes(path) && <RepositoryPanel {...props} data={data} run={run} />}
          {path === '/machines' && (
            <>
              <h2>{session.teamName ?? '全部团队'} · 团队算力配额</h2>
              <p>
                {data.summary
                  ? data.summary.onlineNodes + ' / ' + data.summary.totalNodes + ' 节点在线'
                  : '暂时无法读取团队节点状态。'}
              </p>
              <h2>我的执行机器</h2>
              {!data.nodes ? (
                <p>暂时无法读取执行机器。</p>
              ) : (
                !data.nodes.some((node) => node.status !== 'revoked') && <p>还没有绑定执行机器。</p>
              )}
              {data.nodes
                ?.filter((node) => node.status !== 'revoked')
                .map((node) => (
                  <article key={node.nodeId}>
                    <h3>{node.name}</h3>
                    <p>
                      {node.version} ·{' '}
                      {node.status === 'online'
                        ? '在线'
                        : node.status === 'busy'
                          ? '忙碌'
                          : node.status === 'incompatible'
                            ? '版本不兼容'
                            : '离线'}
                    </p>
                    {node.upgradeHint && <p>{node.upgradeHint}</p>}
                  </article>
                ))}
            </>
          )}
          {path.startsWith('/insights/') &&
            (!data.permissions.has('insight.usage_view') ? (
              <p>当前账号无权查看用量洞察。</p>
            ) : (
              <>
                {data.analytics && (
                  <article>
                    <h2>本周个人交付</h2>
                    <p>
                      收到工作 {data.analytics.personal.receivedWorkCount} 项 · 完成{' '}
                      {data.analytics.personal.completedWorkCount} 项 · 合并 PR {data.analytics.personal.mergedPrCount}{' '}
                      个
                    </p>
                    <p>预计节省 {data.analytics.personal.estimatedSavedHours} 小时</p>
                  </article>
                )}
                {path === '/insights/costs' && (
                  <>
                    <h2>本周仓库 API 成本</h2>
                    {!data.costs ? <p>暂时无法读取成本。</p> : !data.costs.length && <p>当前范围本周暂无成本记录。</p>}
                    {data.costs?.map((row) => (
                      <article key={row.key} className="tenant-heading">
                        <h3>{row.key}</h3>
                        <span>${row.teamApiCostUsd.toFixed(2)}</span>
                      </article>
                    ))}
                  </>
                )}
                {path === '/insights/activity' && (
                  <>
                    {!data.activity.length && <p>当前范围本周暂无活动。</p>}
                    {data.activity.map((row) => (
                      <article key={row.id} className="tenant-heading">
                        <button type="button" onClick={() => openWork(row.workId)}>
                          {row.summary}
                        </button>
                        <time dateTime={row.occurredAt}>{new Date(row.occurredAt).toLocaleString('zh-CN')}</time>
                      </article>
                    ))}
                  </>
                )}
              </>
            ))}
          {path === '/works' && (
            <>
              {!data.repos.length && empty}
              {data.repos.length > 0 && data.permissions.has('work.create') && (
                <button type="button" className="primary" onClick={() => navigate('/works/new')}>
                  {data.workList.length ? '发起工作' : '发起第一项工作'}
                </button>
              )}
              <h2>全部工作 · {data.workList.length}</h2>
              {!data.workList.length && <p>当前范围暂无工作。</p>}
              {data.workList.map((w) => (
                <article key={w.id} className="tenant-heading">
                  <button type="button" onClick={() => openWork(w.id)}>
                    {w.title}
                  </button>
                  <span>
                    {w.repo} · {w.externalUrl ? 'GitHub Issue' : '工作台'} · {statuses[w.status] ?? w.status}
                  </span>
                </article>
              ))}
            </>
          )}
          {path === '/works/new' &&
            (data.repos.length ? (
              data.permissions.has('work.create') ? (
                <WorkForm data={data} run={run} openWork={openWork} />
              ) : (
                <p>当前账号无发起工作权限。</p>
              )
            ) : (
              empty
            ))}
          {path === '/works/detail' &&
            (work ? (
              <article>
                <h2>{work.title}</h2>
                <p>
                  {work.repo} · {statuses[work.status] ?? work.status} · {work.phase}
                </p>
                <p>
                  来源 ·{' '}
                  {work.externalUrl ? (
                    <a href={work.externalUrl} target="_blank" rel="noreferrer">
                      GitHub Issue
                    </a>
                  ) : work.source === 'workbench' ? (
                    '工作台'
                  ) : (
                    work.source
                  )}
                </p>
                <p>
                  授权记录 · <code>{work.authorizationRecordId}</code>
                </p>
                <button type="button" onClick={() => navigate('/works')}>
                  返回工作列表
                </button>
              </article>
            ) : (
              <p>请先选择一项工作。</p>
            ))}
          {path === '/todos' && (
            <>
              <h2>待我处理 · {todoList?.length}</h2>
              {!todoList?.length && <p>当前没有待办。</p>}
              {todoList?.map((t) => (
                <article key={t.id}>
                  <h3>{t.title}</h3>
                  <p>{t.decisionCard.blockingReason}</p>
                  <div className="tenant-actions">
                    <button type="button" onClick={() => openWork(t.workId)}>
                      查看工作
                    </button>
                    {data.permissions.has('work.answer') &&
                      t.decisionCard.options.map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          className="primary"
                          onClick={() =>
                            run(async () => {
                              await portalApi.resolve(t.id, o.id, o.value);
                            })
                          }
                        >
                          {o.label}
                        </button>
                      ))}
                  </div>
                </article>
              ))}
            </>
          )}
          {path === '/notifications' && (
            <>
              {!data.notifications.length && <p>暂无通知。</p>}
              {data.notifications.map((n) => (
                <article key={n.id}>
                  <h2>{n.title}</h2>
                  <p>{n.summary}</p>
                  <div className="tenant-actions">
                    {n.workId && (
                      <button type="button" onClick={() => openWork(n.workId!)}>
                        查看工作
                      </button>
                    )}
                    {!n.readAt && (
                      <button
                        type="button"
                        onClick={() =>
                          run(async () => {
                            await portalApi.read(n.id);
                          })
                        }
                      >
                        标为已读
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </>
          )}
          {path === '/specs' &&
            (!data.repos.length
              ? empty
              : data.specs.map((s) => (
                  <article key={s.repo}>
                    <h2>{s.repo}</h2>
                    {!s.capabilities.length && <p>该仓库暂无现行规格。</p>}
                    {s.capabilities.map((c) => (
                      <section key={c.specPath}>
                        <h3>{c.capability}</h3>
                        <code>{c.specPath}</code>
                        {c.requirements.map((r) => (
                          <details key={r.id}>
                            <summary>
                              {r.id} · {r.title}
                            </summary>
                            <pre>{r.body}</pre>
                            {r.scenarios.map((sc) => (
                              <p key={sc.id}>
                                {sc.id} · {sc.title}
                              </p>
                            ))}
                          </details>
                        ))}
                      </section>
                    ))}
                  </article>
                )))}
          {path === '/knowledge' && (
            <>
              <article>
                <h2>处理流程</h2>
                {data.processes.map((p) => (
                  <details key={p.id}>
                    <summary>{p.name}</summary>
                    {p.description}
                  </details>
                ))}
              </article>
              <article>
                <h2>规格模板</h2>
                {data.templates.map((t) => (
                  <details key={t.id}>
                    <summary>{t.name}</summary>
                    <pre>{t.bodyMarkdown}</pre>
                  </details>
                ))}
              </article>
              <article>
                <h2>组织研发规范</h2>
                {data.guidelines.map((g) => (
                  <details key={g.title}>
                    <summary>{g.title}</summary>
                    <pre>{g.contentMarkdown}</pre>
                  </details>
                ))}
              </article>
              {!data.repos.length && empty}
            </>
          )}
          {['/knowledge', '/repos', '/specs'].includes(path) &&
            data.caches
              .filter((f) => data.repos.some((r) => r.repo === f.repo))
              .map((f) => (
                <details key={f.repo + f.commitSha}>
                  <summary>
                    {f.repo} · Fasfile（只读） · {f.branch} @ {f.commitSha.slice(0, 8)}
                  </summary>
                  <pre>{f.rawContent}</pre>
                </details>
              ))}
        </fieldset>
      )}
    </section>
  );
}
