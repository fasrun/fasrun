import type { DetailedWorkModel } from './types.js';
export const stageNames = ['接收', '澄清分级', '规格', '执行', '检查', '评审验收', '合并', '归档'];
export function repoLabel(path: string) {
  return path.split('/').at(-1) || '—';
}
export function relativeTime(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return minutes + ' 分钟前';
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前';
  if (minutes < 2880) return '昨天';
  return new Date(value).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}
export function specLabel(w: DetailedWorkModel) {
  switch (w.progress?.specLevel ?? w.launch?.specLevel) {
    case 'small':
      return '仅需求（小改动）';
    case 'clarify':
      return '先澄清';
    case 'standard':
      return '需求 + 设计 + 任务';
    default:
      return w.phase === 'front' && !w.progress?.total ? '待分级' : '—';
  }
}
export function stepStage(key: string) {
  if (/check_execution_scope|^ci\./.test(key)) return 4;
  if (/triage|clarif/.test(key)) return 1;
  if (/archive/.test(key)) return 7;
  if (/merge|open_code_pr/.test(key)) return 6;
  if (/spec|draft/.test(key)) return 2;
  if (/accept|review/.test(key)) return 5;
  if (/execut|implement/.test(key)) return 3;
  return -1;
}
export function gateWorkStatus(kind?: string): DetailedWorkModel['status'] | undefined {
  switch (kind) {
    case 'waiting_input':
    case 'needs_human':
    case 'spec_review':
      return kind;
    case 'acceptance':
      return 'pending_acceptance';
    case 'merge_approval':
      return 'pending_merge';
    case 'code_review':
      return 'pending_review';
  }
}

export function workStages(w: DetailedWorkModel) {
  const progress = w.progress;
  const names = stageNames.slice(
    0,
    progress?.endMode === 'clarify_only' ? 2 : progress?.endMode === 'spec_only' ? 3 : 8,
  );
  const active = stepStage(progress?.activeKey ?? '');
  const byStatus: Partial<Record<DetailedWorkModel['status'], number>> = {
    received: 0,
    clarifying: 1,
    specifying: 2,
    spec_review: 2,
    task_pending: 3,
    executing: 3,
    checking: 4,
    pending_review: 5,
    pending_acceptance: 5,
    pending_merge: 6,
  };
  const complete = w.status === 'completed';
  const queued = w.status === 'merge_queued';
  const approvalStage = queued
    ? progress?.gateKind === 'spec_review' || w.phase === 'front'
      ? 2
      : 6
    : ['pending_merge', 'pending_acceptance', 'spec_review', 'task_pending'].includes(w.status)
      ? byStatus[w.status]
      : undefined;
  const index =
    approvalStage ??
    (complete
      ? names.length - 1
      : progress?.failedChecks
        ? 4
        : active >= 0
          ? active
          : (byStatus[w.status] ?? (w.phase === 'execution' ? 3 : 1)));
  const current = Math.min(index, names.length - 1);
  const bad = !queued && (!!progress?.failedChecks || !!progress?.failed || w.lastExecutionFailed);
  const waiting = [
    'task_pending',
    'needs_human',
    'waiting_input',
    'spec_review',
    'pending_review',
    'pending_acceptance',
    'pending_merge',
    'paused',
  ].includes(w.status);
  const stages = names.map((name, i) => ({
    name,
    status:
      !queued && progress?.failedChecks && i === Math.min(4, names.length - 1) && w.status !== 'cancelled'
        ? 'failed'
        : complete || i < current
          ? 'completed'
          : i > current
            ? 'pending'
            : w.status === 'cancelled'
              ? 'cancelled'
              : bad
                ? 'failed'
                : waiting
                  ? 'waiting'
                  : 'running',
  }));
  const label = complete
    ? '已完成'
    : w.status === 'cancelled'
      ? '已取消'
      : w.status === 'task_pending'
        ? '任务待续'
        : names[current];
  return { stages, label, number: current + 1 + '/' + names.length };
}
