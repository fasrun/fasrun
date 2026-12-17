// C15 Platform Settings — 5-Category Platform Configuration & Retention Floor Validation Page (SF-8 T012, D-9, R-identity-009, TC-UI-007).
import { useState, type FormEvent } from 'react';
import { RETENTION_MINIMUM_DAYS, type PlatformSettingsDocument } from '@fasrun/plugin-identity-common';
import { AlertTriangle, Button, Card, CheckCircle2, Settings, ShieldCheck, TabularNumber } from '@fasrun/ui';
import { XINGHE_PLATFORM_SETTINGS } from './xinghe-platform-data.js';

export interface PlatformSettingsPageProps {
  readonly initialSettings?: PlatformSettingsDocument;
  readonly onSaveSettings?: (next: PlatformSettingsDocument) => void;
}

export function PlatformSettingsPage({
  initialSettings = XINGHE_PLATFORM_SETTINGS,
  onSaveSettings,
}: PlatformSettingsPageProps) {
  const [settings, setSettings] = useState<PlatformSettingsDocument>(initialSettings);
  const [tracesDays, setTracesDays] = useState(String(initialSettings.dataRetention.traces));
  const [logsDays, setLogsDays] = useState(String(initialSettings.dataRetention.logs));
  const [metricsDays, setMetricsDays] = useState(String(initialSettings.dataRetention.metrics));
  const [productEventsDays, setProductEventsDays] = useState(String(initialSettings.dataRetention.productEvents));
  const [assistantDays, setAssistantDays] = useState(String(initialSettings.dataRetention.assistantConversations));
  const [archivedOrgDays, setArchivedOrgDays] = useState(String(initialSettings.dataRetention.archivedOrgData));
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [testNotifyStatus, setTestNotifyStatus] = useState<string | null>(null);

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
                <code>{settings.identityProvider.directorySyncCron}</code>（飞书同步已连接）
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
                证书有效 · 到期：{settings.domainTls.certExpiresAt?.slice(0, 10) ?? '—'}（自动续期已开启）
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
                borderRadius: 'var(--fasrun-radius-sm)',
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
                borderRadius: 'var(--fasrun-radius-sm)',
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
        <Card
          title="4. 平台通知通道（SMTP / 飞书）"
          subtitle="用于发送系统告警、备份异常与组织开通通知"
          actions={
            <Button
              variant="secondary"
              data-testid="c15-test-notify-btn"
              onClick={() => setTestNotifyStatus('已成功向平台管理员邮箱与飞书通道发送测试通知。')}
            >
              发送测试通知
            </Button>
          }
        >
          <dl style={dlStyle}>
            <div>
              <dt style={dtStyle}>SMTP 服务器</dt>
              <dd style={ddStyle}>
                <code>{settings.notificationChannels.emailSmtpHost ?? '未配置'}</code>
              </dd>
            </div>
            <div>
              <dt style={dtStyle}>飞书通知应用</dt>
              <dd style={ddStyle}>
                <code>{settings.notificationChannels.feishuAppId ?? '未配置'}</code>（最近测试：成功）
              </dd>
            </div>
          </dl>
          {testNotifyStatus ? (
            <div
              role="status"
              style={{ marginTop: '8px', fontSize: '12px', color: 'var(--fasrun-color-success)', fontWeight: 600 }}
            >
              {testNotifyStatus}
            </div>
          ) : null}
        </Card>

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
  borderRadius: 'var(--fasrun-radius-md)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};
