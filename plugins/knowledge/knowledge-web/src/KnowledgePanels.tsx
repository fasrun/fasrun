import { useState } from 'react';
import { GitBranch, Plus, BookOpen, X } from '@fasrun/ui';
import {
  REQUIRED_SPEC_TEMPLATE_SECTIONS as required,
  REQUIRED_SPEC_ID_RULES as rules,
  SPEC_TEMPLATE_LAYERS as layers,
  validateSpecTemplateAdditiveOnly,
  type SpecTemplateLayer,
} from '@fasrun/plugin-knowledge-common';
import { useTablePage, Sheet, Source, Find, CopyText } from './KnowledgeControls.js';
import type {
  KnowledgeWebStateSnapshot as Data,
  KnowledgeWebActions as Actions,
  OrgGuidelineView as Rule,
} from './types.js';

export function Constraints({ repos, files }: { repos: string[]; files: Data['fasfiles'] }) {
  const [selection, select] = useState(''),
    [draft, show] = useState(false);
  const active = repos.includes(selection) ? selection : repos[0];
  const map = new Map(files.map((f) => [f.repo, f])),
    file = active ? map.get(active) : undefined;
  const status = (repo: string) => (!map.has(repo) ? '未同步' : map.get(repo)?.rawYaml.trim() ? '已声明' : '未声明');
  const suggestion = file
    ? '更新 ' + file.repo + ' 的 Fasfile\n基于 ' + file.branch + '@' + file.commitSha + '\n\n' + file.rawYaml
    : '';
  return (
    <section className="main-card two-col">
      <div className="tree-pane">
        <div className="tree-pane-head">
          关联仓库<span>{repos.length} 个</span>
        </div>
        <div className="tree-pane-body">
          {repos.map((r) => (
            <button
              key={r}
              className={'repo-nav-btn' + (r === active ? ' active' : '')}
              title={r}
              aria-pressed={active === r}
              onClick={() => select(r)}
            >
              <span className="repo-nav-left">
                <GitBranch size={14} />
                <span className="truncate">{r}</span>
              </span>
              <span className={'pill ' + (status(r) === '已声明' ? 'pill-green' : 'pill-neutral')}>{status(r)}</span>
            </button>
          ))}
        </div>
        <div className="tree-pane-foot">主分支 Fasfile 只读，修改需通过仓库评审。</div>
      </div>
      <div className="fasfile-pane">
        {file ? (
          <>
            <div className="k-between">
              <b className="mono">{file.repo} / Fasfile</b>
              <span className="pill pill-neutral">只读 · {file.branch}</span>
            </div>
            <div className="info-banner">项目长期约束来自仓库同步的 Fasfile。修改合并后需重新同步。</div>
            <table className="fasfile-kv-table">
              <tbody>
                <tr>
                  <th>来源提交</th>
                  <td className="mono">{file.commitSha}</td>
                </tr>
                <tr>
                  <th>最近同步</th>
                  <td>{new Date(file.syncedAt).toLocaleString('zh-CN')}</td>
                </tr>
              </tbody>
            </table>
            {file.rawYaml.trim() ? (
              <>
                <div className="k-between">
                  <strong>Fasfile YAML</strong>
                  <CopyText value={file.rawYaml} />
                </div>
                <pre className="k-code" data-testid={'fasfile-readonly-code-' + file.repo}>
                  {file.rawYaml}
                </pre>
              </>
            ) : (
              <div className="undeclared-card">该仓库尚未声明 Fasfile</div>
            )}
            <div className="k-row">
              <button className="btn btn-secondary btn-sm" onClick={() => show(true)}>
                预览变更草案
              </button>
              {file.reviewPrUrl.startsWith('https://') && (
                <a
                  className="btn btn-secondary btn-sm"
                  href={file.reviewPrUrl}
                  target="_blank"
                  rel="noreferrer"
                  data-testid={'fasfile-pr-link-' + file.repo}
                >
                  前往 GitHub 比较变更
                </a>
              )}
            </div>
            {draft && (
              <Sheet title="Fasfile 变更草案" close={() => show(false)}>
                <section className="d-card">复制后在仓库分支中编辑并提交评审。此处不会创建 PR 或修改主分支。</section>
                <Source title="评审草案" value={suggestion} />
              </Sheet>
            )}
          </>
        ) : (
          <p className="info-strip">{active ? active + ' · 暂无同步数据' : '暂无关联仓库'}</p>
        )}
      </div>
    </section>
  );
}

function Markdown({ text }: { text: string }) {
  return (
    <div className="k-markdown">
      {text.split('\n').map((line, i) =>
        /^#{1,6} /.test(line) ? (
          <h3 key={i}>{line.replace(/^#+ /, '')}</h3>
        ) : (
          <div key={i}>
            {line
              .replace(/^[-*] /, '• ')
              .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
              .map((s, j) =>
                s.startsWith('**') ? (
                  <b key={j}>{s.slice(2, -2)}</b>
                ) : s.startsWith('`') ? (
                  <code key={j}>{s.slice(1, -1)}</code>
                ) : (
                  s
                ),
              )}
          </div>
        ),
      )}
    </div>
  );
}

export function Guidelines({ items, save }: { items: Data['guidelines']; save: Actions['saveGuideline'] }) {
  const [q, query] = useState(''),
    [selected, open] = useState<Rule>(),
    [editing, edit] = useState(false),
    [source, toggle] = useState(false),
    [dirty, mark] = useState(false);
  const shown = items.filter((g) =>
    [g.title, g.category, g.contentMarkdown, g.slug].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  );
  function close() {
    open(undefined);
    edit(false);
    toggle(false);
    mark(false);
  }
  const pager = useTablePage(shown, '规范');
  return (
    <section className="main-card">
      <div className="table-toolbar">
        <strong className="k-row">
          <BookOpen size={16} />
          组织规范
        </strong>
        <div className="toolbar-right">
          <Find
            placeholder="搜索规范名称、分类或内容"
            value={q}
            change={(value) => {
              query(value);
              pager.reset();
            }}
          />
          {save && (
            <button className="btn btn-primary btn-sm" onClick={() => edit(true)}>
              新建规范
            </button>
          )}
        </div>
      </div>
      <div className="table-scroll" ref={pager.scroll}>
        <table className="data-table">
          <thead>
            <tr>
              <th>规范与版本</th>
              <th>分类</th>
              <th>适用范围</th>
              <th>最近更新</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {pager.rows.map((g) => (
              <tr key={g.id} onClick={() => open(g)}>
                <td>
                  <strong>{g.title}</strong> {g.version && <span className="pill pill-neutral">v{g.version}</span>}
                  <div className="wf-sub">{g.slug}</div>
                </td>
                <td>
                  <span className="pill pill-blue">{g.category}</span>
                </td>
                <td>{g.teamId ? '团队 · ' + g.teamId : '全组织'}</td>
                <td>{g.updatedAt.slice(0, 10)}</td>
                <td>
                  <div className="row-actions-cell">
                    {save && (
                      <button className="text-action-btn" onClick={() => edit(true)}>
                        编辑
                      </button>
                    )}
                    <button className="btn btn-secondary btn-xs" onClick={() => open(g)}>
                      详情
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

      {editing && save ? (
        <GuidelineEditor
          rule={selected}
          save={save}
          close={close}
          dirty={dirty}
          mark={() => mark(true)}
          existing={items}
        />
      ) : (
        selected && (
          <Sheet
            title={selected.title}
            close={close}
            badges={<span className="pill pill-blue">{selected.category}</span>}
          >
            <div className="source-preview-bar">
              <button className="btn btn-secondary btn-sm" onClick={() => toggle(!source)}>
                {source ? '渲染视图' : 'Markdown 源码'}
              </button>
              <CopyText value={selected.contentMarkdown} />
            </div>
            {source ? (
              <pre className="k-code">{selected.contentMarkdown}</pre>
            ) : (
              <div className="d-card">
                <Markdown text={selected.contentMarkdown} />
              </div>
            )}
          </Sheet>
        )
      )}
    </section>
  );
}
function GuidelineEditor({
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
}) {
  const [data, set] = useState({
    slug: rule?.slug ?? '',
    title: rule?.title ?? '',
    category: rule?.category ?? 'engineering',
    contentMarkdown: rule?.contentMarkdown ?? '',
    teamId: rule?.teamId ?? null,
  });
  return (
    <Sheet
      title={rule ? '编辑规范' : '新建规范'}
      close={close}
      dirty={dirty}
      submit="保存规范"
      save={async () => {
        if (!rule && existing.some((g) => g.slug === data.slug.trim())) throw Error('规范标识已存在');
        await save({ ...data, expectedVersion: rule ? rule.version : 0 });
      }}
    >
      <section className="d-card" onChange={mark}>
        {(['title', 'slug', 'category'] as const).map((k, i) => (
          <label key={k} className="form-field">
            {['规范名称', '规范标识', '分类'][i]}
            <input
              className="input field-input"
              required
              readOnly={!!rule && k === 'slug'}
              maxLength={i === 0 ? 160 : 80}
              value={data[k]}
              onChange={(e) => set({ ...data, [k]: e.target.value })}
            />
          </label>
        ))}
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
    </Sheet>
  );
}
const names = { requirements: '需求', design: '设计', tasks: '任务' };
export function Templates({ items, save }: { items: Data['specTemplates']; save: Actions['saveTemplate'] }) {
  const [layer, select] = useState<SpecTemplateLayer>('requirements'),
    [drafts, update] = useState<Record<string, string>>({}),
    [result, message] = useState(''),
    [busy, set] = useState(false);
  const latest = layers.map(
    (l) => items.filter((t) => t.layer === l).sort((a, b) => b.templateVersion - a.templateVersion)[0],
  );
  const current = latest[layers.indexOf(layer)];
  const initial =
    current?.bodyMarkdown ?? [...required[layer].map((h) => '## ' + h), rules[layer].join(' ')].join('\n\n');
  const key = current?.id ?? layer,
    body = drafts[key] ?? initial;
  const headings = [...body.matchAll(/^#{1,3}\s+(.+)$/gm)].map((m) => m[1]!.trim());
  function change(next: string) {
    update({ ...drafts, [key]: next });
    message('');
  }
  async function validate(persist: boolean) {
    const check = validateSpecTemplateAdditiveOnly({ layer, sections: headings, bodyMarkdown: body });
    const missing = [...check.missingSections, ...check.missingIdRules];
    if (missing.length) {
      message('校验失败，缺少 ' + missing.join('、'));
      return;
    }
    if (!persist || !save) {
      message('校验通过');
      return;
    }
    set(true);
    try {
      await save({
        expectedVersion: current?.templateVersion ?? 0,
        layer,
        name: current?.name ?? names[layer] + '模板',
        sections: headings,
        bodyMarkdown: body,
      });
      message('已保存新版本');
    } catch (err) {
      message(err instanceof Error ? err.message : '保存失败，请重试');
    } finally {
      set(false);
    }
  }
  return (
    <section className="main-card">
      <div className="table-toolbar">
        <strong>规格模板</strong>
        <span className="wf-sub">保留必需章节和编号规则，可追加组织自定义章节。</span>
      </div>
      <div className="templates-body">
        <div className="k-row">
          {layers.map((l, i) => (
            <button
              disabled={busy}
              className={'template-item btn btn-sm ' + (layer === l ? 'btn-primary' : 'btn-secondary')}
              aria-pressed={layer === l}
              key={l}
              onClick={() => {
                select(l);
                message('');
              }}
            >
              {names[l]}模板 {latest[i] ? 'v' + latest[i].templateVersion : ''}
            </button>
          ))}
        </div>
        {!current && <div>暂无规格模板{save ? '，可从必需章节创建首个版本。' : ''}</div>}
        {(current || save) && (
          <section className="template-card">
            <strong>{current?.name ?? names[layer] + '模板'}</strong>
            <div className="chapter-list">
              {required[layer].map((s) => (
                <span key={s} className="chapter-chip">
                  {s}
                </span>
              ))}
              {rules[layer].map((s) => (
                <span className="pill pill-blue" key={s}>
                  {s}
                </span>
              ))}
              {headings
                .filter((h) => !required[layer].includes(h))
                .map((h, i) => (
                  <span key={i} className="chapter-chip custom">
                    {h}
                    {save && !initial.split('\n').includes('## ' + h) && (
                      <button
                        className="btn btn-xs btn-ghost"
                        disabled={busy}
                        aria-label={'移除 ' + h}
                        onClick={() =>
                          change(
                            body
                              .split('\n')
                              .filter((l) => l !== '## ' + h)
                              .join('\n'),
                          )
                        }
                      >
                        <X size={12} />
                      </button>
                    )}
                  </span>
                ))}
            </div>
            {save && (
              <form
                key={layer}
                className="k-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const input = e.currentTarget.querySelector('input')!,
                    h = input.value.trim();
                  if (!h || headings.includes(h)) {
                    message('请输入不重复的章节名称');
                    return;
                  }
                  change(body.trimEnd() + '\n\n## ' + h + '\n');
                  input.value = '';
                }}
              >
                <input
                  className="input field-input k-grow"
                  placeholder="自定义章节名称"
                  aria-label="自定义章节名称"
                  maxLength={120}
                  disabled={busy}
                />
                <button className="btn btn-secondary btn-sm" disabled={busy}>
                  <Plus size={14} />
                  追加章节
                </button>
              </form>
            )}
            <details>
              <summary>Markdown 模板源码</summary>
              <textarea
                className="textarea field-input mono"
                rows={10}
                aria-label="模板源码"
                readOnly={!save}
                value={body}
                disabled={busy}
                onChange={(e) => change(e.target.value)}
              />
            </details>
            <div className="k-row">
              <button
                className="btn btn-secondary btn-sm"
                data-testid="spec-template-validate-btn"
                disabled={busy}
                onClick={() => void validate(false)}
              >
                校验模板
              </button>
              {save && (
                <button
                  className="btn btn-primary btn-sm"
                  disabled={busy || (!!current && body === initial)}
                  onClick={() => void validate(true)}
                >
                  保存新版本
                </button>
              )}
              <span role="status" data-testid="spec-template-validation-msg">
                {result}
              </span>
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
