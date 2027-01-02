import {
  DataTable,
  Checkbox,
  Input,
  Loading,
  Avatar,
  ArrowRight,
  Button,
  ConfirmDialog,
  ChevronRight,
  Copy,
  Dialog,
  GitBranch,
  ListChecks,
  MessageSquare,
  KeyRound,
  Monitor,
  Moon,
  Plus,
  Select,
  Shield,
  Drawer,
  Sun,
  Terminal,
  useFasrunLocale,
} from '@fasrun/ui';
import { TimezoneSelect } from '@fasrun/plugin-identity-web';
import type { MemberOptions } from '@fasrun/plugin-identity-common';
import {
  defaultNotificationChannels,
  mandatoryNotification,
  optionalFeishuDelivery,
} from '@fasrun/plugin-entry-common';
import { useEffect, useRef, useState } from 'react';
import type { MemberConnectionsResponse, ExternalAccountLink } from '@fasrun/plugin-identity-common';
import { profileApi as api } from '../api/portal-api.js';
import { permissionDescription, RolePermissions } from './RolePermissions.js';
import { LanguageSwitch } from './PortalLanguage.js';
import { repositoryMessages } from '../repository-messages.js';

const tabs = ['profile', 'pat', 'security', 'notifications'] as const;
type Tab = (typeof tabs)[number];
type Props = {
  notificationNavigation: ReturnType<typeof useNotificationNavigation>;
  notify: (message: string, tone: 'success' | 'error') => void;
  memberId?: string;
  name: string;
  email: string;
  summary: string;
  theme: string;
  toggle: () => void;
  logout: () => void;
  close: () => void;
  switchView?: (tab: Tab) => void;
  full?: boolean;
  initial: string;
  provider?: string | undefined;
  permissions: ReadonlySet<string>;
  admin?: boolean;
  live: boolean;
};
type Task = (fn: () => Promise<void>, success?: string) => Promise<boolean>;
const expiry = (date: string) => new Date(date).toLocaleDateString();
const events = [
  ['todo.review', '评审与验收'],
  ['todo.waiting_input', '等待输入'],
  ['todo.needs_human', '需人处理'],
  ['todo.due', '到期提醒'],
  ['governance.budget', '预算预警与放行'],
  ['environment.node', '节点健康'],
  ['identity.role', '角色与权限变更'],
  ['work.digest', '工作摘要'],
  ['security.account', '账号安全'],
  ['member.welcome', '欢迎通知'],
  ['todo.escalated', '待办升级'],
] as const;
function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message && error.message !== 'An unexpected internal error occurred'
    ? error.message
    : fallback;
}
function useText() {
  const locale = useFasrunLocale();
  return (zh: string, en: string, tw: string) => (locale === 'en' ? en : locale === 'zh-TW' ? tw : zh);
}
export function useNotificationNavigation(scope: string, live: boolean, notify: Props['notify']) {
  const t = useText();
  const [preference, set] = useState<{ scope: string; enabled: boolean; saving?: boolean }>();
  const [retry, reload] = useState(0);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    fail(false);
    if (!live) {
      set({ scope, enabled: true });
      return;
    }
    set(undefined);
    void api
      .preferences()
      .then((pref) => {
        if (active) set({ scope, enabled: pref.navigateOnNotificationClick ?? true });
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [scope, live, retry]);
  const enabled = preference?.scope === scope && preference.enabled;
  const toggle = async () => {
    if (preference?.scope !== scope || preference.saving) return;
    set({ scope, enabled, saving: true });
    try {
      if (live) await api.savePreferences({ navigateOnNotificationClick: !enabled });
      set((prev) => (prev?.scope === scope ? { scope, enabled: !enabled } : prev));
    } catch {
      set((prev) => (prev?.scope === scope ? { scope, enabled } : prev));
      notify(
        t(
          '无法保存通知跳转设置，请重试。',
          'Could not save the notification setting. Please retry.',
          '無法儲存通知跳轉設定，請重試。',
        ),
        'error',
      );
    }
  };
  return {
    enabled,
    disabled: preference?.scope !== scope || !!preference.saving,
    toggle,
    failed,
    retry: () => reload((n) => n + 1),
  };
}

export function ProfileCenter(props: Props) {
  const navigation = props.notificationNavigation;
  const { name, email, summary, theme, toggle, logout, close, live, permissions, notify } = props;
  const [full, setFull] = useState(!!props.full);
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const t = useText();
  const initial =
    props.initial === 'connections' ? 'notifications' : (tabs.find((s) => s === props.initial) ?? 'profile');
  const [tab, setTab] = useState<Tab>(initial);
  const [data, set] = useState<MemberConnectionsResponse>();
  const [available, setAvailable] = useState({ workbench: true, email: false, feishu: false });
  const [channelError, setChannelError] = useState(false);
  useEffect(() => {
    if (!live || tab !== 'notifications') return;
    const ctrl = new AbortController();
    void api
      .channels(ctrl.signal)
      .then((channels) => {
        if (!ctrl.signal.aborted && channels) {
          setAvailable(channels);
          setChannelError(false);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setChannelError(true);
      });
    return () => ctrl.abort();
  }, [live, tab]);
  const [busy, lock] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const loadMessage = t(
    '暂时无法读取个人设置，请重试。',
    'Unable to load settings. Please retry.',
    '暫時無法讀取個人設定，請重試。',
  );
  const actionMessage = t('操作失败，请重试。', 'Request failed. Please retry.', '操作失敗，請重試。');
  const [confirm, ask] = useState<{ label: string; run: () => Promise<void> }>();
  const [issues, manage] = useState<ExternalAccountLink>();
  const [device, pair] = useState<{ code: string; interval: number; id: string; mode?: 'connector' }>();
  const [roles, show] = useState(props.initial === 'roles');
  const [revision, reload] = useState(0);
  const active = useRef(false);
  const writing = useRef(false);
  const [oauth, setOAuth] = useState<Awaited<ReturnType<typeof api.oauthStatus>>>();
  const [loading, loadingState] = useState(live);
  const refresh = () => reload((n) => n + 1);
  useEffect(() => {
    active.current = true;
    const ctrl = new AbortController();
    if (live) {
      loadingState(true);
      void api
        .oauthStatus(ctrl.signal)
        .catch(() => undefined)
        .then((status) => {
          if (!ctrl.signal.aborted) setOAuth(status);
        });
      void api
        .connections(ctrl.signal)
        .then((result) => {
          if (!ctrl.signal.aborted) {
            set(result);
            setLoadFailed(false);
          }
        })
        .catch((err: Error) => {
          if (!ctrl.signal.aborted) {
            setLoadFailed(true);
            notify(errorMessage(err, loadMessage), 'error');
          }
        })
        .finally(() => {
          if (!ctrl.signal.aborted) loadingState(false);
        });
    }
    return () => {
      active.current = false;
      ctrl.abort();
    };
  }, [live, revision, notify, loadMessage]);
  const perform: Task = async (fn, success) => {
    if (!live || writing.current) return false;
    writing.current = true;
    lock(true);
    try {
      await fn();
      if (active.current) {
        if (success !== '') notify(success ?? t('已保存', 'Saved', '已儲存'), 'success');
        refresh();
      }
      return true;
    } catch (err) {
      if (active.current) notify(errorMessage(err, actionMessage), 'error');
      return false;
    } finally {
      writing.current = false;
      lock(false);
    }
  };
  useEffect(() => {
    if (!device || device.mode === 'connector') return;
    const ctrl = new AbortController();
    let timer = setTimeout(() => void check(), device.interval * 1000);
    async function check() {
      if (!device || device.mode === 'connector') return;
      try {
        const result = await api.verify(device.id, ctrl.signal);
        if (ctrl.signal.aborted) return;
        if (result.linked) {
          pair(undefined);
          refresh();
          return;
        }
        timer = setTimeout(() => void check(), (result.interval ?? 5) * 1000);
      } catch (e) {
        if (!ctrl.signal.aborted) {
          pair(undefined);
          notify(errorMessage(e, actionMessage), 'error');
        }
      }
    }
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [device, notify, actionMessage]);
  const feishu = data?.externalLinks?.find((l) => l.provider === 'feishu' && l.status === 'linked');
  const github = data?.externalLinks?.find((l) => l.provider === 'github' && l.status === 'linked');
  const clients = data?.authorizedClients?.filter((c) => !c.revokedAt) ?? [];
  const tokens = data?.personalAccessTokens?.filter((c) => !c.revokedAt) ?? [];
  const identity =
    props.provider === 'slack'
      ? 'Slack'
      : props.provider === 'feishu'
        ? t('飞书', 'Feishu', '飛書')
        : props.provider === 'local_admin'
          ? t('本地管理员', 'Local administrator', '本機管理員')
          : 'OIDC';
  const title = msg('个人信息中心');
  const heading = full ? (
    <div className="pc-heading">
      <span className="pc-brand" aria-hidden="true">
        f
      </span>
      <strong>{title}</strong>
      <span className="pc-pill">
        {name} · {summary}
      </span>
    </div>
  ) : (
    <div className="pc-heading">
      <strong>{title}</strong>
      <span className="pc-pill">
        <Avatar.Member decorative name={name} memberId={props.memberId} size="sidebar" />
        <span>
          {name} · {summary}
        </span>
        <code>{email}</code>
      </span>
    </div>
  );
  const expand = t('展开全屏设置页', 'Open full settings', '展開全螢幕設定頁');
  const view = () => {
    if (props.switchView) props.switchView(tab);
    else setFull(!full);
  };
  const labels = [msg('个人资料与偏好'), msg('API 密钥 / PAT'), msg('账号安全与设备'), msg('消息与告警订阅')];
  const nav = (
    <nav className="pc-nav" role="tablist" aria-orientation={full ? 'vertical' : 'horizontal'} aria-label={title}>
      {tabs.map((id, i) => (
        <Button
          variant="rimless"
          embedded
          key={id}
          type="button"
          role="tab"
          id={'pc-tab-' + id}
          aria-controls="pc-panel"
          aria-selected={tab === id}
          tabIndex={tab === id ? 0 : -1}
          onClick={() => {
            setTab(id);
            pair(undefined);
          }}
          onKeyDown={(e) => {
            const dest = (
              { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: 3 } as Record<
                string,
                number
              >
            )[e.key];
            if (dest === undefined) return;
            e.preventDefault();
            const next = e.currentTarget.parentElement?.children[(dest + 4) % 4] as HTMLButtonElement;
            next.click();
            next.focus();
          }}
        >
          {labels[i]}
          {data && (i === 1 || i === 2) && <small>{i === 1 ? tokens.length : clients.length}</small>}
        </Button>
      ))}
    </nav>
  );
  const remove = async (ids: string[]) => {
    const result = await Promise.allSettled(ids.map((id) => api.revoke('clients', id)));
    if (result.some((r) => r.status === 'rejected')) {
      refresh();
      throw Error(
        t(
          '部分客户端撤销失败，请重试。',
          'Some clients could not be revoked. Try again.',
          '部分用戶端撤銷失敗，請重試。',
        ),
      );
    }
  };
  const linked = t('已关联', 'Linked', '已關聯');
  const orgLogin = props.provider === 'feishu' || props.provider === 'slack' ? identity + ' + Keycloak' : identity;
  const provider = (
    <div className="pc-item fr-setting-row">
      <MessageSquare size={16} />
      <div>
        <b>{orgLogin}</b> <span className="pc-account-name">{name}</span>
        <small>{t('组织身份登录', 'Organization sign-in', '組織身分登入')}</small>
      </div>
      <span className="pc-label">
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <rect x="3" y="10" width="18" height="12" rx="2" />
          <path d="M7 10V7a5 5 0 0 1 10 0v3" />
        </svg>
        {t('组织身份', 'Organization', '組織身分')}
      </span>
    </div>
  );
  const body = (
    <div
      className={full ? 'pc-body' : 'pc-body fr-form-body'}
      data-drawer-scroll=""
      key={tab}
      id="pc-panel"
      role="tabpanel"
      aria-labelledby={'pc-tab-' + tab}
    >
      {loadFailed && !loading && (
        <Button size="sm" onClick={refresh}>
          {t('重新加载个人设置', 'Reload settings', '重新載入個人設定')}
        </Button>
      )}
      {loading && !data && <Loading label={t('正在加载…', 'Loading…', '載入中…')} />}
      {tab === 'profile' && (
        <>
          <section className="pc-card" data-testid="settings-tab-profile">
            <div className="pc-item fr-setting-row">
              <Avatar.Member decorative name={name} memberId={props.memberId} size="profile" />
              <div>
                <b>{name}</b> <span className="pc-blue">{summary}</span>
                <small>{email}</small>
              </div>
              <Button variant="rimless" embedded className="pc-entry" onClick={() => show(true)}>
                {t('角色与权限', 'Roles & permissions', '角色與權限')} <ChevronRight size={14} aria-hidden="true" />
              </Button>
            </div>
            <div className="fr-profile-preferences">
              <div className="fr-setting-row">
                {msg('界面语言')}
                <LanguageSwitch segmented />
              </div>
              <div className="fr-setting-row">
                {msg('外观')}
                <Button
                  variant="rimless"
                  embedded
                  role="switch"
                  data-testid="profile-theme-toggle"
                  aria-checked={theme === 'dark'}
                  onClick={toggle}
                >
                  {theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
                  {msg('深色模式')}
                  <span aria-hidden="true" className="pc-track" />
                </Button>
              </div>
            </div>
          </section>
          <section className="pc-card pc-accounts">
            <div className="pc-item fr-section-heading">
              <b>{t('账号关联', 'Linked accounts', '帳號關聯')}</b>
              <small>
                {t(
                  '用于署名、评审同步与通知，登录统一走组织身份',
                  'Sign-in uses your organization identity',
                  '用於署名、評審同步與通知，使用組織身分登入',
                )}
                （{orgLogin}）
              </small>
            </div>
            {data && (
              <div className="pc-item fr-setting-row">
                <GitBranch size={16} />
                <div>
                  <b>GitHub</b> {github && <code>{github.externalUsername}</code>}{' '}
                  <span className={github ? 'pc-ok' : 'pc-label'}>
                    {github ? linked : t('未关联', 'Not linked', '未關聯')}
                  </span>
                  <small>{t('用于关联工单和识别提交人', 'Identify issue authors', '用於關聯工單與識別提交人')}</small>
                </div>
                {github ? (
                  <Button
                    variant="rimless"
                    embedded
                    className="pc-danger"
                    onClick={() =>
                      ask({
                        label: t('解除 GitHub 关联', 'Unlink GitHub', '解除 GitHub 關聯'),
                        run: () => api.github('unlink', { linkId: github.id }),
                      })
                    }
                  >
                    {t('解除关联', 'Unlink', '解除關聯')}
                  </Button>
                ) : (
                  <Button
                    variant="rimless"
                    embedded
                    className="pc-entry"
                    disabled={busy}
                    onClick={() => void perform(async () => pair(await api.start()), '')}
                  >
                    {t('立即关联', 'Link account', '立即關聯')} <ChevronRight size={14} aria-hidden="true" />
                  </Button>
                )}
              </div>
            )}
            {oauth?.enabled && (
              <div className="pc-item fr-setting-row">
                <GitBranch size={16} />
                <div>
                  <b>
                    {t(
                      '授权站内一键审批 PR（GitHub OAuth）',
                      'Approve PRs with GitHub OAuth',
                      '授權站內一鍵審批 PR（GitHub OAuth）',
                    )}
                  </b>{' '}
                  <span className={oauth.authorized ? 'pc-ok' : 'pc-label'}>
                    {oauth.authorized
                      ? t('已授权', 'Authorized', '已授權')
                      : oauth.expired
                        ? t('已过期', 'Expired', '已過期')
                        : t('未授权', 'Not authorized', '未授權')}
                  </span>
                  {oauth.externalUsername && <small>@{oauth.externalUsername}</small>}
                </div>
                {!oauth.authorized && (
                  <Button disabled={busy} onClick={() => void perform(api.authorizeGithub, '')}>
                    {t('授权 GitHub', 'Authorize GitHub', '授權 GitHub')}
                  </Button>
                )}
                {oauth.externalUsername && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      ask({
                        label: t('解除 GitHub 审批授权', 'Revoke GitHub approval access', '解除 GitHub 審批授權'),
                        run: api.revokeGithub,
                      })
                    }
                  >
                    {t('解除授权', 'Revoke', '解除授權')}
                  </Button>
                )}
              </div>
            )}
            {provider}
            {data && !loading && !loadFailed && (
              <div className="pc-item fr-setting-row" data-testid="feishu-binding">
                <MessageSquare size={16} />
                <div>
                  <b>{t('飞书', 'Feishu', '飛書')}</b>{' '}
                  {feishu && <code>{feishu.externalUsername || feishu.externalUserId}</code>}{' '}
                  <span className={feishu ? 'pc-ok' : 'pc-label'}>
                    {feishu ? linked : t('未关联', 'Not linked', '未關聯')}
                  </span>
                  {feishu && (
                    <small>
                      {feishu.externalUsername
                        ? feishu.externalUserId
                        : t('消息卡片通知', 'Message cards', '訊息卡片通知')}
                    </small>
                  )}
                </div>
              </div>
            )}

            {data && (
              <div className="pc-item fr-setting-row">
                <ListChecks size={16} />
                <div>
                  <b>{t('工单系统', 'Issue tracker', '工單系統')} · GitHub Issues</b>{' '}
                  {github && <code>{github.externalUsername}</code>}{' '}
                  <span className={github ? 'pc-ok' : 'pc-label'}>
                    {github ? linked : t('未关联', 'Not linked', '未關聯')}
                  </span>
                  <small>
                    {!github
                      ? t(
                          '关联 GitHub 后可管理工单同步',
                          'Link GitHub to manage issue sync',
                          '關聯 GitHub 後可管理工單同步',
                        )
                      : github.issuesEnabled === false
                        ? t('同步已暂停', 'Paused', '已暫停同步')
                        : t(
                            '复用 GitHub 账号，同步已接入仓库的工单',
                            'Sync issues from connected repositories',
                            '使用 GitHub 帳號同步已接入儲存庫的工單',
                          )}{' '}
                    {github?.issuesRepository}
                  </small>
                </div>
                {github && <Button onClick={() => manage(github)}>{t('管理', 'Manage', '管理')}</Button>}
              </div>
            )}
          </section>
        </>
      )}
      {data && tab === 'pat' && (
        <Tokens
          notify={notify}
          permissions={permissions}
          data={data}
          perform={perform}
          busy={busy}
          revoke={(id) =>
            ask({ label: t('撤销令牌', 'Revoke token', '撤銷權杖'), run: () => api.revoke('tokens', id) })
          }
        />
      )}
      {tab === 'security' && (
        <>
          <div className="pc-info">
            <Shield size={16} />
            <span>
              {props.provider === 'local_admin'
                ? t('当前登录方式', 'Sign-in method', '目前登入方式') + ' · ' + identity
                : t('登录统一通过组织身份', 'Organization sign-in', '登入統一透過組織身分') +
                  '（' +
                  orgLogin +
                  '）' +
                  t(
                    '完成，密码与 MFA 策略由组织管理员统一管控。',
                    ' · Password and MFA policies are managed by your organization.',
                    '完成，密碼及 MFA 政策由組織管理員統一管理。',
                  )}
            </span>
          </div>
          {data && (
            <section className="pc-card">
              <div className="pc-item fr-section-heading">
                <b>{t('已授权的客户端', 'Authorized clients', '已授權的用戶端')}</b>
                <small>
                  {t('通过浏览器授权登录的客户端', 'Clients authorized in the browser', '瀏覽器授權的用戶端')}
                </small>
                {!!clients.length && (
                  <Button
                    variant="rimless"
                    embedded
                    className="pc-danger"
                    onClick={() =>
                      ask({
                        label: t('全部撤销', 'Revoke all', '全部撤銷'),
                        run: () => remove(clients.map((c) => c.clientId)),
                      })
                    }
                  >
                    {t('全部撤销', 'Revoke all', '全部撤銷')}
                  </Button>
                )}
              </div>
              {clients.map((c) => (
                <div key={c.id} className="pc-item fr-setting-row">
                  <Monitor size={18} />
                  <div>
                    <b>{c.clientName}</b>
                    <small>
                      {t('授权于', 'Granted', '授權於')} {expiry(c.grantedAt)} ·{' '}
                      {c.scopes.map((key) => permissionDescription(key, locale)).join(' · ')} ·{' '}
                      {t('最近使用', 'Last used', '最近使用')}{' '}
                      {c.lastUsedAt ? new Date(c.lastUsedAt).toLocaleString() : '—'}
                    </small>
                  </div>
                  <Button
                    variant="rimless"
                    embedded
                    className="pc-danger"
                    onClick={() =>
                      ask({ label: t('撤销', 'Revoke', '撤銷') + ' ' + c.clientName, run: () => remove([c.clientId]) })
                    }
                  >
                    {t('撤销', 'Revoke', '撤銷')}
                  </Button>
                </div>
              ))}
              {!clients.length && (
                <div className="pc-zero">
                  <Shield size={16} />
                  <b>{t('暂无已授权的客户端', 'No authorized clients', '尚無授權用戶端')}</b>
                  <small>
                    {t(
                      '当你通过浏览器在 IDE 插件、命令行或 MCP 客户端中完成登录后，设备将显示在这里。',
                      'Sign in through your browser from an IDE plugin, CLI or MCP client to see it here.',
                      '透過瀏覽器在 IDE 外掛、命令列或 MCP 用戶端登入後，裝置將顯示在此。',
                    )}
                  </small>
                </div>
              )}
            </section>
          )}
          <Button variant="rimless" embedded className="pc-logout" data-testid="settings-logout-btn" onClick={logout}>
            {t('退出登录', 'Sign out', '登出')}
          </Button>
        </>
      )}
      {tab === 'notifications' && (data || !live) && (
        <section className="pc-card" data-testid="settings-tab-connections">
          <div className="pc-item fr-section-heading">
            <b>{t('通知', 'Notifications', '通知')}</b>
            <small>{t('按事项类型选择渠道', 'Choose channels by event', '依事項類型選擇管道')}</small>
          </div>
          <div className="pc-item">
            <div>
              <b id="pc-notification-navigation">
                {t('点击通知时跳转', 'Open linked pages on notification click', '點擊通知時跳轉')}
              </b>
              <small id="pc-notification-navigation-help">
                {t(
                  '关闭后，点击通知只标为已读，停留在当前页面。',
                  'When off, clicking a notification only marks it as read.',
                  '關閉後，點擊通知只標為已讀，停留在目前頁面。',
                )}
              </small>
            </div>
            {navigation.failed ? (
              <Button type="button" onClick={navigation.retry}>
                {t('重新加载', 'Retry', '重新載入')}
              </Button>
            ) : (
              <Button
                variant="rimless"
                embedded
                type="button"
                role="switch"
                aria-labelledby="pc-notification-navigation"
                aria-describedby="pc-notification-navigation-help"
                data-testid="notification-navigation"
                aria-checked={navigation.enabled}
                disabled={navigation.disabled}
                onClick={() => void navigation.toggle()}
              >
                <span aria-hidden="true" className="pc-track" />
              </Button>
            )}
          </div>
          {data && (
            <DataTable>
              <thead>
                <tr>
                  {[
                    t('事项类型', 'Event', '事項類型'),
                    t('工作台', 'Inbox', '工作台'),
                    t('飞书', 'Feishu', '飛書'),
                    t('邮件', 'Email', '郵件'),
                  ].map((n) => (
                    <th key={n}>{n}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.map(([id, label], i) => {
                  const preference = data.notificationPreferences?.find((p) => p.eventType === id);
                  const mandatory = preference?.mandatory || mandatoryNotification(id);
                  // Ignore old opt-outs for required channels.
                  const defaults = defaultNotificationChannels(id, available.feishu);
                  const channels = mandatory
                    ? [...new Set([...defaults, ...(preference?.channels ?? [])])]
                    : (preference?.channels ?? defaults);
                  const event = t(
                    label,
                    [
                      'Reviews and acceptance',
                      'Input',
                      'Intervention',
                      'Due soon',
                      'Budget alerts and approvals',
                      'Nodes',
                      'Role and permission changes',
                      'Digest',
                      'Account security',
                      'Welcome',
                      'Escalations',
                    ][i]!,
                    [
                      '評審與驗收',
                      '等待輸入',
                      '需人處理',
                      '到期提醒',
                      '預算預警與放行',
                      '節點健康',
                      '角色與權限變更',
                      '工作摘要',
                      '帳號安全',
                      '歡迎通知',
                      '待辦升級',
                    ][i]!,
                  );
                  return (
                    <tr key={id}>
                      <td>
                        {event}
                        {mandatory && <small>{t('必达 / 强制', 'Required', '必達 / 強制')}</small>}
                        {id === 'todo.waiting_input' && (
                          <small>{t('执行器提问', 'Executor questions', '執行器提問')}</small>
                        )}
                        {id === 'todo.due' && (
                          <small>{t('临近时限与已超时', 'Upcoming and overdue', '即將到期與已逾時')}</small>
                        )}
                      </td>
                      {(['workbench', 'feishu', 'email'] as const).map((ch) => (
                        <td key={ch}>
                          <Checkbox
                            labelled
                            aria-label={event + ' ' + ch}

                            disabled={
                              ch === 'workbench' ||
                              busy ||
                              loading ||
                              (mandatory &&
                                !(ch === 'feishu' && optionalFeishuDelivery(id) && !preference?.mandatory)) ||
                              !available[ch] ||
                              channelError
                            }
                            checked={ch === 'workbench' || (available[ch] && channels.includes(ch))}
                            onChange={(e) => {
                              const next = channels.filter((c) => c !== ch);
                              if (e.target.checked) next.push(ch);
                              void perform(() => api.notify(id, [...new Set(['workbench', ...next])]));
                            }}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          )}
          {live && (
            <>
              <p className="pc-note">
                {channelError ? (
                  t('渠道状态读取失败', 'Channel status unavailable', '管道狀態讀取失敗')
                ) : (
                  <>
                    {!available.feishu && t('飞书未开通。', 'Feishu unavailable. ', '飛書未開通。')}
                    {!available.email && t('邮件未开通。', 'Email unavailable. ', '郵件未開通。')}
                  </>
                )}
                {t(
                  '到期未处理将升级通知负责人。免打扰时段与频率仅对邮件生效。',
                  'Overdue items are escalated to the owner. Quiet hours and frequency apply only to email.',
                  '到期未處理會升級通知負責人。免打擾時段與頻率僅對郵件生效。',
                )}
              </p>
              <MailPreferences />
            </>
          )}
          <p className="pc-note">
            {t(
              '工作台通知不能关闭，到期提醒会按工作流的关卡时限发送',
              'Inbox delivery is always on. Reminders follow workflow deadlines.',
              '工作台通知無法關閉，到期提醒依工作流時限傳送。',
            )}
          </p>
        </section>
      )}
    </div>
  );
  const dialogs = (
    <>
      {roles && (
        <RolePermissions summary={summary} permissions={permissions} admin={!!props.admin} close={() => show(false)} />
      )}
      {confirm && (
        <ConfirmDialog
          danger
          title={confirm.label}
          onClose={() => ask(undefined)}
          onConfirm={() => {
            ask(undefined);
            void perform(confirm.run);
          }}
        >
          {t('确认执行此操作？', 'Confirm this action?', '確認執行此操作？')}
        </ConfirmDialog>
      )}
      {issues && (
        <Dialog title="GitHub Issues" onClose={() => manage(undefined)}>
          <form
            className="pc-config fr-form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void perform(() =>
                api.github('issues', {
                  linkId: issues.id,
                  enabled: issues.issuesEnabled !== false,
                  repository: issues.issuesRepository ?? '',
                }),
              ).then((ok) => {
                if (ok) manage(undefined);
              });
            }}
          >
            <label className="pc-check">
              <Checkbox
                labelled

                checked={issues.issuesEnabled !== false}
                onChange={(e) => manage({ ...issues, issuesEnabled: e.target.checked })}
              />{' '}
              {t('自动同步工单', 'Sync issues', '自動同步工單')}
            </label>
            <label>
              {t('仓库筛选（留空为全部）', 'Repository filter (optional)', '倉庫篩選（留空為全部）')}
              <Input
                placeholder="org/repo"
                pattern="[a-zA-Z0-9_\-]+/[a-zA-Z0-9_.\-]+"
                value={issues.issuesRepository ?? ''}
                onChange={(e) => manage({ ...issues, issuesRepository: e.target.value })}
              />
            </label>
            <Button variant="primary" type="submit" disabled={busy}>
              {t('保存配置', 'Save', '儲存設定')}
            </Button>
          </form>
        </Dialog>
      )}
      {device?.mode === 'connector' && (
        <Dialog title="关联 GitHub" onClose={() => pair(undefined)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void perform(async () => {
                await api.github('verify', { id: device.id, repo: data.get('repo'), login: data.get('login') });
                pair(undefined);
                refresh();
              }, '已关联 GitHub');
            }}
          >
            <p>在 10 分钟内将下方一次性验证码临时添加到你的 GitHub 公开简介。验证成功后即可删除。</p>
            <Input readOnly aria-label="验证码" value={device.code} />
            <a href="https://github.com/settings/profile" target="_blank" rel="noreferrer">
              编辑 GitHub 简介 ↗
            </a>
            <label>
              组织已接入的仓库
              <Input name="repo" required placeholder="owner/repo" />
            </label>
            <label>
              GitHub 用户名
              <Input name="login" required />
            </label>
            <Button type="submit" disabled={busy}>
              验证并关联
            </Button>
          </form>
        </Dialog>
      )}
      {device && device.mode !== 'connector' && (
        <Dialog title="GitHub" onClose={() => pair(undefined)}>
          <p>{t('在 GitHub 输入设备码完成授权', 'Enter the code on GitHub', '在 GitHub 輸入裝置碼完成授權')}</p>
          <Input readOnly autoComplete="off" aria-label="GitHub" value={device.code} />{' '}
          <a href="https://github.com/login/device" target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
        </Dialog>
      )}
    </>
  );
  return (
    <Drawer
      mask
      footer={null}
      size="md"
      title={title}
      heading={heading}
      fullscreen={full}
      testId={full ? 'page-personal-settings' : 'profile-drawer'}
      onClose={close}
      actions={
        full ? (
          <Button onClick={view} className="pc-collapse">
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14 4v6h6m-6 0 6-6M4 14h6v6m0-6-6 6" />
            </svg>
            {t('收起为抽屉', 'Open as drawer', '收合為抽屜')}
          </Button>
        ) : (
          <Button
            variant="rimless"
            embedded
            type="button"
            className="pc-expand"
            data-icon-only=""
            aria-label={expand}
            onClick={view}
          >
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14 4h6v6m0-6-6 6M4 14v6h6m-6 0 6-6" />
            </svg>
          </Button>
        )
      }
    >
      <div className={full ? 'pc-layout' : 'fr-drawer-stack'}>
        {nav}
        {body}
      </div>
      {!full && (
        <footer className="pc-foot fr-form-footer">
          <Button onClick={view}>
            {expand} <ArrowRight size={14} />
          </Button>
          <span role="status">
            {busy || loading ? t('同步中…', 'Saving…', '同步中…') : t('偏好设置', 'Preferences', '偏好設定')}
          </span>
          <kbd>Esc {t('关闭', 'Close', '關閉')}</kbd>
        </footer>
      )}
      {dialogs}
    </Drawer>
  );
}

function Tokens({
  notify,
  data,
  perform,
  revoke,
  busy,
  permissions,
}: {
  data: MemberConnectionsResponse;
  perform: Task;
  notify: Props['notify'];
  revoke: (id: string) => void;
  busy: boolean;
  permissions: ReadonlySet<string>;
}) {
  const t = useText();
  const locale = useFasrunLocale();
  const max = Math.min(90, data.orgMaxPatDays ?? 90);
  const [creating, create] = useState(false);
  const [name, rename] = useState('');
  const [days, change] = useState(Math.min(max, 30));
  const [scopes, choose] = useState<string[]>([]);
  const [token, show] = useState('');
  const list = data.personalAccessTokens?.filter((p) => !p.revokedAt) ?? [];
  const add = t('新建令牌', 'New token', '新增權杖');
  const begin = (primary: boolean) => (
    <Button
      variant="rimless"
      embedded
      type="button"
      className="pc-new-token"
      data-primary={primary}
      disabled={busy}
      onClick={() => create(true)}
    >
      <Plus size={14} />
      {add}
    </Button>
  );
  const copyToken = async () => {
    try {
      await navigator.clipboard.writeText(token);
      notify(t('已复制', 'Copied', '已複製'), 'success');
    } catch {
      notify(t('请手动复制', 'Copy manually', '請手動複製'), 'error');
    }
  };
  const expires = t('到期时间', 'Expires', '到期時間');
  const used = t('最近使用', 'Last used', '最近使用');
  const options = ['work.view', 'work.create', 'work.answer', 'observe.view'].filter(
    (p) => permissions.has(p) || permissions.has('*'),
  );
  const canIssue =
    !busy && !!name.trim() && days > 0 && days <= max && scopes.length > 0 && scopes.every((p) => options.includes(p));
  return (
    <>
      {token && (
        <section className="pc-card">
          <div className="pc-item fr-setting-row">
            <div>
              <Input readOnly autoComplete="off" aria-label="PAT" value={token} onFocus={(e) => e.target.select()} />
            </div>
            <Button onClick={() => void copyToken()}>
              <Copy size={14} />
              {t('复制', 'Copy', '複製')}
            </Button>
            <Button onClick={() => show('')}>{t('我已保存', 'Done', '已儲存')}</Button>
          </div>
        </section>
      )}
      <section className="pc-card">
        <div className="pc-item fr-section-heading">
          <b>{t('个人访问令牌', 'Personal access tokens', '個人存取權杖')}</b>
          <small>
            {t(
              '令牌只显示一次，到期后自动失效',
              'Shown only once. Tokens expire automatically.',
              '權杖僅顯示一次，到期後自動失效',
            )}
          </small>
          {!creating && !token && begin(false)}
        </div>
        {creating && (
          <form
            className="pc-config pc-token-form fr-form-card"
            aria-label={add}
            onSubmit={(e) => {
              e.preventDefault();
              if (!canIssue) return;
              void perform(async () => {
                const issued = await api.issue({ name: name.trim(), scopes, expiresInDays: days });
                show(issued.plaintextToken);
                create(false);
                rename('');
                choose([]);
              });
            }}
          >
            <h3>{add}</h3>
            <div className="pc-token-fields">
              <label className="field-group">
                {t('名称', 'Name', '名稱')}
                <Input
                  maxLength={120}
                  required
                  placeholder="ide-lin-mbp"
                  autoComplete="off"
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <fieldset disabled={busy}>
                <legend>
                  {t('范围（必选，至少一项）', 'Scopes (choose at least one)', '範圍（必選，至少一項）')}{' '}
                  <span aria-hidden="true">*</span>
                </legend>
                <div className="pc-token-options">
                  {options.map((p) => (
                    <label key={p}>
                      <Checkbox
                        labelled

                        checked={scopes.includes(p)}
                        onChange={(e) => choose(e.target.checked ? [...scopes, p] : scopes.filter((s) => s !== p))}
                      />
                      <span>{permissionDescription(p, locale)}</span>
                    </label>
                  ))}
                  {!options.length && t('当前账号没有可授权的范围', 'No available scopes', '目前帳號無可授權範圍')}
                </div>
              </fieldset>
              <div className="field-group">
                <span>
                  {t('有效期（必选）', 'Lifetime (required)', '有效期（必選）')} <span aria-hidden="true">*</span>
                </span>
                <Select aria-label={expires} value={String(days)} onValueChange={(v) => change(Number(v))}>
                  {[...new Set([7, 30, 60, max])]
                    .filter((d) => d <= max)
                    .map((d) => (
                      <option key={d} value={String(d)}>
                        {d} {t('天', 'days', '天')}
                      </option>
                    ))}
                </Select>
              </div>
            </div>
            <div className="pc-token-actions">
              <Button type="submit" variant="primary" disabled={!canIssue}>
                {t('生成令牌', 'Generate token', '產生權杖')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  create(false);
                  rename('');
                  choose([]);
                  change(Math.min(max, 30));
                }}
              >
                {t('取消', 'Cancel', '取消')}
              </Button>
              <small>
                {t(
                  '不选范围或有效期时不能生成，最长',
                  'Select scopes and a lifetime of up to',
                  '不選範圍或有效期時無法產生，最長',
                )}{' '}
                {max} {t('天', 'days', '天')}
              </small>
            </div>
          </form>
        )}
        {list.map((p) => (
          <div className="pc-item fr-setting-row" key={p.id}>
            <Terminal size={16} />
            <div>
              <b>{p.name}</b> <code>{p.tokenPrefix}…</code>
              <small>{p.scopes.map((key) => permissionDescription(key, locale)).join(' · ')}</small>
              <small>
                {new Date(p.expiresAt).getTime() <= Date.now() ? t('已过期', 'Expired', '已過期') : expires}{' '}
                {expiry(p.expiresAt)} · {used} {p.lastUsedAt ? expiry(p.lastUsedAt) : '—'}
              </small>
            </div>
            <Button
              variant="rimless"
              embedded
              className="pc-danger"
              disabled={busy}
              onClick={() => {
                show('');
                revoke(p.id);
              }}
            >
              {t('撤销', 'Revoke', '撤銷')}
            </Button>
          </div>
        ))}
        {!list.length && !creating && !token && (
          <div className="pc-zero">
            <KeyRound size={16} />
            <b>{t('暂无个人访问令牌', 'No personal access tokens', '尚無個人存取權杖')}</b>
            <small>
              {t(
                '创建 PAT 用于 CLI、脚本或自动化工具调用 fasrun API。',
                'Create a PAT for the CLI, scripts or automation using the fasrun API.',
                '建立 PAT 供 CLI、腳本或自動化工具呼叫 fasrun API。',
              )}
            </small>
            {begin(true)}
          </div>
        )}
      </section>
    </>
  );
}

type Timing = NonNullable<MemberOptions['mail']>;
function MailPreferences() {
  const msg = repositoryMessages(useFasrunLocale());
  const [orgZone, setOrgZone] = useState('Asia/Shanghai');
  const [choice, choose] = useState('');
  const [savedZone, saveZone] = useState('');
  const [value, set] = useState<Timing>();
  const [status, report] = useState('');
  useEffect(() => {
    void api
      .preferences()
      .then((pref) => {
        const zone = pref.timezoneSource === 'personal' || pref.timezoneExplicit ? pref.timezone : '';
        setOrgZone(pref.organizationTimezone || pref.timezone || 'Asia/Shanghai');
        choose(zone);
        saveZone(zone);
        set(
          pref.mail ?? {
            frequency: 'batch',
            quietStart: null,
            quietEnd: null,
            timezone: pref.timezone || 'Asia/Shanghai',
            urgentBypass: true,
            locale: 'zh-CN',
          },
        );
      })
      .catch(() => report(msg('无法读取邮件偏好')));
  }, []);
  if (!value) return <p>{status}</p>;
  return (
    <form
      className="fr-mail-prefs-form"
      onSubmit={(e) => {
        e.preventDefault();
        void api
          .savePreferences({
            mail: { ...value, timezone: choice || orgZone },
            ...(choice !== savedZone ? { timezone: choice || null } : {}),
          })
          .then(() => {
            saveZone(choice);
            report(msg('已保存邮件偏好'));
            window.dispatchEvent(new Event('fasrun:mail-preference'));
          })
          .catch(() => report(msg('请检查时区与静默时段')));
      }}
    >
      <label>
        {msg('投递频率')}
        <Select
          native
          value={value.frequency}
          onChange={(e) => set({ ...value, frequency: e.target.value as Timing['frequency'] })}
        >
          <option value="immediate">{msg('即时')}</option>
          <option value="batch">{msg('5 分钟合并')}</option>
          <option value="daily">{msg('仅每日摘要（09:00）')}</option>
        </Select>
      </label>
      <label>
        {msg('邮件语言')}
        <Select
          native
          value={value.locale}
          onChange={(e) => set({ ...value, locale: e.target.value as Timing['locale'] })}
        >
          <option value="zh-CN">简体中文</option>
          <option value="zh-TW">繁體中文</option>
          <option value="en">English</option>
        </Select>
      </label>
      <label>
        {msg('时区')} <TimezoneSelect organizationTimezone={orgZone} value={choice} onChange={choose} />
      </label>
      <label>
        {msg('静默开始')}
        <Input
          type="time"
          required={!!value.quietEnd}
          value={value.quietStart ?? ''}
          onChange={(e) => set({ ...value, quietStart: e.target.value || null })}
        />
      </label>
      <label>
        {msg('静默结束')}
        <Input
          type="time"
          required={!!value.quietStart}
          value={value.quietEnd ?? ''}
          onChange={(e) => set({ ...value, quietEnd: e.target.value || null })}
        />
      </label>
      <label>
        <Checkbox
          labelled

          checked={value.urgentBypass}
          onChange={(e) => set({ ...value, urgentBypass: e.target.checked })}
        />{' '}
        {msg('允许紧急通知穿透静默时段')}
      </label>
      <Button type="submit">{msg('保存邮件偏好')}</Button>
      <small role="status">{status}</small>
    </form>
  );
}
