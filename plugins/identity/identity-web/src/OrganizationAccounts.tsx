import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, ChevronRight, ConfirmDialog, Dialog, Info, OverlayPortal, ProviderLogo, Input } from '@fasrun/ui';
import type { AccountProviders } from '@fasrun/plugin-identity-common';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';
import { SettingSwitch } from './OrganizationSecurity.js';
import { CopyUrl } from './CopyUrl.js';

const labels = { feishu: '飞书', slack: 'Slack' };
const bases = ['https://open.feishu.cn', 'https://open.larksuite.com'] as const;
const options = ['feishu', 'slack'] as const;
type Provider = (typeof options)[number];
type Connection = {
  integrationId: string | null;
  bound: boolean;
  healthStatus: 'healthy' | 'degraded' | 'unknown';
  source?: string;
  appId?: string;
  apiBaseUrl?: string;
  scope?: string[];
  webhookUrl?: string;
  workspaceId?: string;
  hasAppSecret?: boolean;
  hasAccessToken?: boolean;
  hasEncryptKey?: boolean;
  hasVerificationToken?: boolean;
};
type Profile = {
  feishuRedirectUrl?: string;
  accountProviders: AccountProviders | null;
  accountBindings?: Provider[];
  accountIntegrations?: Partial<Record<Provider, Connection>>;
};
function Logo({ provider }: { provider: Provider }) {
  return (
    <i className="oa-logo" aria-hidden="true">
      {provider === 'feishu' ? (
        <ProviderLogo platform="feishu" size={24} />
      ) : (
        <svg width="24" height="24" viewBox="0 0 24 24">
          {['#36c5f0', '#2eb67d', '#ecb22e', '#e01e5a'].map((fill, n) => (
            <g key={fill} fill={fill} transform={'rotate(' + n * 90 + ' 12 12)'}>
              <rect x="1" y="7" width="10.5" height="4.5" rx="2.25" />
              <circle cx="9.25" cy="3.8" r="2.25" />
            </g>
          ))}
        </svg>
      )}
    </i>
  );
}
function Health({ item }: { item: Connection | undefined }) {
  return (
    <span className="oa-health" data-health={item?.healthStatus}>
      {!item?.integrationId
        ? '未配置'
        : item.healthStatus === 'healthy'
          ? '连接正常'
          : item.healthStatus === 'degraded'
            ? '连接异常'
            : '待检查'}
    </span>
  );
}
export function OrganizationAccounts({ api, markDirty }: OrganizationInfoProps) {
  const [profile, load] = useState<Profile | undefined>(api ? undefined : { accountProviders: {} });
  const [detail, select] = useState<Provider>();
  const [adding, add] = useState(false);
  const [verified, setVerified] = useState(false);
  const [busy, working] = useState(false),
    [error, fail] = useState(''),
    [modal, show] = useState('');
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!busy && (error || verified)) feedback.current?.scrollIntoView?.({ block: 'nearest' });
  }, [busy, error, verified]);
  const [revision, retry] = useState(0);
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    void read<Profile>('organization/info', controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) load(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('账号集成加载失败');
      });
    return () => controller.abort();
  }, [read, revision]);
  const [enabled, toggle] = useState(false);
  const [base, setBase] = useState<string>(bases[0]);
  const [dirty, dirtyState] = useState(false);
  function edit(value: boolean) {
    if (value) {
      setVerified(false);
      fail('');
    }
    dirtyState(value);
    markDirty?.(value);
  }
  if (!profile)
    return error ? (
      <Button
        onClick={() => {
          fail('');
          retry((v) => v + 1);
        }}
      >
        重试
      </Button>
    ) : (
      <p>正在加载…</p>
    );
  const connections = profile.accountIntegrations ?? {};
  const installed = options.filter(
    (k) =>
      connections[k]?.integrationId ||
      profile.accountProviders?.[k] !== undefined ||
      profile.accountBindings?.includes(k),
  );
  const notifications =
    profile.accountProviders === null
      ? !!profile.accountBindings?.includes('feishu')
      : !!profile.accountProviders?.feishu;
  const item = detail ? connections[detail] : undefined;
  const isFeishu = detail === 'feishu';
  const path = 'organization/account-integrations/' + detail;
  function enter(provider?: Provider, create = false, discard = false) {
    if (dirty && !discard) return show('放弃未保存的修改');
    select(provider);
    add(create);
    setVerified(false);
    show('');
    fail('');
    edit(false);
    toggle(notifications);
    setBase(provider ? (connections[provider]?.apiBaseUrl ?? bases[0]) : bases[0]);
  }
  async function remove() {
    if (!detail || !api || busy || !profile) return;
    working(true);
    try {
      await api.write(path, {}, 'DELETE');
      const next = { ...connections },
        providers = { ...profile.accountProviders };
      delete next[detail];
      delete providers[detail];
      load({
        ...profile,
        accountBindings: profile.accountBindings?.filter((p) => p !== detail) ?? [],
        accountIntegrations: next,
        accountProviders: providers,
      });
      show('');
      select(undefined);
      edit(false);
      fail('');
    } catch {
      fail('移除失败，请重试');
    } finally {
      working(false);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail || !api || busy || !profile) return;
    const finish = adding && (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'finish';
    if (finish && verified) return enter();
    const form = e.currentTarget,
      fields = new FormData(form);
    const value = (name: string) => {
      const field = fields.get(name);
      return typeof field === 'string' ? field.trim() : '';
    };
    const scope = value('scope')
      .split(/[，,\s]+/)
      .filter(Boolean);
    if (scope.some((id) => !/^oc_[\w-]+$/.test(id))) return fail('群聊 ID 须以 oc_ 开头，请用逗号或换行分隔。');
    const payload = isFeishu
      ? {
          appId: value('appId'),
          appSecret: value('appSecret'),
          apiBaseUrl: base,
          scope,
          notifications: enabled,
          verificationToken: value('verificationToken'),
          encryptKey: value('encryptKey'),
        }
      : { workspaceId: value('workspaceId'), accessToken: value('accessToken') };
    working(true);
    fail('');
    setVerified(false);
    // A failed probe can be retried against the saved credentials without another PUT.
    let saved = !dirty && !!item?.integrationId;
    const update = (connection: Connection) =>
      load({
        ...profile,
        accountIntegrations: { ...connections, [detail]: connection },
        accountProviders: {
          ...profile.accountProviders,
          [detail]: isFeishu ? enabled : (profile.accountProviders?.slack ?? false),
        },
      });
    try {
      if (!saved) {
        const connection = (await api.write(path, payload, 'PUT')) as Connection;
        saved = true;
        update(connection);
        for (const field of form.querySelectorAll<HTMLInputElement>('input[type=password]')) field.value = '';
        edit(false);
      }
      const checked = (await api.write(path + '/verify', {})) as Connection;
      update(checked);
      if (checked.healthStatus !== 'healthy') {
        fail('已保存，连接测试未通过。请检查凭据、应用权限和接入网关。');
      } else if (finish) {
        enter(undefined, false, true);
      } else {
        setVerified(true);
      }
    } catch {
      fail(saved ? '已保存，连接测试失败，请重试。' : '保存失败，请检查填写内容和连接器主密钥。');
    } finally {
      working(false);
    }
  }
  function credential(name: string, label: string, configured?: boolean, required = false) {
    return (
      <label>
        {label}
        <Input
          name={name}
          type="password"
          autoComplete="new-password"
          required={required && !configured}
          placeholder={configured ? '已配置，留空不修改' : required ? '请输入' : '选填'}
        />
      </label>
    );
  }
  const editor = detail && (
    <form
      data-fasrun-form="settings"
      className={adding ? 'org-settings oa-page oa-create' : undefined}
      onSubmit={(e) => void save(e)}
      onChange={() => edit(true)}
      key={detail}
    >
      <div className="oa-title">
        <h2>
          {adding ? (
            '添加' + labels[detail]
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => enter()}>
                账号集成
              </button>
              <ChevronRight size={16} />
              {labels[detail]}
            </>
          )}
        </h2>
        <Button type="button" onClick={() => enter()} disabled={busy}>
          {adding && item?.integrationId ? '关闭' : '取消'}
        </Button>
        <Button variant="primary" type="submit" value="finish" disabled={busy || !api}>
          {busy ? '正在保存并测试…' : adding ? (item?.integrationId ? '完成' : '添加') : '保存并测试连接'}
        </Button>
      </div>
      <fieldset className="oa-form" disabled={busy || !api}>
        <div className="org-hint">
          <Info size={17} />
          请完成「{labels[detail]}」基础信息配置。
          <a href={isFeishu ? base + '/app' : 'https://api.slack.com/apps'} target="_blank" rel="noreferrer">
            前往应用管理
          </a>
          {!adding && <Health item={item} />}
        </div>
        {!api && <p>预览模式，请勿填写真实凭据。</p>}
        {item?.source === 'startup' && <p role="status">已自动同步自初始化配置</p>}
        {isFeishu && (
          <section>
            <h3>选择集成的版本</h3>
            <p>提交后无法更改版本。</p>
            {bases.map((url, n) => (
              <label key={url} className="fr-form-radio">
                <input
                  type="radio"
                  name="version"
                  checked={base === url}
                  disabled={!!item?.integrationId}
                  onChange={() => setBase(url)}
                />
                {n ? 'Lark（国际版）' : '飞书（国内版）'}
              </label>
            ))}
          </section>
        )}
        <section>
          <h3>{isFeishu ? '创建自建应用，填写 App ID 和 App Secret' : '应用连接配置'}</h3>
          <p>
            {isFeishu
              ? '进入开放平台，在「应用详情」的「凭证与基础信息」中获取应用凭据。'
              : '填写 Slack 应用的 Bot Token，可指定工作区 ID 校验归属。'}
          </p>
          <div className="fr-form-grid">
            {isFeishu ? (
              <>
                <label>
                  App ID
                  <Input name="appId" required defaultValue={item?.appId ?? ''} placeholder="请输入" />
                </label>
                {credential('appSecret', 'App Secret', item?.hasAppSecret, true)}
              </>
            ) : (
              <>
                {credential('accessToken', 'Bot Token', item?.hasAccessToken, true)}
                <label>
                  工作区 ID
                  <Input name="workspaceId" defaultValue={item?.workspaceId ?? ''} placeholder="T…（选填）" />
                </label>
              </>
            )}
          </div>
        </section>
        <section>
          <h3>配置应用权限</h3>
          <p>
            {isFeishu
              ? '按需开通通讯录读取、消息发送及接收权限。连接测试验证应用凭据，各功能仍需在开放平台授权。'
              : '请授予 users:read 和 users:read.email 权限。'}
          </p>
          <div className="oa-test" ref={feedback}>
            <Button type="submit" value="test" variant="primary" disabled={busy || !api}>
              保存并测试连接
            </Button>
            {verified && <span role="status">配置已保存，连接测试通过。</span>}
            {error && <span role="alert">{error}</span>}
          </div>
        </section>
        {isFeishu && (
          <>
            <section>
              <h3>配置网页</h3>
              <p>添加网页应用能力，将下方地址填入桌面端和移动端主页。</p>
              {['桌面端主页', '移动端主页'].map((label) => (
                <CopyUrl key={label} label={label} value={window.location.origin + '/'} />
              ))}
            </section>
            <section>
              <h3>配置重定向 URL</h3>
              <p>使用飞书登录时，请在开放平台的安全设置中填写登录回调地址。启用登录还需在身份提供商配置飞书应用。</p>
              {profile.feishuRedirectUrl ? (
                <CopyUrl label="登录回调地址" value={profile.feishuRedirectUrl} />
              ) : (
                <p>请使用初始化配置中提供的飞书登录回调地址。</p>
              )}
            </section>
            <section>
              <h3>消息通知与卡片回调</h3>
              {item?.source === 'startup' && !item.hasVerificationToken && !item.hasEncryptKey && (
                <p role="note">
                  已自动带入初始化应用凭据（可直接发送飞书通知与同步通讯录）。如需启用卡片按钮审批回调与群聊 @
                  问答，请复制下方回调地址到飞书开放平台并补填 Verification Token / Encrypt Key。
                </p>
              )}
              <SettingSwitch
                title="消息通知"
                value={enabled}
                onChange={(v) => {
                  toggle(v);
                  edit(true);
                }}
              />
              {item?.webhookUrl ? (
                <CopyUrl
                  label="飞书事件/卡片回调地址（Webhook URL）"
                  value={window.location.origin + item.webhookUrl}
                />
              ) : (
                <p>保存后可复制飞书事件与卡片回调地址。</p>
              )}
              <div className="fr-form-grid">
                {credential('verificationToken', 'Verification Token', item?.hasVerificationToken)}
                {credential('encryptKey', 'Encrypt Key', item?.hasEncryptKey)}
              </div>
              <label>
                允许问答的群聊 ID
                <Input
                  name="scope"
                  placeholder="oc_…，多个 ID 用逗号分隔"
                  defaultValue={item?.scope?.join(', ') ?? ''}
                />
              </label>
              <p>留空表示不限群聊，回答仍受群成员权限交集限制。</p>
            </section>
          </>
        )}
        {!adding && (
          <section>
            <h3>更多操作</h3>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                fail('');
                show('移除集成');
              }}
            >
              移除集成
            </Button>
          </section>
        )}
      </fieldset>
    </form>
  );
  return (
    <OverlayPortal>
      <div className="org-settings oa-page">
        {detail && !adding ? (
          editor
        ) : (
          <>
            <h2>账号集成</h2>
            <div className="org-hint">
              <Info size={17} />
              集成企业服务平台，配置应用凭据、消息通知与卡片回调。
            </div>
            <div className="oa-actions">
              <Button
                variant="primary"
                size="sm"
                disabled={installed.length === options.length}
                onClick={() => show('添加账号集成')}
              >
                添加账号集成
              </Button>
            </div>
            {installed.map((k) => (
              <article key={k}>
                <header>
                  <Logo provider={k} />
                  <strong>{labels[k]}</strong>
                  <Health item={connections[k]} />
                  <button onClick={() => enter(k)}>
                    查看详情 <ChevronRight size={16} />
                  </button>
                </header>
                <div className="oa-status">
                  {k === 'feishu' ? '消息通知' : '应用连接'}
                  <span>
                    {k === 'feishu' && !notifications ? '未开启' : connections[k]?.bound ? '已开启' : '未就绪'}
                  </span>
                </div>
              </article>
            ))}
            {!installed.length && <p>暂无账号集成</p>}
            {api?.read && <DeliveryFailures api={api} channel="feishu" />}
          </>
        )}
        {adding && detail && (
          <Dialog
            fullscreen
            layout="panel"
            title={'添加' + labels[detail]}
            closeDisabled={busy}
            onClose={() => enter()}
          >
            {editor}
          </Dialog>
        )}
        {modal === '放弃未保存的修改' ? (
          <ConfirmDialog
            title={modal}
            confirmLabel="放弃修改"
            onClose={() => show('')}
            onConfirm={() => enter(undefined, false, true)}
          >
            离开后，未保存的凭据和配置将丢失。
          </ConfirmDialog>
        ) : modal === '移除集成' && detail ? (
          <ConfirmDialog
            title={modal}
            danger
            confirmLabel="移除"
            closeDisabled={busy}
            onClose={() => show('')}
            onConfirm={() => void remove()}
          >
            移除后将停用该组织的{labels[detail]}集成，保留成员和账号关联。{error && <p role="alert">{error}</p>}
          </ConfirmDialog>
        ) : (
          modal && (
            <Dialog className="oa-picker" size="medium" title={modal} onClose={() => show('')}>
              {options
                .filter((k) => !installed.includes(k))
                .map((k) => (
                  <div className="oa-option" data-fasrun-form="settings" key={k}>
                    <Logo provider={k} />
                    <div>
                      <strong>{labels[k]}</strong>
                      <p>
                        {k === 'feishu'
                          ? '支持飞书自建应用、通讯录同步、消息通知和交互卡片'
                          : '支持 Slack 工作区授权和通讯录同步'}
                      </p>
                    </div>
                    <Button aria-label={'添加' + labels[k]} onClick={() => enter(k, true)}>
                      添加
                    </Button>
                  </div>
                ))}
            </Dialog>
          )
        )}
      </div>
    </OverlayPortal>
  );
}
type Delivery = {
  id: string;
  channel: string;
  attempts: number;
  recipientMemberId: string;
  lastError: string;
  updatedAt: string;
};
export function DeliveryFailures({
  api,
  onCount,
  channel,
}: {
  onCount?: (count: number) => void;
  channel: 'email' | 'feishu';
  api: NonNullable<OrganizationInfoProps['api']>;
}) {
  const [rows, setRows] = useState<Delivery[]>();
  const [error, fail] = useState('');
  const [pending, mark] = useState('');
  const [revision, reload] = useState(0);
  const read = api.read;
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    fail('');
    void read<{ items: Delivery[] }>('notification-outbox?status=failed&limit=50&channel=' + channel, controller.signal)
      .then(({ items }) => {
        if (!controller.signal.aborted) setRows(items.filter((r) => r.channel === channel));
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('加载失败，请确认组织管理员权限后重试');
      });
    return () => controller.abort();
  }, [read, revision, channel]);
  async function retry(id: string) {
    mark(id);
    try {
      await api.write('notification-outbox/' + encodeURIComponent(id) + '/retry', {});
      setRows((current) => current?.filter((row) => row.id !== id));
      reload((n) => n + 1);
    } catch {
      fail('重新投递失败，请刷新后重试');
    } finally {
      mark('');
    }
  }

  const [expanded, expand] = useState('');
  useEffect(() => {
    onCount?.(rows?.length ?? 0);
  }, [onCount, rows]);
  const refresh = () => {
    expand('');
    reload((n) => n + 1);
  };
  if (channel === 'email')
    return (
      <article className="oa-failures">
        <header>
          <strong>邮件投递失败记录</strong>
          {rows && (
            <span className="omail-tag" data-tone={rows.length ? 'error' : ''}>
              {rows.length === 50 ? '最近 50' : rows.length} 条
            </span>
          )}
          <Button size="sm" disabled={!!pending} onClick={refresh}>
            刷新
          </Button>
        </header>
        {error && <p role="alert">{error}</p>}
        {!error && !rows?.length && <p>{rows ? '暂无失败的投递记录' : '正在加载…'}</p>}
        {!!rows?.length && (
          <div>
            <table>
              <thead>
                <tr>
                  <th>失败时间</th>
                  <th>收件成员 ID</th>
                  <th>失败原因</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const open = expanded === row.id;
                  return (
                    <Fragment key={row.id}>
                      <tr aria-expanded={open} onClick={() => expand(open ? '' : row.id)}>
                        <td>
                          <time dateTime={row.updatedAt}>{new Date(row.updatedAt).toLocaleString()}</time>
                        </td>
                        <td>{row.recipientMemberId}</td>
                        <td>
                          <button type="button" aria-expanded={open}>
                            <ChevronRight size={14} />
                            {row.lastError || '投递失败'}
                          </button>
                        </td>
                        <td>
                          <Button
                            size="sm"
                            disabled={!!pending}
                            onClick={(e) => {
                              e.stopPropagation();
                              void retry(row.id);
                            }}
                          >
                            {pending === row.id ? '提交中…' : '重试'}
                          </Button>
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={4}>
                            已尝试 {row.attempts} 次 · 记录 ID {row.id}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>
    );
  return (
    <article className="oa-failures">
      <header>
        <strong>飞书投递失败记录</strong>
        <Button size="sm" disabled={!!pending} onClick={() => reload((n) => n + 1)}>
          刷新
        </Button>
      </header>
      {error && <p role="alert">{error}</p>}
      {!error && !rows?.length && <div>{rows ? '暂无失败的投递记录' : '正在加载…'}</div>}
      {rows?.map((row) => (
        <div className="oa-failure" key={row.id}>
          <div>
            <strong>{row.channel === 'email' ? '邮件' : '飞书'}</strong> · {row.lastError || '投递失败'}
            <small>
              {row.recipientMemberId} · <time dateTime={row.updatedAt}>{new Date(row.updatedAt).toLocaleString()}</time>{' '}
              · 已尝试 {row.attempts} 次
            </small>
          </div>
          <Button size="sm" disabled={!!pending} onClick={() => void retry(row.id)}>
            {pending === row.id ? '提交中…' : '重试'}
          </Button>
        </div>
      ))}
    </article>
  );
}
