import type {
  ProactiveCalibrationSummary,
  ProactiveObservationRecord,
  ProactivePolicyRecord,
  ProactiveMode,
} from '@fasrun/plugin-orchestration-common';

const day = 86400000;
export function calibrate(
  items: readonly ProactiveObservationRecord[],
  team: ProactivePolicyRecord | undefined,
  ceiling: ProactiveMode,
  effective: ProactiveMode,
  now: number,
  orgPolicy?: ProactivePolicyRecord,
): ProactiveCalibrationSummary {
  const firstObservation = items.reduce((first, item) => Math.min(first, Date.parse(item.createdAt)), now);
  // A ceiling change starts a new observation window even for a long-running automatic team.
  const start =
    effective === 'observe' && team?.mode === 'auto'
      ? Math.max(firstObservation, orgPolicy ? Date.parse(orgPolicy.updatedAt) : firstObservation)
      : team
        ? Date.parse(team.updatedAt)
        : firstObservation;
  const observingDays = effective === 'observe' ? Math.max(0, Math.floor((now - start) / day)) : 0;
  let pendingCount = 0,
    convertedCount = 0,
    ignoredCount = 0,
    totalMatched = 0,
    cents = 0;
  const ignoreReasonBreakdown: Record<string, number> = {};
  for (const item of items) {
    const time = Date.parse(item.createdAt);
    if (time < now - 7 * day || time > now) continue;
    totalMatched++;
    const cost = item.payload?.triage?.estimatedCostUsd;
    if (typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 && Number.isSafeInteger(Math.round(cost * 100)))
      cents += Math.round(cost * 100);
    if (item.status === 'pending') pendingCount++;
    if (item.status === 'converted' && item.decidedBy !== 'system:proactive') convertedCount++;
    if (item.status === 'ignored') {
      ignoredCount++;
      const reason = item.decisionReason?.split('·')[0]?.trim();
      const key = reason && ['重复事件', '无需处理', '规则误判'].includes(reason) ? reason : '其他';
      ignoreReasonBreakdown[key] = (ignoreReasonBreakdown[key] ?? 0) + 1;
    }
  }
  const decisions = convertedCount + ignoredCount;
  const adoptionRate = decisions ? convertedCount / decisions : null;
  const blocker =
    effective !== 'observe'
      ? effective === 'auto'
        ? '已开启自动接收'
        : '请先开启观察模式'
      : ceiling !== 'auto'
        ? '组织接收上限尚未开启自动模式'
        : observingDays < 7
          ? '建议继续观察，满 7 天后再评估'
          : decisions < 5
            ? '近 7 天人工研判不足 5 条，请继续研判'
            : adoptionRate === null || adoptionRate < 0.7
              ? '人工采纳率未达 70%，建议根据忽略原因调整规则'
              : '';
  return {
    observingDays,
    windowDays: 7,
    totalMatched,
    pendingCount,
    convertedCount,
    ignoredCount,
    adoptionRate,
    ignoreReasonBreakdown,
    estimatedWeeklyCostUsd: cents / 100,
    readyForAuto: !blocker,
    recommendation: blocker || '已达到推荐标准，建议仅自动接收高置信度事件',
  };
}
