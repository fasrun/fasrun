import {
  TabBar,
  Button,
  Input,
  Drawer,
  Copy,
  FileText,
  Check,
  Plus,
  Eye,
  ArrowRight,
  X,
  AlertTriangle,
} from '@fasrun/ui';
import { FailureCard, FindingCard } from './FailureCard.js';
import { traceGaps } from './trace-gaps.js';
import type { SpecChange, SpecChangeView, SpecLifecycle } from '@fasrun/plugin-spec-common';
import { Archive, WorkLink, fieldText, Changes, ConfirmChange, type Submit } from './Lifecycle.js';
import { useEffect, useState } from 'react';
import type { SpecWebActions, SpecRequirementItem, SpecDriftFindingView, SpecScenarioItem } from './types.js';

export type InspectorTab = 'source' | 'tests' | 'drifts' | 'changes';

function dateLabel(value: string, withTime = false) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  const n = (x: number) => String(x).padStart(2, '0');
  return (
    n(date.getMonth() + 1) +
    '-' +
    n(date.getDate()) +
    (withTime ? ' ' + n(date.getHours()) + ':' + n(date.getMinutes()) : '')
  );
}
function CodeIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="m8 6-6 6 6 6m8-12 6 6-6 6" />
    </svg>
  );
}
function Steps({ sc }: { sc: SpecScenarioItem }) {
  return (
    <div className="bdd-grid">
      {(sc.body ?? ['GIVEN ' + sc.given, 'WHEN ' + sc.when, 'THEN ' + sc.then].join('\n'))
        .split('\n')
        .map((line, i) => {
          const match = /^\s*[-*]?\s*\**(GIVEN|WHEN|THEN|AND)\**\s*(.*)/i.exec(line);
          return match ? (
            <div className="bdd-row" key={i}>
              <span className={'bdd-kw ' + match[1]!.toLowerCase()}>{match[1]}</span>
              <span>{match[2]}</span>
            </div>
          ) : (
            line.trim() && <p key={i}>{line}</p>
          );
        })}
    </div>
  );
}
function CopyButton({ text }: { text: string }) {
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
  const label = message === '已复制' ? message : '复制预览';
  return (
    <>
      <Button
        variant="rimless"
        embedded
        className="btn btn-outline btn-sm"
        title={label}
        aria-label={label}
        onClick={() => void copy()}
      >
        <Copy size={13} />
        {label}
      </Button>
      <span role="status" className="copy-status">
        {message}
      </span>
    </>
  );
}

export function SpecInspector({
  spec,
  workflow,
  branch = '默认分支',
  archive,
  modifying,
  passed,
  drifts,
  initial,
  close,
  submit,
  lifecycle,
  edit,
  fix,
  loadDesigns,
  confirmFix,
}: {
  spec: SpecRequirementItem;
  workflow: string | undefined;
  branch: string | undefined;
  archive: SpecChangeView | undefined;
  modifying: string | undefined;
  passed: boolean;
  drifts: readonly SpecDriftFindingView[];
  initial: InspectorTab;
  close: () => void;
  submit: Submit | undefined;
  lifecycle: SpecLifecycle | undefined;
  edit: () => void;
  loadDesigns: SpecWebActions['archivedDesigns'];
  confirmFix: ((d: SpecDriftFindingView) => void) | undefined;
  fix: (d: SpecDriftFindingView) => void;
}) {
  const [tab, setTab] = useState(initial);
  const [source, setSource] = useState(false);
  const [delta, setDelta] = useState<SpecChange>();
  const report = lifecycle?.reports.find((r) => r.repo === spec.repo && r.capability === spec.capability);
  const links =
    lifecycle?.changes.filter(
      (c) =>
        c.request?.repo === spec.repo &&
        c.request.requirementId === spec.id &&
        c.request.capability === spec.capability,
    ) ?? [];
  const active = links.filter((c) => !['archived', 'rejected'].includes(c.status));
  const bindings = links
    .filter((c) => c.status === 'archived')
    .flatMap((c) => {
      const req = c.request;
      if (req?.operation === 'bind')
        return [{ id: req.scenarioId, tc: req.testCaseId, file: req.testFile, fn: req.testFn }];
      if (req?.operation === 'edit' || req?.operation === 'create')
        return req.scenarios.flatMap((sc) =>
          sc.testFile && sc.testFn ? [{ id: sc.id, tc: '', file: sc.testFile, fn: sc.testFn }] : [],
        );
      return [];
    });
  const cases = spec.scenarios.map((sc) => {
    const files = sc.testFiles ?? [];
    const mapped = bindings.filter(
      (b) => b.id === sc.id && files.includes(b.file) && (!b.tc || sc.tracedTestIds.includes(b.tc)),
    );
    const result = report?.results.find((r) => r.scenarioId === sc.id);
    return { sc, files, mapped, result };
  });
  function trace(id: string) {
    setTab('tests');
    requestAnimationFrame(() => document.getElementById('trace-' + id)?.focus());
  }
  const change = active.find((c) => c.layers.some((l) => l.prUrl));
  const changeLink = change && (
    <Button variant="rimless" embedded className="btn btn-xs btn-secondary" onClick={() => setTab('changes')}>
      查看 {change.workKey ?? '—'} 变更 PR
    </Button>
  );
  const bindingLink = (id: string) =>
    submit &&
    cases.some((c) => c.sc.id === id) && (
      <Button variant="primary" embedded className="btn btn-xs btn-primary" onClick={() => trace(id)}>
        前往绑定 TC-* 用例
      </Button>
    );
  const failed = report?.results.filter((r) => !r.passed && spec.scenarios.some((sc) => sc.id === r.scenarioId)) ?? [];
  const open = drifts.filter((d) => d.status === 'open');
  const checked = spec.scenarios.every((sc) => sc.traceStatus !== 'unchecked');
  const { missing, gaps } = traceGaps(spec, open);
  const count = checked ? spec.scenarios.length - missing.length : 0;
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
  const total = spec.scenarios.length;
  const issues = failed.length + open.length + gaps.length;
  const ratio = checked && total ? count + '/' + total : '—';
  const traceTone = ratio === '—' ? 'neutral' : missing.length ? 'amber' : 'green';
  const tabs = {
    source: '规格与场景 (' + spec.scenarios.length + ')',
    tests: (
      <>
        测试用例追溯 <span className={'pill tabular pill-' + traceTone}>{ratio}</span>
      </>
    ),
    drifts: (
      <>
        失败与异常项 <span className={'pill tabular pill-' + (issues ? 'red' : 'green')}>{issues}</span>
      </>
    ),
    changes: '变更与设计脉络',
  };
  const base = {
    revision: lifecycle?.revision ?? '',
    repo: spec.repo,
    capability: spec.capability,
    requirementId: spec.id,
    confirmed: true as const,
  };
  return (
    <Drawer
      mask
      footer={null}
      layout="panel"
      size="lg"
      className="drawer"
      onClose={close}
      title="规格与追溯检查器"
      heading={
        <div>
          <div className="drawer-sub-row">
            <span className="pill pill-neutral mono">现行 · {branch}</span>
            <span className="pill pill-blue mono">{spec.id}</span>
            {modifying && <span className="pill pill-orange">{modifying}</span>}
            {issues ? (
              <span className="pill pill-red">{issues} 项失败/异常</span>
            ) : passed && checked ? (
              <span className="pill pill-green">全部通过</span>
            ) : (
              <span className="pill pill-neutral">{workflow ?? (checked ? '主干未采集' : '未核对')}</span>
            )}
          </div>
          <h2 className="drawer-title">
            {spec.id} {spec.title}
          </h2>
        </div>
      }
    >
      <TabBar label="规格详情" className="drawer-tabs" variant="drawer" selectionMode="toggle">
        {(Object.keys(tabs) as InspectorTab[]).map((k) => (
          <TabBar.Item
            key={k}
            className={'drawer-tab ' + (k === tab ? 'active' : '')}
            selected={k === tab}
            onClick={() => setTab(k)}
          >
            {tabs[k]}
          </TabBar.Item>
        ))}
      </TabBar>
      <div className="drawer-body" key={tab}>
        {tab === 'source' && (
          <>
            <div className="source-preview-bar">
              <span className="source-path-wrap mono">
                <FileText size={14} />
                {spec.specPath}
              </span>
              <div className="source-bar-actions">
                <div className="segmented">
                  {['渲染视图', 'Markdown 源码'].map((name, i) => (
                    <Button
                      variant="rimless"
                      embedded
                      key={name}
                      className={'segmented-btn ' + (source === !!i ? 'active' : '')}
                      aria-pressed={source === !!i}
                      onClick={() => setSource(!!i)}
                    >
                      {i ? <CodeIcon /> : <Eye size={13} />} {name}
                    </Button>
                  ))}
                </div>
                <CopyButton text={markdown} />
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
                {issues > 0 && (
                  <section className="d-card issue-notice">
                    <div className="scenario-heading">
                      <strong>
                        <AlertTriangle size={14} />{' '}
                        {failed.length ? '主干测试失败' : (open[0]?.title ?? '场景追溯异常')}
                      </strong>
                      <Button
                        variant="rimless"
                        embedded
                        className="btn btn-outline btn-xs"
                        onClick={() => setTab('drifts')}
                      >
                        查看完整诊断日志 →
                      </Button>
                    </div>
                    {failed[0]?.diagnostic ?? open[0]?.summary ?? gaps[0]?.id}
                  </section>
                )}
                <section className="d-card spec-description">
                  <h3 className="d-card-title">规格说明与来源</h3>
                  <p>{spec.body}</p>
                  <div className="spec-origin">
                    <div>
                      来源工作：
                      <strong>
                        {archive ? (
                          <>
                            <WorkLink workKey={archive.workKey} /> {archive.title}（已归档）
                          </>
                        ) : (
                          '暂无关联工作'
                        )}
                      </strong>
                    </div>
                    <div>
                      最近修改：
                      {archive
                        ? (archive.workKey ?? '—') + ' 归档 · ' + dateLabel(archive.updatedAt)
                        : '暂无变更记录'}{' '}
                      · 仓库 <span className="mono">{spec.repo}</span>
                    </div>
                  </div>
                </section>
                <div className="scene-tools">
                  <span>
                    场景 ({total}) ·{' '}
                    {report
                      ? '测试结果取 ' + branch + ' 最近一次运行 (' + dateLabel(report.runAt, true) + ')'
                      : workflow
                        ? '仓库 ' + workflow + ' · 尚无逐场景报告'
                        : '暂无主干测试报告'}
                  </span>
                  <Button variant="rimless" embedded className="btn btn-xs btn-ghost" onClick={() => setTab('tests')}>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path d="M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2" />
                    </svg>
                    管理用例追溯 ({ratio}) <ArrowRight size={13} />
                  </Button>
                </div>
                {cases.map(({ sc, files, mapped, result }) => (
                  <article
                    key={sc.id}
                    className={
                      'd-card scenario-card ' +
                      (result?.passed === false
                        ? 'failed'
                        : !checked
                          ? 'unchecked'
                          : missing.includes(sc)
                            ? 'missing'
                            : '')
                    }
                  >
                    <div className="scenario-heading">
                      <strong>
                        <span className="mono">{sc.id}</span> · {sc.title}
                      </strong>
                      <div className="case-tags">
                        {!checked || !sc.tracedTestIds.length ? (
                          <Button
                            variant="rimless"
                            embedded
                            className={'tc-pill ' + (!checked ? 'unchecked' : missing.includes(sc) ? 'missing' : '')}
                            onClick={() => trace(sc.id)}
                          >
                            {!checked ? '未核对（—）' : missing.includes(sc) ? '缺失用例追溯 →' : '已追溯'}
                          </Button>
                        ) : (
                          sc.tracedTestIds.map((tc) => (
                            <Button
                              variant="rimless"
                              embedded
                              className="tc-pill mono"
                              key={tc}
                              onClick={() => trace(sc.id)}
                            >
                              <Check size={12} />
                              {tc}
                            </Button>
                          ))
                        )}
                      </div>
                    </div>
                    <Steps sc={sc} />
                    <div className="sc-foot">
                      {files.length ? (
                        <span className="mono" title={files.join('、')}>
                          <CodeIcon />
                          {files[0]?.split('/').pop()}
                          {mapped.find((b) => b.file === files[0])?.fn &&
                            ' · ' + mapped.find((b) => b.file === files[0])?.fn}
                          {files.length > 1 ? ' (+' + (files.length - 1) + ')' : ''}
                        </span>
                      ) : (
                        <span>{checked ? '尚未绑定 TC-* 自动化测试用例' : '测试追溯未核对'}</span>
                      )}
                      {result ? (
                        <strong className={result.passed ? 'ok' : 'fail'}>
                          {result.passed ? <Check size={13} /> : <X size={13} />}
                          {result.passed ? '通过' : '未通过'} · {branch}
                        </strong>
                      ) : (
                        <span>{workflow ? '暂无场景报告' : '主干结果未采集'}</span>
                      )}
                    </div>
                  </article>
                ))}
              </>
            )}
          </>
        )}
        {tab === 'tests' && (
          <>
            <div className="trace-summary">
              {checked && total ? (
                <>
                  已追溯{' '}
                  <strong>
                    {count} / {total}
                  </strong>{' '}
                  个业务场景（覆盖率 <strong>{Math.round((count / total) * 100)}%</strong>）
                </>
              ) : checked ? (
                '暂无业务场景'
              ) : (
                '未核对（—） · 请执行漂移核对'
              )}
              {submit && ' · 绑定或解绑用例需经审批，合并并同步仓库后生效'}
            </div>
            {cases.map(({ sc, result, files, mapped }) => {
              const run =
                result && report
                  ? '最近运行' +
                    (result.passed ? '通过' : '失败') +
                    '（' +
                    branch +
                    '） · ' +
                    dateLabel(report.runAt, true)
                  : workflow
                    ? '仓库 ' + workflow + ' · 暂无场景报告'
                    : '主干结果未采集';
              return (
                <section key={sc.id} id={'trace-' + sc.id} tabIndex={-1} className="d-card trace-card">
                  <div className="scenario-heading">
                    <strong>
                      <span className="mono">{sc.id}</span> · {sc.title}
                    </strong>
                    <span className={'pill pill-' + (!checked ? 'neutral' : missing.includes(sc) ? 'amber' : 'green')}>
                      {!checked
                        ? '未核对'
                        : missing.includes(sc)
                          ? sc.traceStatus === 'failing'
                            ? '追溯失败'
                            : '缺失追溯'
                          : sc.tracedTestIds.length
                            ? '已追溯 (' + sc.tracedTestIds.length + ')'
                            : '已追溯'}
                    </span>
                  </div>
                  <Steps sc={sc} />
                  {!sc.tracedTestIds.length && <span className="trace-caption">{run}</span>}
                  {files.length > 0 && (!sc.tracedTestIds.length || files.length > 1) && (
                    <code>{files.join('、')}</code>
                  )}
                  {sc.tracedTestIds.map((tc) => {
                    const binding =
                      mapped.find((b) => b.tc === tc) ?? (sc.tracedTestIds.length === 1 ? mapped[0] : undefined);
                    const file = binding?.file ?? (files.length === 1 ? files[0] : undefined);
                    return (
                      <div key={tc} className={'tc-item-row ' + (result?.passed === false ? 'failed' : '')}>
                        <div>
                          <div className="mono">
                            <strong>{tc}</strong>
                            {file && ' · ' + file}
                            {binding && ' :: ' + binding.fn}
                          </div>
                          <div className="trace-caption">{run}</div>
                        </div>
                        {submit && /^TC-[A-Z]+-\d{3}$/.test(tc) && (
                          <Button
                            variant="rimless"
                            embedded
                            className="btn btn-icon btn-ghost btn-xs"
                            aria-label={'解绑 ' + tc}
                            title="解绑用例"
                            onClick={() =>
                              setDelta({ ...base, operation: 'unbind', scenarioId: sc.id, testCaseId: tc })
                            }
                          >
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              aria-hidden="true"
                            >
                              <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
                            </svg>
                          </Button>
                        )}
                      </div>
                    );
                  })}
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
                      <Input
                        required

                        name="tc"
                        aria-label="用例编号"
                        placeholder="TC-ORD-001"
                        pattern="TC-[A-Z]+-[0-9]{3}"
                      />
                      <Input
                        required

                        name="file"
                        aria-label="测试文件"
                        placeholder="测试文件"
                      />
                      <Input
                        required

                        name="fn"
                        aria-label="测试函数"
                        placeholder="测试函数（如 TestLimit）"
                      />
                      <Button variant="primary" embedded type="submit" className="btn btn-primary btn-sm">
                        <Plus size={14} /> 绑定
                      </Button>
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
              <FailureCard
                key={r.scenarioId}
                scenario={r.scenarioId}
                title={r.scenarioId.split('.').pop() + ' 未通过'}
                source={branch + ' · 主干测试报告 ' + dateLabel(report!.runAt, true)}
                description={spec.scenarios.find((sc) => sc.id === r.scenarioId)?.title ?? spec.title}
                log={r.diagnostic}
              >
                {changeLink}
              </FailureCard>
            ))}
            {gaps.map((sc) => (
              <FailureCard
                key={sc.id}
                scenario={sc.id}
                warning={sc.traceStatus !== 'failing'}
                title={sc.traceStatus === 'failing' ? '追溯用例失败' : '缺失用例追溯'}
                description={sc.title}
                source={branch + ' · 测试追溯'}
                log={[spec.specPath, ...(sc.testFiles ?? [])].join('\n')}
              >
                {bindingLink(sc.id)}
                {changeLink}
              </FailureCard>
            ))}
            {!issues && (
              <div className="d-card inspector-empty">
                {passed && checked && <Check size={15} />}
                <strong>当前规格无失败或异常项</strong>
                <span>
                  {!checked
                    ? '测试追溯未核对，请执行漂移核对。'
                    : passed
                      ? '主干全部场景单测已通过，且无待处理漂移。'
                      : '未采集完整的主干测试报告，暂无待处理漂移。'}
                </span>
              </div>
            )}
            {open.map((d) => (
              <FindingCard key={d.id} finding={d} branch={branch}>
                {confirmFix && (
                  <Button variant="primary" embedded className="btn btn-xs btn-primary" onClick={() => confirmFix(d)}>
                    <Plus size={13} />
                    发起工作修正
                  </Button>
                )}
                {d.sourceKind === 'missing_test_trace' && d.scenarioId && bindingLink(d.scenarioId)}
                {changeLink}
              </FindingCard>
            ))}
          </>
        )}
        {tab === 'changes' &&
          (active.length ? (
            <Changes items={active} />
          ) : (
            <div className="d-card inspector-empty">当前规格暂无进行中的变更目录或 PR。</div>
          ))}
        {tab === 'changes' && (
          <Archive repo={spec.repo} capability={spec.capability} load={loadDesigns} items={links} />
        )}
      </div>
      <footer className="drawer-footer">
        <div>
          {open[0] ? (
            <Button variant="rimless" embedded className="btn btn-outline" onClick={() => fix(open[0]!)}>
              查看漂移
            </Button>
          ) : (
            <span className="trace-caption">
              仓库 <span className="mono">{spec.repo}</span>
            </span>
          )}
        </div>
        <div className="row-actions-cell">
          <Button variant="rimless" embedded className="btn btn-outline" onClick={close}>
            关闭
          </Button>
          {submit && (
            <Button variant="primary" embedded className="btn btn-primary" onClick={edit}>
              编辑规格
            </Button>
          )}
        </div>
      </footer>
      {delta && submit && (
        <ConfirmChange delta={delta} submit={submit} cancel={() => setDelta(undefined)} done={close} />
      )}
    </Drawer>
  );
}
