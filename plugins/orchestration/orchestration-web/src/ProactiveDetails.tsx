import { Button, SlideOverDrawer, Dialog } from '@fasrun/ui';
import {
  PROACTIVE_DEGRADED_REASONS,
  type ProactiveRuleRecord,
  type ProactiveObservationRecord,
} from '@fasrun/plugin-orchestration-common';
import { groups, operators } from './RuleConditions.js';
import { estimatedUsd, formatTime } from './proactive-shared.js';
import { sourceName, sourceInfo, type Source } from './ProactiveOverview.js';
import type { Catalog } from './AutomationPanel.js';
import type { ReactNode } from 'react';
export function observationReason(o: ProactiveObservationRecord) {
  const reason =
    o.degradedReason && Object.hasOwn(PROACTIVE_DEGRADED_REASONS, o.degradedReason)
      ? PROACTIVE_DEGRADED_REASONS[o.degradedReason as keyof typeof PROACTIVE_DEGRADED_REASONS]
      : undefined;
  const triage = o.payload?.triage;
  const candidates = Array.isArray(triage?.duplicateCandidates)
    ? triage.duplicateCandidates.filter(
        (w) =>
          w && typeof w.workId === 'string' && w.workId && typeof w.workKey === 'string' && typeof w.title === 'string',
      )
    : [];
  const evidence = Array.isArray(triage?.evidence) ? triage.evidence.filter((item) => typeof item === 'string') : [];
  const decision =
    o.decisionReason || (!reason && typeof o.payload?.reason === 'string' ? o.payload.reason : undefined);
  return (
    <>
      {triage && (
        <div className="pw-triage">
          <div>{typeof triage.summary === 'string' ? triage.summary : '暂无研判摘要'}</div>
          {!!candidates.length && (
            <div className="pw-duplicates">
              <strong>疑似重复工作</strong>
              {candidates.map((w) => (
                <span key={w.workId} title={w.title}>
                  {workLink(w.workId, w.workKey)}{' '}
                  {w.status === 'completed'
                    ? '已完成'
                    : w.status === 'cancelled'
                      ? '已取消'
                      : w.status === 'failed'
                        ? '已失败'
                        : '进行中'}
                </span>
              ))}
            </div>
          )}
          <details>
            <summary>研判依据 · 预计费用 {estimatedUsd(triage.estimatedCostUsd)}</summary>
            <ul>
              {evidence.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </details>
        </div>
      )}
      {decision && decision !== reason ? decision : !reason && !triage && '命中规则条件'}
      {reason && (
        <small>
          <span className="pw-badge">{reason}</span>
        </small>
      )}
    </>
  );
}
export const statusLabels = { pending: '待研判', converted: '已转为工作', ignored: '已忽略' };
export const confidence = { low: '低', medium: '中', high: '高' };
export function workLink(id: string, key?: string) {
  return <a href={'/works/detail?work=' + encodeURIComponent(id)}>{key || '查看工作'} ↗</a>;
}

export function Conditions({ rule }: { rule: ProactiveRuleRecord }) {
  const group = rule.conditionGroup;
  if (!group)
    return (
      <div className="pw-labels">
        {rule.matchLabels.map((label) => (
          <span className="pw-badge" key={label}>
            {label}
          </span>
        ))}
        {Object.entries(rule.matchFields).map(([k, v]) => (
          <span key={k} className="pw-badge">
            {k} = {v}
          </span>
        ))}
        {!rule.matchLabels.length && !Object.keys(rule.matchFields).length && '不限标签和字段'}
      </div>
    );
  if (!group.must.length && !group.mustNot.length && !group.should.length) return <>不限条件</>;
  return (
    <>
      {(['must', 'should', 'mustNot'] as const).map(
        (k) =>
          group[k].length > 0 && (
            <div key={k} className="pw-labels">
              <span className="pw-badge" data-group={k}>
                {groups[k]}
              </span>
              {group[k].map(({ field, operator, value }, i) => (
                <span className="pw-badge" key={i}>
                  {field}{' '}
                  {operator === 'exists'
                    ? value === false
                      ? '不存在'
                      : '存在'
                    : operators[operator] + ' ' + (Array.isArray(value) ? value.join('、') : String(value))}
                </span>
              ))}
            </div>
          ),
      )}
    </>
  );
}
export type Detail = { kind: 'guide' } | { kind: 'source'; key: Source } | { kind: 'observation'; id: string };
export function ProactiveDetails({
  detail,
  close,
  data,
  zone,
  actions,
}: {
  detail: Detail;
  close: () => void;
  data: Pick<Catalog, 'observations' | 'flows'> & Partial<Pick<Catalog, 'sources' | 'rules'>>;
  zone: string;
  actions: (item: ProactiveObservationRecord) => ReactNode;
}) {
  const dismiss = (
    <Button size="sm" onClick={close}>
      关闭
    </Button>
  );
  if (detail.kind === 'guide')
    return (
      <Dialog
        title="主动工作 · 研判说明"
        onClose={close}
        footer={
          <Button variant="primary" size="sm" onClick={close}>
            我知道了
          </Button>
        }
      >
        <div className="pw-guide">
          <strong>规则只决定是否接收</strong>
          <p>系统根据来源、仓库和条件匹配事件。转为工作后，代码修改、合并与预算审批仍走团队正常流程。</p>
          <strong>接收模式</strong>
          <p>
            关闭后不主动接收。观察模式只记录命中事件，由团队决定转为工作或忽略。自动模式需组织管理员确认，且受组织上限约束。飞书群仅限观察。
          </p>
          <strong>待决定上限</strong>
          <p>默认值为活跃成员数 × 5，至少 5 项。达到上限后，新的自动接收事件转为观察。待研判记录不计入待决定水位。</p>
        </div>
      </Dialog>
    );
  if (detail.kind === 'source') {
    const [name, description] = sourceInfo[detail.key];
    return (
      <SlideOverDrawer title={'事件源详情 · ' + name} size="md" onClose={close}>
        <dl className="pw-detail">
          <dt>连接状态</dt>
          <dd>{data.sources?.[detail.key] ? '已连接' : '未就绪'}</dd>
          <dt>支持事件</dt>
          <dd>{description}</dd>
        </dl>
        {dismiss}
      </SlideOverDrawer>
    );
  }
  const o = data.observations.find((o) => o.id === detail.id);
  const rule = data.rules?.find((r) => r.id === o?.ruleId);
  return (
    <SlideOverDrawer title="观察记录详情" size="md" onClose={close}>
      {o ? (
        <>
          <dl className="pw-detail">
            <dt>{o.observationCode ?? o.externalEventId}</dt>
            <dd>
              <strong>{o.title}</strong>
            </dd>
            <dt>来源与仓库</dt>
            <dd>
              {sourceName(o.sourceSystem)} · {o.repo}
            </dd>
            <dt>观察时间</dt>
            <dd>{formatTime(o.createdAt, zone)}</dd>
            <dt>当前状态</dt>
            <dd>
              {statusLabels[o.status]} {o.convertedWorkId && workLink(o.convertedWorkId, o.convertedWorkKey)}
            </dd>
            <dt>命中规则</dt>
            <dd>{o.ruleName}</dd>
            <dt>预计流程</dt>
            <dd>{data.flows.find((f) => f.id === o.predictedProcessTemplateId)?.name ?? '默认流程'}</dd>
            <dt>研判置信度</dt>
            <dd>{confidence[o.confidence]}</dd>
            <dt>研判理由</dt>
            <dd>{observationReason(o)}</dd>
            {rule && (
              <>
                <dt>当前规则条件</dt>
                <dd>
                  <Conditions rule={rule} />
                </dd>
              </>
            )}
          </dl>
          <div className="pw-line">
            {dismiss}
            {o.status === 'pending' && actions(o)}
          </div>
        </>
      ) : (
        <p>记录已更新，请关闭后重新查看。</p>
      )}
    </SlideOverDrawer>
  );
}
