// C5 Plugin Management Page: installed plugins across 3 runtimes, deprecation transition notices, schema-driven config forms, install/offline-bundle requests, permission diffs, security-admin SoD review, and org-admin approval (SF-9 T009, D-1, D-8, R-platform-023, R-entry-010, TC-UI-009).
import { useState } from 'react';
import { AlertTriangle, Button, Card, CheckCircle2, Layers, ShieldCheck, TabBar, TabularNumber } from '@fasrun/ui';
import type {
  InstalledPluginView,
  PluginReviewRequestView,
  PluginRuntimeModeView,
  PluginSourceKindView,
} from './types.js';
import { XINGHE_INSTALLED_PLUGINS, XINGHE_PLUGIN_REVIEW_REQUESTS } from './xinghe-governance-data.js';

export interface AdminPluginsPageProps {
  readonly readOnly?: boolean;
  readonly currentActorName?: string;
  readonly canSecurityReview?: boolean;
  readonly canApprove?: boolean;
  readonly initialInstalled?: readonly InstalledPluginView[];
  readonly initialRequests?: readonly PluginReviewRequestView[];
  readonly onAuditNotice?: (message: string) => void;
}

type C5Tab = 'installed' | 'requests';
type ConfigScopeKey = 'organization' | 'team' | 'project';

const RUNTIME_LABELS: Readonly<Record<PluginRuntimeModeView, { label: string; bg: string; color: string }>> = {
  wasm_sandbox: {
    label: 'WASM 沙箱（独立容器）',
    bg: 'var(--fasrun-color-info-bg)',
    color: 'var(--fasrun-color-info)',
  },
  container: {
    label: '独立容器进程（gRPC）',
    bg: 'var(--fasrun-color-warning-bg)',
    color: 'var(--fasrun-color-warning)',
  },
  in_process: {
    label: '进程内（受信任发布者）',
    bg: 'var(--fasrun-color-success-bg)',
    color: 'var(--fasrun-color-success)',
  },
};

const REQUEST_STATUS_LABELS = {
  pending_security_review: {
    text: '待安全管理员审查',
    bg: 'var(--fasrun-color-warning-bg)',
    color: 'var(--fasrun-color-warning)',
  },
  security_reviewed: {
    text: '已通过安全审查 · 待组织管理员批准',
    bg: 'var(--fasrun-color-info-bg)',
    color: 'var(--fasrun-color-info)',
  },
  approved: {
    text: '已批准生效',
    bg: 'var(--fasrun-color-success-bg)',
    color: 'var(--fasrun-color-success)',
  },
  rejected: {
    text: '已驳回',
    bg: 'var(--fasrun-color-danger-bg)',
    color: 'var(--fasrun-color-danger)',
  },
} as const;

export function pendingPluginReviews(requests: readonly PluginReviewRequestView[]) {
  return requests.filter((r) => r.status === 'pending_security_review' || r.status === 'security_reviewed').length;
}

export function AdminPluginsPage({
  readOnly = false,
  currentActorName = '陈明远',
  canSecurityReview = false,
  canApprove = true,
  initialInstalled = XINGHE_INSTALLED_PLUGINS,
  initialRequests = XINGHE_PLUGIN_REVIEW_REQUESTS,
  onAuditNotice,
}: AdminPluginsPageProps) {
  const [activeTab, setActiveTab] = useState<C5Tab>('installed');
  const [installed, setInstalled] = useState<readonly InstalledPluginView[]>(() => [...initialInstalled]);
  const [localRequests, setRequests] = useState<readonly PluginReviewRequestView[]>(() => [...initialRequests]);
  const requests = readOnly ? initialRequests : localRequests;
  const [selectedConfigPluginId, setSelectedConfigPluginId] = useState<string>(initialInstalled[0]?.id ?? '');
  const [configScope, setConfigScope] = useState<ConfigScopeKey>('organization');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Offline / npm / OCI new plugin request form state
  const [sourceKind, setSourceKind] = useState<PluginSourceKindView>('offline_bundle');
  const [newPluginName, setNewPluginName] = useState('');
  const [newSourceRef, setNewSourceRef] = useState('');

  const selectedPlugin = installed.find((p) => p.id === selectedConfigPluginId) ?? installed[0];

  const notify = (msg: string) => {
    setStatusMessage(msg);
    onAuditNotice?.(msg);
  };

  const handleToggleLifecycle = (pluginId: string) => {
    setInstalled((prev) =>
      prev.map((p) => {
        if (p.id !== pluginId) return p;
        const nextState = p.lifecycleState === 'started' ? 'stopped' : 'started';
        notify(
          `适配器 ${p.displayName}（${p.version}）生命周期已切换为「${nextState === 'started' ? '运行中' : '已停止'}」（已写入审计）。`,
        );
        return { ...p, lifecycleState: nextState };
      }),
    );
  };

  const handleRollbackPlugin = (pluginId: string) => {
    setInstalled((prev) =>
      prev.map((p) => {
        if (p.id !== pluginId || !p.previousVersion) return p;
        notify(
          `适配器 ${p.displayName} 已自动回滚至原稳定版本 v${p.previousVersion}，配置与向后兼容数据保持完好（已记审计）。`,
        );
        return {
          ...p,
          version: p.previousVersion,
          previousVersion: null,
          upgradeStatus: 'rolled_back',
          lifecycleState: 'started',
        };
      }),
    );
  };

  const handleConfigFieldChange = (
    pluginId: string,
    scope: ConfigScopeKey,
    fieldKey: string,
    val: string | number | boolean,
  ) => {
    setInstalled((prev) =>
      prev.map((p) => {
        if (p.id !== pluginId) return p;
        return {
          ...p,
          configValuesByScope: {
            ...p.configValuesByScope,
            [scope]: {
              ...p.configValuesByScope[scope],
              [fieldKey]: val,
            },
          },
        };
      }),
    );
  };

  const handleSaveConfig = (plugin: InstalledPluginView) => {
    const scopeLabel = configScope === 'organization' ? '组织级' : configScope === 'team' ? '团队级' : '项目级';
    notify(
      `已保存适配器 ${plugin.displayName} 的${scopeLabel}配置（密钥字段仅保存引用名、适配器侧零明文，由接入网关出站填入；已记审计）。`,
    );
  };

  const handleSecurityReview = (reqId: string) => {
    setRequests((prev) =>
      prev.map((r) => {
        if (r.id !== reqId) return r;
        notify(
          `安全管理员 ${currentActorName} 已完成适配器 ${r.displayName} v${r.targetVersion} 新增权限独立安全审查（已记审计）。`,
        );
        return {
          ...r,
          status: 'security_reviewed',
          securityReviewer: currentActorName,
        };
      }),
    );
  };

  const handleApproveRequest = (reqId: string) => {
    const target = requests.find((r) => r.id === reqId);
    if (!target) return;
    if (target.hasNewPermissions && target.status !== 'security_reviewed') {
      notify(`批准受阻：适配器 ${target.displayName} 声明了新增权限，必须先由安全管理员完成独立安全审查（403）。`);
      return;
    }
    setRequests((prev) =>
      prev.map((r) => (r.id === reqId ? { ...r, status: 'approved', approvedBy: currentActorName } : r)),
    );
    notify(
      `组织管理员 ${currentActorName} 已批准适配器 ${target.displayName} v${target.targetVersion} 并完成权限点授予（已记审计）。`,
    );
  };

  const handleSubmitInstallRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const trimmedName = newPluginName.trim();
    const trimmedRef = newSourceRef.trim();
    if (!trimmedName || !trimmedRef) return;
    const req: PluginReviewRequestView = {
      id: `plr_${Date.now()}`,
      pluginId: `ext.${trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      displayName: trimmedName,
      targetVersion: '1.0.0',
      currentVersion: null,
      action: 'install',
      sourceKind,
      sourceRef: trimmedRef,
      contentSha256: 'sha256:9f86d081884c7d659a2feaa0c55ad015',
      runtimeMode: 'wasm_sandbox',
      requestedBy: currentActorName,
      requestedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      hasNewPermissions: true,
      addedPermissions: ['outbound:api.partner.example', 'secret_ref:partner_token'],
      existingPermissions: [],
      contractTestReport: { passed: true, passedCount: 14, totalCount: 14 },
      status: 'pending_security_review',
      securityReviewer: null,
      approvedBy: null,
    };
    setRequests((prev) => [req, ...prev]);
    setNewPluginName('');
    setNewSourceRef('');
    notify(`已提交适配器「${trimmedName}」（${sourceKind}）安装申请，等待另一名安全管理员独立审查。`);
  };

  const pendingCount = pendingPluginReviews(requests);

  return (
    <div data-testid="page-admin-plugins" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header style={{ display: 'grid', gap: '4px' }}>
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
          <Layers size={20} aria-hidden="true" />
          <span>适配器</span>
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          管理进程内 / WebAssembly 沙箱（独立容器）/
          独立容器进程三类适配器；新增权限严格执行安全管理员独立审查与组织管理员批准职责分离
        </p>
      </header>

      {statusMessage ? (
        <div
          role="status"
          data-testid="c5-status-banner"
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-info-bg)',
            color: 'var(--fasrun-color-info)',
            fontSize: '13px',
          }}
        >
          {statusMessage}
        </div>
      ) : null}

      <TabBar
        label="适配器视角切换"
        activeKey={activeTab}
        onSelect={(key) => setActiveTab(key as C5Tab)}
        tabs={[
          { key: 'installed', label: '已安装适配器与配置', badgeCount: installed.length },
          { key: 'requests', label: '安装 / 升级审批队列', badgeCount: pendingCount },
        ]}
      />

      {activeTab === 'installed' ? (
        <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
          <Card title={`已安装适配器（${installed.length}）`} testId="c5-installed-list">
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '12px' }}>
              {installed.map((plugin) => {
                const rt = RUNTIME_LABELS[plugin.runtimeMode];
                const isSelected = selectedPlugin?.id === plugin.id;
                return (
                  <li
                    key={plugin.id}
                    data-testid={`c5-plugin-row-${plugin.id}`}
                    style={{
                      padding: '14px',
                      borderRadius: 'var(--fasrun-radius, 3px)',
                      border: isSelected
                        ? '1px solid var(--fasrun-color-accent)'
                        : '1px solid var(--fasrun-color-border)',
                      backgroundColor: 'var(--fasrun-color-surface-elevated)',
                      display: 'grid',
                      gap: '10px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '15px' }}>{plugin.displayName}</strong>
                        <TabularNumber value={`v${plugin.version}`} />
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor: rt.bg,
                            color: rt.color,
                          }}
                        >
                          {rt.label}
                        </span>
                        <span
                          data-testid={`c5-lifecycle-${plugin.id}`}
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor:
                              plugin.lifecycleState === 'started'
                                ? 'var(--fasrun-color-success-bg)'
                                : 'var(--fasrun-color-surface)',
                            color:
                              plugin.lifecycleState === 'started'
                                ? 'var(--fasrun-color-success)'
                                : 'var(--fasrun-color-text-muted)',
                          }}
                        >
                          {plugin.lifecycleState === 'started' ? '运行中' : '已停止'}
                        </span>
                        {plugin.upgradeStatus === 'rolled_back' ? (
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: 'var(--fasrun-radius-full)',
                              backgroundColor: 'var(--fasrun-color-warning-bg)',
                              color: 'var(--fasrun-color-warning)',
                            }}
                          >
                            已回滚至稳定版
                          </span>
                        ) : null}
                      </div>

                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <Button
                          variant={isSelected ? 'primary' : 'secondary'}
                          data-testid={`c5-select-config-${plugin.id}`}
                          onClick={() => setSelectedConfigPluginId(plugin.id)}
                        >
                          配置与权限点
                        </Button>
                        {canApprove ? (
                          <Button
                            variant="secondary"
                            data-testid={`c5-toggle-lifecycle-${plugin.id}`}
                            disabled={readOnly}
                            onClick={() => handleToggleLifecycle(plugin.id)}
                          >
                            {plugin.lifecycleState === 'started' ? '停止' : '启动'}
                          </Button>
                        ) : null}
                        {canApprove && plugin.previousVersion ? (
                          <Button
                            variant="ghost"
                            data-testid={`c5-rollback-${plugin.id}`}
                            disabled={readOnly}
                            onClick={() => handleRollbackPlugin(plugin.id)}
                          >
                            回滚至 v{plugin.previousVersion}
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                      发布者：{plugin.publisher}
                      {plugin.trustedPublisher ? '（受信任发布者）' : ''} · 能力：{plugin.capabilities.join('、')} ·
                      出站白名单：{plugin.outboundDomains.length > 0 ? plugin.outboundDomains.join('、') : '无外连'}
                    </div>

                    {/* Contract Deprecation / Transition Period Notice (R-platform-024.S2, TC-PLG-006) */}
                    {plugin.deprecationNotice ? (
                      <div
                        role="note"
                        data-testid={`c5-deprecation-notice-${plugin.id}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '8px 10px',
                          borderRadius: 'var(--fasrun-radius, 3px)',
                          backgroundColor: 'var(--fasrun-color-warning-bg)',
                          color: 'var(--fasrun-color-warning)',
                          fontSize: '12px',
                          fontWeight: 600,
                        }}
                      >
                        <AlertTriangle size={14} aria-hidden="true" />
                        <span>
                          单主版本契约过渡期提示（当前 {plugin.deprecationNotice.contractVersion} · 结束版本{' '}
                          {plugin.deprecationNotice.sunsetFasrunVersion}）：{plugin.deprecationNotice.message}
                        </span>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>

          {/* Auto-Generated Schema Config Form + Permission Grants */}
          {selectedPlugin ? (
            <Card
              title={`清单配置 Schema 自动表单 · ${selectedPlugin.displayName}`}
              subtitle="按组织 → 团队 → 项目三级覆盖；密钥字段仅保存引用名，由接入网关出站代填，适配器侧零明文"
              testId="c5-auto-config-form-card"
            >
              <div style={{ display: 'grid', gap: '12px' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }} role="group" aria-label="配置层级作用域">
                  {(
                    [
                      { key: 'organization', label: '组织级默认' },
                      { key: 'team', label: '团队级覆盖' },
                      { key: 'project', label: '项目级覆盖' },
                    ] as const
                  ).map((sc) => (
                    <Button
                      key={sc.key}
                      variant={configScope === sc.key ? 'primary' : 'secondary'}
                      data-testid={`c5-config-scope-${sc.key}`}
                      onClick={() => setConfigScope(sc.key)}
                    >
                      {sc.label}
                    </Button>
                  ))}
                </div>

                <div style={{ display: 'grid', gap: '10px' }}>
                  {selectedPlugin.configSchema.map((field) => {
                    const currentValue =
                      selectedPlugin.configValuesByScope[configScope]?.[field.key] ?? field.defaultValue;
                    const inputId = `c5-cfg-${selectedPlugin.id}-${configScope}-${field.key}`;
                    return (
                      <div key={field.key} style={{ display: 'grid', gap: '4px' }}>
                        <label htmlFor={inputId} style={{ fontSize: '13px', fontWeight: 600 }}>
                          {field.label}
                          {field.type === 'secret' ? '（密钥引用 · 网关出站填入）' : ''}
                        </label>
                        {field.type === 'boolean' ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <input
                              id={inputId}
                              type="checkbox"
                              checked={Boolean(currentValue)}
                              onChange={(e) =>
                                handleConfigFieldChange(selectedPlugin.id, configScope, field.key, e.target.checked)
                              }
                            />
                            <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                              {field.description}
                            </span>
                          </div>
                        ) : (
                          <>
                            <input
                              id={inputId}
                              data-testid={`c5-config-input-${field.key}`}
                              type={field.type === 'number' ? 'number' : 'text'}
                              value={String(currentValue)}
                              onChange={(e) =>
                                handleConfigFieldChange(
                                  selectedPlugin.id,
                                  configScope,
                                  field.key,
                                  field.type === 'number' ? Number(e.target.value) : e.target.value,
                                )
                              }
                              style={{
                                padding: '7px 10px',
                                borderRadius: 'var(--fasrun-radius, 3px)',
                                border: '1px solid var(--fasrun-color-border)',
                                backgroundColor: 'var(--fasrun-color-surface)',
                                color: 'var(--fasrun-color-text-primary)',
                                fontSize: '13px',
                              }}
                            />
                            <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                              {field.description}
                            </span>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    paddingTop: '10px',
                    borderTop: '1px solid var(--fasrun-color-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                  }}
                >
                  <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                    自定义权限点授予：
                    {selectedPlugin.permissionGrants.map((g) => `${g.roleCode} → ${g.permission}`).join('；')}
                  </div>
                  <Button
                    variant="primary"
                    data-testid="c5-save-config-btn"
                    disabled={readOnly}
                    onClick={() => handleSaveConfig(selectedPlugin)}
                  >
                    保存当前层级配置
                  </Button>
                </div>
              </div>
            </Card>
          ) : null}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
          {/* Submit New Install / Offline Bundle Request */}
          <Card
            title="提交适配器安装 / 离线包申请"
            subtitle="支持 npm、OCI 镜像或带 SHA-256 校验与发布者签名的离线归档包；提交后自动进入权限比对与安全审查队列"
            testId="c5-submit-request-card"
          >
            <form onSubmit={handleSubmitInstallRequest} style={{ display: 'grid', gap: '10px' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {(
                  [
                    { key: 'offline_bundle', label: '签名离线包 (.fasrun.tgz)' },
                    { key: 'npm', label: 'npm 包' },
                    { key: 'oci', label: 'OCI 镜像' },
                  ] as const
                ).map((opt) => (
                  <Button
                    key={opt.key}
                    type="button"
                    variant={sourceKind === opt.key ? 'primary' : 'secondary'}
                    onClick={() => setSourceKind(opt.key)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'grid', gap: '4px' }}>
                  <label htmlFor="c5-new-plugin-name" style={{ fontSize: '12px', fontWeight: 600 }}>
                    适配器名称
                  </label>
                  <input
                    id="c5-new-plugin-name"
                    data-testid="c5-new-plugin-name-input"
                    type="text"
                    value={newPluginName}
                    onChange={(e) => setNewPluginName(e.target.value)}
                    placeholder="例如：内部工单集成适配器"
                    style={{
                      padding: '7px 10px',
                      borderRadius: 'var(--fasrun-radius, 3px)',
                      border: '1px solid var(--fasrun-color-border)',
                      backgroundColor: 'var(--fasrun-color-surface)',
                      color: 'var(--fasrun-color-text-primary)',
                      fontSize: '13px',
                    }}
                  />
                </div>
                <div style={{ display: 'grid', gap: '4px' }}>
                  <label htmlFor="c5-new-source-ref" style={{ fontSize: '12px', fontWeight: 600 }}>
                    制品引用或离线包文件名
                  </label>
                  <input
                    id="c5-new-source-ref"
                    data-testid="c5-new-source-ref-input"
                    type="text"
                    value={newSourceRef}
                    onChange={(e) => setNewSourceRef(e.target.value)}
                    placeholder="例如：xinghe-ticket-1.0.0.fasrun.tgz"
                    style={{
                      padding: '7px 10px',
                      borderRadius: 'var(--fasrun-radius, 3px)',
                      border: '1px solid var(--fasrun-color-border)',
                      backgroundColor: 'var(--fasrun-color-surface)',
                      color: 'var(--fasrun-color-text-primary)',
                      fontSize: '13px',
                    }}
                  />
                </div>
              </div>
              <div>
                <Button disabled={readOnly} type="submit" variant="primary" data-testid="c5-submit-install-btn">
                  提交安装申请
                </Button>
              </div>
            </form>
          </Card>

          {/* Pending & Historical Review Requests */}
          <Card title={`安装 / 升级审批队列（${requests.length}）`} testId="c5-requests-list">
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '12px' }}>
              {requests.map((req) => {
                const st = REQUEST_STATUS_LABELS[req.status];
                const isSelfRequester = req.requestedBy === currentActorName;
                const approveBlockedBySecurityReview = req.hasNewPermissions && req.status !== 'security_reviewed';
                return (
                  <li
                    key={req.id}
                    data-testid={`c5-request-row-${req.id}`}
                    style={{
                      padding: '14px',
                      borderRadius: 'var(--fasrun-radius, 3px)',
                      border: '1px solid var(--fasrun-color-border)',
                      backgroundColor: 'var(--fasrun-color-surface-elevated)',
                      display: 'grid',
                      gap: '10px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '15px' }}>{req.displayName}</strong>{' '}
                        <code title={req.id}>{req.reviewCode}</code>
                        <TabularNumber
                          value={
                            req.currentVersion
                              ? `v${req.currentVersion} → v${req.targetVersion}`
                              : `v${req.targetVersion}`
                          }
                        />
                        <span
                          data-testid={`c5-request-status-${req.id}`}
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 'var(--fasrun-radius-full)',
                            backgroundColor: st.bg,
                            color: st.color,
                          }}
                        >
                          {st.text}
                        </span>
                      </div>
                      <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                        申请人：{req.requestedBy} · 来源 {req.sourceKind} ({req.sourceRef})
                      </span>
                    </div>

                    {/* Permission Diff & Contract Test Report */}
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--fasrun-radius, 3px)',
                        backgroundColor: 'var(--fasrun-color-surface)',
                        border: '1px solid var(--fasrun-color-border)',
                        display: 'grid',
                        gap: '6px',
                        fontSize: '12px',
                      }}
                    >
                      <div>
                        <strong>权限比对：</strong>
                        {req.addedPermissions.length > 0 ? (
                          <span style={{ color: 'var(--fasrun-color-warning)', fontWeight: 600 }}>
                            新增 {req.addedPermissions.length} 项（{req.addedPermissions.join('、')}）
                          </span>
                        ) : (
                          <span>无新增权限</span>
                        )}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          gap: '12px',
                          flexWrap: 'wrap',
                          color: 'var(--fasrun-color-text-secondary)',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <CheckCircle2 size={13} aria-hidden="true" />
                          <span>
                            契约测试报告：{req.contractTestReport.passedCount}/{req.contractTestReport.totalCount} 通过
                          </span>
                        </span>
                        <span>完整性哈希：{req.contentSha256}</span>
                        {req.securityReviewer ? <span>安全审查人：{req.securityReviewer}</span> : null}
                        {req.approvedBy ? <span>批准人：{req.approvedBy}</span> : null}
                      </div>
                    </div>

                    {/* Governance Action Bar: Security Review (SoD) + Org Admin Approve */}
                    {req.status === 'pending_security_review' || req.status === 'security_reviewed' ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                        {req.status === 'pending_security_review' ? (
                          isSelfRequester ? (
                            <span
                              data-testid={`c5-sod-self-blocked-${req.id}`}
                              style={{ fontSize: '12px', color: 'var(--fasrun-color-danger)', fontWeight: 600 }}
                            >
                              职责分离：申请人 {req.requestedBy} 不可自审，须另一名安全管理员审查
                            </span>
                          ) : (
                            <Button
                              variant="primary"
                              disabled={readOnly || !canSecurityReview}
                              data-testid={`c5-security-review-btn-${req.id}`}
                              onClick={() => handleSecurityReview(req.id)}
                            >
                              <ShieldCheck size={14} aria-hidden="true" />
                              <span>{canSecurityReview ? '安全管理员独立审查通过' : '仅安全管理员可审查'}</span>
                            </Button>
                          )
                        ) : null}

                        <Button
                          variant="primary"
                          disabled={readOnly || !canApprove || approveBlockedBySecurityReview}
                          data-testid={`c5-approve-btn-${req.id}`}
                          onClick={() => handleApproveRequest(req.id)}
                        >
                          <span>
                            {approveBlockedBySecurityReview
                              ? '批准受阻（新增权限须先安全审查）'
                              : canApprove
                                ? '组织管理员批准生效'
                                : '仅组织管理员可批准'}
                          </span>
                        </Button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
