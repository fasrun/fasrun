import { formatCostDisplay, WORK_STATUS_META } from '@fasrun/ui';
import type { DetailedWorkModel, ExecutionDetailModel } from './types.js';

const avatarColors = [
  ['#E0F2FE', '#0369A1'],
  ['#E0E7FF', '#3730A3'],
  ['#FCE7F3', '#9D174D'],
  ['#DCFCE7', '#166534'],
  ['#DBEAFE', '#1E40AF'],
] as const;

export function Initiator({ name }: { name: string }) {
  // Keep the same palette entry across sorting, filtering and split preview.
  let hash = 0;
  for (const char of name) hash = (Math.imul(hash, 37) + char.charCodeAt(0)) >>> 0;
  const [background, color] = avatarColors[(hash >>> 5) % avatarColors.length] ?? avatarColors[0];
  return (
    <span className="wl-initiator">
      <span aria-hidden="true" className="wl-avatar" style={{ background, color }}>
        {Array.from(name)[0]}
      </span>
      <span>{name}</span>
    </span>
  );
}

export function rowData(work: DetailedWorkModel, run: ExecutionDetailModel | undefined, allowed: boolean) {
  const cents = allowed && run?.callMode === 'team_api' ? run.costCents : undefined;
  const cost =
    run?.callMode === 'personal_subscription'
      ? '订阅'
      : cents === undefined
        ? '—'
        : formatCostDisplay({ callMode: 'team_api', costCents: cents }).displayText;
  const steps = run?.steps.length ? run.steps : work.planSteps;
  const active = steps.findIndex((s) => s.status !== 'completed');
  const stage = steps.length
    ? (active === -1 ? '已完成' : (steps[active]?.name ?? '—')) +
      ' ' +
      (active === -1 ? steps.length : active + 1) +
      '/' +
      steps.length
    : '—';
  const shortStage =
    active < 0
      ? stage
      : {
          running: '执行',
          waiting_input: '等待',
          failed: '失败',
          cancelled: '取消',
          queued: '排队',
          pending: '待执行',
          waiting: '等待',
          completed: '完成',
        }[steps[active]?.status ?? 'pending'] +
        ' ' +
        (active + 1) +
        '/' +
        steps.length;
  const checks = work.reviewPrs.flatMap((pr) => pr.externalChecks);
  const failed = checks.filter((c) => c.status === 'failed').length;
  const passed = checks.filter((c) => c.status === 'passed').length;
  const check = failed
    ? '× ' + failed + ' 项未通过'
    : checks.length
      ? (passed === checks.length ? '✓ ' : '') + passed + '/' + checks.length
      : '—';
  return {
    work,
    run,
    steps,
    stage,
    shortStage,
    cents,
    cost,
    check,
    checkTone: failed ? 'bad' : checks.length && passed === checks.length ? 'good' : '',
  };
}
export type Row = ReturnType<typeof rowData>;
export function Badge({ work }: { work: DetailedWorkModel }) {
  const info = WORK_STATUS_META[work.status];
  return (
    <span
      className="wl-badge"
      data-fasrun-status-layer="work"
      data-fasrun-status={work.status}
      data-tone={info.tone}
      title={info.description}
    >
      {info.label}
    </span>
  );
}
