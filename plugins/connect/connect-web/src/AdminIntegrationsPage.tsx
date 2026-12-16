// C9 External Integrations Health & MCP Pre-Registered Clients Page (SF-8 T011, D-9, R-connect-008, TC-UI-006).
import { useState, type FormEvent } from 'react';
import { MCP_CLIENT_GROUPS, type IntegrationHealthStatus, type McpClientGroup } from '@fasrun/plugin-connect-common';
import {
  Activity,
  AlertTriangle,
  Ban,
  Button,
  Card,
  CheckCircle2,
  KeyRound,
  Plus,
  ShieldCheck,
  TabBar,
  TabularNumber,
  Terminal,
} from '@fasrun/ui';
import type { ExternalIntegrationView, McpClientView } from './types.js';
import { XINGHE_EXTERNAL_INTEGRATIONS, XINGHE_MCP_CLIENTS, XINGHE_ORG_MAIN_ID } from './xinghe-connect-data.js';

export interface AdminIntegrationsPageProps {
  readonly integrations?: readonly ExternalIntegrationView[];
  readonly mcpClients?: readonly McpClientView[];
  readonly onTriggerReconcile?: (integrationId: string) => void;
  readonly onRegisterMcpClient?: (client: McpClientView) => void;
  readonly onToggleMcpClient?: (clientId: string, enabled: boolean) => void;
}

type IntegrationsTabKey = 'integrations' | 'mcp-clients';

const HEALTH_META: Readonly<
  Record<IntegrationHealthStatus, { readonly label: string; readonly bg: string; readonly color: string }>
> = {
  healthy: { label: '健康', bg: 'var(--fasrun-color-success-bg)', color: 'var(--fasrun-color-success)' },
  degraded: { label: '降级', bg: 'var(--fasrun-color-warning-bg)', color: 'var(--fasrun-color-warning)' },
  disabled: { label: '已停用', bg: 'var(--fasrun-color-surface-elevated)', color: 'var(--fasrun-color-text-muted)' },
  unknown: { label: '未知', bg: 'var(--fasrun-color-surface-elevated)', color: 'var(--fasrun-color-text-muted)' },
};

const MCP_GROUP_LABELS: Readonly<Record<McpClientGroup, string>> = {
  work: '工作',
  spec: '规格',
  todo: '待办',
  knowledge: '知识',
  data: '数据引用',
  admin: '管理组（独立端点）',
};

export function AdminIntegrationsPage({
  integrations: initialIntegrations,
  mcpClients: initialMcpClients,
  onTriggerReconcile,
  onRegisterMcpClient,
  onToggleMcpClient,
}: AdminIntegrationsPageProps) {
  const [activeTab, setActiveTab] = useState<IntegrationsTabKey>('integrations');
  const [localIntegrations, setLocalIntegrations] = useState<readonly ExternalIntegrationView[]>(
    initialIntegrations ?? XINGHE_EXTERNAL_INTEGRATIONS,
  );
  const [localMcpClients, setLocalMcpClients] = useState<readonly McpClientView[]>(
    initialMcpClients ?? XINGHE_MCP_CLIENTS,
  );

  const integrations = initialIntegrations ?? localIntegrations;
  const mcpClients = initialMcpClients ?? localMcpClients;

  const [reconcileBanner, setReconcileBanner] = useState<string | null>(null);
  const [clientIdDraft, setClientIdDraft] = useState('');
  const [clientNameDraft, setClientNameDraft] = useState('');
  const [clientDescDraft, setClientDescDraft] = useState('');
  const [selectedGroups, setSelectedGroups] = useState<readonly McpClientGroup[]>(['work', 'spec', 'todo']);
  const [clientError, setClientError] = useState<string | null>(null);
  const [clientNotice, setClientNotice] = useState<string | null>(null);

  const healthyCount = integrations.filter((i) => i.healthStatus === 'healthy').length;
  const degradedCount = integrations.filter((i) => i.healthStatus === 'degraded').length;
  const enabledMcpCount = mcpClients.filter((c) => c.enabled).length;

  const handleReconcile = (item: ExternalIntegrationView) => {
    if (!initialIntegrations) {
      setLocalIntegrations((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? {
                ...row,
                healthStatus: 'healthy',
                lastSyncedAt: '刚刚',
                lastSyncSummary: '手动触发增量对账完成：游标一致，零漏事件。',
              }
            : row,
        ),
      );
    }
    onTriggerReconcile?.(item.id);
    setReconcileBanner(`已触发「${item.name}」即时对账，连接健康度已刷新。`);
  };

  const toggleGroup = (group: McpClientGroup) => {
    setSelectedGroups((prev) => (prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]));
  };

  const handleRegisterClient = (event: FormEvent) => {
    event.preventDefault();
    const trimmedId = clientIdDraft.trim();
    const trimmedName = clientNameDraft.trim();
    if (!/^[a-zA-Z0-9._:-]{2,120}$/.test(trimmedId)) {
      setClientError('客户端标识（clientId）须为 2–120 位字母、数字、点、下划线、冒号或短横线。');
      return;
    }
    if (!trimmedName) {
      setClientError('请填写 MCP 客户端展示名称。');
      return;
    }
    if (selectedGroups.length === 0) {
      setClientError('请至少选择一个允许调用的 MCP 工具分组。');
      return;
    }
    if (mcpClients.some((c) => c.clientId === trimmedId)) {
      setClientError(`客户端标识「${trimmedId}」已登记，请勿重复注册。`);
      return;
    }
    setClientError(null);
    const created: McpClientView = {
      id: `mcp_${Date.now().toString(36)}`,
      orgId: XINGHE_ORG_MAIN_ID,
      clientId: trimmedId,
      name: trimmedName,
      description: clientDescDraft.trim() || '预登记 MCP 客户端（受服务端分组与权限双重约束）',
      allowedScopes: ['work.view'],
      allowedGroups: [...selectedGroups],
      enabled: true,
      lastUsedAt: null,
    };
    if (!initialMcpClients) {
      setLocalMcpClients((prev) => [created, ...prev]);
    }
    onRegisterMcpClient?.(created);
    setClientIdDraft('');
    setClientNameDraft('');
    setClientDescDraft('');
    setClientNotice(`已预登记 MCP 客户端「${created.name}」（${created.clientId}），仅白名单客户端可换取 OAuth 令牌。`);
  };

  const handleToggleClient = (client: McpClientView) => {
    const nextEnabled = !client.enabled;
    if (!initialMcpClients) {
      setLocalMcpClients((prev) => prev.map((c) => (c.id === client.id ? { ...c, enabled: nextEnabled } : c)));
    }
    onToggleMcpClient?.(client.id, nextEnabled);
    setClientNotice(
      nextEnabled
        ? `已重新启用 MCP 客户端「${client.name}」。`
        : `已停用 MCP 客户端「${client.name}」，服务端将拒绝该客户端的新令牌签发请求。`,
    );
  };

  return (
    <div data-testid="page-admin-integrations" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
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
            <Activity size={20} aria-hidden="true" />
            <span>外部接入与 MCP 客户端</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            GitHub / Jira Cloud / 飞书 / TokenHub 接入健康度与信封加密指纹；MCP
            预登记客户端白名单（未登记/已停用客户端一律拒签令牌）
          </p>
        </div>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <Card title="已接入外部系统">
          <div style={{ fontSize: '26px', fontWeight: 700 }}>
            <TabularNumber value={integrations.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
            健康 <TabularNumber value={healthyCount} /> · 降级 <TabularNumber value={degradedCount} />
          </div>
        </Card>
        <Card title="凭据存储安全">
          <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--fasrun-color-success)' }}>
            AES-256-GCM 信封加密
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            零明文展示 · 仅保留密钥指纹
          </div>
        </Card>
        <Card title="已启用 MCP 客户端">
          <div style={{ fontSize: '26px', fontWeight: 700 }}>
            <TabularNumber value={enabledMcpCount} /> / <TabularNumber value={mcpClients.length} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>未登记客户端禁止签发令牌</div>
        </Card>
      </div>

      <TabBar
        label="外部接入与 MCP 分组"
        activeKey={activeTab}
        onSelect={(key) => setActiveTab(key as IntegrationsTabKey)}
        tabs={[
          { key: 'integrations', label: '外部系统接入', badgeCount: integrations.length },
          { key: 'mcp-clients', label: 'MCP 预登记客户端', badgeCount: enabledMcpCount },
        ]}
      />

      {activeTab === 'integrations' ? (
        <div data-testid="c9-tab-integrations" style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
          {reconcileBanner ? (
            <div
              role="status"
              data-testid="c9-reconcile-banner"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 12px',
                borderRadius: 'var(--fasrun-radius-md)',
                backgroundColor: 'var(--fasrun-color-success-bg)',
                color: 'var(--fasrun-color-success)',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>{reconcileBanner}</span>
            </div>
          ) : null}

          <Card
            title="外部系统接入状态与对账健康度"
            subtitle="外部凭据仅存接入网关密文信封，控制台仅展示 SHA-256 指纹与同步对账状态"
          >
            <div style={{ display: 'grid', gap: '12px' }}>
              {integrations.map((item) => {
                const health = HEALTH_META[item.healthStatus];
                return (
                  <div
                    key={item.id}
                    data-testid={`c9-integration-row-${item.id}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '12px',
                      padding: '12px 14px',
                      borderRadius: 'var(--fasrun-radius-md)',
                      border: '1px solid var(--fasrun-color-border)',
                    }}
                  >
                    <div style={{ display: 'grid', gap: '4px', maxWidth: '720px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={providerPillStyle}>{item.providerLabel}</span>
                        <strong style={{ fontSize: '14px' }}>{item.name}</strong>
                        <span
                          data-testid={`c9-health-${item.id}`}
                          style={{
                            padding: '2px 8px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor: health.bg,
                            color: health.color,
                            fontSize: '11px',
                            fontWeight: 600,
                          }}
                        >
                          {health.label}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                        {item.lastSyncSummary}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          flexWrap: 'wrap',
                          fontSize: '11px',
                          color: 'var(--fasrun-color-text-muted)',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <KeyRound size={12} aria-hidden="true" />
                          <code>{item.keyFingerprint}</code>
                        </span>
                        <span>{item.envelopeMode}</span>
                        <span>最近同步：{item.lastSyncedAt}</span>
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      data-testid={`c9-reconcile-btn-${item.id}`}
                      onClick={() => handleReconcile(item)}
                    >
                      立即对账
                    </Button>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      ) : null}

      {activeTab === 'mcp-clients' ? (
        <div data-testid="c9-tab-mcp-clients" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
          {clientNotice ? (
            <div
              role="status"
              data-testid="c9-mcp-notice"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 12px',
                borderRadius: 'var(--fasrun-radius-md)',
                backgroundColor: 'var(--fasrun-color-success-bg)',
                color: 'var(--fasrun-color-success)',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>{clientNotice}</span>
            </div>
          ) : null}

          <Card
            title="预登记新 MCP 客户端"
            subtitle="采用严格白名单模式：未登记或已停用的 MCP 客户端发起令牌签发请求时，服务端将直接拒绝"
          >
            <form onSubmit={handleRegisterClient} style={{ display: 'grid', gap: '10px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '10px',
                }}
              >
                <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                  <span>客户端标识（clientId）</span>
                  <input
                    type="text"
                    aria-label="MCP 客户端标识"
                    data-testid="c9-mcp-client-id-input"
                    placeholder="例如：vscode-xinghe-mcp"
                    value={clientIdDraft}
                    onChange={(e) => setClientIdDraft(e.target.value)}
                    style={inputStyle}
                  />
                </label>
                <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                  <span>客户端名称</span>
                  <input
                    type="text"
                    aria-label="MCP 客户端名称"
                    data-testid="c9-mcp-client-name-input"
                    placeholder="例如：VS Code Copilot MCP"
                    value={clientNameDraft}
                    onChange={(e) => setClientNameDraft(e.target.value)}
                    style={inputStyle}
                  />
                </label>
                <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                  <span>用途说明</span>
                  <input
                    type="text"
                    aria-label="MCP 客户端用途说明"
                    data-testid="c9-mcp-client-desc-input"
                    placeholder="例如：只读检索规格与工作状态"
                    value={clientDescDraft}
                    onChange={(e) => setClientDescDraft(e.target.value)}
                    style={inputStyle}
                  />
                </label>
              </div>

              <fieldset
                style={{
                  border: '1px solid var(--fasrun-color-border)',
                  borderRadius: 'var(--fasrun-radius-md)',
                  padding: '8px 12px',
                  margin: 0,
                }}
              >
                <legend style={{ fontSize: '12px', fontWeight: 600, padding: '0 4px' }}>允许调用的工具分组</legend>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', fontSize: '12px' }}>
                  {MCP_CLIENT_GROUPS.map((group) => (
                    <label key={group} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <input
                        type="checkbox"
                        checked={selectedGroups.includes(group)}
                        onChange={() => toggleGroup(group)}
                      />
                      <span>{MCP_GROUP_LABELS[group]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {clientError ? (
                <div
                  role="alert"
                  data-testid="c9-mcp-error"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 10px',
                    borderRadius: 'var(--fasrun-radius-sm)',
                    backgroundColor: 'var(--fasrun-color-danger-bg)',
                    color: 'var(--fasrun-color-danger)',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                >
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>{clientError}</span>
                </div>
              ) : null}

              <div>
                <Button type="submit" variant="primary" data-testid="c9-mcp-register-btn">
                  <Plus size={14} aria-hidden="true" />
                  <span>登记 MCP 客户端</span>
                </Button>
              </div>
            </form>
          </Card>

          <Card
            title="已预登记 MCP 客户端白名单"
            subtitle="代办审计将明确记录「<成员> 经 <客户端名称>」；停用后即刻阻断新令牌签发"
          >
            <div style={{ display: 'grid', gap: '10px' }}>
              {mcpClients.map((client) => (
                <div
                  key={client.id}
                  data-testid={`c9-mcp-row-${client.clientId}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                    padding: '12px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-border)',
                    opacity: client.enabled ? 1 : 0.78,
                  }}
                >
                  <div style={{ display: 'grid', gap: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <Terminal size={14} aria-hidden="true" />
                      <strong style={{ fontSize: '14px' }}>{client.name}</strong>
                      <code style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                        {client.clientId}
                      </code>
                      <span
                        data-testid={`c9-mcp-status-${client.clientId}`}
                        style={{
                          padding: '2px 8px',
                          borderRadius: 'var(--fasrun-radius-full)',
                          backgroundColor: client.enabled
                            ? 'var(--fasrun-color-success-bg)'
                            : 'var(--fasrun-color-danger-bg)',
                          color: client.enabled ? 'var(--fasrun-color-success)' : 'var(--fasrun-color-danger)',
                          fontSize: '11px',
                          fontWeight: 600,
                        }}
                      >
                        {client.enabled ? '已启用' : '已停用（拒签令牌）'}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                      {client.description}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                      允许分组：{client.allowedGroups.map((g) => MCP_GROUP_LABELS[g]).join(' · ')}
                      {client.lastUsedAt ? ` · 最近使用：${client.lastUsedAt}` : ' · 尚未使用'}
                    </div>
                  </div>

                  <Button
                    variant={client.enabled ? 'danger' : 'secondary'}
                    data-testid={`c9-mcp-toggle-${client.clientId}`}
                    onClick={() => handleToggleClient(client)}
                  >
                    {client.enabled ? (
                      <Ban size={13} aria-hidden="true" />
                    ) : (
                      <ShieldCheck size={13} aria-hidden="true" />
                    )}
                    <span>{client.enabled ? '停用客户端' : '重新启用'}</span>
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

const providerPillStyle: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 'var(--fasrun-radius-full)',
  backgroundColor: 'var(--fasrun-color-accent-soft)',
  color: 'var(--fasrun-color-accent)',
  fontSize: '11px',
  fontWeight: 600,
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
