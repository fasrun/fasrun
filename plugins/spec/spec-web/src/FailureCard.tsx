import type { ReactNode } from 'react';
import { AlertTriangle } from '@fasrun/ui';
import type { SpecDriftFindingView } from './types.js';

export function FailureCard({
  title,
  scenario,
  source,
  description,
  log,
  warning,
  children,
}: {
  title: string;
  scenario?: string | null | undefined;
  source: string;
  description: string;
  log?: string | undefined;
  warning?: boolean;
  children?: ReactNode;
}) {
  return (
    <article className={'fail-callout' + (warning ? ' warn-type' : '')}>
      <header className="fail-callout-title">
        <strong>
          <AlertTriangle size={14} aria-hidden="true" />
          {title}
        </strong>
        {scenario && <span className={'pill mono ' + (warning ? 'pill-amber' : 'pill-red')}>{scenario}</span>}
      </header>
      <div className="fail-source">检测来源：{source}</div>
      <p className="fail-callout-desc">{description}</p>
      {log && <pre className="fail-log-box">{log}</pre>}
      {children && <div className="fail-actions">{children}</div>}
    </article>
  );
}

export function FindingCard({
  finding: d,
  branch,
  children,
}: {
  finding: SpecDriftFindingView;
  branch: string;
  children?: ReactNode;
}) {
  const e = d.evidence;
  const trace = d.sourceKind === 'missing_test_trace';
  const missing = trace && e?.reason !== 'test_failing';
  const source = trace ? '测试追溯' : d.sourceKind === 'periodic_agent_audit' ? '每周漂移核对' : '变更目录检查';
  const scenario = d.scenarioId;
  const lines = [
    typeof e?.log === 'string' ? e.log : undefined,
    typeof e?.commitSha === 'string' ? '提交 ' + e.commitSha : undefined,
    d.affectedPath,
    ...(Array.isArray(e?.touchedFiles) ? e.touchedFiles.filter((v) => typeof v === 'string') : []),
    ...(Array.isArray(e?.matchedFiles) ? e.matchedFiles.filter((v) => typeof v === 'string') : []),
    trace && scenario ? scenario + (missing ? ' · 未匹配到场景用例标注' : ' · 关联测试未通过') : undefined,
  ];
  return (
    <FailureCard
      title={trace && scenario ? scenario.split('.').pop() + (missing ? ' 缺少用例追溯' : ' 关联测试未通过') : d.title}
      source={[d.driftCode, branch, source].filter(Boolean).join(' · ')}
      scenario={scenario}
      description={d.summary}
      warning={missing}
      log={lines.filter(Boolean).join('\n')}
    >
      {d.fixWorkKey && <span title={d.fixWorkId ?? undefined}>修正工作 {d.fixWorkKey}</span>}
      {children}
      {e && Object.keys(e).length > 0 && (
        <details className="fail-evidence">
          <summary>原始证据</summary>
          <pre className="fail-log-box">{JSON.stringify(e, null, 2)}</pre>
        </details>
      )}
    </FailureCard>
  );
}
