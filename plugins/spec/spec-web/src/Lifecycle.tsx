import { useState, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { SpecChange, SpecChangeView } from '@fasrun/plugin-spec-common';
import { animateDrawerExit, X, Plus, Select } from '@fasrun/ui';
import type { SpecRequirementItem, SpecWebActions } from './types.js';
export function fieldText(data: FormData, k: string) {
  const value = data.get(k);
  return typeof value === 'string' ? value.trim() : '';
}
export function Overlay({
  children,
  close,
  label,
  small = false,
}: {
  children: ReactNode;
  close: () => void;
  label: string;
  small?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true });
    return () => {
      if (el.classList.contains('fr-drawer-motion')) animateDrawerExit(el);
      el.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={small ? 'spec-modal' : 'drawer fr-drawer-motion'}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) close();
      }}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
        }
      }}
    >
      {children}
    </dialog>
  );
}
export function Close({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="icon-btn fr-drawer-close" aria-label="关闭" onClick={onClick}>
      <X size={16} />
    </button>
  );
}
export const changeStatus = {
  draft: '草案',
  in_review: '评审中',
  approved: '已批准',
  archived: '已归档',
  rejected: '已拒绝',
  changes_requested: '需修改',
};
const layer = { requirements: '需求', design: '设计', tasks: '任务' };
export function Changes({ items }: { items: SpecChangeView[] }) {
  const [selected, setSelected] = useState('');
  const item = items.find((c) => c.id === selected);
  if (!items.length) return <div className="empty">当前仓库暂无相关变更</div>;
  return (
    <section className="change-list">
      {items.map((c) => (
        <button className="change-card" key={c.id} onClick={() => setSelected(c.id)}>
          <span className="drawer-sub-row">
            <span className="pill pill-blue">{changeStatus[c.status]}</span>
            <strong>{c.title}</strong>
          </span>
          <span className="mono">{c.changeDir}</span>
          <span>
            {c.layers.length} 份分层记录 · {new Date(c.updatedAt).toLocaleString('zh-CN')}
          </span>
        </button>
      ))}
      {item && (
        <Overlay close={() => setSelected('')} label="变更详情">
          <header className="drawer-header drawer-header-top">
            <h2 className="drawer-title">{item.title}</h2>
            <Close onClick={() => setSelected('')} />
          </header>
          <div className="drawer-body">
            <section className="d-card">
              <h3 className="d-card-title">变更目录与增量说明</h3>
              <code>{item.changeDir}</code>
              <p title={item.workId}>关联工作 · {item.workKey ?? '—'}</p>
              {item.request && (
                <>
                  <p>
                    {
                      {
                        create: '新增规格',
                        edit: '修改规格',
                        delete: '删除规格',
                        bind: '绑定用例',
                        unbind: '解绑用例',
                      }[item.request.operation]
                    }{' '}
                    · {item.request.requirementId}
                  </p>
                  {'scenarios' in item.request ? (
                    <>
                      <p>{item.request.body}</p>
                      {item.request.scenarios.map((sc) => (
                        <article className="sc-edit-card" key={sc.id}>
                          <strong>
                            {sc.id} {sc.title}
                          </strong>
                          <p>{sc.body}</p>
                          {sc.testFile} {sc.testFn}
                        </article>
                      ))}
                    </>
                  ) : 'scenarioId' in item.request ? (
                    <p>
                      {item.request.scenarioId} · {item.request.testCaseId}{' '}
                      {item.request.operation === 'bind' && item.request.testFile + ' ' + item.request.testFn}
                    </p>
                  ) : null}
                </>
              )}
            </section>
            <section className="d-card">
              <h3 className="d-card-title">各层 PR 审查列表</h3>
              {!item.layers.length && '尚无分层评审记录'}
              {item.layers.map((l) => (
                <p key={l.layer + l.layerVersion}>
                  {layer[l.layer]} v{l.layerVersion} · {changeStatus[l.status]}{' '}
                  {l.prUrl?.startsWith('https://') ? (
                    <a href={l.prUrl} target="_blank" rel="noopener noreferrer">
                      查看 PR #{l.prNumber}
                    </a>
                  ) : l.prNumber ? (
                    'PR #' + l.prNumber
                  ) : (
                    ''
                  )}
                </p>
              ))}
            </section>
          </div>
          <footer className="drawer-footer">
            交付合并并同步后才更新现行规格
            <button className="btn btn-outline" onClick={() => setSelected('')}>
              关闭
            </button>
          </footer>
        </Overlay>
      )}
    </section>
  );
}
export type Submit = NonNullable<SpecWebActions['submit']>;
export function ConfirmChange({
  delta,
  submit,
  cancel,
  done,
}: {
  delta: SpecChange;
  submit: Submit;
  cancel: () => void;
  done: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  return (
    <Overlay
      small
      label="确认规格变更"
      close={() => {
        if (!pending) cancel();
      }}
    >
      <h2>确认提交{delta.operation === 'delete' ? '删除申请' : '规格变更'}？</h2>
      <p>
        {delta.repo} · {delta.requirementId}
      </p>
      <p>将创建变更工作。审批合并并同步后，现行规格才会更新。</p>
      {error && <p role="alert">提交未完成，请检查仓库版本、进行中的变更和权限。</p>}
      <div className="row-actions-cell">
        <button className="btn btn-outline" disabled={pending} onClick={cancel}>
          取消
        </button>
        <button
          className="btn btn-primary"
          disabled={pending}
          onClick={() => {
            setPending(true);
            void submit(delta).then(done, () => {
              setPending(false);
              setError(true);
            });
          }}
        >
          确认提交
        </button>
      </div>
    </Overlay>
  );
}
const steps = [
  ['GIVEN', '前置条件...'],
  ['WHEN', '触发动作...'],
  ['THEN', '预期结果...'],
] as const;

function suggestId(cap: string, existing: string[], reserved: Set<string>) {
  if (!/^[a-z][a-z0-9-]*$/.test(cap)) return '';
  // A capability directory can have a shorter requirement prefix (pay-refund → R-refund).
  const prefixes = new Set(existing.map((id) => id.slice(0, -3)));
  const prefix = prefixes.size === 1 ? existing[0]!.slice(0, -3) : 'R-' + cap + '-';
  let max = 0;
  for (const id of reserved) {
    if (id.slice(0, -3) === prefix) max = Math.max(max, Number(id.slice(-3)) || 0);
  }
  return max < 999 ? prefix + String(max + 1).padStart(3, '0') : '';
}

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <span className="form-label">
      {children}
      <span aria-hidden="true" className="req-star">
        *
      </span>
    </span>
  );
}

export function Editor({
  spec,
  requirements,
  changes,
  repo,
  capability,
  revision,
  submit,
  close,
  done,
  back,
}: {
  spec: SpecRequirementItem | undefined;
  requirements: readonly SpecRequirementItem[];
  changes: readonly SpecChangeView[];
  repo: string;
  capability: string;
  revision: string;
  submit: Submit;
  close: () => void;
  done: () => void;
  back?: boolean;
}) {
  const options = new Map(requirements.map((r) => [r.capability, r]));
  const [choice, setChoice] = useState(spec?.capability ?? (capability || requirements[0]?.capability || ''));
  const [custom, setCustom] = useState('');
  const cap = choice || custom;
  const reserved = new Set(requirements.map((r) => r.id));
  for (const c of changes) {
    if (c.request && c.request.repo === repo && c.status !== 'rejected') reserved.add(c.request.requirementId);
  }
  const [manualId, setManualId] = useState<string>();
  const id =
    spec?.id ??
    manualId ??
    suggestId(
      cap,
      requirements.filter((r) => r.capability === cap).map((r) => r.id),
      reserved,
    );
  const path = spec?.specPath ?? options.get(cap)?.specPath ?? (cap ? 'fasrun/specs/' + cap + '/spec.md' : '');
  const [fields, setFields] = useState(
    () =>
      spec?.scenarios.map((sc) => ({ key: sc.id, title: sc.title, body: sc.body ?? '' })) ?? [
        { key: 'new.S1', title: '', body: '' },
      ],
  );
  const [delta, setDelta] = useState<SpecChange>();
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const resume = () => setDiscarding(false);
  const exit = () => {
    if (dirty) setDiscarding(true);
    else close();
  };
  const label = spec ? '编辑现行规格' : '新增现行规格';
  const next = useRef(Math.max(0, ...fields.map((f) => Number(f.key.split('.S')[1]) || 0)) + 1);
  return (
    <Overlay close={exit} label={label}>
      <header className="drawer-header drawer-header-top">
        <div>
          <div className="drawer-sub-row">
            <span className={spec ? 'pill pill-orange' : 'pill pill-blue'}>{label}</span>
            {id && <span className="pill pill-neutral mono">{id}</span>}
          </div>
          <h2 className="drawer-title" data-initial-focus tabIndex={-1}>
            {spec?.title ?? '创建新的能力规格与 BDD 场景'}
          </h2>
        </div>
        <div className="row-actions-cell">
          {back && (
            <button className="btn btn-ghost" onClick={exit}>
              ← 返回详情
            </button>
          )}
          <Close onClick={exit} />
        </div>
      </header>
      <form
        id="spec-editor"
        className="drawer-body"
        onChange={() => setDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const get = (k: string) => fieldText(data, k);
          const requirementId = get('id');
          if (!spec && reserved.has(requirementId)) {
            setError('当前仓库已使用该规格编号，请更换编号。');
            return;
          }
          const scenarios = fields.map((f, i) => ({
            id: requirementId + '.S' + (f.key.split('.S')[1] ?? String(i + 1)),
            title: get('title' + i),
            body: f.key.startsWith('new.')
              ? steps.map(([key]) => '- ' + key + ' ' + get(key + i)).join('\n')
              : get('body' + i),
            ...(get('file' + i) ? { testFile: get('file' + i) } : {}),
            ...(get('fn' + i) ? { testFn: get('fn' + i) } : {}),
          }));
          if (
            !cap ||
            !requirementId ||
            scenarios.some((sc) => !!sc.testFile !== !!sc.testFn || !sc.title || !sc.body || sc.body.length > 8000) ||
            fields.some((f, i) => f.key.startsWith('new.') && steps.some(([key]) => !get(key + i))) ||
            !get('title') ||
            !get('body')
          ) {
            setError('请核对能力与编号，填写标题和正文。测试文件和函数需同时填写。');
            return;
          }
          setError('');
          setDelta({
            operation: spec ? 'edit' : 'create',
            repo,
            revision,
            confirmed: true,
            capability: cap,
            requirementId,
            title: get('title'),
            body: get('body'),
            scenarios,
          });
        }}
      >
        <section className="d-card">
          <h3 className="d-card-title">基础信息</h3>
          <div className="form-grid">
            <div className="form-field">
              <FieldLabel>仓库 / 能力</FieldLabel>
              <Select
                className="select"
                aria-label="仓库 / 能力"
                required
                disabled={!!spec}
                value={choice}
                onValueChange={(value) => {
                  if (value === choice) return;
                  setChoice(value);
                  setDirty(true);
                  setManualId(undefined);
                }}
              >
                {[...options].map(([key, r]) => (
                  <option key={key} value={key}>
                    {repo} / {r.capabilityLabel || key}
                  </option>
                ))}
                {!spec && <option value="">{repo} / 新建能力</option>}
              </Select>
              {!choice && (
                <input
                  className="input field-input mono"
                  aria-label="新建能力"
                  required
                  pattern="[a-z][a-z0-9\-]*"
                  maxLength={120}
                  placeholder="能力标识（如 orders）"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                />
              )}
            </div>
            <label className="form-field">
              <FieldLabel>规格编号</FieldLabel>
              <input
                name="id"
                className="input field-input mono"
                readOnly={!!spec}
                required
                maxLength={150}
                pattern="R-[a-z][a-z0-9\-]*-[0-9]{3}"
                value={id}
                onChange={(e) => setManualId(e.target.value)}
                placeholder="R-orders-001"
              />
            </label>
            <label className="form-field full">
              <span className="form-label">来源文件路径</span>
              <input
                className="input field-input mono"
                readOnly
                value={path}
                placeholder="fasrun/specs/orders/spec.md"
              />
            </label>
            <label className="form-field full">
              <FieldLabel>需求标题</FieldLabel>
              <input
                name="title"
                className="input field-input"
                required
                maxLength={300}
                defaultValue={spec?.title}
                placeholder="例如：对账失败自动重试"
              />
            </label>
            <label className="form-field full">
              <FieldLabel>规格说明</FieldLabel>
              <textarea
                name="body"
                className="textarea field-input"
                required
                maxLength={32000}
                defaultValue={spec?.body}
                placeholder="描述核心业务规则、边界条件与异常处理..."
              />
            </label>
          </div>
        </section>
        <section className="d-card">
          <div className="drawer-header-top">
            <h3 className="d-card-title">场景与单测绑定 ({fields.length})</h3>
            <button
              type="button"
              className="btn btn-outline btn-xs"
              disabled={fields.length >= 100}
              onClick={() => {
                setDirty(true);
                setFields([...fields, { key: 'new.S' + next.current++, title: '', body: '' }]);
              }}
            >
              <Plus size={13} />
              添加场景
            </button>
          </div>
          {fields.map((f, i) => (
            <article key={f.key} className="sc-edit-card">
              <div className="drawer-header-top">
                <span className="pill pill-blue mono">{id + '.S' + f.key.split('.S')[1]}</span>
                <button
                  className="btn btn-ghost btn-xs"
                  type="button"
                  disabled={fields.length === 1}
                  onClick={() => {
                    setDirty(true);
                    setFields(fields.filter((x) => x !== f));
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15" />
                  </svg>
                  删除
                </button>
              </div>
              <input
                name={'title' + i}
                className="input field-input"
                aria-label={'场景标题 ' + (i + 1)}
                required
                maxLength={300}
                defaultValue={f.title}
                placeholder="场景标题"
              />
              {f.key.startsWith('new.') ? (
                steps.map(([key, placeholder]) => (
                  <label key={key} className="bdd-edit-row">
                    <span className={'bdd-kw ' + key.toLowerCase()}>{key}</span>
                    <input
                      className="input field-input"
                      required
                      aria-label={key + ' ' + (i + 1)}
                      name={key + i}
                      placeholder={placeholder}
                    />
                  </label>
                ))
              ) : (
                <textarea
                  name={'body' + i}
                  className="textarea field-input"
                  aria-label={'场景正文 ' + (i + 1)}
                  required
                  defaultValue={f.body}
                  placeholder="GIVEN 前置条件 / WHEN 操作 / THEN 结果"
                />
              )}
              <div className="form-grid">
                <input
                  className="input field-input mono"
                  aria-label={'测试文件 ' + (i + 1)}
                  name={'file' + i}
                  placeholder="测试文件（如 reconcile_test.go）"
                />
                <input
                  name={'fn' + i}
                  className="input field-input mono"
                  aria-label={'测试函数 ' + (i + 1)}
                  placeholder="测试函数（如 TestRetryLimit）"
                />
              </div>
            </article>
          ))}
        </section>
      </form>
      {error && <p role="alert">{error}</p>}
      <footer className="drawer-footer">
        <div>
          {spec && (
            <button
              className="btn btn-danger-soft"
              onClick={() =>
                setDelta({
                  operation: 'delete',
                  repo,
                  revision,
                  confirmed: true,
                  capability: spec.capability,
                  requirementId: spec.id,
                })
              }
            >
              删除规格
            </button>
          )}
        </div>
        <div className="row-actions-cell">
          <button className="btn btn-outline" onClick={exit}>
            取消
          </button>
          <button form="spec-editor" className="btn btn-primary">
            {spec ? '提交更改' : '创建规格'}
          </button>
        </div>
      </footer>
      {discarding && (
        <Overlay small label="放弃未提交的修改？" close={resume}>
          <h2>放弃未提交的修改？</h2>
          <p>放弃后，本次填写的规格和场景内容将丢失。</p>
          <div className="row-actions-cell">
            <button type="button" className="btn btn-secondary btn-sm" onClick={resume}>
              继续编辑
            </button>
            <button type="button" className="btn btn-danger-soft btn-sm" onClick={close}>
              放弃修改
            </button>
          </div>
        </Overlay>
      )}
      {delta && <ConfirmChange delta={delta} submit={submit} done={done} cancel={() => setDelta(undefined)} />}
    </Overlay>
  );
}
