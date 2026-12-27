import { RemoveRow } from './ProcessConditions.js';
import { useState } from 'react';
import { Plus, Select, PenLine } from '@fasrun/ui';
import {
  REQUIRED_SPEC_TEMPLATE_SECTIONS as required,
  REQUIRED_SPEC_ID_RULES as rules,
  SPEC_TEMPLATE_LAYERS as layers,
  validateSpecTemplateAdditiveOnly,
  type SpecTemplateLayer,
} from '@fasrun/plugin-knowledge-common';
import { useTablePage, Sheet, Find, PreviewToolbar, NumberedSource } from './KnowledgeControls.js';
import type {
  KnowledgeWebStateSnapshot as Data,
  KnowledgeWebActions as Actions,
  OrgGuidelineView as Rule,
} from './types.js';

export { Constraints } from './Constraints.js';

function Lock({ size = 14 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.8"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M7 10V7a5 5 0 0 1 10 0v3" />
    </svg>
  );
}
const categories = new Map(
  Object.entries({
    engineering: '工程协作',
    security: '安全红线',
    compliance: '合规治理',
    privacy: '隐私合规',
    quality: '质量保障',
    development: '开发规范',
    architecture: '架构设计',
  }),
);
const category = (g: Rule) => categories.get(g.category) ?? g.category;
const policyPath = (g: Rule) => 'org-policies/' + g.slug + '.md';
function policyContent(g: Rule) {
  const lines = g.contentMarkdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^#{1,6}\s/.test(line));
  const marker = /^(?:[-*+]|\d+[.)、])\s+/;
  const plain = lines.filter((line) => !marker.test(line));
  const clauses = lines.filter((line) => marker.test(line)).map((line) => line.replace(marker, ''));
  const sentences = plain
    .join(' ')
    .split(/(?<=。)\s*/)
    .filter(Boolean);
  const summary = clauses.length ? plain.join(' ') : sentences[0];
  return { summary: summary || clauses[0] || g.title, clauses: clauses.length ? clauses : sentences.slice(1) };
}
function GuidelineDetail({ rule, close, edit }: { rule: Rule; close: () => void; edit: (() => void) | undefined }) {
  const [source, toggle] = useState(false);
  const path = policyPath(rule);
  const { summary, clauses } = policyContent(rule);
  return (
    <Sheet
      title={rule.title}
      close={close}
      badges={
        <>
          <span className="pill pill-neutral">
            <Lock />
            组织规范 · 只读
          </span>
          <span className="pill pill-blue">{category(rule)}</span>
        </>
      }
      footerNote="由组织管理员统一维护，项目仅可收紧"
      actions={
        edit && (
          <button className="btn btn-primary btn-sm" onClick={edit}>
            <PenLine size={13} />
            编辑规范
          </button>
        )
      }
    >
      <PreviewToolbar
        path={path}
        label="规范预览"
        format="Markdown"
        source={source}
        showSource={toggle}
        value={rule.contentMarkdown}
      />
      {source ? (
        <NumberedSource
          label="Markdown 源码"
          path={path}
          version={'v' + rule.version}
          lines={rule.contentMarkdown.split(/\r?\n/)}
        />
      ) : (
        <>
          <section className="d-card">
            <h3 className="d-card-title">规范摘要</h3>
            <div>{summary}</div>
            <span className="wf-sub">维护方：组织管理员 · 最近更新：{rule.updatedAt.slice(0, 10)}</span>
          </section>
          {clauses.length > 0 && (
            <section className="d-card">
              <h3 className="d-card-title">强制执行条款 ({clauses.length})</h3>
              <ol className="policy-clauses">
                {clauses.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </Sheet>
  );
}

export function Guidelines({
  teams,
  canEditShared = true,
  currentTeamId,
  teamNames,
  items,
  save,
  creating,
  onClose,
}: {
  items: Data['guidelines'];
  canEditShared?: boolean;
  currentTeamId?: string | null;
  teamNames?: ReadonlyMap<string, string> | undefined;
  teams: Data['repoSettings'];
  save: Actions['saveGuideline'];
  creating: boolean;
  onClose: () => void;
}) {
  const [q, query] = useState(''),
    [selected, open] = useState<Rule>(),
    [editing, edit] = useState(false),
    [dirty, mark] = useState(false);
  const teamLabel = (id: string) => teamNames?.get(id) ?? teams.find((r) => r.teamId === id)?.teamName ?? id;
  const editable = save && (selected?.teamId ? !currentTeamId || currentTeamId === selected.teamId : canEditShared);
  const shown = items.filter((g) =>
    [g.title, g.category, category(g), g.contentMarkdown, policyPath(g)]
      .join(' ')
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  function close() {
    open(undefined);
    edit(false);
    mark(false);
    onClose();
  }
  const pager = useTablePage(shown, '规范');
  return (
    <section className="main-card">
      <div className="table-toolbar">
        <div className="k-row">
          <strong>组织规范</strong>
          <span className="pill pill-neutral">
            <Lock />
            只读
          </span>
          <span className="wf-sub">由组织管理员维护 · 作为所有 agent 的必选上下文基线</span>
        </div>
        <div className="toolbar-right">
          <Find
            placeholder="搜索组织规范名称或条款…"
            value={q}
            change={(value) => {
              query(value);
              pager.reset();
            }}
          />
        </div>
      </div>
      <div className="table-scroll" ref={pager.scroll}>
        <table className="data-table policy-table">
          <thead>
            <tr>
              <th>规范名称</th>
              <th>类别</th>
              <th>核心约束摘要</th>
              <th>更新时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {pager.rows.map((g) => (
              <tr key={g.id} onClick={() => open(g)}>
                <td>
                  <div className="wf-cell">
                    <span className="wf-icon lock">
                      <Lock size={16} />
                    </span>
                    <div className="wf-main">
                      <strong className="wf-name">{g.title}</strong>{' '}
                      <span className="pill pill-neutral">
                        {g.teamId ? '团队专属 · ' + teamLabel(g.teamId) : '组织共享'}
                      </span>
                      <div className="wf-sub mono" title={policyPath(g)}>
                        {policyPath(g)}
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  <span className="pill pill-neutral">{category(g)}</span>
                </td>
                <td>
                  <div className="policy-summary">{policyContent(g).summary}</div>
                </td>
                <td className="wf-sub mono">{g.updatedAt.slice(0, 10)}</td>
                <td>
                  <div className="row-actions-cell">
                    <button className="btn btn-secondary btn-xs" onClick={() => open(g)}>
                      查看全文
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="k-empty">{items.length ? '没有匹配的规范' : '暂无组织规范'}</p>}
      </div>
      {pager.footer}
      {(creating || editing) && save ? (
        <GuidelineEditor
          defaultTeam={canEditShared ? null : (currentTeamId ?? null)}
          scope={
            creating
              ? !canEditShared && currentTeamId
                ? teamLabel(currentTeamId)
                : '全组织'
              : selected?.teamId
                ? teamLabel(selected.teamId)
                : '全组织'
          }
          rule={creating ? undefined : selected}
          save={save}
          close={close}
          dirty={dirty}
          mark={() => mark(true)}
          existing={items}
        />
      ) : (
        selected && <GuidelineDetail rule={selected} edit={editable ? () => edit(true) : undefined} close={close} />
      )}
    </section>
  );
}
function GuidelinePreview({ body }: { body: string }) {
  return body.split(/\r?\n/).map((line, i) => {
    const heading = line.match(/^#{1,6}\s+(.+)/);
    if (heading) return <strong key={i}>{heading[1]}</strong>;
    if (!line.trim()) return null;
    const text = line.replace(/^[-+*]\s+/, '• ');
    return (
      <div key={i}>
        {text
          .split(/(\*\*[^*]+\*\*|`[^`]+`)/)
          .map((s, j) =>
            s.startsWith('**') && s.endsWith('**') ? (
              <b key={j}>{s.slice(2, -2)}</b>
            ) : s.startsWith('`') && s.endsWith('`') && s.length > 1 ? (
              <code key={j}>{s.slice(1, -1)}</code>
            ) : (
              s
            ),
          )}
      </div>
    );
  });
}
function GuidelineEditor({
  scope,
  defaultTeam,
  rule,
  save,
  close,
  dirty,
  mark,
  existing,
}: {
  rule: Rule | undefined;
  save: NonNullable<Actions['saveGuideline']>;
  close: () => void;
  dirty: boolean;
  mark: () => void;
  existing: Data['guidelines'];
  scope: string;
  defaultTeam: string | null;
}) {
  const [preview, show] = useState(false);
  const [data, set] = useState({
    slug: rule?.slug ?? '',
    title: rule?.title ?? '',
    category: rule?.category ?? 'engineering',
    contentMarkdown: rule?.contentMarkdown ?? '',
    teamId: rule?.teamId ?? defaultTeam,
  });
  return (
    <Sheet
      title={rule ? '编辑规范' : '新建规范'}
      disabled={!data.title.trim() || (!rule && !/^[a-z0-9-]{2,80}$/.test(data.slug)) || !data.contentMarkdown.trim()}
      tabs={
        <div className="drawer-tabs">
          {['编辑', '渲染预览'].map((t, i) => (
            <button
              type="button"
              className={'drawer-tab' + (preview === !!i ? ' active' : '')}
              aria-pressed={preview === !!i}
              key={t}
              onClick={() => show(!!i)}
            >
              {t}
            </button>
          ))}
        </div>
      }
      close={close}
      dirty={dirty}
      submit="保存规范"
      save={async () => {
        if (!rule && existing.some((g) => g.slug === data.slug.trim())) throw Error('规范标识已存在');
        await save({ ...data, expectedVersion: rule ? rule.version : 0 });
      }}
    >
      <div className="k-row">
        作用域 <span className="pill pill-blue">{scope}</span>
      </div>
      {preview ? (
        <section className="d-card">
          <span className="pill pill-neutral">{categories.get(data.category) ?? data.category}</span>
          <h3>{data.title}</h3>
          <GuidelinePreview body={data.contentMarkdown} />
        </section>
      ) : (
        <section className="d-card" onChange={mark}>
          {(['title', 'slug'] as const).map((k, i) => (
            <label key={k} className="form-field">
              {['规范名称', '规范标识'][i]}
              <input
                className="input field-input"
                required
                placeholder={k === 'slug' ? '2–80 位小写字母、数字或连字符' : undefined}
                readOnly={!!rule && k === 'slug'}
                maxLength={i === 0 ? 160 : 80}
                value={data[k]}
                onChange={(e) => set({ ...data, [k]: e.target.value })}
              />
            </label>
          ))}
          <label className="form-field">
            分类
            <Select
              aria-label="规范分类"
              value={data.category}
              onValueChange={(category) => {
                mark();
                set({ ...data, category });
              }}
            >
              {!categories.has(data.category) && <option value={data.category}>{data.category}</option>}
              {Array.from(categories, ([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <label className="form-field">
            Markdown 正文
            <textarea
              className="textarea field-input mono"
              rows={12}
              required
              maxLength={40000}
              value={data.contentMarkdown}
              onChange={(e) => set({ ...data, contentMarkdown: e.target.value })}
            />
          </label>
        </section>
      )}
    </Sheet>
  );
}
const names = { requirements: '需求', design: '设计', tasks: '任务' };
const chapterHelp = new Map(
  Object.entries({
    目标: '说明业务动因、痛点和预期成果',
    范围: '明确本次涉及的场景和非目标',
    用户场景: '描述用户目标、操作与预期结果',
    成功标准: '列出验收条件和衡量指标',
    待澄清: '记录尚未确认的需求与责任人',
    背景与约束: '说明背景、前置条件与限制',
    方案: '说明设计决策与实现方案',
    接口与数据的变化: '说明契约、数据结构与兼容性变化',
    影响范围: '列出涉及的模块与依赖',
    风险与回退: '明确风险和回退方案',
    项目长期约束检查: '核对 Fasfile 中的项目约束',
    任务: '列出任务编号、关联需求、实现步骤与验证方法',
  }),
);
function chapters(body: string) {
  const headings = [...body.matchAll(/^##[ \t]+(.+)$/gm)];
  return headings.map((m, i) => {
    const end = headings[i + 1]?.index ?? body.length;
    return { title: m[1]!.trim(), start: m.index, end, description: body.slice(m.index + m[0].length, end).trim() };
  });
}
export function Templates({ items, save }: { items: Data['specTemplates']; save: Actions['saveTemplate'] }) {
  const [layer, select] = useState<SpecTemplateLayer>('requirements');
  const [source, showSource] = useState(false);
  const [action, setAction] = useState<'add' | (ReturnType<typeof chapters>[number] & { version: number })>();
  const [result, message] = useState('');
  const versions = items.filter((t) => t.layer === layer).sort((a, b) => b.templateVersion - a.templateVersion);
  const current = versions[0];
  const body = current?.bodyMarkdown ?? [...required[layer].map((h) => '## ' + h), rules[layer].join(' ')].join('\n\n');
  const path = 'fasrun/templates/' + layer + '.md';
  const version = 'v' + (current?.templateVersion ?? 1);
  const all = chapters(body);
  // Legacy headings can include a prefix or suffix. Prefer exact matches so a
  // new chapter such as 安全目标 remains removable alongside the fixed 目标.
  const fixed = new Set(
    required[layer].map((h) => all.find((c) => c.title === h) ?? all.find((c) => c.title.includes(h))),
  );
  const custom = all.filter((c) => !fixed.has(c));
  function validate(text: string) {
    const sections = chapters(text).map((c) => c.title);
    const check = validateSpecTemplateAdditiveOnly({ layer, sections, bodyMarkdown: text });
    return { sections, missing: [...check.missingSections, ...check.missingIdRules] };
  }
  async function publish(next: string) {
    const { sections, missing } = validate(next);
    if (missing.length) throw Error('校验失败，缺少 ' + missing.join('、'));
    if (next.length > 40000) throw Error('模板总长度不能超过 40000 字符');
    if (!save) throw Error('无模板管理权限');
    await save({
      expectedVersion: current?.templateVersion ?? 0,
      layer,
      name: current?.name ?? names[layer] + '模板',
      sections,
      bodyMarkdown: next,
    });
    message('');
  }
  return (
    <section className="main-card">
      <div className="table-toolbar">
        <div className="k-row">
          <strong>规格模板</strong>
          <span className="wf-sub">决定新规格 PR 的标准章节结构 · 只能新增章节，不能删除或修改默认章节</span>
        </div>
        <div className="k-row">
          <div className="process-modes" role="group" aria-label="规格层级">
            {layers.map((l) => (
              <button
                type="button"
                className="template-item"
                aria-pressed={layer === l}
                key={l}
                onClick={() => {
                  select(l);
                  message('');
                }}
              >
                {names[l]}
              </button>
            ))}
          </div>
          {save && (
            <button type="button" className="btn btn-primary btn-sm chapter-add" onClick={() => setAction('add')}>
              <Plus size={14} />
              新增定制章节
            </button>
          )}
        </div>
      </div>
      <div className="templates-body">
        {!current && <div>暂无规格模板{save ? '，可从必需章节创建首个版本。' : ''}</div>}
        {(current || save) && (
          <>
            <PreviewToolbar
              key={layer + version}
              path={path + ' · ' + (current?.name ?? names[layer]) + ' ' + version}
              label="规格模板预览"
              format="Markdown 源码"
              source={source}
              showSource={(value) => {
                message('');
                showSource(value);
              }}
              value={body}
              copyLabel="复制预览"
            />
            {source ? (
              <>
                <NumberedSource
                  key={layer}
                  label="模板源码"
                  path={path}
                  version={version}
                  lines={body.split(/\r?\n/)}
                />
                <button
                  className="btn btn-secondary btn-sm"
                  data-testid="spec-template-validate-btn"
                  onClick={() => {
                    const { missing } = validate(body);
                    message(missing.length ? '校验失败，缺少 ' + missing.join('、') : '校验通过');
                  }}
                >
                  校验模板
                </button>
              </>
            ) : (
              <>
                <section className="template-card">
                  <div className="k-between">
                    <div className="k-row">
                      <span className="pill pill-neutral">
                        <Lock />
                        默认模板 v1
                      </span>
                      <strong>平台默认固定章节（不可修改或删除）</strong>
                    </div>
                    <span className="wf-sub">{required[layer].length} 个基础章节</span>
                  </div>
                  <div className="k-row">
                    <Lock />
                    锁定编号规则
                    {rules[layer].map((id) => (
                      <span className="pill pill-blue mono" key={id}>
                        {id}
                      </span>
                    ))}
                  </div>
                  <div className="chapter-list">
                    {required[layer].map((h, i) => (
                      <span className="chapter-chip" key={h}>
                        <span className="wf-sub mono">{String(i + 1).padStart(2, '0')}</span>
                        {h}
                      </span>
                    ))}
                  </div>
                  <div className="chapter-cards">
                    {required[layer].map((h) => (
                      <div key={h}>
                        <strong>{h}</strong>
                        <span className="wf-sub">{chapterHelp.get(h)}</span>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="template-card template-extra">
                  <div className="k-between">
                    <div className="k-row">
                      <span className="pill pill-neutral">组织共享</span>
                      <span className="pill pill-blue">本组织定制</span>
                      <strong>追加章节（自动附加于默认模板末尾）</strong>
                    </div>
                    <span className="wf-sub">{custom.length} 个定制章节</span>
                  </div>
                  {!custom.length && <div className="wf-sub">暂无定制章节</div>}
                  {custom.map((c) => {
                    const author = versions.findLast((v) =>
                      chapters(v.bodyMarkdown).some(
                        (item) => item.title === c.title && item.description === c.description,
                      ),
                    );
                    return (
                      <div className="custom-chapter" key={c.start}>
                        <div className="k-between">
                          <div className="k-row">
                            <strong className="chapter-chip custom">+ {c.title}（新增章节）</strong>
                            <span className="wf-sub">
                              {author?.createdBy &&
                                '维护人 ' + (author.createdBy.startsWith('system:') ? '系统' : author.createdBy)}
                              {author?.createdAt && ' · ' + author.createdAt.slice(0, 10)}
                            </span>
                          </div>
                          {save && (
                            <RemoveRow
                              label={'移除 ' + c.title}
                              remove={() => setAction({ ...c, version: current?.templateVersion ?? 0 })}
                            />
                          )}
                        </div>
                        <div>{c.description || '按本组织定制要求补充对应章节说明。'}</div>
                      </div>
                    );
                  })}
                </section>
              </>
            )}

            {save && !current && (
              <button
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  void publish(body).catch((err: unknown) => message(err instanceof Error ? err.message : '保存失败'))
                }
              >
                创建默认模板
              </button>
            )}
            {result && (
              <span role="status" data-testid="spec-template-validation-msg">
                {result}
              </span>
            )}
          </>
        )}
      </div>
      {save && action === 'add' && (
        <ChapterForm
          close={() => setAction(undefined)}
          add={async (title, description) => {
            if (all.some((c) => c.title === title) || required[layer].some((h) => title === h))
              throw Error('请输入不重复的章节名称');
            await publish(body.trimEnd() + '\n\n## ' + title + '\n' + description + '\n');
          }}
        />
      )}
      {save && action && action !== 'add' && (
        <Sheet
          small
          title="移除定制章节"
          close={() => setAction(undefined)}
          submit="确认移除"
          save={async () => {
            if (action.version !== current?.templateVersion) throw Error('模板已更新，请重新选择要移除的章节');
            await publish(body.slice(0, action.start) + body.slice(action.end));
          }}
        >
          移除「{action.title}」将生成新版本，已有规格不受影响。
        </Sheet>
      )}
    </section>
  );
}
function ChapterForm({
  close,
  add,
}: {
  close: () => void;
  add: (title: string, description: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(''),
    [description, describe] = useState('');
  return (
    <Sheet
      small
      title="新增定制章节"
      close={close}
      dirty={!!(title || description)}
      submit="新增章节"
      save={async () => {
        if (!title.trim() || /^#/.test(title.trim())) throw Error('请填写有效的章节名称');
        if (/^#{1,3}\s/m.test(description.trim())) throw Error('说明中不能包含额外章节标题');
        await add(title.trim(), description.trim());
      }}
    >
      <label className="form-field">
        章节名称
        <input
          className="input"
          required
          maxLength={120}
          placeholder="例如：安全影响"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="form-field">
        章节说明
        <textarea
          className="textarea"
          rows={4}
          value={description}
          onChange={(e) => describe(e.target.value)}
          placeholder="说明本章节需要包含的内容"
        />
      </label>
    </Sheet>
  );
}
