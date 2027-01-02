import { Progress } from '@fasrun/ui';
import { Button } from '@fasrun/ui';
import type { ProactiveMode } from '@fasrun/plugin-orchestration-common';
import type { ReactNode } from 'react';
import type { Catalog } from './AutomationPanel.js';
import { modes } from './proactive-shared.js';

export const sourceInfo = {
  github: ['GitHub', 'Issues、安全告警和主干 CI 失败'],
  feishu: [
    '飞书群',
    '飞书群消息受安全护栏约束，仅进入工作台「主动发现」观察队列，不会自动建单。请确保在「主动工作规则」中启用飞书群规则。',
  ],
  jira: ['Jira', '项目工单与指派事件'],
  alert: ['告警 Webhook', 'Sentry 与自定义监控告警'],
} as const;
export type Source = keyof typeof sourceInfo;
export function sourceReady(sources: Catalog['sources'], key: Source) {
  return sources?.details?.[key]?.ready ?? (key !== 'feishu' && !!sources?.[key]);
}
export const sourceName = (key: string) => {
  const source = key.toLowerCase();
  return source === 'feishu_group'
    ? '飞书群'
    : Object.hasOwn(sourceInfo, source)
      ? sourceInfo[source as Source][0]
      : key;
};
const descriptions = {
  off: '关闭主动接收',
  observe: '仅记录命中事件，由团队决定是否转为工作',
  auto: '通过护栏检查后自动创建工作',
};

export function ProactiveOverview({
  data,
  ceiling,
  actual,
  highOnly,
  children,
  onSource,
  onLimit,
  busy,
}: {
  data: Catalog;
  ceiling: ProactiveMode;
  actual: ProactiveMode;
  highOnly: boolean;
  children: ReactNode;
  onSource: (key: Source) => void;
  onLimit: () => void;
  busy: boolean;
}) {
  const { capacity, sources, calibration } = data;
  const pct = capacity?.maxPendingDecisions > 0 ? (capacity.pendingCount * 100) / capacity.maxPendingDecisions : 0;
  return (
    <section className="pw-overview" aria-label="主动工作接收设置">
      <div className="pw-line pw-ceiling">
        <strong>组织上限</strong>
        <span>{modes[ceiling]}</span>
      </div>
      <div className="pw-line pw-mode">
        {children}
        <span>
          实际生效 <b>{modes[actual]}</b>
          {highOnly && ' · 仅高置信度'}，{descriptions[actual]}
        </span>
        {actual === 'observe' && calibration && Number.isFinite(calibration.observingDays) && (
          <span>已观察 {calibration.observingDays} 天</span>
        )}
      </div>
      <div className="pw-line pw-capacity">
        <strong>待决定上限</strong>
        {capacity ? (
          <>
            <span>
              {capacity.pendingCount} / {capacity.maxPendingDecisions}
            </span>
            <Progress
              aria-label="待决定水位"
              max={100}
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
      <div className="pw-line">
        <strong>已接入信号</strong>
        <div className="pw-line pw-sources">
          {(Object.keys(sourceInfo) as Source[]).map((key) => (
            <Button
              variant="rimless"
              embedded
              type="button"
              key={key}
              onClick={() => onSource(key)}
              data-ready={sourceReady(sources, key)}
            >
              {sourceInfo[key][0]}
              {key === 'github' && '（Issues / 安全告警 / CI）'}{' '}
              <span>{sourceReady(sources, key) ? (key === 'feishu' ? '已连接 · 仅观察' : '已连接') : '未就绪'}</span>
            </Button>
          ))}
        </div>
      </div>
    </section>
  );
}
