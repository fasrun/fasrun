import type { InsightWork } from '@fasrun/plugin-insight-common';
export const hours = (a: string, b: string) => Math.max(0, (Date.parse(b) - Date.parse(a)) / 3600000);
export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) + '%' : '—');
export function waitHours(work: InsightWork) {
  // Overlapping review and approval requests must not double-count the same hour.
  let last = Date.parse(work.created),
    ms = 0;
  for (const t of [...work.tasks].sort((a, b) => a.time.localeCompare(b.time))) {
    if (!t.end) continue;
    const end = Math.min(Date.parse(t.end), Date.parse(work.updated));
    ms += Math.max(0, end - Math.max(last, Date.parse(t.time)));
    last = Math.max(last, end);
  }
  return ms / 3600000;
}
export function stage(key: string) {
  if (/merge/.test(key)) return '合并';
  if (/archive/.test(key)) return '归档';
  if (/check|ai_review|test/.test(key)) return '检查';
  if (/review|accept|gate/.test(key)) return '评审验收';
  if (/triage|clarif/.test(key)) return '澄清分级';
  if (/spec|design|plan/.test(key)) return '规格';
  if (/intake|receive/.test(key)) return '接收';
  return '执行';
}
export const checks = (w: InsightWork) =>
  w.steps.filter((s) => stage(s.key) === '检查' && ['failed', 'completed'].includes(s.status));
export function fixes(w: InsightWork) {
  const failed = checks(w).filter((s) => s.status === 'failed');
  const starts = w.runs.map((r) => r.started).sort();
  return new Set(failed.map((f) => starts.find((d) => d >= f.end)).filter(Boolean)).size;
}
export function metrics(done: InsightWork[]) {
  const checked = done.filter((w) => checks(w).length);
  const first = checked.filter((w) => checks(w)[0]?.status === 'completed' && !fixes(w));
  const merged = done.filter((w) => w.steps.some((s) => stage(s.key) === '合并' && s.status === 'completed'));
  return {
    done,
    checked,
    first,
    merged,
    cycle: mean(done.map((w) => hours(w.created, w.updated))),
    wait: mean(done.map(waitHours)),
    repairs: mean(checked.map(fixes)),
    pass: pct(first.length, checked.length),
  };
}
