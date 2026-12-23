import { useFasrunLocale } from '@fasrun/ui';
import { repositoryMessages } from './repository-messages.js';
import { AutonomyControls } from './AutonomyControls.js';
import { CurrentSpecsPage, type SpecRequirementItem } from '@fasrun/plugin-spec-web';
import {
  KnowledgeAndProcessesPage,
  platformName,
  platforms,
  repositoryAddress,
  RepositoriesPage,
  type KnowledgeWebStateSnapshot,
} from '@fasrun/plugin-knowledge-web';
import { MemberMachinesPage } from '@fasrun/plugin-environment-web';
import type { OpenAccessProps, AdminIntegrationsPageProps } from '@fasrun/plugin-connect-web';
import { PersonalActivityPage, PersonalAnalyticsPage, PersonalCostsPage } from '@fasrun/plugin-insight-web';
import { TenantWorks } from './TenantWorks.js';
import type { WorkDetailTabKey, OrchestrationActions } from '@fasrun/plugin-orchestration-web';
import { NotificationsPage } from '@fasrun/plugin-entry-web';
import { useEffect, useState, useRef, useCallback } from 'react';
import type { PortalAuthSession } from '../auth.js';
import { portalApi, type TenantData, type WorkbenchSummary } from './api/portal-api.js';

import { LoginRedirect } from './api/login.js';
import { PageSkeleton } from './shell/PageSkeleton.js';
import { TenantHome } from './TenantHome.js';
type Notify = (message: string, tone?: 'success' | 'info' | 'error') => void;
interface Props {
  notify: Notify;
  onDirtyChange: (dirty: boolean) => void;
  session: PortalAuthSession;
  path: string;
  workId: string | null;
  navigate: (path: string) => void;
  workTab: WorkDetailTabKey;
  openWork: OrchestrationActions['onOpenWorkDetail'];
  onSummary: (summary: WorkbenchSummary | undefined) => void;
  onHomeReady: (empty: boolean) => void;
  inbox: ReturnType<typeof useTenantNotifications>;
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
};
const enc = encodeURIComponent;
type Run = (task: () => Promise<string | void>) => void;
const pull = (
  locale: ReturnType<typeof useFasrunLocale>,
  msg: (s: string) => string,
  id: string,
  repo: string,
  run: Run,
) => (
  <button
    type="button"
    onClick={() =>
      run(async () => {
        const stats = await portalApi.pull(id, repo);
        return (
          (locale === 'en'
            ? `Created ${stats.accepted}, skipped ${stats.duplicates}, pending ${stats.pending}. `
            : locale === 'zh-TW'
              ? `新增 ${stats.accepted} 項工作，跳過 ${stats.duplicates} 項，${stats.pending} 項待確認。`
              : `新增 ${stats.accepted} 项工作，跳过 ${stats.duplicates} 项，${stats.pending} 项待确认。`) +
          (stats.pending ? msg('请检查提交者的 GitHub 账号关联及工作权限。') : '')
        );
      })
    }
  >
    {msg('同步仓库 Issue')}
  </button>
);

function IntegrationActions({
  data,
  id,
  session,
  navigate,
  run,
}: Pick<Props, 'session' | 'navigate'> & { data: TenantData; id: string; run: Run }) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const item = data.connections.find((row) => row.id === id);
  if (!item) return null;
  const edit = data.permissions.has('repo.settings');
  return (
    <div className="tenant-page" style={{ maxWidth: '100%', overflowWrap: 'anywhere' }}>
      {platforms.some((p) => p === item.provider) && !item.disabledAt && (
        <>
          <div className="tenant-actions">
            {item.provider === 'github' &&
              item.scope
                .filter((repo) => !repo.endsWith('/*'))
                .map((repo) => <span key={repo}>{pull(locale, msg, item.id, repo, run)}</span>)}
            {edit && (
              <button type="button" onClick={() => navigate('/repos')}>
                {msg('前往添加仓库')}
              </button>
            )}
          </div>
          {item.provider === 'github' && (
            <>
              <p>
                {msg(
                  '如已登记 Webhook 密钥，将接入网关的公网 HTTPS 地址与下方路径拼接为 GitHub Webhook 的 Payload URL，选择 application/json 并订阅 Issues 事件。',
                )}
              </p>
              <code>
                /webhooks/github?orgId={enc(session.orgId)}&amp;integrationId={enc(item.id)}
              </code>
            </>
          )}
        </>
      )}
    </div>
  );
}
// One recipient-scoped list drives the bell, drawer, home metrics and B17.
export function useTenantNotifications(
  session: PortalAuthSession | undefined,
  path: string,
  open: boolean,
  notify: Notify,
) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  type Items = Awaited<ReturnType<typeof portalApi.notifications>>;
  const [items, setItems] = useState<Items>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((r) => r + 1), []);
  useEffect(() => {
    if (!session?.apiBacked || busy) return;
    const ctrl = new AbortController();
    setLoading(true);
    setLoadFailed(false);
    void portalApi
      .notifications(session, ctrl.signal)
      .then((next) => {
        if (!ctrl.signal.aborted) setItems(next);
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted || err instanceof LoginRedirect) return;
        setLoadFailed(true);
        if (open || path === '/notifications') notify(msg('通知加载失败，请重试。'), 'error');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [session, path, open, revision, busy, notify, msg]);
  const update = async (ids: string[], saved?: boolean) => {
    if (writing.current || !ids.length) return;
    writing.current = true;
    setBusy(true);
    try {
      let failed = 0;
      for (let offset = 0; offset < ids.length; offset += 6) {
        const results = await Promise.allSettled(
          ids
            .slice(offset, offset + 6)
            .map((id) => (saved === undefined ? portalApi.read(id) : portalApi.save(id, saved))),
        );
        const updated = new Map<string, Items[number]>();
        for (const result of results) {
          if (
            result.status === 'fulfilled' &&
            result.value?.orgId === session?.orgId &&
            result.value?.recipientMemberId === session?.user.memberId
          )
            updated.set(result.value.id, result.value);
          else if (result.status === 'rejected' && result.reason instanceof LoginRedirect) return;
          else failed++;
        }
        setItems((prev) => prev.map((item) => updated.get(item.id) ?? item));
      }
      if (failed) notify(failed + msg(' 条通知更新失败，请重试。'), 'error');
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };
  const notifications = items.filter(
    (n) => n.orgId === session?.orgId && n.recipientMemberId === session.user.memberId,
  );
  const unread = notifications.filter((n) => !n.readAt);
  return {
    notifications,
    unread: unread.length,
    loadFailed,
    busy,
    loading,
    refresh,
    update,
    actions: {
      markNotificationRead: (id: string) => void update([id]),
      markAllNotificationsRead: () => void update(unread.map((n) => n.id)),
      toggleNotificationSaved: (id: string) => void update([id], !notifications.find((n) => n.id === id)?.savedAt),
    },
  };
}

type DataInput = Pick<Props, 'notify' | 'path' | 'inbox' | 'onSummary'> & {
  session: PortalAuthSession | undefined;
  workId?: string | null;
  onHomeReady?: Props['onHomeReady'];
};
function useTenantData({ session, path, workId = null, inbox, onSummary, onHomeReady, notify }: DataInput) {
  const msg = repositoryMessages(useFasrunLocale());
  const [result, setResult] = useState<{ session: PortalAuthSession; path: string; data: TenantData }>();
  const data = result && result.session === session && result.path === path ? result.data : undefined;
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const pageSignal = useRef<AbortSignal | null>(null);
  const savingRepository = useRef(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!session) {
      setResult(undefined);
      return;
    }
    setLoadFailed(false);
    const controller = new AbortController();
    pageSignal.current = controller.signal;
    savingRepository.current = false;
    void portalApi
      .load(session, path, workId, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setResult({ session, path, data: next });
        onSummary(next.summary);
        if (path === '/' && next.permissions.has('work.view'))
          onHomeReady?.(!next.repos.length && !next.workList.length);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted && !(err instanceof LoginRedirect)) {
          setLoadFailed(true);
          setResult(undefined);
          onSummary(undefined);
          notify(err.message, 'error');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [session, path, workId, revision, onSummary, onHomeReady, notify]);
  const run: Run = (task) => {
    if (busy) return;
    setBusy(true);
    setLoadFailed(false);
    void task()
      .then((message) => {
        inbox.refresh();
        notify(message ?? msg('已更新'));
        setRevision((n) => n + 1);
      })
      .catch((err: Error) => {
        if (err instanceof LoginRedirect) return;
        notify(err.message, 'error');
        setBusy(false);
        if (path === '/admin/open-access' || path === '/admin/integrations' || path === '/admin/security-policies')
          setRevision((n) => n + 1);
      });
  };

  const refresh = () => {
    inbox.refresh();
    setLoadFailed(false);
    setRevision((n) => n + 1);
  };

  // Repository changes leave the mounted workspace, filters and inbox intact.
  const runRepository: Run = (task) => {
    const signal = pageSignal.current;
    if (!session || !signal || signal.aborted || busy || savingRepository.current) return;
    savingRepository.current = true;
    let saved = false;
    setBusy(true);
    void task()
      .then(async (message) => {
        if (signal.aborted) return;
        notify(message ?? msg('已更新'));
        saved = true;
        const patch = await portalApi.loadRepositories(session, signal);
        if (signal.aborted) return;
        setResult((prev) =>
          prev?.session === session && prev.path === path ? { ...prev, data: { ...prev.data, ...patch } } : prev,
        );
        onSummary(patch.summary);
      })
      .catch((err: Error) => {
        if (signal.aborted || err instanceof LoginRedirect) return;
        notify(saved ? msg('操作已完成，列表更新失败。请重新打开仓库页。') : err.message, 'error');
      })
      .finally(() => {
        if (!signal.aborted) {
          savingRepository.current = false;
          setBusy(false);
        }
      });
  };

  return { data, loadFailed, run, runRepository, refresh, busy };
}

// The registry owns rendering. Supply only the data and commands for the selected account.
export function useAdminBindings(input: DataInput & Pick<Props, 'navigate'>): {
  data: TenantData | undefined;
  loading: boolean;
  loadFailed: boolean;
  refresh: () => void;
  access: OpenAccessProps | undefined;
  integration: AdminIntegrationsPageProps | undefined;
  autonomy: React.ReactNode;
} {
  const { session, navigate } = input;
  const msg = repositoryMessages(useFasrunLocale());
  const { data, loadFailed, run, refresh, busy } = useTenantData(input);
  const access: OpenAccessProps | undefined =
    data && session && data.permissions.has('integration.manage')
      ? {
          orgId: session.orgId,
          busy: busy,
          mcpClients: data.mcpClients,
          refresh,
          onRegisterMcpClient: async (client) => {
            await portalApi.registerMcp(client);
          },
          onToggleMcpClient: async (id, enabled) => {
            await portalApi.toggleMcp(id, enabled);
          },
        }
      : undefined;
  const integration: AdminIntegrationsPageProps | undefined =
    data && session && data.permissions.has('integration.manage')
      ? {
          orgId: session.orgId,
          busy,
          refresh,
          teams: data.teams,
          ...(data.overview ? { metrics: data.overview } : {}),
          onRotate: portalApi.rotate,
          onDisable: portalApi.disableConnector,
          onEnable: portalApi.enableConnector,
          onSettings: portalApi.configureConnector,
          onTestSettings: portalApi.testConnector,
          canTestRegistration: true,
          onMappings: portalApi.saveMappings,
          onVerify: portalApi.verify,
          onRegisterCredential: async (provider, payload, options) => {
            if (provider === 'jira' || provider === 'feishu') {
              await portalApi.register({ ...payload, ...options }, provider);
              return;
            }
            const normalize = (raw: string) => {
              const wildcard = raw.trim().endsWith('/*');
              const address = repositoryAddress(wildcard ? raw.trim().slice(0, -1) + 'sample' : raw, provider);
              if (!address.valid) throw Error(msg('请检查平台和仓库地址。'));
              return wildcard ? address.repo.slice(0, -6) + '*' : address.repo;
            };
            const { repo, sampleRepo, ...fields } = payload;
            const scope = (repo ?? '')
              .split(/[,\n\r]+/)
              .filter((value) => value.trim())
              .map(normalize);
            await portalApi.register(
              {
                ...fields,
                ...options,
                ...(scope.length === 1 ? { repo: scope[0] } : { scope }),
                ...(sampleRepo ? { sampleRepo: normalize(sampleRepo) } : {}),
              },
              provider,
            );
          },
          actions: (item) => (
            <IntegrationActions session={session} navigate={navigate} data={data} id={item.id} run={run} />
          ),
          integrations: data.connections.map((c) => {
            const git = platforms.find((provider) => provider === c.provider);
            return {
              ...c,
              orgId: session.orgId,
              healthStatus: c.disabledAt ? 'disabled' : c.healthStatus,
              providerLabel: git ? platformName(git, msg) : c.provider === 'jira' ? 'Jira Cloud' : msg('飞书'),
              keyFingerprint: c.keyFingerprint ?? '—',
              envelopeMode: c.keyFingerprint ? 'AES-256-GCM' : '',
              lastSyncedAt: c.lastSyncedAt ?? '—',
              lastSyncSummary: c.lastSyncSummary ?? c.scope.join(' · '),
            };
          }),
        }
      : undefined;
  const autonomy =
    data && session && data.permissions.has('policy.propose') ? (
      <AutonomyControls data={data} session={session} run={run} refresh={refresh} busy={busy} navigate={navigate} />
    ) : null;
  return { data, loading: !!session && !data && !loadFailed, loadFailed, refresh, integration, access, autonomy };
}
export function TenantPage(props: Props) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const { session, path, navigate, openWork, inbox } = props;
  const { data, loadFailed, busy, run, runRepository, refresh } = useTenantData(props);
  if (!data && !loadFailed) return <PageSkeleton path={path} />;
  if (path === '/notifications' && data && inbox.loading && !inbox.notifications.length)
    return <PageSkeleton path={path} />;
  if (path === '/notifications' && data && (!inbox.loadFailed || inbox.notifications.length))
    return (
      <NotificationsPage
        state={inbox}
        actions={inbox.actions}
        onRefresh={refresh}
        busy={inbox.busy || inbox.loading}
        onNavigate={navigate}
        onOpenWork={data.permissions.has('work.view') ? openWork : undefined}
      />
    );
  if (path === '/' && data)
    return (
      <TenantHome
        session={session}
        data={data}
        notifications={inbox.notifications}
        navigate={navigate}
        openWork={openWork}
        onDirtyChange={props.onDirtyChange}
        busy={busy}
        resolve={(todoId, optionId, value, answer) =>
          run(async () => {
            await portalApi.resolve(todoId, optionId, value, answer);
            return msg('待办已处理');
          })
        }
      />
    );
  if (data && ['/works', '/works/detail', '/works/new', '/todos'].includes(path))
    return <TenantWorks {...props} data={data} run={run} busy={busy} />;

  if (data && path === '/machines' && data.nodes) {
    const count = data.summary;
    return (
      <MemberMachinesPage
        orgName={session.orgName}
        memberDisplayName={data.member}
        availableTeams={data.teams.map((t) => t.name)}
        statusSummary={
          count
            ? ' · ' +
              (session.teamName ?? msg('全部团队')) +
              ' ' +
              count.onlineNodes +
              ' / ' +
              count.totalNodes +
              msg(' 节点在线')
            : ''
        }
        machines={data.nodes
          .filter((n) => n.status !== 'revoked')
          .map((n) => ({
            nodeId: n.nodeId,
            hostname: n.name,
            ownerName: data.member,
            osArch: '',
            status: n.status === 'online' || n.status === 'busy' || n.status === 'incompatible' ? n.status : 'offline',
            version: n.version,
            servedTeams: [],
            enabledCallModes: [],
            mtlsCertExpiresAt: '',
            ...(n.upgradeHint ? { upgradeHint: n.upgradeHint } : {}),
          }))}
      />
    );
  }
  if (data && path.startsWith('/insights/')) {
    if (!data.permissions.has('insight.usage_view')) return <p>{msg('当前账号无权查看用量洞察。')}</p>;
    const common = {
      orgName: session.orgName,
      orgId: session.orgId,
      memberId: session.user.memberId,
      memberDisplayName: data.member,
      scopeLabel: session.teamName ?? msg('全部团队'),
      allowedTeamIds: session.teamId ? [session.teamId] : null,
      attributionRows: [],
      feedbacks: [],
    };
    if (data.analytics?.teamSummary) return <PersonalAnalyticsPage {...common} report={data.analytics} />;
    if (data.costReport?.teamSummary) return <PersonalCostsPage {...common} report={data.costReport} />;
    if (data.activity)
      return (
        <PersonalActivityPage
          {...common}
          report={data.activity}
          teamNames={new Map(data.teams.map((t) => [t.teamId, t.name]))}
          onOpenWorkDetail={openWork}
        />
      );
  }
  if (data && ['/knowledge', '/repos', '/specs'].includes(path)) {
    const empty = !data.repos.length && (
      <div className="tenant-page">
        <article>
          <h2>{msg('还没有接入仓库')}</h2>
          <button className="primary" onClick={() => navigate('/repos')}>
            {msg('前往仓库')}
          </button>
        </article>
      </div>
    );
    if (path === '/specs') {
      const requirements = data.specs.flatMap((s) =>
        s.capabilities.flatMap((c) =>
          c.requirements.map((r): SpecRequirementItem => ({
            id: r.id,
            title: r.title,
            body: r.body,
            repo: s.repo,
            specPath: c.specPath,
            capability: c.capability,
            capabilityLabel: c.capability,
            status: 'synced',
            updatedAt: data.caches.find((f) => f.repo === s.repo)?.syncedAt ?? '',
            scenarios: r.scenarios.map((sc) => ({
              id: sc.id,
              title: sc.title,
              body: sc.body,
              given: '',
              when: '',
              then: '',
              tracedTestIds: [],
            })),
          })),
        ),
      );
      return (
        <>
          <CurrentSpecsPage
            state={{ orgId: session.orgId, orgName: session.orgName, requirements, drifts: [] }}
            canCreateFixWork={false}
            actions={{ createDriftFixWork: () => navigate('/works/new') }}
          />
          {empty}
          {cacheDetails(data, msg)}
        </>
      );
    }
    const state: KnowledgeWebStateSnapshot = {
      orgId: session.orgId,
      orgName: session.orgName,
      orgMaxAutonomyLevel: data.orgMaxAutonomyLevel ?? 'L2',
      processTemplates: data.processes.map((p) => ({ ...p, description: p.description ?? '' })),
      specTemplates: data.templates,
      guidelines: data.guidelines,
      fasfiles: data.caches
        .filter((f) => data.repos.some((r) => r.repo === f.repo))
        .map((f) => ({
          ...f,
          rawYaml: f.rawContent,
          reviewPrUrl:
            (data.providers[f.repo] ?? 'github') === 'github' ? 'https://github.com/' + f.repo + '/compare' : '',
        })),
      repoSettings: data.repos.map((r) => ({
        repo: r.repo,
        provider: data.providers[r.repo] ?? 'github',
        teamId: r.teamId,
        defaultProcessTemplateId: r.defaultProcessTemplateId,
        defaultEnvTemplateId: r.defaultEnvTemplateId,
        teamName: data.teams.find((t) => t.teamId === r.teamId)?.name ?? '—',
        defaultProcessTemplateKey: data.processes.find((p) => p.id === r.defaultProcessTemplateId)?.templateKey ?? '—',
        defaultEnvTemplateName: data.envs.find((e) => e.id === r.defaultEnvTemplateId)?.name ?? '—',
        autonomyLevel: r.autonomyLevel,
        updatedAt: r.updatedAt,
        activeWorksCount: data.workList.filter(
          (w) => w.repo === r.repo && !['completed', 'cancelled', 'no_action_needed'].includes(w.status),
        ).length,
      })),
    };
    if (path === '/knowledge')
      return (
        <>
          <KnowledgeAndProcessesPage state={state} actions={{}} canEditKnowledge={false} />
          {empty}
        </>
      );
    const syncRepository = (repo: string, done?: () => void) =>
      runRepository(async () => {
        try {
          const result = await portalApi.sync(repo);
          return msg('已同步 Fasfile 与 ') + result.specCount + msg(' 份规格。');
        } finally {
          done?.();
        }
      });
    return (
      <>
        <RepositoriesPage
          onSpecs={() => navigate('/specs')}
          {...(data.permissions.has('policy.propose') ? { onPolicy: () => navigate('/admin/security-policies') } : {})}
          state={state}
          actions={{}}
          canEditRepoSettings={data.permissions.has('repo.settings')}
          {...(data.permissions.has('integration.manage')
            ? { credentials: () => navigate('/admin/integrations') }
            : {})}
          {...(data.permissions.has('repo.settings')
            ? {
                management: {
                  busy,
                  teams: data.teams.filter((t) => !session.teamId || session.teamId === t.teamId),
                  integrations: data.connections.filter(
                    (i) => platforms.some((p) => p === i.provider) && !i.disabledAt,
                  ),
                  environments: data.envs,
                  onValidationError: (message) => props.notify(message, 'error'),
                  save: (input, editing, done) =>
                    runRepository(async () => {
                      if (editing) {
                        await portalApi.configure(input);
                        done();
                        return msg('已更新仓库配置。');
                      }
                      const result = await portalApi.connect(input);
                      done();
                      return msg('仓库已接入，已同步 ') + result.specCount + msg(' 份规格。');
                    }),
                  sync: syncRepository,
                },
              }
            : {})}
          repoActions={(repo) => {
            const id = data.bindings[repo];
            return (
              <div className="tenant-page" data-fasrun-form="">
                <fieldset disabled={busy} aria-label={msg('仓库操作')}>
                  <div className="tenant-actions">
                    {data.permissions.has('repo.settings') && (
                      <button type="button" onClick={() => syncRepository(repo)}>
                        {msg('同步 Fasfile 与规格')}
                      </button>
                    )}
                    {id &&
                      (data.providers[repo] ?? 'github') === 'github' &&
                      (data.permissions.has('integration.manage') || data.permissions.has('work.create')) &&
                      pull(locale, msg, id, repo, run)}
                  </div>
                </fieldset>
              </div>
            );
          }}
        />
      </>
    );
  }
  return (
    <section className="tenant-page">
      <h1>{titles[path]}</h1>
      <button type="button" onClick={refresh}>
        {msg('重新加载')}
      </button>
    </section>
  );
}
function cacheDetails(data: TenantData, msg: (s: string) => string) {
  return (
    <div className="tenant-page">
      {data.caches
        .filter((f) => data.repos.some((r) => r.repo === f.repo))
        .map((f) => (
          <details key={f.repo + f.commitSha}>
            <summary>
              {f.repo} {msg('· Fasfile（只读） ·')} {f.branch} @ {f.commitSha.slice(0, 8)}
            </summary>
            <pre>{f.rawContent}</pre>
          </details>
        ))}
    </div>
  );
}
