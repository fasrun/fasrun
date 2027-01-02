import { PluginSync } from './PluginSync.js';
import { useEffect, useState } from 'react';
import {
  FormError,
  AlertTriangle,
  Bell,
  ListChecks,
  Button,
  Input,
  Select,
  GitBranch,
  List,
  Package,
  Search,
  ShieldCheck,
} from '@fasrun/ui';
import type { PluginInstallationRecord as Installation } from '@fasrun/plugin-governance-common';
import type { AdminPluginsPageProps } from './AdminPluginsPage.js';
import { XINGHE_INSTALLED_PLUGINS } from './xinghe-governance-data.js';

export const modes: Record<string, string> = {
  in_process: '进程内受信任',
  wasm_sandbox: 'WASM 沙箱',
  container: '独立容器 gRPC',
};
const states = { running: '运行中', stopped: '已停止', needs_config: '待配置', uninstalled: '已卸载' };
const requirements = new Map([
  [
    'fasrun.builtin.external-quality-gate',
    { keys: ['endpointUrl', 'apiTokenRef'], message: '请先配置门禁服务地址和凭据引用名' },
  ],
  [
    'fasrun.builtin.linear-ticket',
    { keys: ['workspaceKey', 'apiKeyRef'], message: '请先配置 Linear 工作区和凭据引用名' },
  ],
  [
    'fasrun.builtin.feishu-bitable',
    { keys: ['appToken', 'tableId', 'credentialRef'], message: '请先配置多维表格、数据表 ID 和凭据引用名' },
  ],
]);
const active = (item: Installation) => ['running', 'enabled'].includes(item.status);

// Keep only readiness flags here. The server checks effective organization settings again at startup.
function useReadiness(items: readonly Installation[], api: AdminPluginsPageProps['api'], revision: number) {
  const [checks, setChecks] = useState<Record<string, 'ready' | 'missing' | 'error'>>({});
  useEffect(() => {
    let current = true;
    setChecks({});
    if (!api) return;
    for (const item of items) {
      const required = requirements.get(item.pluginName);
      if (!required || active(item) || item.status === 'uninstalled') continue;
      void api
        .config(item.id, new URLSearchParams())
        .then(({ effectiveValues }) =>
          required.keys.every((k) => effectiveValues[k]) ? ('ready' as const) : ('missing' as const),
        )
        .catch(() => 'error' as const)
        .then((flag) => {
          if (current) setChecks((old) => ({ ...old, [item.id]: flag }));
        });
    }
    return () => {
      current = false;
    };
  }, [api, items, revision]);
  return checks;
}

function GridIcon() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />
    </svg>
  );
}
const icons = new Map([
  ['pagerduty-oncall', <Bell size={20} />],
  ['enterprise-approval', <ListChecks size={20} />],
  ['sentry-context', <AlertTriangle size={20} />],
  ['fasrun.builtin.external-quality-gate', <ShieldCheck size={20} />],
  ['fasrun.builtin.service-catalog', <GitBranch size={20} />],
  ['fasrun.builtin.custom-workbench-card', <GridIcon />],
  [
    'fasrun.builtin.release-readiness',
    <svg viewBox="0 0 24 24">
      <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2a2.12 2.12 0 0 0-3-3ZM12 15l-3-3C11 6 15 2 22 2c0 6-4 11-10 13ZM9 12H4q1-6 7-4M12 15v5q6-1 4-7" />
    </svg>,
  ],
  [
    'fasrun.builtin.linear-ticket',
    <svg viewBox="0 0 24 24">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M8 7v7M12 7v4M16 7v9" />
    </svg>,
  ],
  [
    'fasrun.builtin.feishu-bitable',
    <svg viewBox="0 0 24 24">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M12 3v18M3 9h18M3 15h18" />
    </svg>,
  ],
]);

export function PluginIcon({ name }: { name: string }) {
  return (
    <span className="ext-icon" aria-hidden="true">
      {icons.get(name) ?? <Package size={20} />}
    </span>
  );
}
export function PluginMeta({
  runtime,
  caps,
  domains,
}: {
  runtime: string;
  caps: readonly string[];
  domains: readonly string[];
}) {
  return (
    <div className="ext-meta">
      <span className="ext-runtime" data-mode={runtime}>
        {modes[runtime] ?? runtime}
      </span>
      <i aria-hidden="true">·</i>
      {caps.length ? caps.map((c, i) => <code key={c + i}>{c}</code>) : '未声明能力'}
      <i aria-hidden="true">·</i>
      {domains.length ? (
        domains.map((domain) => (
          <code className="ext-domain" key={domain}>
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <ellipse cx="12" cy="12" rx="4" ry="10" />
              <path d="M2 12h20" />
            </svg>
            {domain}
          </code>
        ))
      ) : (
        <span className="ext-local">
          <svg viewBox="0 0 24 24">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          无外连
        </span>
      )}
    </div>
  );
}
export function manifestMeta(m: Installation['manifest'], fallback = '') {
  const capabilities = (m['capabilities'] ?? []) as (string | { extensionPoint: string })[];
  return {
    runtime: typeof m['runtimeMode'] === 'string' ? m['runtimeMode'] : fallback,
    caps: capabilities.map((c) => (typeof c === 'string' ? c : c.extensionPoint)),
    domains: (m['permissions'] as { outboundDomains?: string[] })?.outboundDomains ?? [],
  };
}
function rowData(item: Installation) {
  const m = item.manifest;
  return {
    item,
    id: item.id,
    name: typeof m['displayName'] === 'string' ? m['displayName'] : item.pluginName,
    key: item.pluginName,
    version: item.version,
    publisher: item.publisher,
    trusted: item.trustedPublisher,
    builtIn: m['builtIn'] === true,
    ...manifestMeta(m, item.runtimeMode),
    description: typeof m['description'] === 'string' ? m['description'] : '',
    notice: item.deprecationNotice?.deprecated
      ? '兼容性提醒 · ' + item.deprecationNotice.deprecationEndVersion
      : undefined,
  };
}
const previews = XINGHE_INSTALLED_PLUGINS.map((p) => ({
  item: undefined,
  id: p.id,
  name: p.displayName,
  key: p.pluginId,
  version: p.version,
  publisher: p.publisher,
  trusted: p.trustedPublisher,
  builtIn: false,
  runtime: p.runtimeMode,
  description: '',
  caps: p.capabilities,
  domains: p.outboundDomains,
  notice: p.deprecationNotice?.message,
}));
type Props = {
  live: boolean;
  canApprove: boolean;
  syncTeams: AdminPluginsPageProps['syncTeams'];
  api: AdminPluginsPageProps['api'];
  items: readonly Installation[];
  busy: boolean;
  revision: number;
  open: (item: Installation) => void;
  transition: (item: Installation, action: 'start' | 'stop' | 'rollback') => void;
  confirm: (item: Installation) => void;
};
export function PluginTable({
  live,
  items,
  api,
  canApprove,
  syncTeams,
  revision,
  busy,
  open,
  transition,
  confirm,
}: Props) {
  const [search, query] = useState('');
  const [mode, filterMode] = useState('');
  const [status, filterStatus] = useState('');
  const [grid, setGrid] = useState(false);
  const [retry, reload] = useState(0);
  const checks = useReadiness(items, api, revision + retry);
  const rows = live ? items.map(rowData) : previews;
  const result = rows
    .map((row) => {
      const item = row.item;
      const state =
        !item || active(item)
          ? 'running'
          : item.status === 'uninstalled'
            ? 'uninstalled'
            : checks[item.id] === 'missing'
              ? 'needs_config'
              : 'stopped';
      return { ...row, state } as const;
    })
    .filter(
      (row) =>
        (!mode || row.runtime === mode) &&
        (!status || row.state === status) &&
        [row.name, row.key, row.description, row.publisher, ...row.caps, ...row.domains]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    );
  const failed = Object.values(checks).includes('error');
  const loading =
    api &&
    items.some(
      (item) => requirements.has(item.pluginName) && !active(item) && item.status !== 'uninstalled' && !checks[item.id],
    );
  return (
    <>
      <div className="ext-tools">
        <div className="ext-filters">
          <label>
            <Search size={16} />
            <Input
              variant="decorated"
              type="search"
              aria-label="搜索插件"
              placeholder="搜索插件名、扩展点、出站域名..."
              value={search}
              onChange={(e) => query(e.target.value)}
            />
          </label>
          <Select aria-label="运行环境" value={mode} onValueChange={filterMode}>
            <option value="">运行环境：全部</option>
            {Object.entries(modes).map(([id, text]) => (
              <option key={id} value={id}>
                {text}
              </option>
            ))}
          </Select>
          <Select aria-label="插件状态" value={status} onValueChange={filterStatus}>
            <option value="">状态：全部</option>
            {Object.entries(states).map(([id, text]) =>
              id === 'uninstalled' && !rows.some((r) => r.item?.status === 'uninstalled') ? null : (
                <option key={id} value={id}>
                  {text}
                </option>
              ),
            )}
          </Select>
        </div>
        <div className="ext-views fr-segmented">
          <Button
            variant="rimless"
            embedded
            type="button"
            aria-label="列表视图"
            aria-pressed={!grid}
            onClick={() => setGrid(false)}
          >
            <List size={16} />
          </Button>
          <Button
            variant="rimless"
            embedded
            type="button"
            aria-label="网格视图"
            aria-pressed={grid}
            onClick={() => setGrid(true)}
          >
            <GridIcon />
          </Button>
        </div>
      </div>
      {failed && (
        <FormError as="p">
          部分插件配置读取失败，无法确认启动条件。
          <Button variant="rimless" embedded className="ext-link" onClick={() => reload((n) => n + 1)}>
            重试
          </Button>
        </FormError>
      )}
      <div className={grid ? 'ext-rows ext-grid' : 'ext-rows'}>
        {!result.length && (
          <div className="ext-empty">
            {!rows.length ? (
              '暂无已安装插件'
            ) : loading ? (
              '正在核对配置…'
            ) : (
              <>
                <Search size={20} />
                <strong>未找到匹配的已安装插件</strong>尝试调整筛选条件，或前往插件目录发现更多扩展能力
                <Button
                  variant="rimless"
                  embedded
                  className="ext-link"
                  onClick={() => {
                    query('');
                    filterMode('');
                    filterStatus('');
                  }}
                >
                  重置筛选
                </Button>
              </>
            )}
          </div>
        )}
        {result.map(
          ({
            id,
            item,
            name,
            key,
            builtIn,
            trusted,
            publisher,
            version,
            state,
            description,
            runtime,
            caps,
            domains,
            notice,
          }) => {
            const missing = state === 'needs_config';
            const running = state === 'running';
            const checking = api && requirements.has(key) && state === 'stopped' && !checks[id];
            return (
              <article key={id} data-status={state}>
                <div className="ext-body">
                  <PluginIcon name={key} />
                  <div className="ext-info">
                    <div className="ext-title">
                      <h3>{name}</h3>
                      <span className={'ext-status ext-' + state}>{checking ? '核对配置中' : states[state]}</span>
                      {builtIn && <span className="ext-tag">官方内置</span>}
                      {item?.circuitState && (
                        <span className="ext-tag">{item.circuitState === 'closed' ? '正常' : '熔断降级中'}</span>
                      )}
                      <span className="ext-publisher">
                        {trusted && (
                          <span title="受信任发布者">
                            <ShieldCheck size={14} />
                          </span>
                        )}
                        {publisher}
                      </span>
                      <code>v{version}</code>
                    </div>
                    {description && <p>{description}</p>}
                    <PluginMeta runtime={runtime} caps={caps} domains={domains} />
                    {item && <PluginExposure item={item} />}
                    {notice && <small>{notice}</small>}
                    {checks[id] === 'error' && <small>未能核对启动配置</small>}
                    {missing && item && (
                      <div className="ext-missing">
                        <span>
                          <AlertTriangle size={16} />
                          <span>
                            <strong>缺少必要配置：</strong>
                            {requirements.get(key)?.message}
                          </span>
                        </span>
                        {canApprove && (
                          <Button size="xs" variant="ghost" onClick={() => open(item)}>
                            去配置
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                {item && state !== 'uninstalled' && (
                  <div className="ext-actions">
                    <Button size="sm" onClick={() => open(item)}>
                      配置与权限点
                    </Button>
                    {running && (canApprove || !!syncTeams?.length) && (
                      <PluginSync
                        item={item}
                        api={api}
                        disabled={busy}
                        {...(!canApprove && syncTeams ? { teams: syncTeams } : {})}
                      />
                    )}
                    {canApprove && (
                      <>
                        <Button
                          size="sm"
                          variant={running || missing ? 'secondary' : 'primary'}
                          disabled={busy || !!checking}
                          onClick={() => (missing ? open(item) : transition(item, running ? 'stop' : 'start'))}
                        >
                          {running ? '停止' : '启动'}
                        </Button>

                        {!builtIn && (
                          <>
                            {item.previousVersion && (
                              <Button size="sm" disabled={busy} onClick={() => transition(item, 'rollback')}>
                                回滚至 {item.previousVersion}
                              </Button>
                            )}
                            <Button size="sm" disabled={busy} onClick={() => confirm(item)}>
                              卸载
                            </Button>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          },
        )}
      </div>
    </>
  );
}

function PluginExposure({ item }: { item: Installation }) {
  const deps = Object.entries((item.manifest.pluginDependencies ?? {}) as Record<string, string>).map(
    ([k, v]) => k + ' ' + v,
  );
  const cards = (
    (item.manifest.extensions ?? []) as { kind: string; title?: string; id?: string; card?: { title: string } }[]
  )
    .filter((x) => x.kind === 'workbench_card')
    .map((x) => x.card?.title ?? x.title ?? x.id);
  if (!cards.length && manifestMeta(item.manifest).caps.includes('entry.workbench_card'))
    cards.push(typeof item.manifest.displayName === 'string' ? item.manifest.displayName : item.pluginName);
  return (
    <>
      {!!deps.length && <small>依赖插件 · {deps.join('、')}</small>}
      {!!cards.length && <small>工作台卡片 · {cards.join('、')}</small>}
    </>
  );
}
