import { aggregate, codes } from './exit-code.mjs';
import { summarize } from './failure-attribution.mjs';
import { stages } from './check-runner.mjs';

export function report(target, baseline, changes, snapshots, selected) {
  const checks = stages.map((name) => {
    const rows = selected.flatMap((n) => snapshots[n].checks.filter((row) => row.name === name && row.required));
    return { name, required: rows.length > 0, status: rows.length ? aggregate(rows) : 'NOT_REQUIRED' };
  });
  const findings = selected.flatMap((name) => snapshots[name].findings);
  const counts = summarize(findings);
  const status = aggregate(checks);
  const effectiveTier = selected
    .map((n) => snapshots[n].effectiveTier)
    .sort()
    .at(-1);
  const fresh = findings.filter((f) => f.attribution === 'NEW');
  return {
    mode: 'D',
    target,
    status,
    exitCode: codes[status],
    baseline,
    requestedTier: snapshots[selected[0]].requestedTier,
    effectiveTier,
    scannedFiles: selected.reduce((n, key) => n + snapshots[key].scannedFiles, 0),
    counts,
    newViolations: counts.NEW,
    unknownAttributions: counts.UNKNOWN,
    privateComponents: 'UNKNOWN',
    cssPollutionDelta: findings.some((f) => f.check === 'CSS Isolation' && f.attribution === 'UNKNOWN')
      ? 'UNKNOWN'
      : fresh.filter((f) => f.check === 'CSS Isolation').length,
    checks,
    changes,
    snapshots,
  };
}
export function markdown(r) {
  const lines = [
    '# UI Guard 执行报告',
    'Mode D · target ' + r.target + ' · ' + r.status,
    '请求/实际验证等级 ' + r.requestedTier + ' / ' + r.effectiveTier,
  ];
  if (r.reason) lines.push(r.reason);
  for (const [key, value] of Object.entries(r.baseline)) lines.push(key + ' ' + value);
  lines.push(
    '扫描文件数 ' + r.scannedFiles + ' / 新增违规数 ' + r.newViolations + ' / UNKNOWN 归因数 ' + r.unknownAttributions,
    '新增私造组件 ' + r.privateComponents + ' / CSS 污染增量 ' + r.cssPollutionDelta,
    Object.entries(r.counts)
      .map(([k, v]) => k + ' ' + v)
      .join(' · '),
    '',
    '| 检查 | 结果 |',
    '| --- | --- |',
  );
  for (const c of r.checks) lines.push('| ' + c.name + ' | ' + c.status + ' |');
  for (const [name, snapshot] of Object.entries(r.snapshots)) {
    lines.push('', '## ' + name + (snapshot.selected ? '' : ' (diagnostic)') + ' · ' + snapshot.status);
    for (const f of snapshot.findings)
      lines.push('- ' + f.attribution + ' ' + f.path + ' ' + f.check + ' ' + f.message);
    for (const c of snapshot.checks ?? [])
      if (c.status === 'BLOCKED' || c.status === 'ERROR') lines.push('- ' + c.name + ' ' + c.summary);
  }
  lines.push('', '最终退出码 ' + r.exitCode);
  return lines.join('\n');
}
