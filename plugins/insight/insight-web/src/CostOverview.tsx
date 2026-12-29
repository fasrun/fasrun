import { useState, type CSSProperties } from 'react';
import { Input, Wallet, Users, KeyRound, SlideOverDrawer, Button } from '@fasrun/ui';
import type { PersonalCostsResponse, InsightBudget, InsightRun, InsightWork } from '@fasrun/plugin-insight-common';
import { Meter, spanLabel } from './personal-insight-ui.js';
import { colors, money, percentage, sum } from './cost-metrics.js';

type Budget = {
  name: string;
  limit: number;
  warn: number;
  currency: string;
  spend: number;
  editable: boolean;
  policy?: InsightBudget;
};
interface OverviewProps {
  costs: PersonalCostsResponse;
  period: string;
  custom: boolean;
  scopeLabel: string;
  works: InsightWork[];
  api: InsightRun[];
  executors: string[];
  currency: string;
  open: (id: string) => void;
  filter: (name: string) => void;
  managePreview: boolean;
  editing: boolean;
  save: ((p: InsightBudget) => Promise<void>) | undefined;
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
  custom,
  scopeLabel,
  works,
  api,
  executors,
  currency,
  open,
  filter,
  managePreview,
  editing,
  save,
}: OverviewProps) {
  const [weekly, setWeekly] = useState(200);
  const [example, setExample] = useState({ limit: 2000, warn: 80 });
  const data = executors.map((name, index) => ({
    name,
    color: colors[index % colors.length],
    usd: sum(api.filter((r) => r.executor === name).flatMap((r) => r.calls)).usd,
  }));
  const total = data.reduce((n, x) => n + x.usd, 0);
  const amount = costs.personal.teamApiCostUsd || total;
  const usage = custom ? Number(total > 0) : amount / weekly;
  const sub = works.filter((w) => w.runs.some((r) => r.subscription));
  const calls = costs.personal.personalSubscriptionCalls;
  const teamCalls = costs.teamSummary.personalSubscriptionCalls;
  const policies = costs.details?.budgets ?? [];
  const teams: Budget[] = policies
    .filter((b) => b.policy.scopeType === 'team')
    .map(({ policy, spend, editable }) => ({
      name: costs.details?.teams.find((t) => t.id === policy.scopeRefId)?.name ?? scopeLabel,
      limit: policy.monthlyLimit,
      warn: policy.warnThresholdPct,
      currency: policy.currency,
      spend,
      editable: editable && !!save,
      policy,
    }));
  const lead =
    teams.length === 1 ? costs.details?.teams.find((t) => t.id === teams[0]?.policy?.scopeRefId)?.leadName : undefined;
  const member = policies.find((b) => b.policy.scopeType === 'member');
  const preview = !teams.length;
  if (preview)
    teams.push({
      ...example,
      name: scopeLabel,
      currency,
      spend: costs.teamSummary.totalTeamApiCostUsd || amount,
      editable: managePreview || !!save,
    });
  const manage = teams.some((t) => t.editable);
  const subscriptionPct =
    (costs.personal as PersonalCostsResponse['personal'] & { subscriptionUsagePct?: number }).subscriptionUsagePct ??
    (calls || sub.length ? null : 0);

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
            {!custom && (
              <small>
                / 个人周预算 {money(weekly, currency)} · 已用 {percentage(amount, weekly)}%
              </small>
            )}
          </div>
          <div className="ip-meter ip-segments">
            {total ? (
              data.map((x) => (
                <i
                  key={x.name}
                  style={{ background: x.color, width: (100 * Math.min(1, usage) * x.usd) / total + '%' }}
                />
              ))
            ) : (
              <i style={{ width: Math.min(1, usage) * 100 + '%' }} />
            )}
          </div>
          <div className="ip-cost-bottom">
            {data.map((x) => (
              <button className="ip-bare ip-executor" key={x.name} onClick={() => filter(x.name)}>
                <span>
                  <i style={{ background: x.color }} />
                  {x.name}
                </span>
                <Meter ratio={x.usd / (total || 1)} tone={x.color} />
                <b>{money(x.usd, currency, true)}</b>
                <small>{percentage(x.usd, total)}%</small>
              </button>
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
          <Meter ratio={(subscriptionPct ?? 0) / 100} tone="var(--violet)" />
          <div className="ip-sub-list">
            {sub.map((w) => (
              <button key={w.id} onClick={() => open(w.id)}>
                {w.workKey ?? '—'} · 订阅执行明细 →
              </button>
            ))}
            {!sub.length && !calls && <small>本时段暂无使用个人订阅的执行</small>}
            <div data-testid="b14-team-sub-card">
              {(teamCalls > 0 || calls > 0) && (
                <small data-testid="b14-team-sub-calls">
                  个人 {calls} 次 · 所在团队 {teamCalls} 次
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
            {manage ? <button onClick={() => open('budget')}>调整预算</button> : <ReadOnly />}
          </div>
          {teams.map((t) => {
            const ratio = t.limit > 0 ? t.spend / t.limit : 0;
            return (
              <div key={t.policy ? t.policy.scopeType + t.policy.scopeRefId : 'example'}>
                <div className="ip-amount">
                  <span className="ip-number" data-testid="b14-team-api-cost">
                    {money(t.spend, t.currency, preview && t.spend > 0)}
                  </span>
                  <small>
                    / {money(t.limit, t.currency)} · {percentage(t.spend, t.limit)}%
                  </small>
                </div>
                <div className="ip-warning" style={{ '--threshold': t.warn + '%' } as CSSProperties}>
                  <Meter ratio={ratio} tone={ratio * 100 >= t.warn ? '#ea580c' : '#10b981'} />
                  <i />
                  <span>预警 {t.warn}%</span>
                </div>
                <div className="ip-between">
                  <span>
                    {t.name}
                    {preview && t.spend > 0 ? period : '本月'}
                  </span>
                  <b>
                    {t.limit >= t.spend ? '剩余' : '超出'} {money(Math.abs(t.limit - t.spend), t.currency)}
                  </b>
                </div>
              </div>
            );
          })}
          <small className="ip-cost-bottom">
            {preview
              ? '示例预算，仅供预览，尚未启用团队预警'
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
      {editing && (
        <BudgetDrawer
          weekly={weekly}
          currency={currency}
          lead={lead}
          teams={
            member
              ? [
                  ...teams,
                  {
                    name: '个人',
                    policy: member.policy,
                    editable: member.editable && !!save,
                    limit: member.policy.monthlyLimit,
                    warn: member.policy.warnThresholdPct,
                    currency: member.policy.currency,
                    spend: member.spend,
                  },
                ]
              : teams
          }
          save={save}
          close={() => open('')}
          apply={(week, team) => {
            setWeekly(week);
            if (team) setExample(team);
            open('');
          }}
        />
      )}
    </>
  );
}

function BudgetDrawer({
  lead,
  weekly,
  currency,
  teams,
  save,
  apply,
  close,
}: {
  weekly: number;
  currency: string;
  lead: string | undefined;
  teams: Budget[];
  save: OverviewProps['save'];
  apply: (week: number, team?: { limit: number; warn: number }) => void;
  close: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const title = '管理个人周预算与团队预算策略';
  async function submit(form: FormData) {
    if (pending) return;
    setPending(true);
    try {
      let example;
      for (const [index, t] of teams.entries()) {
        if (!t.editable) continue;
        const limit = Number(form.get('limit' + index)),
          warn = Number(form.get('warn' + index));
        if (!t.policy) {
          example = { limit, warn };
          continue;
        }
        if (save && (limit !== t.limit || warn !== t.warn))
          await save({ ...t.policy, monthlyLimit: limit, warnThresholdPct: warn });
      }
      apply(Number(form.get('weekly')), example);
    } catch {
      setError('保存失败，请检查预算上限和权限。');
      setPending(false);
    }
  }
  return (
    <SlideOverDrawer
      layout="panel"
      title={title}
      className="ip-budget-drawer"
      size="lg"
      onClose={close}
      closeDisabled={pending}
      heading={
        <div>
          <div className="ip-budget-badges">
            <span>预算与预警设置</span>
            <span>
              {lead
                ? '团队负责人 · ' + lead
                : teams.some((t) => t.editable && t.policy?.scopeType !== 'member')
                  ? '可管理团队预算'
                  : '团队预算只读'}
            </span>
          </div>
          <strong>{title}</strong>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        <div className="ip-budget-fields">
          <section>
            <b>
              <Wallet size={15} />
              个人周预算（仅含团队 API）
            </b>
            <label>
              个人每周提醒上限（{currency}）
              <Input name="weekly" type="number" min=".01" step=".01" required defaultValue={weekly} />
            </label>
            <small>仅用于本页个人成本追踪与进度展示，不影响个人订阅额度的使用。</small>
          </section>
          {teams.map((t, i) => (
            <section key={t.policy ? t.policy.scopeType + t.policy.scopeRefId : 'example'}>
              <b>
                <Users size={15} />
                {t.policy?.scopeType === 'member' ? '个人月预算' : '团队月预算（' + t.name + '）'}
                {t.editable ? <span>{t.policy ? '可管理' : '示例'}</span> : <ReadOnly />}
              </b>
              <label>
                月度预算上限（{t.currency}）
                <Input
                  name={'limit' + i}
                  disabled={!t.editable}
                  type="number"
                  min=".01"
                  step=".01"
                  required
                  defaultValue={t.limit}
                />
              </label>
              <label>
                {t.policy?.scopeType === 'member' ? '预警百分比' : '通知团队负责人阈值（%）'}
                <Input
                  name={'warn' + i}
                  disabled={!t.editable}
                  type="number"
                  min="1"
                  max={t.policy?.hardThresholdPct ?? 100}
                  required
                  defaultValue={t.warn}
                />
              </label>
              <small>
                {t.policy?.scopeType === 'member'
                  ? '个人月预算与每周提醒上限独立设置。'
                  : t.policy
                    ? '当 ' + t.name + ' 本月累计消耗达到该百分比时通知团队负责人。'
                    : '当前为示例预算，仅供本页预览，不会触发实际通知。'}
              </small>
            </section>
          ))}
          {error && <div role="alert">{error}</div>}
        </div>
        <footer>
          <small>个人订阅执行始终不计入以上金额预算</small>
          <Button type="button" disabled={pending} onClick={close}>
            取消
          </Button>
          <Button variant="primary" type="submit" disabled={pending}>
            {teams.some((t) => t.editable && t.policy) ? '保存' : '应用到本页'}
          </Button>
        </footer>
      </form>
    </SlideOverDrawer>
  );
}
