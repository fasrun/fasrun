import { Button, ArrowRight, SystemBanner, useFasrunLocale } from '@fasrun/ui';
import { useState } from 'react';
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
  const alerts: { label: string; path: string }[] = [];
  if (escalated > 0)
    alerts.push({ label: msg('{n} 项待办已超时升级').replace('{n}', String(escalated)), path: '/todos' });
  if (overview?.incompatibleNodes)
    alerts.push({
      label: msg('{n} 个执行节点版本不兼容').replace('{n}', String(overview.incompatibleNodes)),
      path: '/machines?filter=abnormal',
    });
  if (overview?.failed24h)
    alerts.push({
      label: msg('近 24 小时有 {n} 项执行失败').replace('{n}', String(overview.failed24h)),
      path: '/works?status=failed',
    });
  if (peak && peak.limit > 0 && peak.pending >= peak.limit * 0.8) {
    const pct = Math.round((100 * peak.pending) / peak.limit);
    alerts.push({ label: msg('团队待办队列已达上限 {pct}%').replace('{pct}', String(pct)), path: '/todos' });
  }
  if (!alerts.length) return null;
  return (
    <SystemBanner
      tone="warning"
      title={msg('需关注')}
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
          <Button type="button" key={a.label} onClick={() => navigate(a.path)}>
            {a.label} <ArrowRight size={14} aria-hidden="true" />
          </Button>
        ))}
      </span>
    </SystemBanner>
  );
}
