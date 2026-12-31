import { useState, type ReactNode } from 'react';
import {
  proactiveMetrics,
  TEAM_ALL_PROJECTS_ID,
  type ProactiveObservationRecord,
  type ProactiveRuleRecord,
  type ScheduleRuleRecord,
} from '@fasrun/plugin-orchestration-common';
import { Conditions, confidence, observationReason, statusLabels, workLink } from './ProactiveDetails.js';
import { sourceName } from './ProactiveOverview.js';
import type { Catalog } from './AutomationPanel.js';
import { WorkGroupHeader } from './WorkListPanels.js';
import { ScheduleTemplates, type ScheduleTemplate } from './ScheduleTemplates.js';
import { formatTime } from './proactive-shared.js';

function Table({
  titles,
  rows,
  empty,
  workbench,
}: {
  titles: string[];
  rows: ReactNode[];
  empty: ReactNode;
  workbench?: boolean;
}) {
  return (
    <div className={workbench ? 'wl-observation-table' : 'pw-scroll'}>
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
      {!rows.length && (workbench ? empty : <div className="pw-empty">{empty}</div>)}
    </div>
  );
}
export function ObservationTable({
  workbench = false,
  grouped = false,
  rows,
  flows,
  target,
  zone,
  show,
  actions,
  empty,
}: {
  workbench?: boolean;
  grouped?: boolean;
  rows: ProactiveObservationRecord[];
  flows: Catalog['flows'];
  target: string | null;
  zone: string;
  show: (id: string) => void;
  actions: (item: ProactiveObservationRecord) => ReactNode;
  empty: ReactNode;
}) {
  const [folded, setFolded] = useState<string[]>([]);
  const titles = ['时间', '观察记录 / 来源', '命中规则 / 预计流程', '置信度', '研判理由', '处理 / 状态'];
  const renderRow = (o: ProactiveObservationRecord) => (
    <tr
      key={o.id}
      id={'observation-' + o.id}
      data-target={target === o.id}
      onClick={
        workbench
          ? (event) => {
              if (
                event.target instanceof Element &&
                !event.target.closest('button, a, details') &&
                !window.getSelection()?.toString()
              )
                show(o.id);
            }
          : undefined
      }
    >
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
  );
  const tableRows = grouped
    ? Object.entries(statusLabels).flatMap(([status, label]) => {
        const items = rows.filter((o) => o.status === status);
        if (!items.length) return [];
        const collapsed = folded.includes(status);
        return [
          <WorkGroupHeader
            key={status}
            columns={titles.length}
            label={label}
            count={items.length}
            status={status === 'converted' ? 'completed' : status === 'ignored' ? 'cancelled' : 'pending_review'}
            collapsed={collapsed}
            onToggle={() => setFolded(collapsed ? folded.filter((s) => s !== status) : [...folded, status])}
          />,
          ...(collapsed ? [] : items.map(renderRow)),
        ];
      })
    : rows.map(renderRow);
  return <Table workbench={workbench} titles={titles} empty={empty} rows={tableRows} />;
}

type Rule = ProactiveRuleRecord | ScheduleRuleRecord;
export function RuleTable({
  data,
  importButton,
  onTemplate,
  searching,
  cron,
  zone,
  actions,
  toggle,
  busy,
  stats,
}: {
  data: Catalog;
  importButton: ReactNode;
  onTemplate: (item: ScheduleTemplate) => void;
  searching: boolean;
  cron: boolean;
  zone: string;
  actions: (item: Rule) => ReactNode;
  toggle: (item: Rule) => void;
  busy: boolean;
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
  const empty = searching ? (
    <strong>没有匹配的{cron ? '定时任务' : '事件规则'}</strong>
  ) : (
    <>
      <strong>{cron ? '暂无定时任务规则' : '暂无主动工作规则'}</strong>
      <p>{cron ? '按计划定期检查仓库或执行维护任务。' : '设置触发条件，筛选值得团队跟进的事件。'}</p>
      {cron ? <ScheduleTemplates disabled={busy} choose={onTemplate} /> : importButton}
    </>
  );
  if (cron)
    return (
      <Table
        titles={['规则名', '范围', '执行计划', '服务账号', '启用状态', '上次触发', '操作']}
        empty={empty}
        rows={data.schedules.map((r) => {
          const account = data.accounts.find((a) => a.id === r.serviceAccountId);
          return (
            <tr key={r.id}>
              <td>
                <strong>{r.name}</strong>
                <small>{data.flows.find((f) => f.id === r.processTemplateId)?.name ?? '默认流程'}</small>
              </td>
              <td>{r.repo}</td>
              <td>
                <code>{r.cronExpr}</code>
                <small>{r.timezone}</small>
              </td>
              <td>{account ? account.name + ' · ' + (account.deactivatedAt ? '停用' : '正常') : '不可用'}</td>
              <td>{enabled(r)}</td>
              <td>
                {formatTime(r.lastTriggeredAt, zone)}
                <small>{r.lastWorkId && workLink(r.lastWorkId)}</small>
              </td>
              <td>{actions(r)}</td>
            </tr>
          );
        })}
      />
    );
  return (
    <Table
      titles={['规则名', '范围', '匹配条件', '启用状态', '近 7 天命中', '操作']}
      empty={empty}
      rows={data.rules.map((r) => {
        const boundRepo = data.repos.find((p) => p.id === r.projectId)?.repo;
        const rate = proactiveMetrics(data.observations.filter((o) => o.ruleId === r.id)).adoptionRate;
        return (
          <tr key={r.id}>
            <td>
              <strong>{r.name}</strong>
              <small>优先级 {r.priority}</small>
            </td>
            <td>
              {sourceName(r.sourceSystem)}
              <small>
                {r.projectId === TEAM_ALL_PROJECTS_ID ? '团队全部仓库' : (boundRepo ?? '指定仓库')}
                {r.repoPattern !== '*' && r.repoPattern !== boundRepo && ' · ' + r.repoPattern}
              </small>
              {['feishu', 'feishu_group'].includes(r.sourceSystem.toLowerCase()) && (
                <span className="pw-badge">仅限观察</span>
              )}
            </td>
            <td>
              <Conditions rule={r} />
              <small>
                <span className="pw-badge" data-level={r.autoMinConfidence ?? 'high'}>
                  {confidence[r.autoMinConfidence ?? 'high']}置信度
                </span>{' '}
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
