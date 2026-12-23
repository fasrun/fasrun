import type { SpecChange, SpecLifecycle } from '@fasrun/plugin-spec-common';
import { fieldText, Overlay, Close, Changes, ConfirmChange, type Submit } from './Lifecycle.js';
import { useEffect, useState } from 'react';
import { Copy, FileText } from '@fasrun/ui';
import type { SpecRequirementItem, SpecDriftFindingView } from './types.js';

export type InspectorTab = 'source' | 'tests' | 'drifts' | 'changes';

export function CopyButton({ text, preview = false }: { text: string; preview?: boolean }) {
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(''), 2200);
      return () => clearTimeout(timer);
    }
  }, [message]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage('已复制');
    } catch {
      setMessage('无法访问剪贴板，请手动复制');
    }
  }
  const label = preview ? '复制预览' : '复制路径';
  return (
    <>
      <button
        className={preview ? 'btn btn-outline btn-xs' : 'icon-btn'}
        title={label}
        aria-label={label}
        onClick={() => void copy()}
      >
        <Copy size={13} />
        {preview && label}
      </button>
      <span role="status" className="copy-status">
        {message}
      </span>
    </>
  );
}

export function SpecInspector({
  spec,
  drifts,
  initial,
  close,
  submit,
  lifecycle,
  edit,
  fix,
}: {
  spec: SpecRequirementItem;
  drifts: readonly SpecDriftFindingView[];
  initial: InspectorTab;
  close: () => void;
  submit: Submit | undefined;
  lifecycle: SpecLifecycle | undefined;
  edit: () => void;
  fix: (d: SpecDriftFindingView) => void;
}) {
  const [tab, setTab] = useState(initial);
  const [source, setSource] = useState(false);
  const [delta, setDelta] = useState<SpecChange>();
  const report = lifecycle?.reports.find((r) => r.capability === spec.capability);
  const links =
    lifecycle?.changes.filter(
      (c) => c.request?.requirementId === spec.id && c.request.capability === spec.capability,
    ) ?? [];
  const failed = report?.results.filter((r) => !r.passed && spec.scenarios.some((sc) => sc.id === r.scenarioId)) ?? [];
  const open = drifts.filter((d) => d.status === 'open');
  const checked = spec.scenarios.every((sc) => sc.traceStatus !== 'unchecked');
  const missing = spec.scenarios.filter((sc) =>
    sc.traceStatus ? ['missing', 'failing'].includes(sc.traceStatus) : !sc.tracedTestIds.length,
  );
  const count = checked ? spec.scenarios.length - missing.length : 0;
  const gaps = open.some((d) => d.sourceKind === 'missing_test_trace') ? [] : missing;
  const markdown =
    spec.body !== undefined
      ? [
          '### Requirement: ' + spec.id + ' ' + spec.title,
          spec.body,
          ...spec.scenarios.map((sc) => '#### Scenario: ' + sc.id + ' ' + sc.title + '\n' + (sc.body ?? '')),
        ].join('\n\n')
      : [
          '# ' + spec.id + ' ' + spec.title,
          ...spec.scenarios.map((sc) =>
            [
              '## ' + sc.id + ' ' + sc.title,
              '- GIVEN ' + sc.given,
              '- WHEN ' + sc.when,
              '- THEN ' + sc.then,
              '- 用例 ' + (sc.tracedTestIds.join(', ') || '未关联'),
            ].join('\n'),
          ),
        ].join('\n\n');
  const tabs = {
    source: '规格与场景 (' + spec.scenarios.length + ')',
    tests: '测试用例追溯 ' + (checked ? count + '/' + spec.scenarios.length : '—'),
    drifts: '失败与异常项 ' + (failed.length + open.length + gaps.length),
    changes: '进行中变更与 PR',
  };
  const base = {
    revision: lifecycle?.revision ?? '',
    repo: spec.repo,
    capability: spec.capability,
    requirementId: spec.id,
    confirmed: true as const,
  };
  return (
    <Overlay close={close} label="规格与追溯检查器">
      <header className="drawer-header">
        <div className="drawer-header-top">
          <div>
            <div className="drawer-sub-row">
              <span className="pill pill-blue">{spec.id}</span>
              {spec.repo} · {spec.capabilityLabel}
            </div>
            <h2 className="drawer-title">{spec.title}</h2>
          </div>
          <Close onClick={close} />
        </div>
        <div className="drawer-tabs">
          {(Object.keys(tabs) as InspectorTab[]).map((k) => (
            <button
              key={k}
              className={'drawer-tab ' + (k === tab ? 'active' : '')}
              aria-pressed={k === tab}
              onClick={() => setTab(k)}
            >
              {tabs[k]}
            </button>
          ))}
        </div>
      </header>
      <div className="drawer-body" key={tab}>
        {tab === 'source' && (
          <>
            <div className="source-preview-bar">
              <span className="source-path-wrap mono">
                <FileText size={14} />
                {spec.specPath}
                <CopyButton text={spec.specPath} />
              </span>
              <div className="source-bar-actions">
                <div className="segmented">
                  {['预览', '源码'].map((name, i) => (
                    <button
                      key={name}
                      className={'segmented-btn ' + (source === !!i ? 'active' : '')}
                      aria-pressed={source === !!i}
                      onClick={() => setSource(!!i)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <CopyButton text={markdown} preview />
              </div>
            </div>
            {source ? (
              <pre className="code-view" aria-label="当前需求 Markdown 片段">
                {markdown.split('\n').map((line, i) => (
                  <span key={i} className="code-line">
                    <span>{i + 1}</span>
                    {line}
                  </span>
                ))}
              </pre>
            ) : (
              <>
                <section className="d-card">
                  <h3 className="d-card-title">
                    {spec.id} · {spec.title}
                  </h3>
                  <p>{spec.body}</p>
                </section>
                {spec.scenarios.map((sc) => (
                  <article key={sc.id} className="d-card">
                    <div className="drawer-header-top">
                      <strong>
                        {sc.id} {sc.title}
                      </strong>
                      <button className="btn btn-outline btn-xs" onClick={() => setTab('tests')}>
                        {!checked
                          ? '未核对（—）'
                          : sc.traceStatus === 'failing'
                            ? '追溯用例失败'
                            : missing.includes(sc)
                              ? '缺失追溯'
                              : '已追溯' + (sc.tracedTestIds.length ? ' ' + sc.tracedTestIds.length : '')}
                      </button>
                    </div>
                    {(sc.body ?? ['GIVEN ' + sc.given, 'WHEN ' + sc.when, 'THEN ' + sc.then].join('\n'))
                      .split('\n')
                      .map((line, i) => {
                        const match = /^\s*[-*]?\s*\**(GIVEN|WHEN|THEN|AND)\**\s*(.*)/i.exec(line);
                        return match ? (
                          <div className="bdd-row" key={i}>
                            <span className={'bdd-kw ' + match[1]!.toLowerCase()}>{match[1]}</span>
                            {match[2]}
                          </div>
                        ) : (
                          <p key={i}>{line}</p>
                        );
                      })}
                  </article>
                ))}
              </>
            )}
          </>
        )}
        {tab === 'tests' && (
          <>
            <div className="source-preview-bar">
              {checked
                ? '已追溯 ' + count + ' / ' + spec.scenarios.length + ' 个业务场景'
                : '未核对（—） · 请执行漂移核对'}
              {report && <span>主干运行 · {new Date(report.runAt).toLocaleString('zh-CN')}</span>}
            </div>
            {spec.scenarios.map((sc) => {
              const result = report?.results.find((r) => r.scenarioId === sc.id);
              return (
                <section key={sc.id} className="d-card">
                  <h3 className="d-card-title">
                    {sc.id} · {sc.title}
                  </h3>
                  <p>{result ? (result.passed ? '主干通过' : '主干失败') : '主干结果未采集'}</p>
                  {sc.testFiles?.map((f) => (
                    <code key={f}>{f}</code>
                  ))}
                  {sc.tracedTestIds.map((tc) => (
                    <div key={tc} className="drawer-header-top">
                      <code>{tc}</code>
                      {submit && /^TC-[A-Z]+-\d{3}$/.test(tc) && (
                        <button
                          className="btn btn-danger-soft btn-xs"
                          onClick={() => setDelta({ ...base, operation: 'unbind', scenarioId: sc.id, testCaseId: tc })}
                        >
                          解绑
                        </button>
                      )}
                    </div>
                  ))}
                  {submit && (
                    <form
                      className="bind-tc-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const data = new FormData(e.currentTarget);
                        setDelta({
                          ...base,
                          operation: 'bind',
                          scenarioId: sc.id,
                          testCaseId: fieldText(data, 'tc'),
                          testFile: fieldText(data, 'file'),
                          testFn: fieldText(data, 'fn'),
                        });
                      }}
                    >
                      <input
                        required
                        className="input"
                        name="tc"
                        aria-label="用例编号"
                        placeholder="TC-ORD-001"
                        pattern="TC-[A-Z]+-[0-9]{3}"
                      />
                      <input required className="input" name="file" aria-label="测试文件" placeholder="测试文件" />
                      <input required className="input" name="fn" aria-label="测试函数" placeholder="测试函数" />
                      <button className="btn btn-primary btn-sm">绑定</button>
                    </form>
                  )}
                </section>
              );
            })}
          </>
        )}
        {tab === 'drifts' && (
          <>
            {failed.map((r) => (
              <article key={r.scenarioId} className="d-card">
                <strong>{r.scenarioId} · 主干失败</strong>
                <pre className="code-view">{r.diagnostic ?? '无诊断信息'}</pre>
              </article>
            ))}
            {gaps.map((sc) => (
              <article className="d-card" key={sc.id}>
                {sc.id} · {sc.title} · {sc.traceStatus === 'failing' ? '追溯用例失败' : '缺失用例追溯'}
              </article>
            ))}
            {!failed.length && !drifts.length && !gaps.length && <div className="empty">暂无失败或异常记录</div>}
            {drifts.map((d) => (
              <article className="d-card" key={d.id}>
                <strong>{d.title}</strong>
                <p>{d.summary}</p>
                <code>{d.affectedPath}</code>
                {d.evidence && <pre className="code-view">{JSON.stringify(d.evidence, null, 2)}</pre>}
                {d.fixWorkId}
              </article>
            ))}
          </>
        )}
        {tab === 'changes' && <Changes items={links} />}
      </div>
      <footer className="drawer-footer">
        <div>
          {open[0] && (
            <button className="btn btn-outline" onClick={() => fix(open[0]!)}>
              查看漂移
            </button>
          )}
        </div>
        <div className="row-actions-cell">
          <button className="btn btn-outline" onClick={close}>
            关闭
          </button>
          {submit && (
            <button className="btn btn-primary" onClick={edit}>
              编辑规格
            </button>
          )}
        </div>
      </footer>
      {delta && submit && (
        <ConfirmChange delta={delta} submit={submit} cancel={() => setDelta(undefined)} done={close} />
      )}
    </Overlay>
  );
}
