import { Select } from '@fasrun/ui';
import { useRef, useState, type ReactNode } from 'react';
import { validateSpecTemplateAdditiveOnly } from '@fasrun/plugin-knowledge-common';
import { Copy, X, ChevronRight } from '@fasrun/ui';
import type { KnowledgeWebActions, KnowledgeWebStateSnapshot } from './types.js';

function Drawer({
  title,
  trigger,
  children,
  copyText,
  buttonClass = 'btn btn-outline btn-xs',
}: {
  title: string;
  trigger: ReactNode;
  children: ReactNode;
  copyText?: string;
  buttonClass?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [feedback, setFeedback] = useState('');
  async function copy() {
    if (!copyText) return;
    try {
      await navigator.clipboard.writeText(copyText);
      setFeedback('已复制');
    } catch {
      setFeedback('无法访问剪贴板，请手动复制');
    }
  }
  return (
    <>
      <button
        className={buttonClass}
        aria-haspopup="dialog"
        onClick={() => {
          setFeedback('');
          ref.current?.showModal();
        }}
      >
        {trigger}
      </button>
      <dialog
        ref={ref}
        className="drawer-panel fr-drawer-motion"
        aria-label={title}
        onClick={(e) => {
          if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left)
            e.currentTarget.close();
        }}
      >
        <div className="drawer-head">
          <strong>{title}</strong>
          <button className="icon-btn" aria-label="关闭" onClick={() => ref.current?.close()}>
            <X size={16} />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        <div className="drawer-foot">
          <span role="status">{feedback}</span>
          {copyText && (
            <button className="btn btn-outline btn-sm" onClick={() => void copy()}>
              <Copy size={14} />
              复制
            </button>
          )}
          <button className="btn btn-outline btn-sm" onClick={() => ref.current?.close()}>
            关闭
          </button>
        </div>
      </dialog>
    </>
  );
}

export function Constraints({ repos, files }: { repos: string[]; files: KnowledgeWebStateSnapshot['fasfiles'] }) {
  const [selection, setSelection] = useState('');
  const active = repos.includes(selection) ? selection : repos[0];
  const byRepo = new Map(files.map((file) => [file.repo, file]));
  const file = active ? byRepo.get(active) : undefined;
  return (
    <section className="surface-card" data-testid="knowledge-fasfile-panel">
      <div className="sc-head">
        <h2 className="sc-title">
          项目约束<span className="pill pill-sys">只读 · 仓库同步</span>
        </h2>
        <span className="subtle">
          {repos.length} 个仓库 · {byRepo.size} 个已有 Fasfile 缓存
        </span>
      </div>
      <p className="info-strip blue">项目约束以仓库主分支上的 Fasfile 为准。修改需提交 PR 并通过评审。</p>
      <div className="repo-tabs">
        {repos.map((repo) => (
          <button
            key={repo}
            title={repo}
            aria-pressed={repo === active}
            className={'repo-tab' + (repo === active ? ' active' : '')}
            onClick={() => setSelection(repo)}
          >
            <span className={'r-dot ' + (byRepo.has(repo) ? 'ok' : 'missing')} />
            {repo.split('/').pop()}
            {!byRepo.has(repo) && <span className="pill pill-warn">暂无同步数据</span>}
          </button>
        ))}
      </div>
      {file ? (
        <div className="fasfile-box">
          <div className="ff-head">
            <div className="chapter-chain">
              <strong className="mono">{file.repo}</strong>
              <span className="pill pill-brand mono">Fasfile</span>
              <span className="mono subtle" title={file.commitSha}>
                {file.branch}@{file.commitSha.slice(0, 7)}
              </span>
            </div>
            <div className="chapter-chain">
              <Drawer key={file.repo} trigger="查看 YAML" title={'Fasfile YAML · ' + file.repo} copyText={file.rawYaml}>
                <span className="mono">
                  {file.branch}@{file.commitSha}
                </span>
                <pre className="mono" data-testid={'fasfile-readonly-code-' + file.repo}>
                  {file.rawYaml}
                </pre>
              </Drawer>
              {file.reviewPrUrl && (
                <a
                  className="btn btn-outline btn-xs"
                  href={file.reviewPrUrl}
                  target="_blank"
                  rel="noreferrer"
                  data-testid={'fasfile-pr-link-' + file.repo}
                >
                  前往 GitHub 提交修改 PR
                </a>
              )}
            </div>
          </div>
          <p className="subtle sync-time">
            同步时间{' '}
            <time dateTime={file.syncedAt}>{new Date(file.syncedAt).toLocaleString('zh-CN', { hour12: false })}</time>
          </p>
        </div>
      ) : (
        <p className="info-strip">{active ? active + ' · 暂无同步数据' : '暂无关联仓库'}</p>
      )}
    </section>
  );
}

export function Guidelines({
  items,
  save,
}: {
  items: KnowledgeWebStateSnapshot['guidelines'];
  save: KnowledgeWebActions['saveGuideline'];
}) {
  const [notice, setNotice] = useState('');
  return (
    <section className="surface-card">
      <div className="sc-head">
        <h2 className="sc-title">
          组织规范 <span className="pill pill-sys">只读</span>
        </h2>
        {save && (
          <Drawer title="新增组织规范" trigger="新增组织规范">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const data = new FormData(form);
                const field = (key: string) => {
                  const value = data.get(key);
                  return typeof value === 'string' ? value.trim() : '';
                };
                const title = field('title');
                const contentMarkdown = field('content');
                if (!title || !contentMarkdown) {
                  setNotice('请填写规范标题和正文');
                  return;
                }
                save({ title, contentMarkdown, category: field('category') });
                setNotice('已保存组织规范「' + title + '」');
                form.reset();
              }}
              onInput={() => setNotice('')}
            >
              <label>
                规范标题
                <input required name="title" data-testid="guideline-title-input" placeholder="规范标题" />
              </label>
              <label>
                规范分类
                <Select name="category" aria-label="规范分类">
                  <option value="engineering">工程规范</option>
                  <option value="security">安全红线</option>
                  <option value="review">评审标准</option>
                </Select>
              </label>
              <label>
                规范正文
                <textarea
                  required
                  name="content"
                  rows={10}
                  data-testid="guideline-content-input"
                  placeholder="输入 Markdown 格式规范正文…"
                />
              </label>
              <div className="sc-head">
                <span role="status" data-testid="guideline-saved-notice">
                  {notice}
                </span>
                <button className="btn btn-primary" type="submit" data-testid="guideline-save-btn">
                  保存规范
                </button>
              </div>
            </form>
          </Drawer>
        )}
      </div>
      <div className="knowledge-rows">
        {items.map((g) => (
          <div key={g.id} data-testid={'guideline-card-' + g.slug}>
            <Drawer
              buttonClass="std-row"
              title={'组织规范 · ' + g.title}
              trigger={
                <>
                  <span>
                    <strong>{g.title}</strong>
                    <span className="summary subtle">{g.contentMarkdown}</span>
                  </span>
                  <ChevronRight size={15} />
                </>
              }
            >
              <span className="subtle">
                {g.category} · {g.slug}
              </span>
              <p className="markdown">{g.contentMarkdown}</p>
            </Drawer>
          </div>
        ))}
        {!items.length && <p className="subtle">暂无组织规范</p>}
      </div>
    </section>
  );
}

export function Templates({ items }: { items: KnowledgeWebStateSnapshot['specTemplates'] }) {
  const [id, setId] = useState('');
  const current = items.find((t) => t.id === id) ?? items[0];
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState('');
  const body = current ? (drafts[current.id] ?? current.bodyMarkdown) : '';
  function validate() {
    if (!current) return;
    const result = validateSpecTemplateAdditiveOnly({
      layer: current.layer,
      // Derive the declared sections from the draft so removing a heading is visible to the validator.
      sections: [...body.matchAll(/^#{1,3}\s+(.+)$/gm)].map((match) => match[1]?.trim() ?? ''),
      bodyMarkdown: body,
    });
    setValidation(
      result.valid
        ? '校验通过，已保留全部必填章节与编号规则。'
        : '校验失败，缺失章节 [' +
            (result.missingSections.join(', ') || '无') +
            ']，缺失编号规则 [' +
            (result.missingIdRules.join(', ') || '无') +
            ']',
    );
  }
  return (
    <section className="surface-card" data-testid="knowledge-spec-templates-panel">
      <div className="sc-head">
        <h2 className="sc-title">
          规格模板<span className="pill pill-brand">{items.length} 套</span>
        </h2>
        {current && (
          <Drawer title={current.name} trigger="预览模板">
            <pre className="mono">{current.bodyMarkdown}</pre>
          </Drawer>
        )}
      </div>
      {items.map((t) => (
        <button
          key={t.id}
          className="template-item"
          aria-pressed={current === t}
          onClick={() => {
            setId(t.id);
            setValidation('');
          }}
        >
          <strong>
            {t.name} v{t.templateVersion}
          </strong>
          <span className="chapter-chain">
            {t.sections.map((name, i) => (
              <span key={name} className="chap-pill">
                {i + 1}. {name}
              </span>
            ))}
          </span>
        </button>
      ))}
      {current ? (
        <>
          <p className="info-strip">只能新增章节，不能删除或修改默认章节。</p>
          <details>
            <summary>编辑并校验草稿 · {current.name}</summary>
            <textarea
              className="mono"
              rows={8}
              aria-label="规格模板内容"
              data-testid="spec-template-editor"
              value={body}
              onChange={(e) => {
                setDrafts({ ...drafts, [current.id]: e.target.value });
                setValidation('');
              }}
            />
            <div className="sc-head">
              <span role="status" data-testid="spec-template-validation-msg">
                {validation}
              </span>
              <button className="btn btn-primary" onClick={validate} data-testid="spec-template-validate-btn">
                校验草稿
              </button>
            </div>
          </details>
        </>
      ) : (
        <p className="subtle">暂无规格模板</p>
      )}
    </section>
  );
}
