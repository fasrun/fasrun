// Match stable evidence, not line numbers. Consume matches to preserve duplicate counts.
export function attribute(current, baseline) {
  const rest = baseline?.slice();
  const result = current.map((issue) => {
    const match = rest?.findIndex((old) => old.key === issue.key);
    if (match >= 0) rest.splice(match, 1);
    return { ...issue, attribution: !rest ? 'UNKNOWN' : match >= 0 ? 'PRE_EXISTING' : 'NEW' };
  });
  return result.concat((rest ?? []).map((old) => ({ ...old, attribution: 'RESOLVED' })));
}
export function summarize(findings) {
  const counts = { NEW: 0, PRE_EXISTING: 0, RESOLVED: 0, UNKNOWN: 0 };
  for (const f of findings) counts[f.attribution]++;
  return counts;
}
