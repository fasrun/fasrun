import { ProviderDrawerHeading, useFasrunLocale } from '@fasrun/ui';
import type { ExternalIntegrationView as Integration } from './types.js';
import { statusLabels } from './management-page.js';
import { repositoryMessages } from './repository-messages.js';
import { PlatformIcon } from './PlatformIcon.js';

export const platforms = {
  github: 'GitHub',
  gitlab: 'GitLab',
  gitee: 'Gitee',
  custom: '自建 Git',
  jira: 'Jira Cloud',
  feishu: '飞书',
} satisfies Record<Integration['provider'], string>;

export function isToolConnector(item: Integration) {
  return item.provider !== 'feishu' && !(item.provider === 'custom' && item.config?.provider === 'slack');
}
export function isAlertWebhook(item: Integration) {
  return item.provider === 'custom' && item.config?.provider === 'alert';
}
export function hasSignedEvents(item: Integration) {
  return (
    (item.provider === 'github' || item.provider === 'jira') &&
    !!item.credentials?.some((c) => c.secretKind === 'webhook_secret')
  );
}
export function capabilityLabel(item: Integration) {
  if (isAlertWebhook(item)) return '主动告警推送 · 团队/仓库';
  if (item.provider === 'jira') return '工单同步 · 主动事件推送';
  if (item.provider === 'github') return hasSignedEvents(item) ? '代码托管与 PR · 主动事件推送' : '代码托管与 PR';
  return '代码托管与仓库同步';
}
export function connectorName(item: Integration, platform: string) {
  if (isAlertWebhook(item)) platform = '告警 Webhook';
  // Older auto-generated names already include the platform before the repository.
  const prefix = platform + ' · ';
  const raw = item.name.trim();
  const path = raw.slice(prefix.length);
  const generated =
    raw.startsWith(prefix) &&
    item.scope.some(
      (repo) => repo === path || (item.provider !== 'github' && repo.slice(repo.indexOf('/') + 1) === path),
    );
  const name = generated ? path : raw;
  const suffix = /[（(]([^（）()]+)[）)]$/.exec(name)?.[1]?.trim().toLowerCase();
  const label = platform.toLowerCase();
  if (suffix === label || (item.provider === 'github' && /^github (enterprise|app|pat)$/.test(suffix ?? '')))
    return name;
  return name + '（' + platform + '）';
}

export function credentialLabel(i: Integration): string {
  if (isAlertWebhook(i)) return '告警 Webhook';
  return i.provider === 'github' && i.credentials?.some((c) => c.secretKind === 'private_key')
    ? 'GitHub App'
    : i.provider === 'github' && i.credentials?.some((c) => c.secretKind === 'access_token')
      ? 'GitHub PAT'
      : i.providerLabel;
}
export function ConnectionStatus({ item: i }: { item: Integration }) {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <span data-testid={'c9-health-' + i.id} className={'status-badge ' + i.healthStatus}>
      <span className="pulse-dot" />
      {msg(statusLabels[i.healthStatus])}
    </span>
  );
}

type HeadingProps =
  { item: Integration; editing: boolean } | { provider: Integration['provider'] | 'alert'; label: string };

export function ConnectorHeading(props: HeadingProps) {
  const msg = repositoryMessages(useFasrunLocale());
  const create = 'provider' in props;
  const mode = create ? '新增连接器' : props.editing ? '编辑配置' : '连接器详情';
  return (
    <ProviderDrawerHeading
      mode={create ? 'create' : props.editing ? 'edit' : 'detail'}
      label={msg(mode)}
      icon={
        <PlatformIcon
          size={40}
          provider={create ? props.provider : isAlertWebhook(props.item) ? 'alert' : props.item.provider}
        />
      }
      provider={create ? props.label : credentialLabel(props.item)}
      title={
        create ? msg('接入新的外部代码或协作系统') : connectorName(props.item, msg(platforms[props.item.provider]))
      }
    >
      {!create && <ConnectionStatus item={props.item} />}
    </ProviderDrawerHeading>
  );
}

export function latestSync(item: Integration) {
  let latest = item.lastSyncedAt;
  for (const at of [item.lastIssueSyncAt, item.lastRepositorySyncAt]) {
    if (!at || !Number.isFinite(Date.parse(at))) continue;
    if (!Number.isFinite(Date.parse(latest)) || Date.parse(at) > Date.parse(latest)) latest = at;
  }
  return latest;
}

type ConnectorCheck = NonNullable<Integration['checks']>[number];

export function hasTransientProbeFailure(item: Integration) {
  const latestCheck = item.checks?.[0];
  return item.lastSyncStatus !== 'failed' && latestCheck?.status === 'degraded' && latestCheck.transient === true;
}

function checkLabel(check: ConnectorCheck) {
  const scheduled = check.source === 'scheduled';
  if (check.status === 'degraded' && check.transient)
    return scheduled ? '自动探测（网络或网关暂不可达）' : '验证连接（网络或网关暂不可达）';
  return scheduled ? '自动探测' : '验证连接';
}

export function timeline(item: Integration, msg = repositoryMessages('zh-CN')) {
  const events = item.recentEvents ?? (item.lastEvent ? [item.lastEvent] : []);
  return [
    ...events.map((e) => ({ at: e.receivedAt, label: e.eventType, status: e.status })),
    ...(item.checks ?? []).map((c) => ({ ...c, label: msg(checkLabel(c)) })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

export function HealthBars({ item: i, stamp }: { item: Integration; stamp: (value: string) => string }) {
  const msg = repositoryMessages(useFasrunLocale());
  const recent = i.checks ?? [];
  return (
    <>
      <span className="cx-bars">
        {Array.from({ length: 10 }, (_, j) => {
          const log = recent[9 - j];
          return (
            <i
              key={j}
              title={
                log
                  ? [stamp(log.at), msg(checkLabel(log)), msg(log.status === 'healthy' ? '验证通过' : '验证失败')].join(
                      ' · ',
                    )
                  : undefined
              }
              className={log?.status}
            />
          );
        })}
      </span>
      <span>
        {i.eventCount24h == null
          ? '—'
          : i.eventCount24h + ' · ' + (i.eventMedianMs == null ? '—' : Math.round(i.eventMedianMs) + 'ms')}
      </span>
    </>
  );
}
