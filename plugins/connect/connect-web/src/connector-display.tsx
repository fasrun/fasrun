import { useFasrunLocale } from '@fasrun/ui';
import type { ExternalIntegrationView as Integration } from './types.js';
import { statusLabels } from './management-page.js';
import { repositoryMessages } from './repository-messages.js';
import { PlatformIcon } from './PlatformIcon.js';

export function credentialLabel(i: Integration): string {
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

export function ConnectorHeading({ item, editing }: { item: Integration; editing: boolean }) {
  const msg = repositoryMessages(useFasrunLocale());
  return (
    <div className="cx-heading">
      <PlatformIcon provider={item.provider} />
      <div>
        <div className="cx-heading-badges">
          <span className={editing ? 'cx-mode edit' : 'cx-mode'}>{msg(editing ? '编辑配置' : '连接器详情')}</span>
          <span className="cx-provider">{credentialLabel(item)}</span>
          <ConnectionStatus item={item} />
        </div>
        <h2>{item.name}</h2>
      </div>
    </div>
  );
}

export function latestSync(item: Integration) {
  const manual = item.lastIssueSyncAt;
  return manual &&
    (!Number.isFinite(Date.parse(item.lastSyncedAt)) || Date.parse(manual) > Date.parse(item.lastSyncedAt))
    ? manual
    : item.lastSyncedAt;
}

export function timeline(item: Integration) {
  const events = item.recentEvents ?? (item.lastEvent ? [item.lastEvent] : []);
  return [
    ...events.map((e) => ({ at: e.receivedAt, label: e.eventType, status: e.status })),
    ...(item.checks ?? []).map((c) => ({ ...c, label: c.source === 'scheduled' ? '自动探测' : '验证连接' })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

export function HealthBars({ item: i, stamp }: { item: Integration; stamp: (value: string) => string }) {
  const recent = i.checks ?? [];
  return (
    <>
      <span className="cx-bars">
        {Array.from({ length: 10 }, (_, j) => {
          const log = recent[9 - j];
          return <i key={j} title={log ? stamp(log.at) + ' · ' + log.status : undefined} className={log?.status} />;
        })}
      </span>
      <span>
        {i.eventCount24h == null
          ? '—'
          : i.eventCount24h + ' · ' + (i.eventMedianMs == null ? '—' : Math.round(i.eventMedianMs) + ' ms')}
      </span>
    </>
  );
}
