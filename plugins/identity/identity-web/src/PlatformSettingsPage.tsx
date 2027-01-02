import { DataTable, ConfigSkeleton, Select, Input, Button, TabBar, Alert, Switch } from '@fasrun/ui';
import { useEffect, useState, type FormEvent } from 'react';
import {
  RETENTION_MINIMUM_DAYS,
  UpdatePlatformSettingsInputSchema,
  type PlatformSettingsDocument,
} from '@fasrun/plugin-identity-common';
type Publisher = { id: string; publisher: string; signingKeyRef: string; notes: string | null; createdAt: string };
import { XINGHE_PLATFORM_SETTINGS } from './xinghe-platform-data.js';

export interface PlatformSettingsPageProps {
  readonly api?: {
    listPublishers?: () => Promise<readonly Publisher[]>;
    registerPublisher?: (input: { publisher: string; signingKeyRef: string; notes?: string }) => Promise<unknown>;
    load: () => Promise<PlatformSettingsDocument>;
    save: (input: object) => Promise<PlatformSettingsDocument>;
    test: (address: string, channel?: 'email' | 'feishu') => Promise<void>;
  };
  readonly initialSettings?: PlatformSettingsDocument;
  readonly onSaveSettings?: (next: PlatformSettingsDocument) => void;
}

export function PlatformSettingsPage(props: PlatformSettingsPageProps) {
  const [doc, set] = useState<PlatformSettingsDocument>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    void props.api
      ?.load()
      .then((d) => {
        if (active) set(d);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [props.api]);
  if (props.api && !doc)
    return failed ? <p role="alert">平台设置加载失败，请刷新重试</p> : <ConfigSkeleton variant="form" />;
  return <SettingsForm {...props} {...(doc ? { initialSettings: doc } : {})} />;
}
const tabs = [
  { key: 'identityProvider', label: '身份与访问' },
  { key: 'domainTls', label: '域名与证书' },
  { key: 'dataRetention', label: '数据保留' },
  { key: 'notificationChannels', label: '通知通道' },
  { key: 'pluginSources', label: '插件供应链' },
] as const;
const retentionLabels = {
  traces: '执行轨迹',
  logs: '运行日志',
  metrics: '监控指标',
  productEvents: '产品事件',
  assistantConversations: '助手会话',
  archivedOrgData: '归档组织数据',
};
const retentionKeys = Object.keys(RETENTION_MINIMUM_DAYS) as (keyof typeof RETENTION_MINIMUM_DAYS)[];
const syncLabels = { configured: '已配置', connected: '已连接', degraded: '异常', disabled: '已停用' };
const certLabels = { valid: '有效', expiring_soon: '即将到期', expired: '已过期' };

function SettingsForm({ api, initialSettings = XINGHE_PLATFORM_SETTINGS, onSaveSettings }: PlatformSettingsPageProps) {
  const [settings, setSettings] = useState(initialSettings);
  const [tab, select] = useState<(typeof tabs)[number]['key']>('identityProvider');
  const [busy, lock] = useState(false);
  const [error, fail] = useState('');
  const [saved, report] = useState(false);
  const { identityProvider: identity, domainTls: domain, pluginSources: sources } = settings;
  const retention = tab === 'dataRetention';
  function update(next: PlatformSettingsDocument) {
    setSettings(next);
    onSaveSettings?.(next);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => (fields.get(key) as string).trim();
    report(false);
    fail('');
    let changes: object;
    switch (tab) {
      case 'dataRetention': {
        const days: Partial<Record<keyof typeof retentionLabels, number>> = {};
        for (const key of retentionKeys) {
          const n = Number(value(key));
          if (!Number.isInteger(n) || n < RETENTION_MINIMUM_DAYS[key]) {
            fail(retentionLabels[key] + '保留天数须为整数，下限为 ' + RETENTION_MINIMUM_DAYS[key] + ' 天');
            return;
          }
          days[key] = n;
        }
        changes = { dataRetention: days };
        break;
      }
      case 'identityProvider': {
        const issuer = value('keycloakIssuer');
        changes = {
          identityProvider: {
            ...(issuer !== identity.keycloakIssuer ? { keycloakIssuer: issuer } : {}),
            sessionTtlMinutes: Number(value('sessionTtlMinutes')),
            enforceMfa: fields.has('enforceMfa'),
            directorySyncCron: value('directorySyncCron'),
          },
        };
        break;
      }
      case 'domainTls':
        changes = { domainTls: { primaryDomain: value('primaryDomain'), tlsAutoRenew: fields.has('tlsAutoRenew') } };
        break;
      case 'pluginSources':
        changes = {
          pluginSources: { npmRegistryUrl: value('npmRegistryUrl'), ociRegistryUrl: value('ociRegistryUrl') },
        };
        break;
      default:
        return;
    }
    const payload = UpdatePlatformSettingsInputSchema.safeParse(changes);
    if (!payload.success) {
      fail('请检查必填项、地址格式与数值范围');
      return;
    }
    lock(true);
    try {
      update(api ? await api.save(payload.data) : { ...settings, [tab]: { ...settings[tab], ...payload.data[tab] } });
      report(true);
    } catch (e) {
      fail(e instanceof Error ? e.message : '保存失败，请重试');
    } finally {
      lock(false);
    }
  }
  return (
    <div className="pa-page" data-testid="page-platform-settings">
      <header className="pa-heading">
        <div>
          <h1>平台基础设置</h1>
          <p>管理平台访问、数据保留、通知与插件来源。</p>
        </div>
      </header>
      <TabBar
        label="平台基础设置"
        tabs={tabs}
        activeKey={tab}
        onSelect={(key) => {
          if (!busy) {
            select(key as typeof tab);
            report(false);
            fail('');
          }
        }}
      />
      {tab === 'notificationChannels' ? (
        <OutgoingSettings api={api} initial={settings.notificationChannels} onUpdated={update} />
      ) : (
        <section className="pa-panel">
          <h2>{tab === 'pluginSources' ? '插件源' : tabs.find((t) => t.key === tab)?.label}</h2>
          <form
            key={tab}
            className="pa-form"
            noValidate={retention}
            onSubmit={(e) => void save(e)}
            onChange={() => {
              report(false);
              fail('');
            }}
          >
            <fieldset disabled={busy} className="pa-fields">
              {tab === 'identityProvider' && (
                <>
                  <label>
                    Keycloak Issuer
                    <Input type="url" required name="keycloakIssuer" defaultValue={identity.keycloakIssuer} />
                  </label>
                  <label>
                    会话有效期（5–43200 分钟）
                    <Input
                      type="number"
                      name="sessionTtlMinutes"
                      min={5}
                      max={43200}
                      required
                      defaultValue={identity.sessionTtlMinutes}
                    />
                  </label>
                  <label>
                    目录同步 Cron 表达式
                    <Input
                      required
                      minLength={5}
                      maxLength={100}
                      name="directorySyncCron"
                      defaultValue={identity.directorySyncCron}
                    />
                  </label>
                  <label className="pa-toggle">
                    <Switch name="enforceMfa" defaultChecked={identity.enforceMfa} />
                    强制多因素认证（MFA）
                  </label>
                  <p>飞书同步状态 · {syncLabels[identity.feishuStatus]}</p>
                </>
              )}
              {tab === 'domainTls' && (
                <>
                  <label>
                    主域名
                    <Input required maxLength={255} name="primaryDomain" defaultValue={domain.primaryDomain} />
                  </label>
                  <label className="pa-toggle">
                    <Switch name="tlsAutoRenew" defaultChecked={domain.tlsAutoRenew} />
                    自动续签 TLS 证书
                  </label>
                  <p>证书状态 · {certLabels[domain.certStatus]}</p>
                  <p>
                    到期时间 · {domain.certExpiresAt ? new Date(domain.certExpiresAt).toLocaleString('zh-CN') : '暂无'}
                  </p>
                </>
              )}
              {retention && (
                <>
                  <Alert className="ep-note">审计日志只追加哈希链永久不可变，不受以下保留期限影响。</Alert>
                  {retentionKeys.map((key) => (
                    <label key={key}>
                      {retentionLabels[key]}（至少 {RETENTION_MINIMUM_DAYS[key]} 天）
                      <Input
                        required
                        type="number"
                        min={RETENTION_MINIMUM_DAYS[key]}
                        name={key}
                        data-testid={'c15-retention-' + key}
                        defaultValue={settings.dataRetention[key]}
                      />
                    </label>
                  ))}
                </>
              )}
              {tab === 'pluginSources' && (
                <>
                  <label>
                    npm 仓库地址
                    <Input required type="url" name="npmRegistryUrl" defaultValue={sources.npmRegistryUrl} />
                  </label>
                  <label>
                    OCI 仓库地址
                    <Input required maxLength={255} name="ociRegistryUrl" defaultValue={sources.ociRegistryUrl} />
                  </label>
                </>
              )}
            </fieldset>
            {error && (
              <div data-testid={retention ? 'c15-retention-error' : undefined}>
                <Alert tone="danger">{error}</Alert>
              </div>
            )}
            <div className="pa-actions">
              <Button
                variant="primary"
                type="submit"
                disabled={busy}
                data-testid={retention ? 'c15-save-retention-btn' : undefined}
              >
                {retention ? '保存保留期限' : '保存设置'}
              </Button>
              {saved && (
                <span role="status" data-testid={retention ? 'c15-retention-saved' : undefined}>
                  已保存
                </span>
              )}
            </div>
          </form>
        </section>
      )}
      {tab === 'pluginSources' && <Publishers api={api} />}
    </div>
  );
}

function Publishers({ api }: { api: PlatformSettingsPageProps['api'] }) {
  const [items, setItems] = useState<readonly Publisher[]>();
  const [revision, reload] = useState(0);
  const [failed, fail] = useState(false);
  const [error, report] = useState('');
  const [busy, lock] = useState(false);
  const list = api?.listPublishers;
  useEffect(() => {
    let active = true;
    fail(false);
    void list?.()
      .then((rows) => {
        if (active) setItems(rows);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [list, revision]);
  async function register(form: HTMLFormElement) {
    if (!api?.registerPublisher || busy) return;
    const fields = new FormData(form);
    const value = (key: string) => (fields.get(key) as string).trim();
    const publisher = value('publisher'),
      signingKeyRef = value('signingKeyRef'),
      notes = value('notes');
    if (!publisher || !signingKeyRef) {
      report('请填写发布者与签名密钥引用');
      return;
    }
    lock(true);
    report('');
    try {
      await api.registerPublisher({ publisher, signingKeyRef, ...(notes ? { notes } : {}) });
      form.reset();
      reload((n) => n + 1);
    } catch (e) {
      report(e instanceof Error ? e.message : '登记失败，请重试');
    } finally {
      lock(false);
    }
  }
  return (
    <section className="pa-panel">
      <h2>可信发布者</h2>
      <Alert className="ep-note">
        内置官方发布者 @fasrun 不可移除。当前支持查询和登记，仅填写密钥引用，请勿粘贴私钥。
      </Alert>
      {failed ? (
        <Alert tone="danger">
          发布者列表加载失败 <Button onClick={() => reload((n) => n + 1)}>重试</Button>
        </Alert>
      ) : !list ? (
        <p>请连接平台服务查看发布者。</p>
      ) : !items ? (
        <ConfigSkeleton variant="form" />
      ) : items.length ? (
        <div className="pa-scroll">
          <DataTable>
            <thead>
              <tr>
                <th>发布者</th>
                <th>签名密钥引用</th>
                <th>备注</th>
                <th>登记时间</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <th scope="row">{item.publisher}</th>
                  <td>{item.signingKeyRef}</td>
                  <td>{item.notes || '—'}</td>
                  <td>{new Date(item.createdAt).toLocaleString('zh-CN')}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      ) : (
        <p>暂无登记记录</p>
      )}
      <form
        className="pa-form"
        onSubmit={(e) => {
          e.preventDefault();
          void register(e.currentTarget);
        }}
      >
        <fieldset className="pa-fields" disabled={busy || !api?.registerPublisher}>
          <label>
            发布者
            <Input required name="publisher" maxLength={120} />
          </label>
          <label>
            签名密钥引用
            <Input required name="signingKeyRef" maxLength={200} />
          </label>
          <label>
            备注
            <Input name="notes" maxLength={500} />
          </label>
          <Button type="submit" variant="primary">
            登记可信发布者
          </Button>
        </fieldset>
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </section>
  );
}
function OutgoingSettings({
  api,
  initial,
  onUpdated,
}: {
  api: PlatformSettingsPageProps['api'];
  onUpdated: (doc: PlatformSettingsDocument) => void;
  initial: PlatformSettingsDocument['notificationChannels'];
}) {
  const [cfg, set] = useState(initial);
  const [enabled, enable] = useState(initial.emailEnabled);
  const [http, toggle] = useState(initial.emailProvider === 'http_api');
  const [recipient, address] = useState('');
  const [status, report] = useState('');
  const [busy, lock] = useState(false);
  const [dirty, edit] = useState(false);
  const key = http ? 'emailHttpSecret' : 'emailSmtpPassword';
  const configured = http ? cfg.emailHttpSecretConfigured : cfg.emailSmtpPasswordConfigured;
  const field = (id: keyof typeof cfg, label: string, type: 'text' | 'url' | 'number' | 'email' = 'text') => (
    <label key={id}>
      {label}
      <Input
        key={id}
        name={id}
        type={type}
        defaultValue={String(cfg[id] ?? '')}
        required={
          enabled &&
          [
            'emailFromAddress',
            'emailFromName',
            'emailSmtpHost',
            'emailSmtpPort',
            'emailHttpEndpointUrl',
            'emailHttpAuthHeader',
          ].includes(id)
        }
      />
    </label>
  );
  async function save(form: HTMLFormElement) {
    if (!api) return;
    lock(true);
    const data = new FormData(form);
    const values: Record<string, unknown> = {
      emailEnabled: data.has('enabled'),
      emailProvider: http ? 'http_api' : 'smtp',
    };
    for (const [name, v] of data)
      if (enabled && name !== 'enabled' && name !== 'clear' && name !== key)
        values[name] = name === 'emailSmtpPort' ? Number(v) : v || null;
    if (data.has('clear')) values[key] = null;
    else if (enabled && data.get(key)) values[key] = data.get(key);
    try {
      const updated = await api.save({ notificationChannels: values });
      set(updated.notificationChannels);
      onUpdated(updated);
      edit(false);
      report('已保存。请发送测试邮件验证投递。');
    } catch (error) {
      report(error instanceof Error && error.message ? error.message : '保存失败，请检查发件地址、端点与加密配置');
    } finally {
      const secret = form.elements.namedItem(key);
      if (secret instanceof HTMLInputElement) secret.value = '';
      lock(false);
    }
  }
  async function test() {
    if (!api) return;
    lock(true);
    try {
      await api.test(recipient, 'email');
      report('测试邮件已交付发信通道');
      window.dispatchEvent(new Event('fasrun:mail-tested'));
    } catch (error) {
      report(error instanceof Error && error.message ? error.message : '投递失败，请核对启用状态、收件人和连接配置');
    } finally {
      try {
        const doc = await api.load();
        set(doc.notificationChannels);
        onUpdated(doc);
      } catch {
        report((prev) => prev + ' · 未能读取测试回执');
      }
      lock(false);
    }
  }
  return (
    <section className="pa-panel">
      <h2>平台邮件服务</h2>
      <p>仅用于平台级邮件，与各组织的邮件设置数据完全独立。更换端点会清除旧凭据。</p>
      <form
        className="fr-mail-form"
        noValidate={!enabled}
        onChange={() => edit(true)}
        onSubmit={(e) => {
          e.preventDefault();
          void save(e.currentTarget);
        }}
      >
        <fieldset disabled={busy || !api} className="pa-mail">
          <label className="pa-toggle">
            <Switch name="enabled" checked={enabled} onChange={(e) => enable(e.target.checked)} /> 启用邮件
          </label>
          <label>
            发信方式{' '}
            <Select
              value={http ? 'http_api' : 'smtp'}
              onValueChange={(v) => {
                toggle(v === 'http_api');
                edit(true);
              }}
            >
              <option value="smtp">SMTP / TLS</option>
              <option value="http_api">HTTP 邮件网关</option>
            </Select>
          </label>
          {http ? (
            <>
              {field('emailHttpEndpointUrl', 'HTTPS 端点', 'url')}
              <label>
                网关预设{' '}
                <Select onValueChange={() => edit(true)} name="emailHttpPreset" defaultValue={cfg.emailHttpPreset}>
                  <option value="resend">Resend</option>
                  <option value="generic_webhook">通用 Webhook</option>
                </Select>
              </label>
              {field('emailHttpAuthHeader', '认证头')}
            </>
          ) : (
            <>
              {field('emailSmtpHost', 'SMTP 主机')}
              {field('emailSmtpPort', '端口', 'number')}
              <label>
                安全模式{' '}
                <Select onValueChange={() => edit(true)} name="emailSmtpSecurity" defaultValue={cfg.emailSmtpSecurity}>
                  <option value="starttls">STARTTLS</option>
                  <option value="tls">TLS</option>
                  <option value="none">无加密（仅匿名中继）</option>
                </Select>
              </label>
              {field('emailSmtpUser', '用户名')}
            </>
          )}
          <label key={key}>
            {http ? '网关密钥' : 'SMTP 密码'}{' '}
            <Input
              type="password"
              name={key}
              autoComplete="new-password"
              placeholder={configured ? '已配置，留空保留' : '未配置'}
            />
          </label>
          {configured && (
            <label>
              <Switch name="clear" /> 清除凭据
            </label>
          )}
          {field('emailFromAddress', '发件地址', 'email')}
          {field('emailFromName', '发件名称')}
          {field('emailReplyTo', '回复地址', 'email')}
          <Button type="submit" variant="primary">
            保存发信设置
          </Button>
        </fieldset>
      </form>
      <form
        className="fr-mail-form"
        onSubmit={(e) => {
          e.preventDefault();
          void test();
        }}
      >
        <label>
          测试收件箱 <Input type="email" required value={recipient} onChange={(e) => address(e.target.value)} />
        </label>
        <Button type="submit" disabled={busy || dirty || !api || !cfg.emailEnabled} data-testid="c15-test-notify-btn">
          发送测试邮件
        </Button>
      </form>
      <p role="status">{status}</p>
      {cfg.lastTestSentAt && (
        <p>
          {cfg.lastTestStatus === 'ok' ? '成功' : '失败'} · {cfg.lastTestRecipient} · {cfg.lastTestSentAt} ·{' '}
          {cfg.lastTestLatencyMs} ms {cfg.lastTestError}
        </p>
      )}
      <p>飞书通知统一在各组织的「账号集成」中管理。</p>
    </section>
  );
}
