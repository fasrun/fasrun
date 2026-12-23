import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Copy, X } from '@fasrun/ui';
import type { SpecRequirementItem, SpecDriftFindingView } from './types.js';

export type InspectorTab = 'source' | 'tests' | 'drifts';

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
  labels,
  initial,
  close,
}: {
  spec: SpecRequirementItem;
  drifts: readonly SpecDriftFindingView[];
  labels: Record<SpecDriftFindingView['status'], string>;
  initial: InspectorTab;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(initial);
  useLayoutEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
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
    source: '规格预览 (Markdown)',
    tests: '测试用例追溯',
    drifts: '漂移与修正记录 (' + drifts.length + ')',
  };
  return (
    <dialog
      className="drawer-panel"
      ref={dialog}
      aria-label="规格与追溯检查器"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) close();
      }}
    >
      <div className="drawer-head">
        <strong>{spec.id} 规格与追溯检查器</strong>
        <button className="icon-btn" aria-label="关闭检查器" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <div className="drawer-tabs">
        {(Object.keys(tabs) as InspectorTab[]).map((k) => (
          <button
            key={k}
            className={'d-tab' + (tab === k ? ' active' : '')}
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
          >
            {tabs[k]}
          </button>
        ))}
      </div>
      <div className="drawer-body" key={tab}>
        {tab === 'source' && (
          <>
            <div className="sc-head-meta">
              <span className="mono">{spec.specPath}</span>
              <CopyButton preview text={markdown} />
            </div>
            <pre className="code-view" tabIndex={0}>
              {markdown}
            </pre>
          </>
        )}
        {tab === 'tests' &&
          (spec.scenarios.length
            ? spec.scenarios.map((sc) => (
                <section className="info-box" key={sc.id}>
                  <strong>
                    {sc.id} · {sc.title}
                  </strong>
                  {sc.traceStatus === 'unchecked'
                    ? '未核对（—）'
                    : sc.tracedTestIds.length
                      ? sc.tracedTestIds.map((id) => (
                          <span className="mono" key={id}>
                            {id}
                          </span>
                        ))
                      : '尚未关联任何 TC-* 自动化测试用例标识。'}
                </section>
              ))
            : '暂无场景')}
        {tab === 'drifts' &&
          (drifts.length
            ? drifts.map((d) => (
                <section key={d.id} className="info-box">
                  <strong>{d.title}</strong>
                  <p>{d.summary}</p>
                  <span className="mono">{d.affectedPath}</span>
                  <span>
                    {labels[d.status]} {d.fixWorkId}
                  </span>
                </section>
              ))
            : '暂无漂移记录')}
      </div>
    </dialog>
  );
}
