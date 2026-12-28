import { useState } from 'react';
import { SystemBanner, useFasrunLocale } from '@fasrun/ui';
import type { WorkbenchSummary } from '../api/portal-api.js';
import { messages } from '../messages.js';

export function WorkbenchBanner({
  scopeKey,
  summary,
  escalated,
  navigate,
}: {
  scopeKey: string;
  summary: WorkbenchSummary | undefined;
  escalated: number;
  navigate: (path: string) => void;
}) {
  const msg = messages(useFasrunLocale());
  const key = 'fasrun.workbench.attention:' + scopeKey;
  const [closed, setClosed] = useState(() => {
    try {
      return sessionStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  if (closed) return null;
  const overview = summary?.attention ?? summary?.overview;
  const backlog = overview?.backlog;
  const peak = backlog?.highestTeam ?? backlog;
  const alerts = [
    { value: escalated, label: msg('升级待办'), path: '/todos' },
    { value: overview?.incompatibleNodes, label: msg('版本不兼容'), path: '/machines?filter=abnormal' },
    { value: overview?.failed24h, label: msg('近 24h 执行失败'), path: '/works?status=failed' },
    { value: summary?.openDrifts, label: msg('开放漂移'), path: '/specs?tab=drifts' },
    {
      value:
        peak && peak.limit > 0 && peak.pending >= peak.limit * 0.8
          ? Math.round((100 * peak.pending) / peak.limit) + '%'
          : null,
      label: msg('待决定水位'),
      path: '/todos',
    },
  ].filter((a) => a.value);
  if (!alerts.length) return null;
  return (
    <SystemBanner
      tone="warning"
      title={msg('系统提示')}
      testId="global-workbench-alert-banner"
      onClose={() => {
        setClosed(true);
        try {
          sessionStorage.setItem(key, '1');
        } catch {
          /* Session storage may be disabled. */
        }
      }}
    >
      <span className="fr-workbench-alerts">
        {alerts.map((a) => (
          <button type="button" key={a.label} onClick={() => navigate(a.path)}>
            {a.label} {a.value}
          </button>
        ))}
      </span>
    </SystemBanner>
  );
}
