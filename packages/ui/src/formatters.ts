// Formatting helpers enforcing 1.6 prototype rules: Chinese duration units, tabular numbers, and personal-subscription money hiding (SF-7 T001, D-1).

/** Formats millisecond duration with explicit Chinese units (e.g. "18 分 30 秒", "2 小时 5 分"). */
export function formatDurationChinese(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) return '0 秒';
  const totalSeconds = Math.floor(durationMs / 1000);
  if (totalSeconds === 0 && durationMs > 0) return '< 1 秒';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return minutes > 0 ? `${String(hours)} 小时 ${String(minutes)} 分` : `${String(hours)} 小时`;
  }
  if (minutes > 0) {
    return seconds > 0 ? `${String(minutes)} 分 ${String(seconds)} 秒` : `${String(minutes)} 分`;
  }
  return `${String(seconds)} 秒`;
}

export interface CostDisplayModel {
  readonly displayText: string;
  readonly showsMoney: boolean;
  readonly callMode: 'personal_subscription' | 'team_api';
}

/**
 * Formats execution cost/quota display (1.6 计数口径 & 3.6 界面规则):
 * - `personal_subscription` NEVER displays monetary amounts; shows personal subscription quota usage only.
 * - `team_api` formats monetary cost in CNY/USD cents with tabular numerals.
 */
export function formatCostDisplay(input: {
  readonly callMode: 'personal_subscription' | 'team_api';
  readonly costCents?: number | null;
  readonly quotaLabel?: string;
  readonly currencySymbol?: string;
}): CostDisplayModel {
  if (input.callMode === 'personal_subscription') {
    return {
      callMode: 'personal_subscription',
      showsMoney: false,
      displayText: input.quotaLabel ?? '个人订阅额度',
    };
  }
  const cents = input.costCents ?? 0;
  const symbol = input.currencySymbol ?? '¥';
  return {
    callMode: 'team_api',
    showsMoney: true,
    displayText: `${symbol}${(cents / 100).toFixed(2)}`,
  };
}
