import { Alert, DataTable, Button, FileText, GitBranch } from '@fasrun/ui';
import { useMemo, useState } from 'react';
import { parse } from 'yaml';
import { CopyText, PreviewModes, Sheet, Source, NumberedSource } from './KnowledgeControls.js';
import type { FasfileCacheView } from './types.js';

const labels = new Map(
  Object.entries({
    version: '版本',
    principles: '原则与技术约定',
    constraints: '项目约束',
    conventions: '技术约定',
    stack: '技术栈',
    required_checks: '质量门槛 · 必须通过的检查',
    coverage: '质量门槛 · 覆盖率下限',
    protected_paths: '禁止修改的路径',
    forbidden_paths: '禁止修改的路径',
    high_risk_paths: '高风险路径',
    agent: 'agent 可用的工具与命令',
    review_rules: '专门评审规则',
    pre_approval: '须事前确认的领域',
    executor_docs: '执行器说明文件',
    autonomy: '自主等级与限制',
    commands: '命令',
    tools: '工具',
    max_level: '最高等级',
    quality_gates: '质量门槛',
    flaky_quarantine_days: '不稳定测试隔离天数',
    bugfix_requires_reproducing_test: '修复需复现测试',
    patch_release_without_migrations_or_contract_changes: '补丁发布不得包含迁移或契约变更',
  }),
);
function mapping(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function describe(value: unknown): string {
  if (Array.isArray(value)) return value.map(describe).join(' · ');
  if (mapping(value))
    return Object.entries(value)
      .map(([key, v]) => (labels.get(key) ?? key) + ' ' + describe(v))
      .join('；');
  return value === true
    ? '是'
    : value === false
      ? '否'
      : typeof value === 'string' || typeof value === 'number'
        ? String(value)
        : '—';
}
function renderRows(raw: string) {
  try {
    const parsed: unknown = parse(raw, { maxAliasCount: 0, logLevel: 'error' });
    if (!mapping(parsed)) return [];
    return Object.entries(parsed).flatMap(([key, value]) => {
      if (key === 'quality_gates' && mapping(value))
        return Object.entries(value).map(([gate, v]) => ({
          name: labels.get(gate) ?? '质量门槛 · ' + gate,
          text: describe(v),
        }));
      return [{ name: labels.get(key) ?? key, text: (key === 'version' ? 'version ' : '') + describe(value) }];
    });
  } catch {
    return [];
  }
}
function Fasfile({ file }: { file: FasfileCacheView }) {
  const [source, toggle] = useState(false);
  const [draft, show] = useState(false);
  const rows = useMemo(() => renderRows(file.rawYaml), [file.rawYaml]);
  const version = file.branch + '@' + file.commitSha.slice(0, 7);
  const pr = file.reviewPrUrl.match(/^https:\/\/[^?#]+\/(?:pull|merge_requests)\/(\d+)/)?.[1];
  const suggestion =
    '更新 ' + file.repo + ' 的 Fasfile\n基于 ' + file.branch + '@' + file.commitSha + '\n\n' + file.rawYaml;
  return (
    <>
      <div className="source-preview-bar process-preview">
        <div className="k-row fasfile-meta">
          <FileText size={15} />
          <strong>{file.repo} · Fasfile</strong>
          <span className="pill pill-neutral mono" title={file.commitSha}>
            {version}
          </span>
          <span className="wf-sub">
            {pr ? '最近修改：' : '最近同步 ' + new Date(file.syncedAt).toLocaleDateString('zh-CN') + ' '}
            {file.reviewPrUrl.startsWith('https://') && (
              <a href={file.reviewPrUrl} target="_blank" rel="noreferrer" data-testid={'fasfile-pr-link-' + file.repo}>
                {pr ? 'PR #' + pr : '比较变更'}
              </a>
            )}
          </span>
        </div>
        {file.rawYaml.trim() && (
          <>
            <PreviewModes label="Fasfile 预览" source={source} showSource={toggle} />
            <CopyText value={file.rawYaml} />
          </>
        )}
      </div>
      {!file.rawYaml.trim() ? (
        <div className="undeclared-card">该仓库尚未声明 Fasfile</div>
      ) : source ? (
        <div className="fasfile-code" data-testid={'fasfile-readonly-code-' + file.repo}>
          <NumberedSource
            label="Fasfile YAML 源码"
            lines={file.rawYaml.split(/\r?\n/)}
            version={version}
            path={file.repo + '/Fasfile'}
          />
        </div>
      ) : rows.length ? (
        <div className="fasfile-scroll" role="region" aria-label="项目约束表格" tabIndex={0}>
          <DataTable className="fasfile-kv-table">
            <tbody>
              {rows.map(({ name, text }, i) => (
                <tr key={i}>
                  <th scope="row">{name}</th>
                  <td className={name === '禁止修改的路径' ? 'mono' : ''}>{text || '—'}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
      ) : (
        <div className="undeclared-card">未能解析此 Fasfile，请切换至 YAML 源码查看。</div>
      )}
      <div>
        <Button variant="rimless" embedded className="btn btn-ghost btn-xs" onClick={() => show(true)}>
          预览变更草案
        </Button>
      </div>
      {draft && (
        <Sheet title="Fasfile 变更草案" close={() => show(false)}>
          <section className="d-card">复制后在仓库分支中编辑并提交评审。此处不会创建 PR 或修改主分支。</section>
          <Source title="评审草案" value={suggestion} />
        </Sheet>
      )}
    </>
  );
}

export function Constraints({
  q,
  onOpenRepo,
  repos,
  files,
  teamName,
}: {
  q: string;
  repos: string[];
  onOpenRepo: ((repo: string) => void) | undefined;
  files: readonly FasfileCacheView[];
  teamName: string;
}) {
  const [selection, select] = useState('');
  const [filter, choose] = useState('全部');
  const map = new Map(files.map((f) => [f.repo, f]));

  const status = (repo: string) => (!map.has(repo) ? '未同步' : map.get(repo)?.rawYaml.trim() ? '已声明' : '未声明');
  const visible = repos.filter(
    (repo) => repo.toLowerCase().includes(q.trim().toLowerCase()) && (filter === '全部' || filter === status(repo)),
  );
  const active = visible.includes(selection) ? selection : visible[0];
  const file = active ? map.get(active) : undefined;
  const names = visible.map((r) => r.split('/').at(-1));
  return (
    <section className="main-card two-col">
      <div className="tree-pane">
        <div className="tree-pane-head">
          仓库 Fasfile<span className="pill pill-neutral">只读</span>
        </div>
        <div className="repo-filter">
          <div className="k-row">
            {['全部', '已声明', '未声明'].map((s) => (
              <Button
                variant="rimless"
                embedded
                key={s}
                aria-pressed={s === filter}
                className={'filter-pill-btn' + (s === filter ? ' active' : '')}
                onClick={() => choose(s)}
              >
                {s}
              </Button>
            ))}
          </div>
        </div>
        <div className="tree-pane-body">
          {visible.map((r, i) => (
            <Button
              variant="rimless"
              embedded
              key={r}
              className={'repo-nav-btn' + (active === r ? ' active' : '')}
              title={r}
              aria-pressed={active === r}
              onClick={() => select(r)}
            >
              <span className="repo-nav-left">
                <GitBranch size={14} />
                <span className="truncate">
                  {names.indexOf(names[i]) === names.lastIndexOf(names[i]) ? names[i] : r}
                </span>
              </span>
              <span
                className={
                  'pill ' +
                  (status(r) === '已声明' ? 'pill-green' : status(r) === '未声明' ? 'pill-amber' : 'pill-neutral')
                }
              >
                {status(r)}
              </span>
            </Button>
          ))}
        </div>
        <div className="tree-pane-foot">
          {teamName} · {repos.length} 个仓库 · {repos.filter((r) => status(r) === '已声明').length} 个已声明 Fasfile
        </div>
      </div>
      <div className="fasfile-pane">
        <Alert className="info-banner" density="compact" tone="info">
          <span>
            项目约束以仓库主分支上的 Fasfile 为准；修改走 PR，由 CODEOWNERS 中的团队负责人批准。
            <b>Fasfile 只能收紧组织的安全策略，不能放宽。</b>
          </span>
        </Alert>
        {active && onOpenRepo && !file?.rawYaml.trim() && (
          <Button variant="rimless" embedded className="btn btn-secondary open-repo" onClick={() => onOpenRepo(active)}>
            前往仓库发起存量接入 ↗
          </Button>
        )}
        {file ? (
          <Fasfile key={file.repo} file={file} />
        ) : (
          <p className="info-strip">
            {active ? active + ' · 暂无同步数据' : repos.length ? '没有匹配的仓库' : '暂无关联仓库'}
          </p>
        )}
      </div>
    </section>
  );
}
