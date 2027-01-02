import connectorsCss from './Connectors.module.css';
import connectorWorkspaceCss from './ConnectorWorkspace.module.css';
import {
  PageHeader,
  FormError,
  Alert,
  Checkbox,
  TabBar,
  Input,
  Select,
  Activity,
  ArrowLeft,
  Button,
  List,
  LayoutDashboard,
  ConfirmDialog,
  Dialog,
  Plus,
  Plug,
  RefreshCw,
  Shield,
  Drawer,
} from '@fasrun/ui';
import type { DiscoverSchema } from './connector-settings.js';
import { WebhookPanels, type WebhookRequest } from './WebhookPanels.js';
import {
  ConnectorHeading,
  connectorName,
  platforms,
  isToolConnector,
  isAlertWebhook,
  hasSignedEvents,
} from './connector-display.js';
import { ConnectorRow } from './ConnectorRow.js';
import { ConnectorDetail } from './ConnectorDetail.js';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  type ConnectorPolicies,
  type ConnectorSettings,
  type ConnectorMetrics,
  type ExternalSourceTeamBinding,
  type MappingPreviewInput,
  type MappingPreviewResult,
  type ConnectorMappings,
  type RotationInput,
} from '@fasrun/plugin-connect-common';
import { connectorError, useManagementPage, type PageProps } from './management-page.js';
import type { ExternalIntegrationView as Integration } from './types.js';
import { XINGHE_EXTERNAL_INTEGRATIONS, XINGHE_ORG_MAIN_ID } from './xinghe-connect-data.js';

import { CredentialDrawer, type AlertRepo, type AlertRegistration } from './ConnectorForms.js';
import { RotationForm, MappingEditor } from './connector-settings.js';
// /sync-sources only returns enabled Linear and Bitable plugin bindings, including custom credential providers.
type SyncSource = ConnectorMappings & {
  id: string;
  name: string;
  provider: Integration['provider'];
  scope: string[];
  healthStatus?: Integration['healthStatus'];
  disabledAt?: string | null;
};
export interface AdminIntegrationsPageProps extends PageProps {
  webhookRequest?: WebhookRequest;
  webhookScope?: string;
  canViewPlugins?: boolean;
  onNavigate?: (path: string) => void;
  readonly integrations?: readonly Integration[];
  readonly actions?: (item: Integration) => ReactNode;
  readonly onTriggerReconcile?: (id: string) => void;
  readonly onVerify?: (id: string) => Promise<unknown>;
  readonly onRegisterCredential?: (
    provider: Integration['provider'],
    fields: Record<string, string>,
    options?: { testOnly?: boolean; policies: ConnectorPolicies; mappings?: ConnectorMappings },
  ) => Promise<void>;

  repos?: readonly AlertRepo[];
  onRegisterAlertWebhook?: (payload: AlertRegistration) => Promise<{ id: string; healthStatus: string }>;
  metrics?: ConnectorMetrics;
  teams?: readonly { teamId: string; name: string }[];
  canTestRegistration?: boolean;
  syncSources?: () => Promise<{ items: SyncSource[] }>;
  onTeamBinding?: (
    id: string,
    teamId: string,
    value?: ExternalSourceTeamBinding,
  ) => Promise<{ binding: ExternalSourceTeamBinding | null }>;
  onDiscoverSchema?: (id: string) => ReturnType<DiscoverSchema>;
  onPreviewMapping?: (id: string, input: MappingPreviewInput) => Promise<MappingPreviewResult>;
  onTestSettings?: (id: string, settings: ConnectorSettings) => Promise<unknown>;
  onSettings?: (id: string, settings: ConnectorSettings) => Promise<unknown>;
  onEnable?: (id: string) => Promise<unknown>;
  onDisable?: (id: string) => Promise<unknown>;
  onRotate?: (id: string, input: RotationInput) => Promise<unknown>;
  onMappings?: (id: string, mappings: ConnectorMappings) => Promise<unknown>;
}
type Inspection = { inspect: string; editing: boolean; tab?: string | undefined };
type Overlay =
  'credential' | { rotate: string; returnTo?: Inspection } | { change: Integration[]; enable: boolean } | Inspection;
function canVerify(item: Integration) {
  return item.healthStatus !== 'disabled' && Object.hasOwn(platforms, item.provider);
}
export function AdminIntegrationsPage(props: AdminIntegrationsPageProps) {
  const [tab, choose] = useState('integrations');
  if (!props.webhookRequest) return <ConnectorPage {...props} />;
  return (
    <>
      <TabBar
        label="集成管理"
        activeKey={tab}
        onSelect={choose}
        tabs={[
          { key: 'integrations', label: '连接器' },
          ...(props.syncSources ? [{ key: 'sources', label: '插件工单映射' }] : []),
          { key: 'outbound', label: '外发 Webhook 订阅' },
          { key: 'inbound', label: '入站死信重放（DLQ）' },
        ]}
      />
      {tab === 'sources' ? (
        <SyncMappings key={props.orgId} {...props} />
      ) : tab === 'integrations' ? (
        <ConnectorPage {...props} />
      ) : (
        <WebhookPanels
          key={(props.webhookScope ?? '') + '/' + tab}
          request={props.webhookRequest}
          inbound={tab === 'inbound'}
        />
      )}
    </>
  );
}
function SyncMappings(api: AdminIntegrationsPageProps) {
  const { syncSources } = api;
  const [items, set] = useState<SyncSource[]>(),
    [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    void syncSources?.()
      .then((r) => {
        if (active) set(r.items);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [syncSources]);
  if (error) return <FormError as="p">无法读取插件映射，请检查集成权限。</FormError>;
  if (!items?.length) return <p>{items ? '请先启用并配置组织级 Linear 或飞书多维表格插件。' : '正在读取插件映射…'}</p>;
  return (
    <section>
      {items.map((item) => (
        <SyncMapping key={item.id} item={item} api={api} />
      ))}
    </section>
  );
}
function SyncMapping({ item, api }: { item: SyncSource; api: AdminIntegrationsPageProps }) {
  const [draft, set] = useState<ConnectorMappings>(),
    [busy, mark] = useState(false),
    [note, notify] = useState('');
  async function save() {
    if (!draft || !api.onMappings) return;
    mark(true);
    try {
      await api.onMappings(item.id, draft);
      notify('映射已保存');
      set(undefined);
    } catch {
      notify('保存失败，请检查映射与权限。');
    } finally {
      mark(false);
    }
  }
  return (
    <details className="cx-section">
      <summary>
        {item.name} · {item.scope.join('、')}
      </summary>
      <MappingEditor
        item={item}
        disabled={busy}
        teams={api.teams ?? []}
        change={(value) => {
          set(value);
          notify('');
        }}
        connectorId={item.id}
        scope={item.scope}
        binding={api.onTeamBinding}
        discover={
          api.onDiscoverSchema && !item.disabledAt && item.healthStatus !== 'disabled'
            ? () => api.onDiscoverSchema!(item.id)
            : undefined
        }
        preview={api.onPreviewMapping ? (input) => api.onPreviewMapping!(item.id, input) : undefined}
      />
      <Button disabled={!draft || busy || !api.onMappings} onClick={() => void save()}>
        保存映射
      </Button>
      <span role="status">{note}</span>
    </details>
  );
}
function ConnectorPage(props: AdminIntegrationsPageProps) {
  return <ConnectorWorkspace key={props.orgId ?? 'preview'} {...props} />;
}
function ConnectorWorkspace(props: AdminIntegrationsPageProps) {
  const [local, setLocal] = useState<readonly Integration[]>(XINGHE_EXTERNAL_INTEGRATIONS);

  const preview = props.integrations === undefined && !props.orgId;
  const all = props.integrations ?? (preview ? local : []);
  const integrations = all.filter(isToolConnector);

  const [platform, setPlatform] = useState('');
  const [batch, setBatch] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [view, setView] = useState('表格');
  const [page, setPage] = useState(1),
    [limit, setLimit] = useState(10);
  const [dirty, setDirty] = useState(false),
    [discard, setDiscard] = useState<false | 'close' | 'detail'>(false);
  const counts = { all: integrations.length, healthy: 0, degraded: 0, unknown: 0, disabled: 0 };
  for (const i of integrations) counts[i.healthStatus]++;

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
    copyText,
    save,
    operation,
    setOperation,
    busy,
    status,
    query,
    setStatus,
    notify,
    matches,
    reset,
  } = useManagementPage<Overlay>(
    props,
    '搜索连接器',
    [
      'all',
      'healthy',
      'degraded',
      ...(integrations.some((i) => i.healthStatus === 'disabled') ? ['disabled' as const] : []),
      ...(integrations.some((i) => i.healthStatus === 'unknown') ? ['unknown' as const] : []),
    ],
    '操作失败，请检查平台配置、权限和凭据后重试。',
    counts,
    true,
  );
  const registerAlert = props.onRegisterAlertWebhook;
  const [alertTeam, setAlertTeam] = useState<string>();
  function newCredential() {
    setAlertTeam(undefined);
    open('credential');
  }
  useEffect(() => {
    const url = new URL(window.location.href);
    if (busy || !registerAlert || url.searchParams.get('open') !== 'alert') return;
    setAlertTeam(url.searchParams.get('team') ?? '');
    url.searchParams.delete('open');
    url.searchParams.delete('team');
    window.history.replaceState(window.history.state, '', url.toString());
    open('credential');
  }, [busy, open, registerAlert]);
  const initialConnector = useRef(new URLSearchParams(window.location.search).get('connector'));
  useEffect(() => {
    const id = initialConnector.current;
    if (id && integrations.some((i) => i.id === id)) {
      initialConnector.current = null;
      open({ inspect: id, editing: false });
    }
  }, [integrations, open]);
  const rotation = typeof overlay === 'object' && 'rotate' in overlay ? overlay : undefined;
  const rotating = rotation && integrations.find((i) => i.id === rotation.rotate);
  const detail = typeof overlay === 'object' && 'inspect' in overlay ? overlay : rotation?.returnTo;
  const closeRotation = () => open(rotation?.returnTo);
  const item = integrations.find((i) => i.id === detail?.inspect);
  const change = typeof overlay === 'object' && 'change' in overlay ? overlay : undefined;
  useEffect(() => {
    setSelected([]);
    setPage(1);
  }, [platform, status, query]);
  useEffect(() => {
    setDirty(false);
    setDiscard(false);
  }, [overlay]);
  async function probe(task: () => Promise<unknown> | undefined) {
    if (busy) return;
    setOperation('probe');
    setError('');
    try {
      if (preview) notify(msg('仅本地演示，未发送凭据。'));
      else {
        await task();
        notify(msg('验证通过'));
      }
    } catch (error) {
      setError(msg(connectorError(error, '操作失败，请检查平台配置、权限和凭据后重试。')));
    } finally {
      setOperation('');
    }
  }
  function close() {
    if (!busy) {
      if (dirty) setDiscard('close');
      else open();
    }
  }
  function returnToDetail() {
    if (detail)
      open({ inspect: detail.inspect, editing: false, tab: detail.tab === '工单映射' ? detail.tab : undefined });
  }
  function backToDetail() {
    if (dirty) setDiscard('detail');
    else returnToDetail();
  }
  function clear() {
    reset();
    setPlatform('');
    setPage(1);
    setBatch(false);
    setSelected([]);
  }
  async function toggle(items: Integration[], enable: boolean) {
    if (busy) return;
    const perform = enable ? props.onEnable : props.onDisable;
    if (!preview && !perform) return;
    setOperation('toggle');
    const failed: Integration[] = [];
    try {
      for (const i of items) {
        try {
          if (perform) await perform(i.id);
          else if (preview) updateLocal(i.id, { healthStatus: enable ? 'healthy' : 'disabled' });
        } catch {
          failed.push(i);
        }
      }
      setSelected(failed.map((i) => i.id));
      open();
      notify(
        msg(enable ? '已启用' : '已停用') +
          ' ' +
          (items.length - failed.length) +
          (failed.length ? ' · ' + msg('操作失败') + ' ' + failed.map((i) => i.name).join('、') : ''),
        failed.length ? 'error' : 'success',
      );
      props.refresh?.();
    } finally {
      setOperation('');
    }
  }
  const metrics = props.metrics;
  const filtered = all.length !== integrations.length;
  const allHealthy = counts.all > 0 && counts.all === counts.healthy;
  const cards = [
    ['已接入', filtered ? counts.all : (metrics?.totalCount ?? integrations.length), msg('连接器')],
    [
      '连接正常',
      filtered ? counts.healthy : (metrics?.healthyCount ?? counts.healthy),
      msg(allHealthy ? '全部运行健康' : '健康'),
    ],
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
                checks: [{ at: new Date().toISOString(), status: 'healthy' as const }, ...(i.checks ?? [])].slice(
                  0,
                  10,
                ),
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
  function verify(item: Integration, compact = true) {
    if (!canVerify(item) || (!preview && !props.onVerify)) return null;
    return (
      <Button
        variant="rimless"
        embedded
        type="button"
        className="btn btn-secondary btn-sm"
        title={msg('验证连接')}
        aria-label={msg('验证连接')}
        data-testid={'c9-reconcile-btn-' + item.id}
        disabled={busy}
        onClick={() => void check([item], item.id)}
      >
        {compact && operation !== item.id ? (
          <Shield size={15} />
        ) : (
          <RefreshCw className={operation === item.id ? 'c9-busy' : ''} size={14} />
        )}
        <span className={compact ? 'cx-sr' : ''}>{msg(operation === item.id ? '处理中…' : '验证连接')}</span>
      </Button>
    );
  }

  const rows = integrations.filter(
    (i) =>
      (!platform || (isAlertWebhook(i) ? 'alert' : i.provider) === platform) &&
      (status === 'all' || i.healthStatus === status) &&
      matches(
        [
          i.name,
          i.connectorCode ?? '',
          connectorName(i, msg(platforms[i.provider])),
          i.providerLabel,
          i.keyFingerprint,
          i.lastSyncSummary,
          ...(i.credentials ?? []).map((c) => c.keyFingerprint),
          ...i.scope,
        ].join(' '),
      ),
  );

  const first = !integrations.length,
    count = rows.length;
  const pages = Math.max(1, Math.ceil(count / limit)),
    current = Math.min(page, pages),
    start = (current - 1) * limit;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [current, limit, view, platform, status, query]);
  const visible = rows.slice(start, start + limit);
  const picked = rows.filter((i) => selected.includes(i.id));
  const enabled = picked.filter(canVerify),
    disabled = picked.filter((i) => i.healthStatus === 'disabled');
  const pageSelected = visible.length > 0 && visible.every((i) => selected.includes(i.id));
  function selectPage() {
    const other = selected.filter((id) => !visible.some((i) => i.id === id));
    setSelected(pageSelected ? other : [...other, ...visible.map((i) => i.id)]);
  }
  const canAdd = preview || !!props.onRegisterCredential || !!props.onRegisterAlertWebhook;
  useEffect(() => {
    if (overlay || busy || !count) return;
    const navigate = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey
      )
        return;
      const active = document.activeElement;
      if (
        !list.current ||
        document.querySelector('[role=dialog]') ||
        (active && active !== document.body && !(active.matches('.connector-name') && list.current.contains(active)))
      )
        return;
      const buttons = Array.from(list.current.querySelectorAll<HTMLButtonElement>('.connector-name'));
      const index = buttons.findIndex((b) => b === active);
      const key = event.key.toLowerCase();
      if (key === 'j' || key === 'k') {
        buttons[
          index < 0
            ? key === 'j'
              ? 0
              : buttons.length - 1
            : (index + (key === 'j' ? 1 : -1) + buttons.length) % buttons.length
        ]?.focus();
      } else if (key === 'x' && buttons.length) {
        const row = buttons[Math.max(0, index)]!;
        setBatch(true);
        const id = visible[Math.max(0, index)]!.id;
        setSelected((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
        row.focus();
      } else if (key === 'c' && canAdd) newCredential();
      else if (key === 'enter' && index < 0) buttons[0]?.click();
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', navigate);
    return () => document.removeEventListener('keydown', navigate);
  }, [busy, canAdd, count, open, overlay, visible]);
  const credentialButton = (
    <Button size="sm" variant="primary" data-testid="cx-add" disabled={busy || !canAdd} onClick={newCredential}>
      <Plus size={15} />
      {msg('新增连接器')}
    </Button>
  );
  return (
    <div
      data-testid="page-admin-integrations"
      className={['c9 c9-connectors', connectorsCss['page'], connectorWorkspaceCss['workspace']].join(' ')}
      onClickCapture={(e) => {
        if (detail?.editing && (e.target as HTMLElement).closest('.map-line [role=option]')) setDirty(true);
      }}
      onInputCapture={(e) => {
        if ((!detail || detail.editing) && (e.target as HTMLElement).closest('.fr-drawer form')) setDirty(true);
      }}
    >
      {chrome}
      <PageHeader
        className="cx-heading"
        level={1}
        title={msg('系统集成')}
        actions={
          <>
            <div className="page-actions" data-fasrun-page-actions="">
              <Button
                size="sm"
                data-testid="cx-verify-all"
                disabled={busy || !available.length || (!preview && !props.onVerify)}
                onClick={() => void check(available, 'all')}
              >
                <RefreshCw size={14} className={operation === 'all' ? 'c9-busy' : ''} />
                {msg(operation === 'all' ? '处理中…' : '全部验证')}
              </Button>
              {credentialButton}
            </div>
          </>
        }
      />

      <Alert className="org-hint" density="compact" tone="info">
        <span>
          {msg('管理代码托管与协作系统的授权范围、凭据和工单映射。')} {msg('飞书、Slack 等企业账号与消息通知请前往')}{' '}
          <a href="/admin/accounts">{msg('账号集成')}</a>
          {msg('。')}需要接入 Linear、飞书多维表格、外部质量门禁或企业自研能力？请前往{' '}
          {props.canViewPlugins ? (
            <a
              href="/admin/plugins"
              onClick={(e) => {
                if (props.onNavigate && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  props.onNavigate('/admin/plugins');
                }
              }}
            >
              扩展插件
            </a>
          ) : (
            '扩展插件'
          )}{' '}
          管理。
        </span>
      </Alert>
      <section className="kpi-grid">
        {cards.map(([name, value, description], idx) => {
          const content = (
            <>
              <span className="kpi-top">
                <span className="kpi-label">{msg(name)}</span>
              </span>
              <span className="kpi-value-row">
                {idx >= 2 && value === 0 ? (
                  <strong className="kpi-number cx-zero" title="0">
                    <span aria-hidden="true">—</span>
                    <span className="cx-sr">0</span>
                  </strong>
                ) : (
                  <strong className="kpi-number">{value}</strong>
                )}
                {idx === 1 && <span className="cx-denominator">/ {counts.all}</span>}
              </span>
              <span
                className="cx-metric-note"
                title={idx === 4 ? msg('网关持有 · 执行器不持有') + ' · ' + msg('AES-256-GCM 信封加密') : undefined}
              >
                {idx === 1 && counts.degraded ? counts.degraded + ' ' + msg('项降级待处理') : description}
                {idx === 0 && counts.disabled > 0 && (
                  <span>
                    {' · '}
                    {counts.disabled} {msg('项已停用')}
                  </span>
                )}
              </span>
            </>
          );
          return idx < 2 ? (
            <Button
              variant="rimless"
              embedded
              key={name}
              className={'kpi-card' + (idx === 1 ? (counts.degraded ? ' cx-alert' : allHealthy ? ' cx-good' : '') : '')}
              onClick={() => {
                clear();
                if (idx) setStatus(counts.degraded ? 'degraded' : 'healthy');
              }}
            >
              {content}
            </Button>
          ) : (
            <div key={name} className={'kpi-card' + (idx === 3 && Number(value) > 0 ? ' cx-alert' : '')}>
              {content}
            </div>
          );
        })}
      </section>
      <div className="c9-workspace" data-testid="c9-tab-integrations" aria-busy={busy}>
        <div className="cx-between cx-toolbar" data-fasrun-form="">
          {toolbar}
          <Select className="field-select" aria-label={msg('全部平台')} value={platform} onValueChange={setPlatform}>
            <option value="">{msg('全部平台')}</option>
            {Object.entries({ ...platforms, alert: '告警 Webhook' })
              .filter(([provider]) => provider !== 'feishu')
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {msg(label)}
                </option>
              ))}
          </Select>
          <div className="cx-head">
            <Button
              variant="rimless"
              embedded
              title={msg('选择连接器后可批量验证、启用或停用。')}
              className="btn btn-sm btn-secondary"
              disabled={busy || first}
              aria-pressed={batch}
              onClick={() => {
                setBatch(!batch);
                setSelected([]);
              }}
            >
              {msg(batch ? '退出批量' : '批量选择')}
            </Button>
            <TabBar label="集成视图" className="segmented-tabs" variant="pill" selectionMode="toggle">
              {['表格', '卡片'].map((v) => (
                <TabBar.Item
                  key={v}
                  selected={view === v}
                  className={'tab-btn' + (view === v ? ' active' : '')}
                  onClick={() => setView(v)}
                >
                  {v === '表格' ? <List size={14} /> : <LayoutDashboard size={14} />}
                  {msg(v)}
                </TabBar.Item>
              ))}
            </TabBar>
          </div>
        </div>
        {batch && (
          <div className="cx-between cx-batch">
            <div className="cx-flex">
              {msg('已选择')} {picked.length} {msg('个连接器')}
              <Button
                variant="rimless"
                embedded
                className="btn btn-secondary btn-sm"
                disabled={busy || !count}
                onClick={selectPage}
              >
                {msg('全选 / 反选本页')}
              </Button>
            </div>
            <div className="cx-flex">
              <Button
                variant="rimless"
                embedded
                className="btn btn-secondary btn-sm"
                disabled={busy || !enabled.length || (!preview && !props.onVerify)}
                onClick={() => void check(enabled, 'batch')}
              >
                {msg('批量验证')}
              </Button>
              <Button
                variant="rimless"
                embedded
                className="btn btn-secondary btn-sm"
                disabled={busy || !disabled.length || (!preview && !props.onEnable)}
                onClick={() => open({ change: disabled, enable: true })}
              >
                {msg('批量启用')}
              </Button>
              <Button
                variant="rimless"
                embedded
                className="btn btn-danger-outline btn-sm"
                disabled={busy || !enabled.length || (!preview && !props.onDisable)}
                onClick={() => open({ change: enabled, enable: false })}
              >
                {msg('批量停用')}
              </Button>
            </div>
          </div>
        )}
        {!count ? (
          <div className={first ? 'empty-state first-connector' : 'empty-state'}>
            <span className="empty-icon">{first ? <Activity size={20} aria-hidden="true" /> : <Plug size={24} />}</span>
            <strong className="empty-title">{msg(first ? '暂无连接器' : '未找到匹配的连接器')}</strong>
            <p className="empty-desc">
              {msg(
                first
                  ? '接入代码仓库或 Jira Cloud 后，即可管理授权范围与工单同步。所有凭据均以密文信封隔离存储。'
                  : '请调整搜索关键词或筛选条件。',
              )}
            </p>
            <Button
              variant="rimless"
              embedded
              className={first ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
              type="button"
              disabled={first && (busy || !canAdd)}
              onClick={() => (first ? newCredential() : clear())}
            >
              {first && <Plus size={15} strokeWidth={2.2} aria-hidden="true" />}
              {msg(first ? '新增第一个连接器' : '重置筛选条件')}
            </Button>
          </div>
        ) : (
          <>
            <div
              ref={list}
              className={'cx-list ' + (view === '表格' ? 'cx-table' : 'cx-cards') + (batch ? ' batch' : '')}
            >
              {view === '表格' && (
                <div className="cx-columns">
                  {batch && (
                    <label className="cx-select-page">
                      <Checkbox
                        labelled

                        checked={pageSelected}
                        disabled={busy}
                        aria-label={msg('全选本页')}
                        onChange={selectPage}
                      />
                      <span>{msg('全选本页')}</span>
                    </label>
                  )}
                  {['连接器名称', '授权范围与同步', '服务能力与映射', '状态', '事件与健康', '操作'].map((label) => (
                    <span key={label}>{msg(label)}</span>
                  ))}
                </div>
              )}
              {visible.map((i) => (
                <ConnectorRow
                  key={i.id}
                  item={i}
                  selected={picked.includes(i)}
                  select={
                    batch
                      ? () =>
                          setSelected((prev) =>
                            prev.includes(i.id) ? prev.filter((id) => id !== i.id) : [...prev, i.id],
                          )
                      : undefined
                  }
                  stamp={stamp}
                  busy={busy}
                  verify={verify(i)}
                  inspect={(tab) => open({ inspect: i.id, editing: false, tab })}
                  edit={
                    canVerify(i) && (preview || props.onSettings)
                      ? () => open({ inspect: i.id, editing: true })
                      : undefined
                  }
                  rotate={
                    canVerify(i) && (preview || (props.onRotate && i.credentials?.length))
                      ? () => open({ rotate: i.id })
                      : undefined
                  }
                  toggle={
                    preview || (canVerify(i) ? props.onDisable : props.onEnable)
                      ? () => open({ change: [i], enable: !canVerify(i) })
                      : undefined
                  }
                  copy={(value) => void copyText(value)}
                />
              ))}
            </div>
            <div className="cx-between cx-pages" data-fasrun-form="">
              <span>
                {msg('显示')} {count} {msg('项')} · {msg(batch ? '点击行选择连接器' : '点击任意行打开详情抽屉')}
              </span>
              <span className="cx-shortcuts">
                <kbd>J</kbd>
                <kbd>K</kbd>
                {msg('切换')}
                <kbd>X</kbd>
                {msg('选中')}
                <kbd>Enter</kbd>
                {msg('快览')}
                {canAdd && (
                  <>
                    <kbd>C</kbd>
                    {msg('新建')}
                  </>
                )}
              </span>
              {(count > 4 || limit !== 10) && (
                <div className="cx-flex">
                  <span>
                    {current} / {pages} {msg('页')} · {start + 1}–{Math.min(count, start + limit)} / {count}
                  </span>
                  <Select
                    className="field-select"
                    aria-label={msg('每页条数')}
                    value={String(limit)}
                    onValueChange={(next) => {
                      setLimit(Number(next));
                      setPage(1);
                    }}
                  >
                    {[4, 10, 20].map((n) => (
                      <option key={n} value={String(n)}>
                        {n} {msg('条/页')}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="rimless"
                    embedded
                    className="btn btn-sm btn-secondary"
                    disabled={current === 1}
                    onClick={() => setPage(current - 1)}
                  >
                    {msg('上一页')}
                  </Button>
                  <Button
                    variant="rimless"
                    embedded
                    className="btn btn-sm btn-secondary"
                    disabled={current === pages}
                    onClick={() => setPage(current + 1)}
                  >
                    {msg('下一页')}
                  </Button>
                  <span className="cx-jump">
                    {msg('前往')}
                    <Input
                      className="field-input"
                      key={current}
                      type="number"
                      min={1}
                      max={pages}
                      defaultValue={current}
                      aria-label={msg('跳至页码')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && e.currentTarget.value && e.currentTarget.checkValidity())
                          setPage(Number(e.currentTarget.value));
                      }}
                    />
                    {msg('页')}
                  </span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {item && detail && (
        <Drawer
          mask
          footer={null}
          key={String(detail.editing)}
          layout="panel"
          size="lg"
          className="cx-drawer"
          closeDisabled={busy}
          title={msg(detail.editing ? '编辑配置' : '连接器详情')}
          actions={
            detail.editing && (
              <Button
                variant="rimless"
                embedded
                type="button"
                className="btn cx-back"
                disabled={busy}
                onClick={backToDetail}
              >
                <ArrowLeft size={14} />
                {msg('返回详情')}
              </Button>
            )
          }
          heading={<ConnectorHeading item={item} editing={detail.editing} />}
          onClose={close}
        >
          <ConnectorDetail
            binding={props.onTeamBinding}
            discover={props.onDiscoverSchema ? () => props.onDiscoverSchema!(item.id) : undefined}
            previewMapping={props.onPreviewMapping ? (input) => props.onPreviewMapping!(item.id, input) : undefined}
            item={item}
            editing={detail.editing}
            initialTab={detail.tab}
            teams={props.teams ?? []}
            busy={busy}
            error={rotating ? '' : error}
            stamp={stamp}
            copy={copy}
            close={detail.tab ? backToDetail : close}
            probe={
              preview || props.onTestSettings
                ? (settings) => void probe(() => props.onTestSettings?.(item.id, settings))
                : undefined
            }
            verify={verify(item, false)}
            checkNow={canVerify(item) && (preview || props.onVerify) ? () => void check([item], item.id) : undefined}
            footer={
              <Button
                variant="rimless"
                embedded
                type="button"
                className={canVerify(item) ? 'btn btn-danger-outline btn-sm' : 'btn btn-secondary btn-sm'}
                disabled={busy || (!preview && !(canVerify(item) ? props.onDisable : props.onEnable))}
                onClick={() => open({ change: [item], enable: !canVerify(item) })}
              >
                {msg(canVerify(item) ? '停用连接器' : '启用连接器')}
              </Button>
            }
            actions={props.actions?.(item)}
            rotate={
              canVerify(item) && (preview || (props.onRotate && item.credentials?.length))
                ? () => open({ rotate: item.id, returnTo: detail })
                : undefined
            }
            edit={
              canVerify(item) && (preview || props.onSettings)
                ? (tab) => open({ inspect: item.id, editing: true, tab })
                : undefined
            }
            save={(settings) =>
              void save(async () => {
                if (props.onSettings) await props.onSettings(item.id, settings);
                else if (preview)
                  updateLocal(item.id, {
                    name: settings.name,
                    scope: settings.scope,
                    policies: settings.policies,
                    ...settings.mappings,
                  });
                else throw Error();
              }, msg('配置已保存'))
            }
          />
        </Drawer>
      )}
      {overlay === 'credential' && (
        <CredentialDrawer
          alertTeam={alertTeam}
          copyText={copyText}
          repos={props.repos ?? []}
          submitAlert={
            registerAlert
              ? (payload) =>
                  void save(async () => {
                    await registerAlert(payload);
                    clear();
                  }, msg('告警 Webhook 已注册'))
              : undefined
          }
          probe={preview || !!props.canTestRegistration}
          teams={props.teams ?? []}
          clearError={() => setError('')}
          preview={preview}
          close={close}
          busy={busy}
          error={error}
          submit={(provider, data, options) =>
            options?.testOnly
              ? void probe(() => props.onRegisterCredential?.(provider, data, options))
              : void save(
                  async () => {
                    if (props.onRegisterCredential) {
                      if (options) await props.onRegisterCredential(provider, data, options);
                      else await props.onRegisterCredential(provider, data);
                      clear();
                      return;
                    }
                    if (!preview) throw Error(msg('当前不可登记'));
                    if (provider !== 'jira' && provider !== 'feishu' && (!data.repo || !data.repo.includes('/')))
                      throw Error(msg('请检查仓库地址。'));
                    clear();
                    setLocal((prev) => [
                      {
                        id: 'preview-' + Date.now(),
                        orgId: XINGHE_ORG_MAIN_ID,
                        provider,
                        providerLabel: msg(platforms[provider]),
                        name: data.name ?? data.repo ?? '',
                        scope: (data.projectKey ?? data.scope ?? data.repo ?? '').split(/[,\n]+/).map((s) => s.trim()),
                        ...options?.mappings,
                        ...(options ? { policies: options.policies } : {}),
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
      )}

      {rotating && (
        <Dialog title={msg('轮换凭据')} subtitle={rotating.name} onClose={closeRotation}>
          <RotationForm
            busy={busy}
            error={error}
            item={rotating}
            preview={preview}
            close={closeRotation}
            submit={(input) =>
              void save(
                async () => {
                  if (props.onRotate) await props.onRotate(rotating.id, input);
                },
                msg(preview ? '仅本地演示，未发送凭据。' : '凭据已轮换，请验证连接。'),
                rotation?.returnTo,
              )
            }
          />
        </Dialog>
      )}

      {change && (
        <ConfirmDialog
          danger={!change.enable}
          title={msg(change.enable ? '启用连接器' : '停用连接器')}
          confirmLabel={msg(busy ? '处理中…' : change.enable ? '确认启用' : '确认停用')}
          onClose={() => open()}
          onConfirm={() => void toggle(change.change, change.enable)}
        >
          <strong>{change.change.map((i) => i.name).join('、')}</strong>
          {!change.enable && change.change.some(isAlertWebhook) && (
            <p>停用后，该告警 Webhook 将立即停止接收监控告警，团队主动工作将不再收到对应线索。</p>
          )}
          {!change.enable && change.change.some(hasSignedEvents) && (
            <p>停用后除代码/工单同步外，依赖此连接器的主动工作事件推送也将一并暂停。</p>
          )}
          {(change.enable || change.change.some((i) => !isAlertWebhook(i) && !hasSignedEvents(i))) && (
            <p>
              {msg(
                change.enable
                  ? '将使用已保存的凭据验证连接，通过后重新启用。'
                  : '停用后将停止该连接器的事件接收和仓库同步。',
              )}
            </p>
          )}
        </ConfirmDialog>
      )}
      {discard && (
        <ConfirmDialog
          title={msg('放弃未保存的更改？')}
          confirmLabel={msg('放弃更改')}
          onClose={() => setDiscard(false)}
          onConfirm={() => (discard === 'detail' ? returnToDetail() : open())}
        >
          {msg('关闭后将丢失本次编辑。')}
        </ConfirmDialog>
      )}
    </div>
  );
}
