import { workStages } from './work-stages.js';
import {
  Button,
  Tag,
  UserAvatar,
  ExecutionSpinner,
  MessageSquare,
  formatCostDisplay,
  WORK_STATUS_META,
} from '@fasrun/ui';
import type { DetailedWorkModel, ExecutionDetailModel } from './types.js';

const colors = [
  'var(--fasrun-chart-1)',
  'var(--fasrun-chart-3)',
  'var(--fasrun-chart-4)',
  'var(--fasrun-chart-5)',
  'var(--fasrun-chart-2)',
];
export function repoColor(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length];
}
export function StatusGlyph({ status }: { status: string }) {
  const review = status.startsWith('pending') || status === 'spec_review';
  const wait = status === 'waiting_input';
  return (
    <svg
      aria-hidden="true"
      className="wl-glyph"
      data-state={status}
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {status === 'cancelled' ? (
        <g stroke="currentColor" strokeWidth="1.6" style={{ color: 'var(--fasrun-color-text-muted)' }}>
          <circle cx="8" cy="8" r="6" />
          <path d="m4 12 8-8" />
        </g>
      ) : status === 'completed' ? (
        <>
          <circle cx="8" cy="8" r="6.2" fill="var(--fasrun-color-success)" />
          <path d="m5.4 8.1 1.8 1.8 3.5-3.6" stroke="var(--fasrun-color-accent-contrast)" strokeWidth="1.6" />
        </>
      ) : (
        <>
          <circle
            cx="8"
            cy="8"
            r="6"
            stroke="currentColor"
            strokeWidth={wait ? 1.5 : 1.6}
            strokeDasharray={wait ? '2.5 2' : undefined}
            strokeLinecap="butt"
          />
          {status === 'paused' && <path d="M6.5 5.5v5m3-5v5" stroke="currentColor" strokeWidth="1.6" />}
          {status === 'needs_human' && (
            <>
              <path d="M8 5v3.2" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="8" cy="10.8" r="0.9" fill="currentColor" />
            </>
          )}
          {wait && <circle cx="8" cy="8" r="2.2" fill="var(--fasrun-color-warning)" />}
          {review && <path d="M8 2a6 6 0 0 1 6 6H8Z" fill="var(--fasrun-color-warning)" />}
          {status === 'executing' && (
            <path d="M8 2a6 6 0 1 1-6 6h6Z" fill="var(--fasrun-color-discovery)" opacity=".85" />
          )}
          {status === 'checking' && <circle cx="8" cy="8" r="2.6" stroke="currentColor" strokeWidth="1.5" />}
        </>
      )}
    </svg>
  );
}
export function Initiator({ name, memberId }: { name: string; memberId?: string | undefined }) {
  return (
    <span className="wl-initiator" title={name}>
      <UserAvatar decorative size="sidebar" name={name} memberId={memberId} />
      <span>{name}</span>
    </span>
  );
}

export function rowData(work: DetailedWorkModel, run: ExecutionDetailModel | undefined, allowed: boolean) {
  const mode = run?.callMode ?? work.callMode;
  const cents = allowed && mode === 'team_api' ? (run?.costCents ?? work.costCents) : undefined;
  const cost =
    mode === 'personal_subscription'
      ? '订阅'
      : cents === undefined
        ? '—'
        : formatCostDisplay({ callMode: 'team_api', costCents: cents }).displayText;
  const steps = run?.steps.length ? run.steps : work.planSteps;
  const { stages, label, number } = workStages(work);
  const stage = label + ' · ' + number;
  const shortStage = label + ' ' + number;
  const checks = work.reviewPrs.flatMap((pr) => pr.externalChecks);
  const total = work.progress?.checks ?? checks.length;
  const failed = work.progress?.failedChecks ?? checks.filter((c) => c.status === 'failed').length;
  const passed = work.progress?.passedChecks ?? checks.filter((c) => c.status === 'passed').length;
  const check = failed
    ? '× ' + failed + ' 项未通过'
    : total
      ? (passed === total ? '✓ ' : '') + passed + '/' + total
      : '—';
  return {
    work,
    run,
    steps,
    stages,
    number,
    stage,
    shortStage,
    cents,
    cost,
    check,
    checkTone: failed ? 'bad' : total && passed === total ? 'good' : '',
  };
}
export type Row = ReturnType<typeof rowData>;
export function Badge({ work, showIcon = false }: { work: DetailedWorkModel; showIcon?: boolean }) {
  const info = WORK_STATUS_META[work.status];
  return (
    <span
      className="wl-badge"
      data-fasrun-status-layer="work"
      data-fasrun-status={work.status}
      data-tone={info.tone}
      title={info.description}
    >
      {work.status === 'executing' && <ExecutionSpinner inline />}
      {showIcon && work.status === 'waiting_input' && <MessageSquare size={12} />}
      {info.label}
    </span>
  );
}

export function ResearchBadge({ work, open }: { work: DetailedWorkModel; open: () => void }) {
  const summary = work.autopilotSummary;
  if (!summary) return null;
  const metric = summary.bestMetric == null ? '' : ' · ' + summary.bestMetric + (summary.metricUnit ?? '');
  return (
    <Button
      type="link"
      size="sm"
      onClick={(e) => {
        e.stopPropagation();
        open();
      }}
    >
      自动探索 · {summary.keptAttempts}/{summary.totalAttempts} 保留{metric}
      {summary.pendingHumanMerge && <Tag color="orange">待拍板合入</Tag>}
    </Button>
  );
}
