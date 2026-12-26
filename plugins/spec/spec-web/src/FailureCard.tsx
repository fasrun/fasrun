import { WorkDetailLink } from '@fasrun/ui';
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
  const stats = e?.diffStats as { additions?: unknown; deletions?: unknown } | undefined;
  const added = stats?.additions ?? e?.additions,
    removed = stats?.deletions ?? e?.deletions;
  const author = e?.commitAuthor ?? e?.author;
  const files = [
    ...new Set(
      [e?.matchedFiles, e?.suggestedTestFiles].flatMap((v) =>
        Array.isArray(v) ? v.filter((f): f is string => typeof f === 'string') : [],
      ),
    ),
  ];
  const lines = [d.affectedPath, typeof e?.log === 'string' ? e.log : undefined];
  return (
    <FailureCard
      title={trace && scenario ? scenario.split('.').pop() + (missing ? ' 缺少用例追溯' : ' 关联测试未通过') : d.title}
      source={[d.driftCode, branch, source].filter(Boolean).join(' · ')}
      scenario={scenario}
      description={d.summary}
      warning={missing}
      log={lines.filter(Boolean).join('\n')}
    >
      <div className="spec-evidence">
        {d.sourceKind === 'untracked_spec_change' ? (
          <>
            <strong>直接改动</strong> {typeof e?.commitSha === 'string' && <code>{e.commitSha}</code>}{' '}
            {typeof author === 'string' && <span>作者 · {author}</span>}
            {typeof added === 'number' && <b className="pass"> +{added}</b>}
            {typeof removed === 'number' && <b className="invalid"> -{removed}</b>}
            {Array.isArray(e?.touchedFiles) &&
              e.touchedFiles.map((path) =>
                typeof path === 'string' ? (
                  <p className="mono" key={path}>
                    {path}
                  </p>
                ) : null,
              )}
          </>
        ) : trace ? (
          <>
            <strong>
              {scenario} {missing ? '· 未匹配到场景用例标注' : '· 关联测试未通过'}
            </strong>
            {typeof e?.scannedTestFileCount === 'number' && <p>已扫描 {e.scannedTestFileCount} 个测试文件</p>}
            <p>请核对场景 ID 与 TC-* 标注。</p>
            {!!files.length && (
              <>
                建议检查
                {files.map((file) => (
                  <p className="mono" key={file}>
                    {file}
                  </p>
                ))}
              </>
            )}
          </>
        ) : (
          <div className="claim-grid">
            <div>
              <strong>现行规格声明（Spec Claim）</strong>
              <p>{typeof e?.specClaim === 'string' ? e.specClaim : (d.requirementId ?? '未提供声明')}</p>
            </div>
            <div>
              <strong>代码实际行为（Observed Behavior）</strong>
              <p>{typeof e?.observedBehavior === 'string' ? e.observedBehavior : d.summary}</p>
            </div>
          </div>
        )}
      </div>
      {d.fixWorkKey && (
        <WorkDetailLink className="pill pill-blue" workId={d.fixWorkKey}>
          修正中 · {d.fixWorkKey} ↗
        </WorkDetailLink>
      )}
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
