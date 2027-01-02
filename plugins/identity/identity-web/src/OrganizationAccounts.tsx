import {
  PageHeader,
  FormError,
  Alert,
  Radio,
  Checkbox,
  ConfigSkeleton,
  TabBar,
  Tag,
  ArrowLeft,
  Button,
  Plus,
  ExternalLink,
  Eye,
  ChevronRight,
  ConfirmDialog,
  Dialog,
  OverlayPortal,
  ProviderLogo,
  Input,
} from '@fasrun/ui';
import { useEffect, useId, useRef, useState } from 'react';
import type { AccountProviders } from '@fasrun/plugin-identity-common';
import { configError, type OrganizationInfoProps } from './ScopeInfoPage.js';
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
  verifyError?: string;
  appId?: string;
  apiBaseUrl?: string;
  scope?: string[];
  webhookUrl?: string;
  connectionMode?: 'websocket' | 'webhook';
  workspaceId?: string;
  readOnly?: boolean;
  proactiveGroups?: readonly { chatId: string; chatName?: string; teamId: string; repo: string }[];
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
          {[
            'var(--fasrun-palette-cyan)',
            'var(--fasrun-palette-green)',
            'var(--fasrun-palette-yellow)',
            'var(--fasrun-palette-magenta)',
          ].map((fill, n) => (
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
const appTypes = { feishu: '自建应用', slack: 'Slack App' };
function callbackStatus(item?: Connection) {
  if (item?.connectionMode === 'websocket') return '长连接';
  if (item?.hasVerificationToken && item.hasEncryptKey) return '已配置';
  return item?.hasVerificationToken || item?.hasEncryptKey ? '配置不完整' : '未配置';
}

function IntegrationCard({
  provider,
  item,
  notifications,
  onOpen,
}: {
  provider: Provider;
  item: Connection | undefined;
  notifications: boolean;
  onOpen: () => void;
}) {
  const feishu = provider === 'feishu';
  const id = feishu ? item?.appId : item?.workspaceId;
  const enabled = feishu ? notifications && !item?.readOnly : item?.bound;
  const groupCount = item?.proactiveGroups?.length ?? 0;
  return (
    <article className="oa-integration" aria-label={labels[provider]}>
      <div className="oa-identity">
        <Logo provider={provider} />
        <div>
          <div className="oa-name">
            <strong>{labels[provider]}</strong>
            <small>{appTypes[provider]}</small>
            <Health item={item} />
          </div>
          {id && <code title={id}>{id}</code>}
        </div>
      </div>
      <div className="oa-capabilities">
        <span>
          {feishu ? '消息通知' : '应用连接'}{' '}
          <b data-on={enabled && item?.bound}>
            {feishu && item?.readOnly
              ? '只读'
              : feishu && !notifications
                ? '未开启'
                : item?.bound
                  ? '已开启'
                  : '未就绪'}
          </b>
        </span>
        {feishu && (
          <span>
            卡片回调{' '}
            <b data-on={item?.connectionMode === 'websocket' || (!!item?.hasVerificationToken && !!item.hasEncryptKey)}>
              {callbackStatus(item)}
            </b>
          </span>
        )}
        {feishu && (
          <span>
            群线索监听{' '}
            <b data-on={!!groupCount && enabled && item?.bound}>
              {groupCount ? '已绑定 ' + groupCount + ' 个群' : '未绑定'}
            </b>
          </span>
        )}
      </div>
      <footer>
        <Button variant="rimless" embedded type="button" className="oa-details-link" onClick={onOpen}>
          查看详情 <ChevronRight size={14} />
        </Button>
      </footer>
    </article>
  );
}

const httpsHint = 'Webhook 回调需公网可访问的 HTTPS 地址，本地部署建议使用长连接。';
function accountError(error: unknown, fallback: string) {
  const problem = error as { detail?: unknown; message?: unknown } | null;
  for (const message of [problem?.detail, configError(error, ''), problem?.message]) {
    if (
      typeof message === 'string' &&
      /[一-鿿]/.test(message) &&
      message.length <= 200 &&
      !/https?:\/\/|[\r\n]|(?:\d{1,3}\.){3}\d{1,3}/i.test(message)
    )
      return message;
  }
  return fallback;
}
function Credential({
  name,
  label,
  configured,
  required,
  paired,
}: {
  name: string;
  label: string;
  configured?: boolean | undefined;
  required?: boolean;
  paired?: boolean;
}) {
  const [visible, reveal] = useState(false);
  const id = useId();
  const mustFill = !!required && !configured;
  return (
    <div className="omail-password oa-credential">
      <label htmlFor={id}>
        {mustFill && <span aria-hidden="true">*</span>}
        {label}
      </label>
      <div>
        <Input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          aria-required={mustFill}
          required={mustFill && !paired}
          maxLength={4096}
          showCount={false}

          placeholder={configured ? '已配置，留空不修改' : required ? '请输入' : '选填'}
        />
        <Button
          variant="rimless"
          embedded
          type="button"
          className="oa-reveal"

          aria-pressed={visible}
          aria-label={(visible ? '隐藏' : '显示') + label}
          onClick={() => reveal(!visible)}
        >
          <Eye size={15} />
        </Button>
      </div>
    </div>
  );
}
const socketStates = {
  connected: '已连接',
  connecting: '连接中',
  reconnecting: '重连中，请检查网络和飞书应用凭据',
  failed: '连接异常，请检查应用凭据和外网访问权限',
  unavailable: '连接异常，无法访问接入网关',
  inactive: '长连接未启用',
};
function SocketStatus({ read }: { read: NonNullable<OrganizationInfoProps['api']>['read'] }) {
  const [status, setStatus] = useState<{ state: keyof typeof socketStates; reason?: string }>({ state: 'connecting' });
  useEffect(() => {
    if (!read) return;
    const request = read;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await request<typeof status>(
          'organization/account-integrations/feishu/connection-status',
          controller.signal,
        );
        if (!controller.signal.aborted) setStatus(result);
      } catch {
        if (!controller.signal.aborted) setStatus({ state: 'unavailable' });
      }
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 5000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [read]);
  return (
    <span
      aria-live="polite"
      className="oa-health"
      data-health={status.state === 'connected' ? 'healthy' : status.state === 'connecting' ? undefined : 'degraded'}
    >
      {status.reason === 'credentials'
        ? '连接异常，无法读取应用凭据'
        : (socketStates[status.state] ?? socketStates.unavailable)}
    </span>
  );
}
const socketHint =
  '在飞书开放平台「事件与回调」中，分别选择「使用长连接接收事件」和「使用长连接接收回调」，订阅接收消息（im.message.receive_v1）和卡片回传交互（card.action.trigger），并发布应用版本。';
export function OrganizationAccounts({ api, markDirty }: OrganizationInfoProps) {
  const [profile, load] = useState<Profile | undefined>(api ? undefined : { accountProviders: {} });
  const [detail, select] = useState<Provider>();
  const [editorMode, setEditorMode] = useState<'create' | 'edit'>();
  const adding = editorMode === 'create';
  const [formVersion, resetForm] = useState(0);
  const [mode, setMode] = useState<'websocket' | 'webhook'>('websocket');
  const [clearCallbacks, setClearCallbacks] = useState(false);
  const [invalidField, invalidate] = useState<'appId' | 'callbacks' | 'scope'>();
  const [sent, setSent] = useState(false);
  const [verified, setVerified] = useState(false);
  const [busy, working] = useState(false),
    [error, fail] = useState(''),
    [modal, show] = useState('');
  const feedback = useRef<HTMLSpanElement>(null);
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
  const [readOnly, setReadOnly] = useState(false);
  const editorForm = useRef<HTMLFormElement>(null);
  const [base, setBase] = useState<string>(bases[0]);
  const [dirty, dirtyState] = useState(false);
  function edit(value: boolean) {
    if (value) {
      invalidate(undefined);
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
      <ConfigSkeleton />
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
  const groups = isFeishu ? (item?.proactiveGroups ?? []) : [];
  const dependencyWarning = groups.length > 0 && (
    <p>当前有 {groups.length} 个团队飞书监听群正在使用此连接接收主动工作线索，停用后将同时暂停群线索接收。</p>
  );
  const path = 'organization/account-integrations/' + detail;
  const local =
    window.location.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const bound = item?.bound ?? !!(detail && profile.accountBindings?.includes(detail));
  const editorTitle = detail ? (adding && !item?.integrationId ? '添加' : '编辑') + labels[detail] : '';
  const alert = error && (
    <FormError ref={feedback} className="oa-feedback" as="span">
      {error}
    </FormError>
  );
  function enter(provider?: Provider, create = false, discard = false) {
    if (dirty && !discard) return show('放弃未保存的修改');
    select(provider);
    setMode(create ? 'websocket' : (connections.feishu?.connectionMode ?? 'webhook'));
    setEditorMode(create ? 'create' : undefined);
    setSent(false);
    setClearCallbacks(false);
    invalidate(undefined);
    setVerified(false);
    show('');
    fail('');
    edit(false);
    toggle(create && provider === 'feishu' ? true : notifications);
    setReadOnly(!!connections.feishu?.readOnly);
    setBase(provider ? (connections[provider]?.apiBaseUrl ?? bases[0]) : bases[0]);
  }
  function closeEditor(discard = false) {
    enter(adding ? undefined : detail, false, discard);
  }
  async function notificationAction(next?: boolean) {
    if (!api || !profile || busy || !isFeishu) return;
    working(true);
    fail('');
    setSent(false);
    try {
      if (next === undefined) {
        await api.write(path + '/test-message', {});
        setSent(true);
      } else {
        await api.write('organization', { accountProviders: { feishu: next } }, 'PATCH');
        load({ ...profile, accountProviders: { ...profile.accountProviders, feishu: next } });
        toggle(next);
      }
    } catch (e) {
      fail(accountError(e, next === undefined ? '测试消息发送失败，请稍后重试' : '更新消息通知失败，请稍后重试'));
    } finally {
      working(false);
    }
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
    } catch (e) {
      fail(accountError(e, '移除失败，请重试'));
    } finally {
      working(false);
    }
  }
  async function save(form: HTMLFormElement, confirmed = false) {
    if (!detail || !api || busy || !profile) return;
    setVerified(false);
    invalidate(undefined);
    const fields = new FormData(form);
    const value = (name: string) => {
      const field = fields.get(name);
      return typeof field === 'string' ? field.trim() : '';
    };
    const appId = value('appId');
    if (isFeishu && !/^[A-Za-z0-9_-]{1,128}$/.test(appId)) {
      invalidate('appId');
      return fail('App ID 仅支持 1 至 128 位字母、数字、下划线或短横线，通常以 cli_ 开头。');
    }
    const verificationToken = value('verificationToken');
    const encryptKey = value('encryptKey');
    if (
      isFeishu &&
      mode === 'webhook' &&
      (!(verificationToken || item?.hasVerificationToken) || !(encryptKey || item?.hasEncryptKey))
    ) {
      invalidate('callbacks');
      return fail('Webhook 模式请同时填写 Verification Token 与 Encrypt Key。');
    }
    const scope = value('scope')
      .split(/[，,\s]+/)
      .filter(Boolean);
    if (scope.length > 200 || scope.some((id) => !/^oc_[\w-]{1,128}$/.test(id))) {
      invalidate('scope');
      return fail('群聊 ID 须以 oc_ 开头，请用逗号或换行分隔，最多 200 个。');
    }
    const payload = isFeishu
      ? {
          appId,
          appSecret: value('appSecret'),
          apiBaseUrl: base,
          scope,
          notifications: enabled,
          ...(readOnly !== !!item?.readOnly ? { readOnly } : {}),
          connectionMode: mode,
          ...(mode === 'webhook'
            ? { verificationToken, encryptKey }
            : clearCallbacks
              ? { clearCallbackSecrets: true }
              : {}),
        }
      : { workspaceId: value('workspaceId'), accessToken: value('accessToken') };
    if (!confirmed && groups.length && ((notifications && !enabled) || (readOnly && !item?.readOnly)))
      return show('保存飞书配置');
    working(true);
    fail('');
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
        resetForm((version) => version + 1);
        setClearCallbacks(false);
        edit(false);
      }
      const checked = (await api.write(path + '/verify', {})) as Connection;
      update(checked);
      if (checked.healthStatus !== 'healthy') {
        fail('已保存，连接测试未通过。' + (checked.verifyError ?? '请检查凭据、应用权限和接入网关。'));
      } else {
        setVerified(true);
      }
    } catch (e) {
      fail(
        saved
          ? '已保存，连接测试失败。' + accountError(e, '请稍后重试。')
          : accountError(e, '保存失败，请检查填写内容和连接器主密钥。'),
      );
    } finally {
      working(false);
    }
  }
  const editor = detail && editorMode && (
    <form
      data-fasrun-form="settings"
      className="org-settings oa-page oa-create"
      ref={editorForm}
      onSubmit={(e) => {
        e.preventDefault();
        void save(e.currentTarget);
      }}
      onChange={() => edit(true)}
      key={detail}
    >
      <div className="oa-title">
        <h2>{editorTitle}</h2>
        <Button type="button" onClick={() => closeEditor()} disabled={busy}>
          {item?.integrationId ? '关闭' : '取消'}
        </Button>
        <Button variant="primary" type="submit" disabled={busy || !api}>
          {busy ? '正在保存并测试…' : adding && !item?.integrationId ? '添加并测试连接' : '保存并测试连接'}
        </Button>
      </div>
      <fieldset key={formVersion} className="oa-form" disabled={busy || !api}>
        <Alert className="org-hint" density="compact" tone="info">
          请完成「{labels[detail]}」基础信息配置。
          <a href={isFeishu ? base + '/app' : 'https://api.slack.com/apps'} target="_blank" rel="noreferrer">
            前往应用管理
          </a>
          {item?.integrationId && <Health item={item} />}
        </Alert>
        {verified && (
          <span role="status" ref={feedback} className="oa-feedback">
            {labels[detail]}集成已保存并连接正常。
            {isFeishu &&
              (mode === 'websocket' ? '请在下方确认长连接状态。' : '可复制下方 Webhook URL 完成事件回调配置。')}
          </span>
        )}
        {!invalidField && alert}
        {!api && <p>预览模式，请勿填写真实凭据。</p>}
        {item?.source === 'startup' && <p role="status">已自动同步自初始化配置</p>}
        {isFeishu && (
          <section>
            <h3>选择集成的版本</h3>
            <p>提交后无法更改版本。</p>
            {bases.map((url, n) => (
              <label key={url} className="fr-form-radio">
                <Radio
                  labelled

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
                  <Input
                    name="appId"
                    aria-invalid={invalidField === 'appId'}
                    required
                    defaultValue={item?.appId ?? ''}
                    placeholder="请输入"
                  />
                  {invalidField === 'appId' && alert}
                </label>
                <Credential name="appSecret" label="App Secret" configured={item?.hasAppSecret} required />
              </>
            ) : (
              <>
                <Credential name="accessToken" label="Bot Token" configured={item?.hasAccessToken} required />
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
        </section>
        {isFeishu && (
          <>
            <section>
              <h3>配置网页</h3>
              <p>添加网页应用能力，将下方地址填入桌面端和移动端主页。</p>
              {local && (
                <p role="note">网页主页需公网可访问的 HTTPS 地址，使用长连接接收事件与回调无需配置公网主页。</p>
              )}
              {['桌面端主页', '移动端主页'].map((label) => (
                <CopyUrl key={label} label={label} value={window.location.origin + '/'} />
              ))}
            </section>
            <section>
              <h3>配置重定向 URL</h3>
              <p>
                飞书单点登录需同时在身份提供商（Keycloak）中配置此应用凭据；仅在当前页面添加只启用通讯录同步、消息通知与卡片回调。请在飞书开放平台的安全设置中填写登录回调地址。
              </p>
              {profile.feishuRedirectUrl ? (
                <CopyUrl label="登录回调地址" value={profile.feishuRedirectUrl} />
              ) : (
                <p>请使用初始化配置中提供的飞书登录回调地址。</p>
              )}
            </section>
            <section>
              <h3>消息通知与卡片回调</h3>
              {mode === 'webhook' &&
                item?.source === 'startup' &&
                !item.hasVerificationToken &&
                !item.hasEncryptKey && (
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
              {item?.integrationId && (
                <SettingSwitch
                  title="只读模式"
                  hint="开启后将暂停飞书消息通知、卡片交互和群线索接收。"
                  value={readOnly}
                  onChange={(v) => {
                    setReadOnly(v);
                    edit(true);
                  }}
                />
              )}
              <h4>事件与卡片回调</h4>
              {(['websocket', 'webhook'] as const).map((value) => (
                <label className="fr-form-radio" key={value}>
                  <Radio
                    labelled

                    name="connectionMode"
                    value={value}
                    checked={mode === value}
                    onChange={() => {
                      setMode(value);
                      setClearCallbacks(false);
                    }}
                  />
                  {value === 'websocket'
                    ? '长连接模式（推荐，无需公网 HTTPS 与回调密钥）'
                    : 'Webhook 回调模式（公网部署）'}
                </label>
              ))}
              {mode === 'websocket' ? (
                <>
                  <p>仅需 App ID 和 App Secret。{socketHint}</p>
                  {item?.connectionMode === 'websocket' && (
                    <p>
                      长连接状态 <SocketStatus key={formVersion} read={read} />
                    </p>
                  )}
                  {(item?.hasVerificationToken || item?.hasEncryptKey) && (
                    <label className="oa-clear">
                      <Checkbox
                        labelled

                        checked={clearCallbacks}
                        onChange={(e) => setClearCallbacks(e.target.checked)}
                      />
                      清除回调密钥（Verification Token 与 Encrypt Key）
                    </label>
                  )}
                </>
              ) : (
                <>
                  <p>
                    启用卡片审批回调与群聊 @ 问答时，必须在飞书开放平台开启事件加密并同时填写 Verification Token 与
                    Encrypt Key（仅填 Verification Token 无法通过真实事件验签）。
                  </p>
                  {local && <p role="note">{httpsHint}</p>}
                  {item?.webhookUrl ? (
                    <CopyUrl
                      label="飞书事件/卡片回调地址（Webhook URL）"
                      value={window.location.origin + item.webhookUrl}
                    />
                  ) : (
                    <p>保存后可复制飞书事件与卡片回调地址。</p>
                  )}
                  <div className="fr-form-grid">
                    <Credential
                      name="verificationToken"
                      label="Verification Token"
                      configured={item?.hasVerificationToken}
                      paired
                      required
                    />
                    <Credential
                      name="encryptKey"
                      label="Encrypt Key"
                      configured={item?.hasEncryptKey}
                      paired
                      required
                    />
                  </div>
                </>
              )}
              {invalidField === 'callbacks' && alert}
              <label>
                允许问答的群聊 ID
                <Input
                  name="scope"
                  placeholder="oc_…，多个 ID 用逗号分隔"
                  defaultValue={item?.scope?.join(', ') ?? ''}
                />
              </label>
              {invalidField === 'scope' && alert}
              <p>留空表示不限群聊，回答仍受群成员权限交集限制。主动工作监听群由团队单独配置。</p>
            </section>
          </>
        )}
      </fieldset>
    </form>
  );
  function editConnection() {
    setEditorMode('edit');
    fail('');
    setSent(false);
  }
  const available = options.filter((provider) => !installed.includes(provider));
  const help = (
    <Button type="button" onClick={() => show('帮助手册')}>
      帮助手册 <ExternalLink size={14} />
    </Button>
  );
  return (
    <OverlayPortal>
      <div className="org-settings oa-page">
        {detail && !adding ? (
          <div className={isFeishu ? 'oa-detail oa-feishu' : 'oa-detail'} data-fasrun-form="settings">
            {isFeishu ? (
              <>
                <Button
                  variant="rimless"
                  embedded
                  className="oa-back"
                  type="button"
                  disabled={busy}
                  onClick={() => enter()}
                >
                  <ArrowLeft size={15} /> 返回账号集成列表
                </Button>
                <div className="oa-overview">
                  <div className="oa-identity">
                    <Logo provider="feishu" />
                    <div>
                      <div className="oa-name">
                        <h2>飞书（自建应用）</h2>
                        <Health item={item} />
                      </div>
                      {item?.appId && <code title={item.appId}>{item.appId}</code>}
                    </div>
                  </div>
                  <div className="oa-overview-actions">
                    <Button type="button" disabled={busy} onClick={editConnection}>
                      编辑配置
                    </Button>
                    {help}
                  </div>
                </div>
              </>
            ) : (
              <h2>
                <Button type="button" disabled={busy} onClick={() => enter()}>
                  账号集成
                </Button>
                <ChevronRight size={16} /> Slack
              </h2>
            )}
            <Alert className="org-hint" density="compact" tone="info">
              <span>
                配置需要启用的集成功能，支持{isFeishu ? '「飞书」消息通知、卡片回调与群线索监听' : ' Slack 通讯录同步'}
                ，详细配置说明可查看
                {help}
              </span>
            </Alert>
            <section>
              <h3>
                基础信息
                {isFeishu && (
                  <span className="oa-health" data-health={bound ? 'healthy' : undefined}>
                    {bound ? '已绑定' : '未绑定'}
                  </span>
                )}
              </h3>
              <ol>
                <li>
                  <span>进入{isFeishu ? '飞书开放平台' : 'Slack 应用管理'}，创建应用并配置权限。</span>
                  <a href={isFeishu ? base + '/app' : 'https://api.slack.com/apps'} target="_blank" rel="noreferrer">
                    前往应用管理 <ExternalLink size={14} />
                  </a>
                </li>
                <li>
                  <span>在 Fasrun 中填写应用凭据，保存并测试连接。</span>
                  <Button type="button" disabled={busy} onClick={editConnection}>
                    编辑配置 <ExternalLink size={14} />
                  </Button>
                </li>
              </ol>
              {isFeishu ? (
                <dl className="oa-properties">
                  <div>
                    <dt>绑定状态</dt>
                    <dd>{bound ? '已绑定' : '未绑定'} · 飞书（自建应用）</dd>
                  </div>
                  <div>
                    <dt>App ID</dt>
                    <dd>{item?.appId || '未配置'}</dd>
                  </div>
                  <div>
                    <dt>App Secret</dt>
                    <dd>{item?.hasAppSecret ? '已配置' : '未配置'}</dd>
                  </div>
                  <div>
                    <dt>连接检测</dt>
                    <dd>
                      <Health item={item} />
                    </dd>
                  </div>
                </dl>
              ) : (
                <dl>
                  <dt>绑定信息</dt>
                  <dd>
                    {bound ? '已绑定' : '未绑定'}
                    {bound && (item?.appId || item?.workspaceId) && ' · ' + (item?.appId || item?.workspaceId)}
                  </dd>
                </dl>
              )}
            </section>
            {isFeishu && (
              <section>
                <h3>功能配置</h3>
                <div className="oa-feature">
                  <SettingSwitch
                    title="消息通知"
                    hint="开启后，已关联飞书账号的成员可以在飞书中接收通知。"
                    value={notifications}
                    disabled={busy || !api || !!item?.readOnly || (!bound && !notifications)}
                    onChange={(value) =>
                      !value && groups.length ? show('关闭飞书消息通知') : void notificationAction(value)
                    }
                  />
                  <p>向已关联飞书账号的成员发送工作通知与审批提醒。</p>
                  <dl className="oa-notification-state">
                    <dt>启用状态</dt>
                    <dd>
                      <span
                        className="oa-health"
                        data-health={!item?.readOnly && notifications && bound ? 'healthy' : undefined}
                      >
                        {item?.readOnly ? '只读' : !notifications ? '未开启' : bound ? '已开启' : '未就绪'}
                      </span>
                      {!item?.readOnly && notifications && bound && item?.healthStatus === 'healthy' && (
                        <Button type="button" disabled={busy} onClick={() => void notificationAction()}>
                          发送测试消息
                        </Button>
                      )}
                      {sent && <span role="status">测试消息已发送，请在飞书中查看。</span>}
                      {!editorMode && !modal && alert}
                    </dd>
                  </dl>
                  {api?.read && <DeliveryFailures api={api} channel="feishu" />}
                </div>
                <div className="oa-feature">
                  <h3>
                    卡片回调{' '}
                    {item?.connectionMode === 'websocket' ? (
                      !editorMode && <SocketStatus read={read} />
                    ) : (
                      <span
                        className="oa-health"
                        data-health={item?.hasVerificationToken && item.hasEncryptKey ? 'healthy' : undefined}
                      >
                        {callbackStatus(item)}
                      </span>
                    )}
                  </h3>
                  {item?.connectionMode === 'websocket' ? (
                    <p>长连接模式。{socketHint}</p>
                  ) : (
                    <p>Webhook 回调模式。请在飞书开放平台开启事件加密。</p>
                  )}
                  <div className="oa-callback">
                    {item?.connectionMode !== 'websocket' && item?.webhookUrl && (
                      <CopyUrl label="回调地址" value={window.location.origin + item.webhookUrl} />
                    )}
                    <div>
                      {item?.connectionMode !== 'websocket' && (
                        <>
                          <span>Verification Token · {item?.hasVerificationToken ? '已配置' : '未配置'}</span>
                          <span>Encrypt Key · {item?.hasEncryptKey ? '已配置' : '未配置'}</span>
                        </>
                      )}
                      <Button type="button" disabled={busy} onClick={editConnection}>
                        编辑回调配置 <ChevronRight size={14} />
                      </Button>
                    </div>
                  </div>
                </div>
              </section>
            )}
            {isFeishu && (
              <section>
                <h3>群线索监听</h3>
                <p>监听群路由可在对应团队「团队配置 → 主动工作」维护。</p>
                {groups.length ? (
                  <dl className="oa-properties">
                    {groups.map((g) => (
                      <div key={g.teamId + ':' + g.chatId}>
                        <dt>
                          {g.chatName && g.chatName + ' · '}
                          {g.chatId}
                        </dt>
                        <dd>
                          {g.teamId} · {g.repo}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p>未绑定</p>
                )}
                {groups.length > 0 && (!notifications || item?.readOnly || !bound) && <p>当前群线索接收已暂停。</p>}
              </section>
            )}
            <div className="oa-remove">
              {isFeishu ? (
                <div>
                  <h3>更多操作 · 移除集成</h3>
                  <p>移除后将停用飞书集成，保留成员和账号关联。</p>
                </div>
              ) : (
                <h3>更多操作</h3>
              )}
              <Button
                variant="danger-outline"
                disabled={busy || !api}
                onClick={() => {
                  fail('');
                  show('移除集成');
                }}
              >
                移除集成
              </Button>
            </div>
          </div>
        ) : (
          <>
            <PageHeader level={2} title="账号集成" />
            <Alert className="org-hint" density="compact" tone="info">
              集成企业服务平台，配置应用凭据、消息通知与卡片回调。
            </Alert>
            <div className="oa-integrations">
              {installed.length ? (
                <div className="oa-installed">
                  {installed.map((k) => (
                    <IntegrationCard
                      key={k}
                      provider={k}
                      item={connections[k]}
                      notifications={notifications}
                      onOpen={() => enter(k)}
                    />
                  ))}
                </div>
              ) : (
                <div className="oa-empty">
                  <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true" strokeWidth="2">
                    <rect
                      x="8"
                      y="14"
                      width="56"
                      height="44"
                      rx="10"
                      fill="var(--fasrun-bg-subtle)"
                      stroke="var(--fasrun-border-default)"
                    />
                    <circle cx="28" cy="36" r="8" fill="var(--fasrun-brand-50)" stroke="var(--fasrun-brand-600)" />
                    <circle
                      cx="44"
                      cy="36"
                      r="8"
                      fill="var(--fasrun-color-success-bg)"
                      stroke="var(--fasrun-color-success)"
                    />
                    <circle cx="36" cy="36" r="1.5" fill="currentColor" />
                  </svg>
                  <h3>暂未接入企业服务平台</h3>
                  <p>接入飞书自建应用后，即可在 Fasrun 中开启消息通知、审批卡片与事件回调。</p>
                  <Button variant="primary" onClick={() => enter('feishu', true)}>
                    <Plus size={16} aria-hidden="true" />
                    立即添加飞书集成
                  </Button>
                </div>
              )}
              {available.length > 0 && (
                <div className="oa-discover">
                  <h3>
                    更多可接入平台 <small>点击快速配置应用凭据</small>
                  </h3>
                  <div>
                    {available.map((k) => (
                      <Button
                        variant="rimless"
                        embedded
                        type="button"
                        className="oa-platform"
                        aria-label={'添加' + labels[k]}
                        key={k}
                        onClick={() => enter(k, true)}
                      >
                        <Logo provider={k} />
                        <span>
                          <strong>{labels[k]}</strong> <small>· {appTypes[k]}</small>
                          <span>{k === 'feishu' ? '通讯录同步、消息通知与卡片回调' : '工作区授权与通讯录同步'}</span>
                        </span>
                        <Plus size={16} />
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
        {editorMode && detail && (
          <Dialog fullscreen layout="panel" title={editorTitle} closeDisabled={busy} onClose={() => closeEditor()}>
            {editor}
          </Dialog>
        )}
        {modal === '帮助手册' && detail ? (
          <Dialog title={labels[detail] + '集成帮助手册'} onClose={() => show('')}>
            <p>
              {isFeishu
                ? '在飞书开放平台创建自建应用，开通所需的通讯录与消息权限并发布版本。点击「编辑配置」，填写 App ID 与 App Secret 后保存并测试连接。'
                : '在 Slack 创建应用并授予 users:read 和 users:read.email 权限，填写 Bot Token 后保存并测试连接。'}
            </p>
            {isFeishu && (
              <p>
                开启消息通知后，可向当前账号关联的飞书用户发送测试消息。卡片审批和群聊问答可使用长连接，或配置 Webhook
                URL 并开启事件加密。
              </p>
            )}
          </Dialog>
        ) : modal === '放弃未保存的修改' ? (
          <ConfirmDialog
            title={modal}
            confirmLabel="放弃修改"
            onClose={() => show('')}
            onConfirm={() => closeEditor(true)}
          >
            离开后，未保存的凭据和配置将丢失。
          </ConfirmDialog>
        ) : modal === '关闭飞书消息通知' || modal === '保存飞书配置' ? (
          <ConfirmDialog
            title={modal}
            danger
            confirmLabel="确认暂停"
            onClose={() => show('')}
            onConfirm={() => {
              show('');
              if (modal === '关闭飞书消息通知') void notificationAction(false);
              else if (editorForm.current) void save(editorForm.current, true);
            }}
          >
            {dependencyWarning}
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
            {dependencyWarning}移除后将停用该组织的{labels[detail]}集成，保留成员和账号关联。
            {error && <FormError as="p">{error}</FormError>}
          </ConfirmDialog>
        ) : null}
      </div>
    </OverlayPortal>
  );
}

type DeliveryStatus = 'failed' | 'pending' | 'sent';
type Delivery = {
  id: string;
  channel: string;
  attempts: number;
  recipientName?: string | null;
  lastError: string | null;
  updatedAt: string;
  urgent: boolean;
  notificationCount: number;
  nextAttemptAt: string;
  status: DeliveryStatus;
  errorKind: 'config' | 'transient' | 'unknown' | null;
};
type Counts = Record<DeliveryStatus | 'total', number>;
const deliveryLabels = { failed: '失败', pending: '待发送', sent: '已送达' };
export function DeliveryFailures({
  api,
  onCount,
  channel,
}: {
  onCount?: (count: number) => void;
  channel: 'email' | 'feishu';
  api: NonNullable<OrganizationInfoProps['api']>;
}) {
  const [status, filter] = useState('failed');
  const [counts, summary] = useState<Counts>();
  const [rows, setRows] = useState<Delivery[]>();
  const [error, fail] = useState('');
  const [pending, mark] = useState('');
  const [revision, reload] = useState(0);
  const [expanded, expand] = useState('');
  const read = api.read;
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    fail('');
    setRows(undefined);
    expand('');
    const query = (status === 'total' ? '' : 'status=' + status + '&') + 'limit=50&channel=' + channel;
    void read<{ items: Delivery[]; summary?: Counts }>('notification-outbox?' + query, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        const items = data.items.filter((r) => r.channel === channel);
        setRows(items);
        summary(data.summary ?? { failed: items.length, pending: 0, sent: 0, total: items.length });
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('加载失败，请确认组织管理员权限后重试');
      });
    return () => controller.abort();
  }, [read, revision, channel, status]);
  useEffect(() => {
    onCount?.(counts?.failed ?? 0);
  }, [counts, onCount]);
  async function retry(id?: string) {
    if (pending) return;
    mark(id ?? 'batch');
    try {
      if (id) await api.write('notification-outbox/' + encodeURIComponent(id) + '/retry', {});
      else await api.write('notification-outbox/retry-failed', { channel, limit: 50 });
      reload((n) => n + 1);
    } catch {
      fail('重新投递失败，请刷新后重试');
    } finally {
      mark('');
    }
  }
  const media = channel === 'email' ? '邮件' : '飞书';
  return (
    <article className="oa-failures">
      <header>
        <strong>通知外发投递日志</strong>
        <Button size="sm" disabled={!counts?.failed || !rows || !!pending} onClick={() => void retry()}>
          {pending === 'batch' ? '提交中…' : '批量重试失败项'}
        </Button>
        <Button size="sm" disabled={!!pending} onClick={() => reload((n) => n + 1)}>
          刷新
        </Button>
      </header>
      <TabBar
        label="投递状态"
        activeKey={status}
        onSelect={filter}
        tabs={(['total', 'failed', 'pending', 'sent'] as const).map((key) => ({
          key,
          label: key === 'total' ? '全部' : deliveryLabels[key],
          badgeCount: counts?.[key] ?? 0,
        }))}
      />
      {status === 'failed' && <small>{media}投递失败记录 · 每批最多重试 50 条</small>}
      {error && <FormError as="p">{error}</FormError>}
      {!rows && !error && <ConfigSkeleton variant="line" />}
      {rows && !rows.length && <p>{status === 'failed' ? '暂无失败的投递记录' : '暂无投递记录'}</p>}
      {rows?.map((row) => {
        const state = row.status ?? 'failed',
          open = expanded === row.id;
        const details = (
          <small>
            收件人 {row.recipientName?.trim() || '—'} · 已尝试 {row.attempts} 次
          </small>
        );
        return (
          <div className="oa-failure" key={row.id}>
            <div>
              <strong>
                {media} · {deliveryLabels[state]}
              </strong>{' '}
              · {row.urgent ? '紧急' : '普通'} · {row.notificationCount ?? 1} 条
              {row.errorKind && (
                <Tag>
                  {row.errorKind === 'transient'
                    ? '临时网络或网关异常'
                    : row.errorKind === 'config'
                      ? '渠道配置或权限异常'
                      : '其他异常'}
                </Tag>
              )}
              {state === 'failed' && channel === 'email' ? (
                <Button variant="rimless" size="sm" aria-expanded={open} onClick={() => expand(open ? '' : row.id)}>
                  {row.lastError || '投递失败'}
                </Button>
              ) : (
                row.lastError && <span> · {row.lastError}</span>
              )}
              {details}
              <small>
                {state === 'pending' ? '下次重试' : '更新时间'}{' '}
                {new Date(state === 'pending' ? row.nextAttemptAt : row.updatedAt).toLocaleString()}
              </small>
              {open && <small>失败后需重新投递，系统将从第一次尝试开始计算。</small>}
            </div>
            {state === 'failed' && (
              <Button size="sm" aria-label="重新投递" disabled={!!pending} onClick={() => void retry(row.id)}>
                {pending === row.id ? '提交中…' : row.status ? '重新投递' : '重试'}
              </Button>
            )}
          </div>
        );
      })}
    </article>
  );
}
