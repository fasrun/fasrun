import { WorkDetailLink } from '@fasrun/ui';
import { Bdd, initialScene, inspectScene } from './Bdd.js';
import { SpecChangeSchema } from '@fasrun/plugin-spec-common';
import { useEffect, useState, useLayoutEffect, useRef, type ReactNode } from 'react';
import type {
  SpecRepoChangeView,
  ArchivedDesignIndexRecord,
  SpecChange,
  SpecChangeView,
} from '@fasrun/plugin-spec-common';
import { animateDrawerExit, X, Plus, Select } from '@fasrun/ui';
import type { ArchiveReceipt, SpecRequirementItem, SpecWebActions } from './types.js';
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
export function WorkLink({ workKey }: { workKey: string | undefined }) {
  return workKey ? (
    <WorkDetailLink className="pill pill-blue mono" workId={workKey}>
      {workKey} ↗
    </WorkDetailLink>
  ) : null;
}
export function Archive({
  repo,
  load,
  items,
  capability,
  domains = [],
}: {
  repo: string;
  load: SpecWebActions['archivedDesigns'];
  items: SpecChangeView[];
  capability?: string;
  domains?: string[];
}) {
  const [cap, setCap] = useState(capability ?? '');
  const [query, setQuery] = useState('');
  const [history, setHistory] = useState(!load);
  const [records, setRecords] = useState<ArchivedDesignIndexRecord[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!load || !repo || history) return;
    const controller = new AbortController();
    setRecords(undefined);
    setFailed(false);
    void load(repo, cap, controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted)
          setRecords(items.filter((i) => i.repo === repo && (!cap || i.capabilities.includes(cap))));
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [repo, cap, load, history]);
  const q = query.trim().toLowerCase();
  const matches = (...parts: string[]) => parts.join(' ').toLowerCase().includes(q);
  const visible = records?.filter((r) =>
    matches(r.changeName, r.designPath, r.summary, ...r.designItems.flatMap((d) => [d.designId, d.title, d.summary])),
  );
  if (capability && !load) return null;
  const options = new Set([
    ...domains,
    ...items.map((c) => c.request?.capability),
    ...(records ?? []).flatMap((r) => r.capabilities),
    cap,
  ]);
  return (
    <div className="spec-archive">
      {!capability && (
        <div className="spec-toolbar">
          {load && (
            <div className="seg-density">
              {['历史设计决策索引 ADR', '已归档变更记录'].map((text, n) => (
                <button
                  className={'seg-d-btn' + (history === !!n ? ' active' : '')}
                  key={text}
                  aria-pressed={history === !!n}
                  onClick={() => setHistory(!!n)}
                >
                  {text}
                </button>
              ))}
            </div>
          )}
          <Select aria-label="归档能力域" value={cap} onValueChange={setCap}>
            <option value="">全部能力域</option>
            {[...options].filter(Boolean).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <input
            type="search"
            className="input field-input"
            aria-label="检索归档"
            placeholder="检索决策编号、关键词或路径"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      {history ? (
        <Changes
          items={items.filter(
            (c) =>
              (!cap || c.request?.capability === cap) &&
              matches(c.title, c.workKey ?? '', c.changeDir, c.request?.requirementId ?? ''),
          )}
        />
      ) : (
        <>
          {capability && <h3>历史设计决策索引 ADR · {capability}</h3>}
          <p className="spec-notice">
            只读可信历史参考 · 非强制约束 <code>trusted_reference</code>
          </p>
          {failed ? (
            <p role="alert">暂时无法读取设计决策</p>
          ) : !visible ? (
            <p role="status">正在读取设计决策…</p>
          ) : !visible.length ? (
            <p className="empty">暂无匹配的设计决策</p>
          ) : (
            visible.map((r) => (
              <article key={r.id} className="d-card">
                <strong>{r.changeName}</strong> · {r.archivedDate}
                <p className="mono">{r.designPath}</p>
                {r.designItems.length ? (
                  r.designItems.map((d) => (
                    <div key={d.designId} className="adr-row">
                      <strong>
                        <span className="pill pill-blue">{d.designId}</span> {d.title}
                      </strong>
                      <p>{d.summary}</p>
                    </div>
                  ))
                ) : (
                  <p>{r.summary}</p>
                )}
              </article>
            ))
          )}
        </>
      )}
    </div>
  );
}
function Pipeline({ item }: { item: SpecChangeView }) {
  return (
    <div className="spec-pipeline">
      {(['requirements', 'design', 'tasks'] as const).map((key) => {
        const stages = item.layers.filter((l) => l.layer === key);
        return (
          <div key={key}>
            {stages.length ? (
              stages.map((l) => (
                <span className="pill pill-blue" key={l.layerVersion} title={changeStatus[l.status]}>
                  {layer[key]} v{l.layerVersion}{' '}
                  {l.prNumber &&
                    (l.prUrl?.startsWith('https://') ? (
                      <a href={l.prUrl} target="_blank" rel="noopener noreferrer">
                        PR #{l.prNumber} ↗
                      </a>
                    ) : (
                      'PR #' + l.prNumber
                    ))}
                </span>
              ))
            ) : (
              <span className="pill pill-muted">{layer[key]} · 暂无记录</span>
            )}{' '}
            →
          </div>
        );
      })}
      <span className="pill pill-neutral">{item.status === 'archived' ? '已归档' : '归档合并'}</span>
    </div>
  );
}
type ChangeActions = Pick<SpecWebActions, 'executeTask' | 'archiveChange'>;
function MainlineChange({ change, actions }: { change: SpecRepoChangeView; actions: ChangeActions }) {
  const { changeDir, title, tasks, doneCount, totalCount, readyToArchive } = change;
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<ArchiveReceipt>();
  async function run(key: string, action: () => Promise<void>) {
    if (pending) return;
    setPending(key);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败，请重试');
    } finally {
      setPending('');
    }
  }
  return (
    <article className="change-card repo-change">
      <header>
        <span className="pill pill-blue">仓库主干</span>
        <strong>{title}</strong>
        <code>{changeDir}</code>
      </header>
      <div className="repo-progress">
        <progress value={doneCount} max={totalCount || 1} aria-label="任务进度" />
        已完成 {doneCount} / {totalCount} 项
      </div>
      {tasks.map((task, index) => (
        <div key={index} className="repo-task">
          <input type="checkbox" aria-label={task.taskId} checked={task.done} disabled />
          <span>
            <code>{task.taskId}</code> {task.text}
          </span>
          {!task.done && actions.executeTask && (
            <button
              className="btn btn-outline"
              disabled={!!pending}
              onClick={() => void run(task.taskId, () => actions.executeTask!(changeDir, task))}
            >
              {pending === task.taskId ? '正在发起…' : '发起执行工作'}
            </button>
          )}
        </div>
      ))}
      {!totalCount && <span>未识别到任务，请检查 tasks.md。</span>}
      {receipt ? (
        <div role="status">
          已发起{' '}
          <a href={receipt.prUrl} target="_blank" rel="noreferrer">
            归档 PR #{receipt.prNumber}
          </a>
          ，合入后请同步仓库并刷新。
        </div>
      ) : (
        readyToArchive &&
        actions.archiveChange && (
          <button
            className="btn btn-primary"
            disabled={!!pending}
            onClick={() => void run('archive', async () => setReceipt(await actions.archiveChange!(changeDir)))}
          >
            {pending ? '正在发起…' : '一键发起归档 PR'}
          </button>
        )
      )}
      {error && <div role="alert">{error}</div>}
    </article>
  );
}
export function Changes({
  items,
  repoChanges = [],
  actions = {},
}: {
  items: SpecChangeView[];
  repoChanges?: SpecRepoChangeView[];
  actions?: ChangeActions;
}) {
  const [selected, setSelected] = useState('');
  const item = items.find((c) => c.id === selected);
  if (!items.length && !repoChanges.length) return <div className="empty">当前仓库暂无相关变更</div>;
  return (
    <section className="change-list">
      {repoChanges.map((change) => (
        <MainlineChange key={change.changeDir} change={change} actions={actions} />
      ))}
      {items.map((c) => (
        <article className="change-card" key={c.id}>
          <WorkLink workKey={c.workKey} />
          <button className="locate-link" onClick={() => setSelected(c.id)}>
            <span className="drawer-sub-row">
              <span className="pill pill-blue">{changeStatus[c.status]}</span>
              <strong>{c.title}</strong>
            </span>
          </button>
          <Pipeline item={c} />
          <span className="mono">{c.changeDir}</span>
          <span>
            {c.layers.length} 份分层记录 · {new Date(c.updatedAt).toLocaleString('zh-CN')}
          </span>
        </article>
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
              <p title={item.workId}>
                关联工作 · <WorkLink workKey={item.workKey} />
              </p>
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
                  {item.request.operation === 'delete' && (
                    <p>
                      REMOVED · 删除原因：{item.request.removalReason}
                      <br />
                      迁移/替代方式：{item.request.migrationPath}
                    </p>
                  )}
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
  const sending = useRef(false);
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
      {'scenarios' in delta && (
        <p>
          <span className="pill pill-blue">
            {delta.operation === 'create' ? '新增规格 ADDED' : '修改规格 MODIFIED'}
          </span>{' '}
          fasrun/specs/{delta.capability}/spec.md · {delta.scenarios.length} 个场景
        </p>
      )}
      <p>将创建受控变更工作，不会直接修改主干。PR 审批合并并同步后，现行规格才会更新。</p>
      {error && <p role="alert">提交未完成，请检查仓库版本、进行中的变更和权限。</p>}
      <div className="row-actions-cell">
        <button className="btn btn-outline" disabled={pending} onClick={cancel}>
          取消
        </button>
        <button
          className="btn btn-primary"
          disabled={pending}
          onClick={() => {
            if (sending.current) return;
            sending.current = true;
            setPending(true);
            void submit(delta).then(done, () => {
              sending.current = false;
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
  preConfirmCapabilities,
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
  preConfirmCapabilities: readonly string[] | undefined;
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
  const [title, setTitle] = useState(spec?.title ?? '');
  const [body, setBody] = useState(spec?.body ?? '');
  const [preview, setPreview] = useState(false);
  const emptyField = (key: string) => ({ key, title: '', body: initialScene(), file: '', fn: '' });
  const [fields, setFields] = useState(() =>
    spec?.scenarios.length
      ? spec.scenarios.map((sc) => ({ ...emptyField(sc.id), title: sc.title, body: initialScene(sc) }))
      : [emptyField('new.S1')],
  );
  function patchField(index: number, values: Partial<(typeof fields)[number]>) {
    setFields(fields.map((f, n) => (n === index ? { ...f, ...values } : f)));
    setDirty(true);
  }
  const scenarios = fields.map((f) => ({
    id: id + '.S' + f.key.split('.S')[1],
    title: f.title.trim(),
    body: f.body.trim(),
    ...(f.file.trim() ? { testFile: f.file.trim() } : {}),
    ...(f.fn.trim() ? { testFn: f.fn.trim() } : {}),
  }));
  const parsed = SpecChangeSchema.safeParse({
    operation: spec ? 'edit' : 'create',
    repo,
    revision,
    capability: cap,
    requirementId: id,
    confirmed: true,
    title,
    body,
    scenarios,
  });
  const validId = !!spec || !reserved.has(id);
  const basic =
    validId &&
    !!title.trim() &&
    !!body.trim() &&
    /^[a-z][a-z0-9-]{0,119}$/.test(cap) &&
    /^R-[a-z][a-z0-9-]*-\d{3}$/.test(id);
  const results = scenarios.map((sc) => inspectScene(sc.body));
  const complete = results.every((r, n) => r.complete && scenarios[n]?.title);
  const pairs = scenarios.every((sc) => !!sc.testFile === !!sc.testFn);

  const invalidTest =
    !parsed.success &&
    parsed.error.issues.some((issue) => issue.path.includes('testFile') || issue.path.includes('testFn'));
  const clean = ![title, body, ...scenarios.flatMap((sc) => [sc.title, sc.body])].some((value) =>
    /TBD|TODO|待定/i.test(value),
  );
  const precise = !results.some((r) => r.vague);
  const checks = [
    ['编号与基础字段', basic && pairs && !invalidTest],
    ['完整 BDD 场景', complete],
    ['无占位符', clean],
    ['THEN 可判定性', precise],
  ] as const;
  const deleting = useRef(false);
  const [deletingNow, setDeletingNow] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState('');
  const [migration, setMigration] = useState('');
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [accepted, setAccepted] = useState(false);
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
      <div className="spec-toolbar editor-tabs">
        {['编辑表单', '变更预览 (Diff)'].map((text, n) => (
          <button
            className={'df-pill' + (preview === !!n ? ' active' : '')}
            key={text}
            aria-pressed={preview === !!n}
            onClick={() => setPreview(!!n)}
          >
            {text}
          </button>
        ))}
      </div>
      {preConfirmCapabilities?.includes(cap) && (
        <div className="spec-notice warning">
          须事前确认领域 · {cap} 命中 Fasfile 事前确认规则，合并前需领域负责人确认。
        </div>
      )}
      {preview && (
        <div className="drawer-body">
          <strong className="mono">{path}</strong>
          <pre className="delta-preview">
            {spec && (
              <del>
                {[
                  '### Requirement: ' + spec.id + ' ' + spec.title,
                  spec.body ?? '',
                  ...spec.scenarios.flatMap((sc) => ['#### Scenario: ' + sc.id + ' ' + sc.title, initialScene(sc)]),
                ]
                  .join('\n')
                  .replace(/^/gm, '- ')}
              </del>
            )}
            <ins>
              {[
                '## ' + (spec ? 'MODIFIED' : 'ADDED') + ' Requirements',
                '### Requirement: ' + id + ' ' + title,
                body,
                ...scenarios.flatMap((sc) => ['#### Scenario: ' + sc.id + ' ' + sc.title, sc.body]),
              ]
                .join('\n')
                .replace(/^/gm, '+ ')}
            </ins>
          </pre>
        </div>
      )}
      <form
        hidden={preview}
        noValidate
        id="spec-editor"
        className="drawer-body"
        onChange={() => {
          setDirty(true);
          setError('');
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!basic || !validId || !complete || !clean || !parsed.success) {
            setError(
              !validId
                ? '当前仓库已使用该规格编号，请更换编号。'
                : !complete
                  ? '请补全场景标题和 GIVEN、WHEN、THEN 及 AND 条件。'
                  : !clean
                    ? '请清除 TBD、TODO 或待定占位符。'
                    : '请核对基础字段、场景长度及测试路径，测试文件和函数需同时填写。',
            );
            return;
          }
          setError('');
          setDelta(parsed.data);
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
                value={title}
                onChange={(e) => setTitle(e.target.value)}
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
                value={body}
                onChange={(e) => setBody(e.target.value)}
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
                setFields([...fields, emptyField('new.S' + next.current++)]);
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
                value={f.title}
                onChange={(e) => patchField(i, { title: e.target.value })}
                placeholder="场景标题"
              />
              <Bdd body={f.body} index={i} update={(value) => patchField(i, { body: value })} />
              <details className="test-fields">
                <summary>可选 · 同步绑定初始测试用例</summary>
                <div className="form-grid">
                  <input
                    maxLength={256}
                    className="input field-input mono"
                    aria-label={'测试文件 ' + (i + 1)}
                    value={f.file}
                    onChange={(e) => patchField(i, { file: e.target.value })}
                    name={'file' + i}
                    placeholder="测试文件（如 reconcile_test.go）"
                  />
                  <input
                    maxLength={200}
                    value={f.fn}
                    onChange={(e) => patchField(i, { fn: e.target.value })}
                    name={'fn' + i}
                    className="input field-input mono"
                    aria-label={'测试函数 ' + (i + 1)}
                    placeholder="测试函数（如 TestRetryLimit）"
                  />
                </div>
              </details>
            </article>
          ))}
        </section>
      </form>
      {invalidTest && (
        <small role="alert" className="spec-notice warning">
          请检查测试函数与文件路径。文件应为仓库相对路径，不含 .. 或反斜杠。
        </small>
      )}
      {!pairs && (
        <small role="alert" className="spec-notice warning">
          测试文件和测试函数需同时填写或同时留空。
        </small>
      )}
      <div className="spec-checks" aria-label="规格合规预检">
        {checks.map(([text, ok], n) => (
          <span key={text} className={ok ? 'pass' : n === 3 ? 'warning' : 'invalid'}>
            {ok ? '✓ ' : n === 3 ? '⚠ ' : '○ '}
            {text}
          </span>
        ))}
      </div>
      {!precise && <small className="spec-notice warning">建议将模糊预期改为可量化结果，此提醒不阻止提交。</small>}
      {error && <p role="alert">{error}</p>}
      <footer className="drawer-footer">
        <div>
          {spec && (
            <button
              className="btn btn-danger-soft"
              onClick={() => {
                setDeleteFailed(false);
                setAccepted(false);
                setRemoving(true);
              }}
            >
              删除规格
            </button>
          )}
        </div>
        <div className="row-actions-cell">
          <button className="btn btn-outline" onClick={exit}>
            取消
          </button>
          <button
            form="spec-editor"
            disabled={!validId || !basic || !parsed.success || !complete || !clean}
            className="btn btn-primary"
          >
            {spec ? '提交更改' : '创建规格'}
          </button>
        </div>
      </footer>
      {spec && removing && (
        <Overlay
          small
          label="删除规格 REMOVED"
          close={() => {
            if (!deleting.current) setRemoving(false);
          }}
        >
          <h2>申请删除 {spec.id} · REMOVED</h2>
          <p className="spec-notice warning">
            将影响 {spec.scenarios.length} 个场景与 {new Set(spec.scenarios.flatMap((sc) => sc.tracedTestIds)).size}{' '}
            个活跃 TC-* 用例。合并前请确认替代方案。
          </p>
          <label className="form-field">
            删除原因（至少 10 字）
            <textarea
              className="textarea field-input"
              name="removalReason"
              value={reason}
              maxLength={2000}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <label className="form-field">
            迁移/替代方式（至少 10 字）
            <textarea
              className="textarea field-input"
              name="migrationPath"
              value={migration}
              maxLength={2000}
              onChange={(e) => setMigration(e.target.value)}
            />
          </label>
          <label>
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            我确认通过受控变更工作与 PR 删除，审批合并后生效
          </label>
          <div className="row-actions-cell">
            {deleteFailed && <p role="alert">删除申请未提交，请核对仓库版本、权限与进行中的变更。</p>}
            <button disabled={deletingNow} className="btn btn-outline" onClick={() => setRemoving(false)}>
              取消
            </button>
            <button
              className="btn btn-primary"
              disabled={deletingNow || !accepted || reason.trim().length < 10 || migration.trim().length < 10}
              onClick={() => {
                if (deleting.current) return;
                deleting.current = true;
                setDeletingNow(true);
                void submit({
                  operation: 'delete',
                  repo,
                  revision,
                  confirmed: true,
                  requirementId: spec.id,
                  capability: cap,
                  removalReason: reason.trim(),
                  migrationPath: migration.trim(),
                }).then(done, () => {
                  deleting.current = false;
                  setDeletingNow(false);
                  setDeleteFailed(true);
                });
              }}
            >
              确认提交删除申请
            </button>
          </div>
        </Overlay>
      )}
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
