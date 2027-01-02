import styles from './Reports.module.css';
import { Button, Wallet, Users, KeyRound } from '@fasrun/ui';
import { type CSSProperties } from 'react';
import type { PersonalCostsResponse, InsightBudget, InsightRun, InsightWork } from '@fasrun/plugin-insight-common';
import { Meter, spanLabel } from './personal-insight-ui.js';
import { colors, money, percentage, sum } from './cost-metrics.js';

type Budget = {
  name: string;
  limit: number;
  warn: number;
  currency: string;
  spend: number;

  policy: InsightBudget;
};
interface OverviewProps {
  costs: PersonalCostsResponse;
  period: string;
  mine: boolean;
  scopeLabel: string;
  works: InsightWork[];
  api: InsightRun[];
  executors: string[];
  currency: string;
  open: (id: string) => void;
  filter: (name: string) => void;
}

function ReadOnly() {
  return (
    <span className="ip-tag">
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        stroke="currentColor"
        fill="none"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M7 10V7a5 5 0 0110 0v3" />
      </svg>
      只读
    </span>
  );
}

export function CostOverview({
  costs,
  period,
  mine,
  scopeLabel,
  works,
  api,
  executors,
  currency,
  open,
  filter,
}: OverviewProps) {
  const data = executors.map((name, index) => ({
    name,
    color: colors[index % colors.length],
    usd: sum(api.filter((r) => r.executor === name).flatMap((r) => r.calls)).usd,
  }));
  const total = data.reduce((n, x) => n + x.usd, 0);
  const amount = mine ? costs.personal.teamApiCostUsd || total : costs.teamSummary.totalTeamApiCostUsd || total;
  const sub = works.filter((w) => w.runs.some((r) => r.subscription));
  const calls = mine ? costs.personal.personalSubscriptionCalls : costs.teamSummary.personalSubscriptionCalls;
  const teamCalls = costs.teamSummary.personalSubscriptionCalls;
  const policies = costs.details?.budgets ?? [];
  const teams: Budget[] = policies
    .filter((b) => b.policy.scopeType === 'team')
    .map(({ policy, spend }) => ({
      name: costs.details?.teams.find((t) => t.id === policy.scopeRefId)?.name ?? scopeLabel,
      limit: policy.monthlyLimit,
      warn: policy.warnThresholdPct,
      currency: policy.currency,
      spend,

      policy,
    }));
  const lead =
    teams.length === 1 ? costs.details?.teams.find((t) => t.id === teams[0]?.policy?.scopeRefId)?.leadName : undefined;
  const subscriptionPct = !mine
    ? null
    : ((costs.personal as PersonalCostsResponse['personal'] & { subscriptionUsagePct?: number }).subscriptionUsagePct ??
      (calls || sub.length ? null : 0));

  return (
    <>
      <div className="ip-trio ip-overview">
        <section className="ip-box" data-testid="b14-personal-api-cost-card">
          <div className="ip-between">
            <b className="ip-line">
              <span className="ip-cost-icon">
                <Wallet size={14} />
              </span>
              {period}成本 <small>{spanLabel(costs.scope)}</small>
            </b>
            <span className="ip-tag">只含团队 API</span>
          </div>
          <div className="ip-amount">
            <span className="ip-number" data-testid="b14-personal-api-cost">
              {money(amount, currency, true)}
            </span>
          </div>
          <div className="ip-meter ip-segments">
            {total ? (
              data.map((x) => (
                <i
                  key={x.name}
                  className={styles['segment']}
                  style={{ '--chart-fill': x.color, width: (100 * x.usd) / total + '%' } as React.CSSProperties}
                />
              ))
            ) : (
              <i className={styles['emptySegment']} />
            )}
          </div>
          <div className="ip-cost-bottom">
            {data.map((x) => (
              <Button
                variant="rimless"
                embedded
                className="ip-bare ip-executor"
                key={x.name}
                onClick={() => filter(x.name)}
              >
                <span>
                  <i className={styles['segment']} style={{ '--chart-fill': x.color } as React.CSSProperties} />
                  {x.name}
                </span>
                <Meter ratio={x.usd / (total || 1)} tone={x.color} />
                <b>{money(x.usd, currency, true)}</b>
                <small>{percentage(x.usd, total)}%</small>
              </Button>
            ))}
          </div>
        </section>
        <section className="ip-box ip-subscription" data-testid="b14-personal-sub-card">
          <div className="ip-between">
            <b className="ip-line">
              <span className="ip-cost-icon">
                <KeyRound size={14} />
              </span>
              个人订阅用量
            </b>
            <span className="ip-tag">不计入金额</span>
          </div>
          <div className="ip-amount">
            <span className="ip-number" data-testid="b14-personal-sub-calls">
              {subscriptionPct === null ? calls + ' 次' : subscriptionPct + '%'}
            </span>
            <small>本时段已用</small>
          </div>
          <Meter ratio={(subscriptionPct ?? 0) / 100} tone="var(--fasrun-color-discovery)" />
          <div className="ip-sub-list">
            {sub.map((w) => (
              <Button variant="rimless" embedded key={w.id} onClick={() => open(w.id)}>
                {w.workKey ?? '—'} · 订阅执行明细 →
              </Button>
            ))}
            {!sub.length && !calls && <small>本时段暂无使用个人订阅的执行</small>}
            <div data-testid="b14-team-sub-card">
              {(teamCalls > 0 || calls > 0) && (
                <small data-testid="b14-team-sub-calls">
                  个人 {costs.personal.personalSubscriptionCalls} 次 · 所在团队 {teamCalls} 次
                </small>
              )}
            </div>
          </div>
          <small className="ip-cost-bottom" data-testid="b14-personal-sub-policy-note">
            订阅额度只记录用量，不按金额计量，不计入个人、团队、项目与组织的金额预算
          </small>
        </section>
        <section className="ip-box ip-team-budget" data-testid="b14-team-api-cost-card">
          <div className="ip-between">
            <b className="ip-line">
              <span className="ip-cost-icon">
                <Users size={14} />
              </span>
              团队预算
            </b>
            <ReadOnly />
          </div>
          {!teams.length && (
            <div className="ip-amount">
              <span className="ip-number" data-testid="b14-team-api-cost">
                {money(costs.teamSummary.totalTeamApiCostUsd, currency, true)}
              </span>
              <small>团队 API 消耗</small>
            </div>
          )}
          {teams.map((t) => {
            const ratio = t.limit > 0 ? t.spend / t.limit : 0;
            return (
              <div key={t.policy.scopeType + t.policy.scopeRefId}>
                <div className="ip-amount">
                  <span className="ip-number" data-testid="b14-team-api-cost">
                    {money(t.spend, t.currency, false)}
                  </span>
                  <small>
                    / {money(t.limit, t.currency)} · {percentage(t.spend, t.limit)}%
                  </small>
                </div>
                <div className="ip-warning" style={{ '--threshold': t.warn + '%' } as CSSProperties}>
                  <Meter
                    ratio={ratio}
                    tone={ratio * 100 >= t.warn ? 'var(--fasrun-chart-4)' : 'var(--fasrun-chart-5)'}
                  />
                  <i />
                  <span>预警 {t.warn}%</span>
                </div>
                <div className="ip-between">
                  <span>{t.name} 本月</span>
                  <b>
                    {t.limit >= t.spend ? '剩余' : '超出'} {money(Math.abs(t.limit - t.spend), t.currency)}
                  </b>
                </div>
              </div>
            );
          })}
          <small className="ip-cost-bottom">
            {!teams.length
              ? '当前范围尚未配置团队预算'
              : teams.length === 1
                ? '由团队负责人' +
                  (lead ? ' ' + lead + ' ' : '') +
                  '管理，超过 ' +
                  teams[0]!.warn +
                  '% 时通知团队负责人'
                : '由各团队负责人管理，按各团队预警阈值提醒'}
          </small>
        </section>
      </div>
    </>
  );
}
