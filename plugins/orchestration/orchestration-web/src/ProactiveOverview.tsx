import { Button } from '@fasrun/ui';
import type { ProactiveMode, ProactiveObservationStatus, proactiveMetrics } from '@fasrun/plugin-orchestration-common';
import type { ReactNode } from 'react';
import type { Catalog } from './AutomationPanel.js';
import { modes } from './proactive-shared.js';

export const sourceInfo = {
  github: ['GitHub', 'Issues、安全告警和主干 CI 失败'],
  feishu: ['飞书群', '群消息仅进入观察队列，需人工确认后转为工作。'],
  jira: ['Jira', '项目工单与指派事件'],
  alert: ['告警 Webhook', 'Sentry 与自定义监控告警'],
} as const;
export type Source = keyof typeof sourceInfo;
export const sourceName = (key: string) => {
  const source = key.toLowerCase();
  return source === 'feishu_group'
    ? '飞书群'
    : Object.hasOwn(sourceInfo, source)
      ? sourceInfo[source as Source][0]
      : key;
};
export type QuickFilter = ProactiveObservationStatus | 'hits' | 'adoption';
const descriptions = {
  off: '关闭主动接收',
  observe: '仅记录命中事件，由团队决定是否转为工作',
  auto: '通过护栏检查后自动创建工作',
};

export function ProactiveOverview({
  data,
  stats,
  ceiling,
  mode,
  actual,
  highOnly,
  children,
  onFilter,
  onSource,
  onLimit,
  busy,
}: {
  data: Catalog;
  stats: ReturnType<typeof proactiveMetrics>;
  ceiling: ProactiveMode;
  mode: ProactiveMode;
  actual: ProactiveMode;
  highOnly: boolean;
  children: ReactNode;
  onFilter: (id: QuickFilter) => void;
  onSource: (key: Source) => void;
  onLimit: () => void;
  busy: boolean;
}) {
  const { capacity, sources, calibration } = data;
  const pct = capacity?.maxPendingDecisions > 0 ? (capacity.pendingCount * 100) / capacity.maxPendingDecisions : 0;
  const metrics: [QuickFilter, string, string | number][] = [
    ['hits', '本来会接', stats.hits],
    ['pending', '待研判', stats.pending],
    ['converted', '已转为工作', stats.converted],
    ['ignored', '已忽略', stats.ignored],
    ['adoption', '人工采纳率', stats.adoptionRate === null ? '—' : stats.adoptionRate + '%'],
  ];
  return (
    <section className="pw-overview" aria-label="主动工作接收设置">
      <div className="pw-line pw-mode">
        {children}
        <span>{descriptions[actual]}</span>
        <span className="pw-policy">
          组织上限 <b>{modes[ceiling]}</b> · 团队设置 <b>{modes[mode]}</b> · 实际生效 <b>{modes[actual]}</b>
          {highOnly && ' · 仅高置信度'}
        </span>
        {actual === 'observe' && calibration && Number.isFinite(calibration.observingDays) && (
          <span>已观察 {calibration.observingDays} 天</span>
        )}
      </div>
      <div className="pw-overview-body">
        <div>
          <div className="pw-kpis">
            {metrics.map(([id, label, value]) => (
              <button
                key={id}
                type="button"
                data-metric={id}
                onClick={() => onFilter(id)}
                title={
                  id === 'adoption'
                    ? '人工转为工作数 ÷（人工转为工作数 + 忽略数）'
                    : id === 'pending'
                      ? '全部待研判记录'
                      : '查看近 7 天记录'
                }
              >
                <strong>{value}</strong>
                {label}
              </button>
            ))}
          </div>
          <small>近 7 天统计 · 待研判含全部未处理记录</small>
        </div>
        <div className="pw-capacity">
          <div className="pw-line">
            <b>待决定上限</b>
            {capacity ? (
              <>
                <span>
                  {capacity.pendingCount} / {capacity.maxPendingDecisions}
                </span>
                <progress
                  aria-label="待决定水位"
                  max="100"
                  value={Math.min(100, pct)}
                  data-risk={pct >= 100 ? 'full' : pct >= 80 ? 'warn' : 'normal'}
                />
                {pct >= 80 && <span data-full={pct >= 100}>{pct >= 100 ? '已达上限' : '接近上限'}</span>}
              </>
            ) : (
              '暂不可用'
            )}
            <Button size="xs" disabled={!capacity || busy} onClick={onLimit}>
              调整上限
            </Button>
          </div>
          <div className="pw-line pw-sources">
            <b>事件源</b>
            {(Object.keys(sourceInfo) as Source[]).map((key) => (
              <button type="button" key={key} onClick={() => onSource(key)} data-ready={!!sources?.[key]}>
                {sourceInfo[key][0]}
                {key === 'github' && '（Issues / 安全告警 / CI）'} <span>{sources?.[key] ? '已连接' : '未就绪'}</span>
                {key === 'feishu' && <em>仅观察</em>}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="pw-hint">
        切换为「自动」需组织管理员确认并写入审计，团队设置不能超过组织上限。待决定数量达到上限后，自动接收转为观察。自动创建的工作同样受预算和安全策略约束。
      </p>
    </section>
  );
}
