import { useState, type ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronRight,
  ConfirmDialog,
  Plus,
  Plug,
  RefreshCw,
  ShieldCheck,
  SlideOverDrawer,
} from '@fasrun/ui';
import { type ConnectorMetrics, type ConnectorMappings, type RotationInput } from '@fasrun/plugin-connect-common';
import { useManagementPage, type PageProps, statusLabels } from './management-page.js';
import type { ExternalIntegrationView as Integration } from './types.js';
import { XINGHE_EXTERNAL_INTEGRATIONS, XINGHE_ORG_MAIN_ID } from './xinghe-connect-data.js';
import { PlatformIcon } from './PlatformIcon.js';
import { CredentialForm, platforms } from './ConnectorForms.js';
import { MappingEditor, RotationForm, secretLabels } from './connector-settings.js';
export interface AdminIntegrationsPageProps extends PageProps {
  readonly integrations?: readonly Integration[];
  readonly actions?: (item: Integration) => ReactNode;
  readonly onTriggerReconcile?: (id: string) => void;
  readonly onVerify?: (id: string) => Promise<unknown>;
  readonly onRegisterCredential?: (provider: Integration['provider'], fields: Record<string, string>) => Promise<void>;

  metrics?: ConnectorMetrics;
  teams?: readonly { teamId: string; name: string }[];
  onDisable?: (id: string) => Promise<unknown>;
  onRotate?: (id: string, input: RotationInput) => Promise<unknown>;
  onMappings?: (id: string, mappings: ConnectorMappings) => Promise<unknown>;
}
type Overlay = 'credential' | { rotate: string } | { disable: string };
function canVerify(item: Integration) {
  return item.healthStatus !== 'disabled' && Object.hasOwn(platforms, item.provider);
}
export function AdminIntegrationsPage(props: AdminIntegrationsPageProps) {
  return <ConnectorWorkspace key={props.orgId ?? 'preview'} {...props} />;
}
function ConnectorWorkspace(props: AdminIntegrationsPageProps) {
  const [local, setLocal] = useState<readonly Integration[]>(XINGHE_EXTERNAL_INTEGRATIONS);

  const preview = props.integrations === undefined && !props.orgId;
  const integrations = props.integrations ?? (preview ? local : []);

  const [expanded, setExpanded] = useState<string>();
  const {
    msg,
    toolbar,
    chrome,
    overlay,
    open,
    stamp,
    error,
    setError,
    copy,
    save,
    operation,
    setOperation,
    busy,
    status,
    notify,
    matches,
    reset,
  } = useManagementPage<Overlay>(
    props,
    '搜索名称、平台或 SHA-256 指纹…',
    [
      'all',
      'healthy',
      'degraded',
      ...(integrations.some((i) => i.healthStatus === 'disabled') ? ['disabled' as const] : []),
      ...(integrations.some((i) => i.healthStatus === 'unknown') ? ['unknown' as const] : []),
    ],
    '操作失败，请检查平台配置、权限和凭据后重试。',
  );
  const rotating =
    typeof overlay === 'object' && 'rotate' in overlay ? integrations.find((i) => i.id === overlay.rotate) : undefined;
  const disabling =
    typeof overlay === 'object' && 'disable' in overlay
      ? integrations.find((i) => i.id === overlay.disable)
      : undefined;
  const metrics = props.metrics;
  const cards = [
    ['已接入', metrics?.totalCount ?? integrations.length, msg('连接器')],
    ['连接正常', metrics?.healthyCount ?? integrations.filter((i) => i.healthStatus === 'healthy').length, msg('健康')],
    [
      '入站事件 24h',
      metrics?.inboundEvents24h ?? '—',
      msg('中位延迟') + ' · ' + (metrics?.medianLatencyMs == null ? '—' : Math.round(metrics.medianLatencyMs) + ' ms'),
    ],
    ['失败重试 24h', metrics?.failedRetries24h ?? '—', msg('重试中或已失败的投递')],
    [
      '网关持有的凭据',
      metrics?.gatewaySecretsCount ?? '—',
      msg('最近轮换') + ' · ' + stamp(metrics?.lastRotatedAt ?? null),
    ],
  ] as const;
  function updateLocal(id: string, patch: Partial<Integration>) {
    setLocal((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }
  const available = integrations.filter((i) => canVerify(i));
  async function check(items: readonly Integration[], op: string) {
    if (busy || !items.length) return;
    if (preview) {
      setLocal((prev) =>
        prev.map((i) =>
          items.includes(i)
            ? {
                ...i,
                healthStatus: 'healthy',
                lastSyncedAt: new Date().toISOString(),
                lastSyncSummary: msg('演示验证已完成'),
              }
            : i,
        ),
      );
      items.forEach((i) => props.onTriggerReconcile?.(i.id));
      notify(msg('演示验证已完成'));
      return;
    }
    if (!props.onVerify) return;
    setOperation(op);
    const passed: string[] = [],
      failed: string[] = [];
    try {
      for (const item of items) {
        try {
          await props.onVerify(item.id);
          passed.push(item.name);
        } catch {
          failed.push(item.name);
        }
      }
      notify(
        failed.length
          ? msg('验证通过') + ' ' + passed.length + ' · ' + msg('验证失败') + ' ' + failed.join('、')
          : msg('验证通过') + ' · ' + passed.length,
        failed.length ? 'error' : 'success',
      );
      props.refresh?.();
    } finally {
      setOperation('');
    }
  }
  function verify(item: Integration) {
    if (!canVerify(item) || (!preview && !props.onVerify)) return null;
    return (
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        data-testid={'c9-reconcile-btn-' + item.id}
        disabled={busy}
        onClick={() => void check([item], item.id)}
      >
        <RefreshCw className={operation === item.id ? 'c9-busy' : ''} size={14} />
        {msg(operation === item.id ? '处理中…' : '验证连接')}
      </button>
    );
  }

  const rows = integrations.filter(
    (i) =>
      (status === 'all' || i.healthStatus === status) &&
      matches([i.name, i.providerLabel, i.keyFingerprint, i.lastSyncSummary, ...i.scope].join(' ')),
  );

  const first = !integrations.length,
    count = rows.length;
  const credentialButton = (
    <button
      type="button"
      className="btn btn-primary"
      disabled={busy || (!preview && !props.onRegisterCredential)}
      onClick={() => open('credential')}
    >
      <Plus size={15} />
      {msg('新增连接器')}
    </button>
  );
  return (
    <div data-testid="page-admin-integrations" className="c9">
      {chrome}
      <header className="page-header">
        <div className="page-title-group">
          <span className="page-icon-badge">
            <Activity size={20} />
          </span>
          <div>
            <h1 className="page-title">{msg('连接器')}</h1>
            <p className="page-subtitle">{msg('管理代码托管与协作系统的授权范围、凭据和工单映射。')}</p>
          </div>
        </div>
        <div className="page-actions">
          <button
            className="btn btn-secondary"
            type="button"
            disabled={busy || !available.length || (!preview && !props.onVerify)}
            onClick={() => void check(available, 'all')}
          >
            <RefreshCw size={14} className={operation === 'all' ? 'c9-busy' : ''} />
            {msg(operation === 'all' ? '处理中…' : '全部验证')}
          </button>
          {credentialButton}
        </div>
      </header>

      <section className="kpi-grid">
        {cards.map(([name, value, description], index) => (
          <div key={name} className="kpi-card">
            <span className="kpi-label">{msg(name)}</span>
            <strong className="kpi-number">{value}</strong>
            <span className="form-hint">{description}</span>
            {index === 4 && <span className="form-hint">{msg('执行器 0 项')}</span>}
          </div>
        ))}
      </section>
      <div className="c9-workspace">
        {toolbar}
        <div className="workspace-body" data-testid="c9-tab-integrations">
          <div className="policy-banner">
            <span className="policy-banner-left">
              <ShieldCheck size={16} />
              {msg('网关持有 · 执行器不持有')} · {msg('AES-256-GCM 信封加密')}
            </span>
            <span aria-live="polite">
              {count} {msg('项')}
            </span>
          </div>
          {!count ? (
            <div className={first ? 'empty-state first-connector' : 'empty-state'}>
              <span className="empty-icon">
                {first ? <Activity size={20} aria-hidden="true" /> : <Plug size={24} />}
              </span>
              <strong className="empty-title">{msg(first ? '暂无连接器' : '未找到匹配的连接器')}</strong>
              <p className="empty-desc">
                {msg(
                  first
                    ? '点击右上角「新增连接器」接入代码仓库、Jira Cloud 或飞书，所有凭据均以密文信封隔离存储。'
                    : '请调整搜索关键词或筛选条件。',
                )}
              </p>
              <button
                className={first ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                type="button"
                disabled={first && (busy || (!preview && !props.onRegisterCredential))}
                onClick={() => (first ? open('credential') : reset())}
              >
                {first && <Plus size={15} strokeWidth={2.2} aria-hidden="true" />}
                {msg(first ? '新增第一个连接器' : '重置筛选条件')}
              </button>
            </div>
          ) : (
            <div className="item-list">
              {rows.map((i) => (
                <article
                  key={i.id}
                  data-testid={'c9-integration-row-' + i.id}
                  className={
                    'connector-card accordion ' + (i.healthStatus === 'disabled' ? 'disabled-card' : i.healthStatus)
                  }
                >
                  <div className="connector-head">
                    <div className="connector-main">
                      <PlatformIcon provider={i.provider} />
                      <div className="connector-info">
                        <div className="connector-row-1">
                          <span className="platform-tag">{i.providerLabel}</span>
                          <button
                            type="button"
                            className="connector-name"
                            aria-expanded={expanded === i.id}
                            onClick={() => setExpanded(expanded === i.id ? undefined : i.id)}
                          >
                            <ChevronRight size={14} />
                            {i.name}
                          </button>
                          <span data-testid={'c9-health-' + i.id} className={'status-badge ' + i.healthStatus}>
                            <span className="pulse-dot" />
                            {msg(statusLabels[i.healthStatus])}
                          </span>
                        </div>
                        <div className={'connector-summary' + (i.healthStatus === 'degraded' ? ' warning-text' : '')}>
                          {i.healthStatus === 'degraded' && <AlertTriangle size={14} />}
                          <span>{i.lastSyncSummary}</span>
                        </div>
                        <div className="connector-meta-row">
                          <span>SHA-256</span>
                          {copy(i.keyFingerprint, true)}
                          <span>
                            {msg('最近轮换')} · {stamp(i.lastRotatedAt ?? null)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="connector-actions">
                      {verify(i)}

                      {i.healthStatus !== 'disabled' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={busy || (!preview && (!props.onRotate || !i.credentials?.length))}
                            onClick={() => open({ rotate: i.id })}
                          >
                            {msg('轮换凭据')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            disabled={busy || (!preview && !props.onDisable)}
                            onClick={() => open({ disable: i.id })}
                          >
                            {msg('停用')}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {expanded === i.id && (
                    <div className="connector-panel">
                      <div className="scope-list">
                        <strong>{msg('授权范围')}</strong>
                        {i.scope.map((key) => (
                          <span key={key} className="scope-chip">
                            {key}
                          </span>
                        ))}
                      </div>
                      <div className="connector-meta-row">
                        {msg('最近事件')} ·{' '}
                        {i.lastEvent
                          ? [stamp(i.lastEvent.receivedAt), i.lastEvent.eventType, i.lastEvent.status].join(' · ')
                          : '—'}{' '}
                        · {msg('最近同步')} · {stamp(i.lastSyncedAt)}
                      </div>
                      {i.credentials?.map((cred) => (
                        <div className="connector-meta-row" key={cred.secretKind}>
                          {msg(secretLabels[cred.secretKind])}
                          {copy(cred.keyFingerprint, true)}
                          {msg('最近轮换')} · {stamp(cred.lastRotatedAt)}
                        </div>
                      ))}
                      {props.actions?.(i)}
                      {i.provider !== 'feishu' && (
                        <MappingEditor
                          item={i}
                          teams={props.teams ?? []}
                          disabled={busy || i.healthStatus === 'disabled' || (!preview && !props.onMappings)}
                          submit={(mapping) =>
                            void save(async () => {
                              if (props.onMappings) await props.onMappings(i.id, mapping);
                              else if (preview) updateLocal(i.id, mapping);
                            }, msg('映射已保存'))
                          }
                        />
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
      {overlay === 'credential' && (
        <SlideOverDrawer
          title={msg('新增连接器')}
          subtitle={msg('凭据由接入网关加密保存，登记后仅显示指纹。')}
          testId="integration-registration"
          onClose={() => open()}
        >
          <CredentialForm
            clearError={() => setError('')}
            preview={preview}
            close={() => open()}
            busy={busy}
            error={error}
            submit={(provider, data) =>
              void save(
                async () => {
                  if (props.onRegisterCredential) return props.onRegisterCredential(provider, data);
                  if (!preview) throw Error(msg('当前不可登记'));
                  if (provider !== 'jira' && provider !== 'feishu' && (!data.repo || !data.repo.includes('/')))
                    throw Error(msg('请检查仓库地址。'));
                  setLocal((prev) => [
                    {
                      id: 'preview-' + Date.now(),
                      orgId: XINGHE_ORG_MAIN_ID,
                      provider,
                      providerLabel: msg(platforms[provider]),
                      name: data.name ?? data.repo ?? '',
                      scope: [data.projectKey ?? data.scope ?? data.repo ?? ''],
                      healthStatus: 'unknown',
                      keyFingerprint: '—',
                      lastSyncedAt: '—',
                      lastSyncSummary: msg('仅本地演示，未发送凭据。'),
                      envelopeMode: '',
                    },
                    ...prev,
                  ]);
                },
                msg(
                  preview
                    ? '仅本地演示，未发送凭据。'
                    : provider === 'jira' || provider === 'feishu'
                      ? '连接器已登记。'
                      : '凭据已登记。请到「仓库」完成接入。',
                ),
              )
            }
          />
        </SlideOverDrawer>
      )}

      {rotating && (
        <SlideOverDrawer title={msg('轮换凭据')} subtitle={rotating.name} onClose={() => open()}>
          <RotationForm
            busy={busy}
            error={error}
            item={rotating}
            preview={preview}
            close={() => open()}
            submit={(input) =>
              void save(
                async () => {
                  if (props.onRotate) await props.onRotate(rotating.id, input);
                },
                msg(preview ? '仅本地演示，未发送凭据。' : '凭据已轮换，请验证连接。'),
              )
            }
          />
        </SlideOverDrawer>
      )}
      {disabling && (
        <ConfirmDialog
          title={msg('停用连接器')}
          confirmLabel={msg('确认停用')}
          onClose={() => open()}
          onConfirm={() =>
            void save(async () => {
              if (props.onDisable) await props.onDisable(disabling.id);
              else if (preview) updateLocal(disabling.id, { healthStatus: 'disabled' });
            }, msg('已停用'))
          }
        >
          <strong>{disabling.name}</strong>
          <p>{msg('停用后将停止该连接器的事件接收和仓库同步。')}</p>
          {error && <p role="alert">{error}</p>}
        </ConfirmDialog>
      )}
    </div>
  );
}
