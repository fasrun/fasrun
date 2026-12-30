import type { ReactNode } from 'react';
import { Button } from '@fasrun/ui';
import {
  proactiveMetrics,
  type ProactiveObservationRecord,
  type ProactiveRuleRecord,
  type ScheduleRuleRecord,
} from '@fasrun/plugin-orchestration-common';
import { Conditions, confidence, observationReason, statusLabels, workLink } from './ProactiveDetails.js';
import { sourceName } from './ProactiveOverview.js';
import type { Catalog } from './AutomationPanel.js';
import { formatTime } from './proactive-shared.js';

function Table({ titles, rows, empty }: { titles: string[]; rows: ReactNode[]; empty: ReactNode }) {
  return (
    <div className="pw-scroll">
      {rows.length ? (
        <table>
          <thead>
            <tr>
              {titles.map((t) => (
                <th key={t} scope="col">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      ) : (
        <div className="pw-empty">{empty}</div>
      )}
    </div>
  );
}
export function ObservationTable({
  rows,
  flows,
  target,
  zone,
  show,
  actions,
  empty,
}: {
  rows: ProactiveObservationRecord[];
  flows: Catalog['flows'];
  target: string | null;
  zone: string;
  show: (id: string) => void;
  actions: (item: ProactiveObservationRecord) => ReactNode;
  empty: ReactNode;
}) {
  return (
    <Table
      titles={['时间', '观察记录 / 来源', '命中规则 / 预计流程', '置信度', '研判理由', '处理 / 状态']}
      empty={empty}
      rows={rows.map((o) => (
        <tr key={o.id} id={'observation-' + o.id} data-target={target === o.id}>
          <td>{formatTime(o.createdAt, zone)}</td>
          <td>
            <button type="button" className="pw-title-link" onClick={() => show(o.id)}>
              {o.title}
            </button>
            <small>
              {o.observationCode ?? o.externalEventId} · {sourceName(o.sourceSystem)} · {o.repo}
            </small>
          </td>
          <td>
            {o.ruleName}
            <small>{flows.find((f) => f.id === o.predictedProcessTemplateId)?.name ?? '默认流程'}</small>
          </td>
          <td>
            <span className="pw-badge" data-level={o.confidence}>
              {confidence[o.confidence]}
            </span>
          </td>
          <td>{observationReason(o)}</td>
          <td>
            {o.status === 'pending' ? (
              actions(o)
            ) : (
              <>
                {statusLabels[o.status]}
                {o.convertedWorkId && <small>{workLink(o.convertedWorkId, o.convertedWorkKey)}</small>}
              </>
            )}
          </td>
        </tr>
      ))}
    />
  );
}

type Rule = ProactiveRuleRecord | ScheduleRuleRecord;
export function RuleTable({
  data,
  cron,
  zone,
  actions,
  toggle,
  busy,
  create,
  stats,
}: {
  data: Catalog;
  cron: boolean;
  zone: string;
  actions: (item: Rule) => ReactNode;
  toggle: (item: Rule) => void;
  busy: boolean;
  create: () => void;
  stats: ReturnType<typeof proactiveMetrics>;
}) {
  const enabled = (r: Rule) => (
    <button
      type="button"
      className="pw-switch"
      role="switch"
      aria-checked={r.enabled}
      aria-label={r.name + ' 启用状态'}
      disabled={busy}
      onClick={() => toggle(r)}
    >
      <span />
      {r.enabled ? '已启用' : '已停用'}
    </button>
  );
  const empty = (
    <>
      <strong>{cron ? '暂无定时任务规则' : '暂无主动工作规则'}</strong>
      <p>{cron ? '按计划定期检查仓库或执行维护任务。' : '设置触发条件，筛选值得团队跟进的事件。'}</p>
      <Button size="sm" onClick={create}>
        {cron ? '新建定时任务' : '新建事件规则'}
      </Button>
    </>
  );
  if (cron)
    return (
      <Table
        titles={['规则名 / 范围', '执行计划', '预计流程', '服务账号', '上次触发', '启用状态', '操作']}
        empty={empty}
        rows={data.schedules.map((r) => {
          const account = data.accounts.find((a) => a.id === r.serviceAccountId);
          return (
            <tr key={r.id}>
              <td>
                <strong>{r.name}</strong>
                <small>{r.repo}</small>
              </td>
              <td>
                <code>{r.cronExpr}</code>
                <small>{r.timezone}</small>
              </td>
              <td>{data.flows.find((f) => f.id === r.processTemplateId)?.name ?? '默认流程'}</td>
              <td>{account ? account.name + ' · ' + (account.deactivatedAt ? '停用' : '正常') : '不可用'}</td>
              <td>
                {formatTime(r.lastTriggeredAt, zone)}
                <small>{r.lastWorkId && workLink(r.lastWorkId)}</small>
              </td>
              <td>{enabled(r)}</td>
              <td>{actions(r)}</td>
            </tr>
          );
        })}
      />
    );
  return (
    <Table
      titles={['规则名', '范围', '匹配条件', '自动护栏', '启用状态', '近 7 天命中', '操作']}
      empty={empty}
      rows={data.rules.map((r) => {
        const rate = proactiveMetrics(data.observations.filter((o) => o.ruleId === r.id)).adoptionRate;
        return (
          <tr key={r.id}>
            <td>
              <strong>{r.name}</strong>
              <small>优先级 {r.priority}</small>
            </td>
            <td>
              {sourceName(r.sourceSystem)}
              <small>{r.repoPattern}</small>
              {['feishu', 'feishu_group'].includes(r.sourceSystem.toLowerCase()) && (
                <span className="pw-badge">仅观察</span>
              )}
            </td>
            <td>
              <Conditions rule={r} />
            </td>
            <td>
              <span className="pw-badge" data-level={r.autoMinConfidence ?? 'high'}>
                {confidence[r.autoMinConfidence ?? 'high']}置信度
              </span>
              <small>
                冷却 {Number(((r.cooldownMinutes ?? 1440) / 60).toFixed(2))} 小时 · 每日 {r.dailyLimit ?? 20} 项
              </small>
            </td>
            <td>{enabled(r)}</td>
            <td>
              {stats.ruleHits[r.id] ?? 0}
              <small>采纳率 {rate === null ? '—' : rate + '%'}</small>
            </td>
            <td>{actions(r)}</td>
          </tr>
        );
      })}
    />
  );
}
