// C15 Platform Settings — 5-Category Platform Configuration & Retention Floor Validation Page (SF-8 T012, D-9, R-identity-009, TC-UI-007).
import { useEffect, useState, type FormEvent } from 'react';
import { RETENTION_MINIMUM_DAYS, type PlatformSettingsDocument } from '@fasrun/plugin-identity-common';
import { AlertTriangle, Button, Card, CheckCircle2, Settings, ShieldCheck, TabularNumber } from '@fasrun/ui';
import { XINGHE_PLATFORM_SETTINGS } from './xinghe-platform-data.js';

export interface PlatformSettingsPageProps {
  readonly api?: {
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
  if (props.api && !doc) return <p role="status">{failed ? '平台设置加载失败，请刷新重试' : '正在读取平台设置…'}</p>;
  return <SettingsForm {...props} {...(doc ? { initialSettings: doc } : {})} />;
}
function SettingsForm({ api, initialSettings = XINGHE_PLATFORM_SETTINGS, onSaveSettings }: PlatformSettingsPageProps) {
  const [settings, setSettings] = useState<PlatformSettingsDocument>(initialSettings);
  const [tracesDays, setTracesDays] = useState(String(initialSettings.dataRetention.traces));
  const [logsDays, setLogsDays] = useState(String(initialSettings.dataRetention.logs));
  const [metricsDays, setMetricsDays] = useState(String(initialSettings.dataRetention.metrics));
  const [productEventsDays, setProductEventsDays] = useState(String(initialSettings.dataRetention.productEvents));
  const [assistantDays, setAssistantDays] = useState(String(initialSettings.dataRetention.assistantConversations));
  const [archivedOrgDays, setArchivedOrgDays] = useState(String(initialSettings.dataRetention.archivedOrgData));
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleSaveRetention = (event: FormEvent) => {
    event.preventDefault();
    const values = {
      traces: Number(tracesDays),
      logs: Number(logsDays),
      metrics: Number(metricsDays),
      productEvents: Number(productEventsDays),
      assistantConversations: Number(assistantDays),
      archivedOrgData: Number(archivedOrgDays),
    };

    const checks: ReadonlyArray<readonly [keyof typeof RETENTION_MINIMUM_DAYS, string]> = [
      ['traces', '可观测链路（traces）'],
      ['logs', '运行日志（logs）'],
      ['metrics', '指标数据（metrics）'],
      ['productEvents', '产品事件（productEvents）'],
      ['assistantConversations', '助手对话（assistantConversations）'],
      ['archivedOrgData', '已归档组织数据（archivedOrgData）'],
    ];

    for (const [key, label] of checks) {
      const min = RETENTION_MINIMUM_DAYS[key];
      const val = values[key];
      if (!Number.isInteger(val) || val < min) {
        setError(`数据保留期下限拦截：${label}不可低于平台合规下限 ${min} 天。`);
        setSavedNotice(null);
        return;
      }
    }

    setError(null);
    const next: PlatformSettingsDocument = {
      ...settings,
      dataRetention: {
        ...values,
        auditRetentionImmutable: true,
      },
      updatedAt: new Date().toISOString(),
    };
    if (api) {
      void api
        .save({ dataRetention: values })
        .then((saved) => {
          setSettings(saved);
          setSavedNotice('已保存平台数据保留策略');
        })
        .catch(() => setError('未能保存保留策略'));
      return;
    }
    setSettings(next);
    onSaveSettings?.(next);
    setSavedNotice('已保存平台数据保留策略（审计日志保留期受不可变策略保护，已写入平台级审计）。');
  };

  return (
    <div data-testid="page-platform-settings" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header>
        <h1
          style={{
            margin: 0,
            fontSize: '20px',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Settings size={20} aria-hidden="true" />
          <span>平台基础设置（五类配置）</span>
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          身份提供方、域名与 TLS、数据保留下限、平台通知通道与插件可信来源（所有变更强制写入平台审计链）
        </p>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <Card title="1. 身份提供方（OIDC / 飞书同步）" subtitle="企业统一认证与会话安全策略">
          <dl style={dlStyle}>
            <div>
              <dt style={dtStyle}>Keycloak OIDC Issuer</dt>
              <dd style={ddStyle}>
                <code>{settings.identityProvider.keycloakIssuer}</code>
              </dd>
            </div>
            <div>
              <dt style={dtStyle}>MFA 与会话时长</dt>
              <dd style={ddStyle}>
                强制 MFA：{settings.identityProvider.enforceMfa ? '已开启' : '未开启'} · 会话{' '}
                <TabularNumber value={settings.identityProvider.sessionTtlMinutes} /> 分钟
              </dd>
            </div>
            <div>
              <dt style={dtStyle}>目录定时同步</dt>
              <dd style={ddStyle}>
                <code>{settings.identityProvider.directorySyncCron}</code>（飞书同步
                {
                  { configured: '已配置', connected: '已连接', degraded: '异常', disabled: '未启用' }[
                    settings.identityProvider.feishuStatus
                  ]
                }
                ）
              </dd>
            </div>
          </dl>
        </Card>

        <Card title="2. 域名与 TLS 证书" subtitle="入口主域名与自动证书续期状态">
          <dl style={dlStyle}>
            <div>
              <dt style={dtStyle}>主域名</dt>
              <dd style={ddStyle}>
                <code>{settings.domainTls.primaryDomain}</code>
              </dd>
            </div>
            <div>
              <dt style={dtStyle}>TLS 状态</dt>
              <dd style={ddStyle}>
                {settings.domainTls.certExpiresAt
                  ? { valid: '证书有效', expiring_soon: '即将到期', expired: '证书已过期' }[
                      settings.domainTls.certStatus
                    ] +
                    ' · 到期：' +
                    settings.domainTls.certExpiresAt.slice(0, 10)
                  : '尚无证书到期信息'}
                （自动续期{settings.domainTls.tlsAutoRenew ? '已开启' : '未开启'}）
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <Card
        title="3. 数据保留期策略（合规下限强校验）"
        subtitle="审计日志只追加哈希链永久不可变，严禁缩短或覆盖；其余 6 项均受法定/合规下限天数约束"
        testId="c15-retention-card"
      >
        <form onSubmit={handleSaveRetention} style={{ display: 'grid', gap: '12px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '10px',
            }}
          >
            <label style={labelStyle}>
              <span>链路 traces（≥{RETENTION_MINIMUM_DAYS.traces}天）</span>
              <input
                type="number"
                aria-label="traces 保留天数"
                data-testid="c15-retention-traces"
                value={tracesDays}
                onChange={(e) => setTracesDays(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              <span>日志 logs（≥{RETENTION_MINIMUM_DAYS.logs}天）</span>
              <input
                type="number"
                aria-label="logs 保留天数"
                data-testid="c15-retention-logs"
                value={logsDays}
                onChange={(e) => setLogsDays(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              <span>指标 metrics（≥{RETENTION_MINIMUM_DAYS.metrics}天）</span>
              <input
                type="number"
                aria-label="metrics 保留天数"
                value={metricsDays}
                onChange={(e) => setMetricsDays(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              <span>产品事件（≥{RETENTION_MINIMUM_DAYS.productEvents}天）</span>
              <input
                type="number"
                aria-label="产品事件保留天数"
                value={productEventsDays}
                onChange={(e) => setProductEventsDays(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              <span>助手对话（≥{RETENTION_MINIMUM_DAYS.assistantConversations}天）</span>
              <input
                type="number"
                aria-label="助手对话保留天数"
                value={assistantDays}
                onChange={(e) => setAssistantDays(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={labelStyle}>
              <span>归档组织数据（≥{RETENTION_MINIMUM_DAYS.archivedOrgData}天）</span>
              <input
                type="number"
                aria-label="归档组织数据保留天数"
                value={archivedOrgDays}
                onChange={(e) => setArchivedOrgDays(e.target.value)}
                style={inputStyle}
              />
            </label>
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '12px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>审计日志保留策略：只追加防篡改不可变（auditRetentionImmutable = true），禁止在界面缩短或清空。</span>
          </div>

          {error ? (
            <div
              role="alert"
              data-testid="c15-retention-error"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                backgroundColor: 'var(--fasrun-color-danger-bg)',
                color: 'var(--fasrun-color-danger)',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              <AlertTriangle size={14} aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {savedNotice ? (
            <div
              role="status"
              data-testid="c15-retention-saved"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                backgroundColor: 'var(--fasrun-color-success-bg)',
                color: 'var(--fasrun-color-success)',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>{savedNotice}</span>
            </div>
          ) : null}

          <div>
            <Button type="submit" variant="primary" data-testid="c15-save-retention-btn">
              保存数据保留策略
            </Button>
          </div>
        </form>
      </Card>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <OutgoingSettings api={api} initial={settings.notificationChannels} />
        <Card title="5. 插件来源与可信发布者" subtitle="仅允许从签名白名单仓库拉取经审核插件">
          <dl style={dlStyle}>
            <div>
              <dt style={dtStyle}>私有 npm 源</dt>
              <dd style={ddStyle}>
                <code>{settings.pluginSources.npmRegistryUrl}</code>
              </dd>
            </div>
            <div>
              <dt style={dtStyle}>OCI 镜像源</dt>
              <dd style={ddStyle}>
                <code>{settings.pluginSources.ociRegistryUrl}</code>
              </dd>
            </div>
            <div>
              <dt style={dtStyle}>可信发布者白名单</dt>
              <dd style={ddStyle}>{settings.pluginSources.trustedPublishers.join(' · ')}</dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}

const dlStyle: React.CSSProperties = {
  margin: 0,
  display: 'grid',
  gap: '10px',
  fontSize: '13px',
};

const dtStyle: React.CSSProperties = {
  fontSize: '11px',
  fontWeight: 600,
  color: 'var(--fasrun-color-text-muted)',
};

const ddStyle: React.CSSProperties = {
  margin: '2px 0 0',
  fontWeight: 500,
};

const labelStyle: React.CSSProperties = {
  display: 'grid',
  gap: '4px',
  fontSize: '12px',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '7px 10px',
  borderRadius: 'var(--fasrun-radius, 3px)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};

function OutgoingSettings({
  api,
  initial,
}: {
  api: PlatformSettingsPageProps['api'];
  initial: PlatformSettingsDocument['notificationChannels'];
}) {
  const [cfg, set] = useState(initial);
  const [enabled, enable] = useState(initial.emailEnabled);
  const [http, toggle] = useState(initial.emailProvider === 'http_api');
  const [recipient, address] = useState('');
  const [status, report] = useState('');
  const [busy, lock] = useState(false);
  const [dirty, edit] = useState(false);
  const [feishuEnabled, setFeishuEnabled] = useState(initial.feishuEnabled);
  const [feishuAppId, setFeishuAppId] = useState(initial.feishuAppId ?? '');
  const feishuDirty = feishuEnabled !== cfg.feishuEnabled || feishuAppId !== (cfg.feishuAppId ?? '');
  const key = http ? 'emailHttpSecret' : 'emailSmtpPassword';
  const configured = http ? cfg.emailHttpSecretConfigured : cfg.emailSmtpPasswordConfigured;
  const field = (id: keyof typeof cfg, label: string, type = 'text') => (
    <label key={id}>
      {label}
      <input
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
  async function test(channel: 'email' | 'feishu' = 'email') {
    if (channel === 'feishu' && feishuDirty) {
      report('请先保存飞书通知设置，再发送测试卡片');
      return;
    }
    if (!api) return;
    lock(true);
    try {
      await api.test(recipient, channel);
      if (channel === 'feishu') {
        report('已向当前平台管理员发送飞书测试卡片');
        return;
      }
      report('测试邮件已交付发信通道');
      window.dispatchEvent(new Event('fasrun:mail-tested'));
    } catch (error) {
      report(error instanceof Error && error.message ? error.message : '投递失败，请核对启用状态、收件人和连接配置');
    } finally {
      try {
        set((await api.load()).notificationChannels);
      } catch {
        report((prev) => prev + ' · 未能读取测试回执');
      }
      lock(false);
    }
  }
  return (
    <Card title="4. 平台通知通道" subtitle="保存后可发送测试邮件。更换端点会清除旧凭据。">
      <form
        className="fr-mail-form"
        noValidate={!enabled}
        onChange={() => edit(true)}
        onSubmit={(e) => {
          e.preventDefault();
          void save(e.currentTarget);
        }}
      >
        <fieldset disabled={busy || !api} style={{ display: 'grid', gap: 12, border: 0, padding: 0 }}>
          <label>
            <input name="enabled" type="checkbox" checked={enabled} onChange={(e) => enable(e.target.checked)} />{' '}
            启用邮件
          </label>
          <label>
            发信方式{' '}
            <select value={http ? 'http_api' : 'smtp'} onChange={(e) => toggle(e.target.value === 'http_api')}>
              <option value="smtp">SMTP / TLS</option>
              <option value="http_api">HTTP 邮件网关</option>
            </select>
          </label>
          {http ? (
            <>
              {field('emailHttpEndpointUrl', 'HTTPS 端点', 'url')}
              <label>
                网关预设{' '}
                <select name="emailHttpPreset" defaultValue={cfg.emailHttpPreset}>
                  <option value="resend">Resend</option>
                  <option value="generic_webhook">通用 Webhook</option>
                </select>
              </label>
              {field('emailHttpAuthHeader', '认证头')}
            </>
          ) : (
            <>
              {field('emailSmtpHost', 'SMTP 主机')}
              {field('emailSmtpPort', '端口', 'number')}
              <label>
                安全模式{' '}
                <select name="emailSmtpSecurity" defaultValue={cfg.emailSmtpSecurity}>
                  <option value="starttls">STARTTLS</option>
                  <option value="tls">TLS</option>
                  <option value="none">无加密（仅匿名中继）</option>
                </select>
              </label>
              {field('emailSmtpUser', '用户名')}
            </>
          )}
          <label key={key}>
            {http ? '网关密钥' : 'SMTP 密码'}{' '}
            <input
              type="password"
              name={key}
              autoComplete="new-password"
              placeholder={configured ? '已配置，留空保留' : '未配置'}
            />
          </label>
          {configured && (
            <label>
              <input type="checkbox" name="clear" /> 清除凭据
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
          测试收件箱 <input type="email" required value={recipient} onChange={(e) => address(e.target.value)} />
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
      <form
        className="fr-mail-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!api) return;
          lock(true);
          void api
            .save({
              notificationChannels: {
                feishuEnabled,
                feishuAppId: feishuAppId.trim() || null,
              },
            })
            .then((updated) => {
              set(updated.notificationChannels);
              setFeishuEnabled(updated.notificationChannels.feishuEnabled);
              setFeishuAppId(updated.notificationChannels.feishuAppId ?? '');
              report('已保存飞书通知设置');
            })
            .catch(() => report('飞书通知设置保存失败'))
            .finally(() => lock(false));
        }}
      >
        <label>
          <input
            type="checkbox"
            disabled={busy}
            checked={feishuEnabled}
            onChange={(e) => setFeishuEnabled(e.target.checked)}
            name="feishuEnabled"
          />
          启用飞书通知
        </label>
        <label>
          飞书应用 ID
          <input
            name="feishuAppId"
            disabled={busy}
            value={feishuAppId}
            onChange={(e) => setFeishuAppId(e.target.value)}
          />
        </label>
        <Button type="submit" disabled={busy || !api}>
          保存飞书设置
        </Button>
        <Button
          type="button"
          disabled={busy || !api || (!feishuDirty && !cfg.feishuEnabled)}
          onClick={() => void test('feishu')}
        >
          发送飞书测试卡片
        </Button>
      </form>
    </Card>
  );
}
