import type { InsightRun } from '@fasrun/plugin-insight-common';

export const colors = [
  'var(--fasrun-chart-1)',
  'var(--fasrun-chart-2)',
  'var(--fasrun-chart-3)',
  'var(--fasrun-chart-4)',
  'var(--fasrun-chart-5)',
];
export const executorName = (key: string) =>
  /^(claude[ _-]?code|claude)$/i.test(key) ? 'Claude Code' : /^codex$/i.test(key) ? 'Codex' : key;
export const percentage = (part: number, whole: number) => (whole > 0 ? Math.round((part * 100) / whole) : 0);
export function money(amount: number, currency = 'USD', fixed = false) {
  const symbol = currency === 'CNY' ? '¥' : currency === 'USD' ? '$' : currency + ' ';
  return (
    symbol +
    amount.toLocaleString('en-US', {
      minimumFractionDigits: fixed || !Number.isInteger(amount) ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
}

// Cached input is a subset of prompt tokens. Older responses omit the breakdown.
type Call = InsightRun['calls'][number] & { cachedInput?: number; cacheSavingsUsd?: number };
export function sum(calls: Call[]) {
  let input = 0,
    cache = 0,
    output = 0,
    usd = 0,
    savings = 0;
  for (const c of calls) {
    input += c.input;
    cache += Math.min(c.input, Math.max(0, c.cachedInput ?? 0));
    output += c.output;
    usd += c.usd ?? 0;
    savings += c.cacheSavingsUsd ?? 0;
  }
  return { tokens: input + output, input, cache, output, usd, savings, hit: percentage(cache, input) };
}
