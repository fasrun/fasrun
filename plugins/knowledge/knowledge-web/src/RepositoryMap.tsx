import { FormError, DataTable, Input, Button, RefreshCw } from '@fasrun/ui';
import { useEffect, useMemo, useState } from 'react';
import { parse } from 'yaml';
import type { CodeMapQueryResult } from '@fasrun/plugin-knowledge-common';
import type { FasfileCacheView, RepositoryTools } from './types.js';
import { hasFasfile } from './RepositoryHealth.js';

function values(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.flatMap(values);
  if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') return [String(raw)];
  if (raw && typeof raw === 'object')
    return Object.entries(raw).flatMap(([k, v]) => values(v).map((s) => k + ' · ' + s));
  return [];
}
function parsedFields(file?: FasfileCacheView) {
  let yaml: Record<string, unknown>;
  try {
    yaml = (parse(file?.rawYaml ?? '', { maxAliasCount: 0 }) as Record<string, unknown>) ?? {};
  } catch {
    return [];
  }
  const summary = file?.parsedSummary;
  const security = yaml.security_overrides as Record<string, unknown> | undefined;
  const agent = yaml.agent as Record<string, unknown> | undefined;
  const quality = yaml.quality_gates as Record<string, unknown> | undefined;
  const rows: [string, unknown][] = [
    [
      '构建 / 测试 / 检查命令',
      summary?.commands ?? yaml.commands ?? agent?.commands ?? [summary?.buildCmd, summary?.testCmd, summary?.lintCmd],
    ],
    ['必需检查', quality?.required_checks],
    ['内容排除路径', summary?.excludedPaths ?? security?.excluded_paths],
    ['高风险路径', yaml.high_risk_paths],
    ['事前确认领域', summary?.preConfirmDomains ?? yaml.pre_confirm_domains],
    ['评审规则', summary?.reviewRules ?? yaml.review_rules],
  ];
  return rows.map(([title, raw]) => ({ title, items: values(raw) }));
}
export function RepositoryMap({
  file,
  repo,
  operations,
}: {
  file: FasfileCacheView | undefined;
  repo: string;
  operations: RepositoryTools | undefined;
}) {
  const [raw, setRaw] = useState(false);
  const [map, setMap] = useState<CodeMapQueryResult | null>();
  const [term, setTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const load = operations?.loadMap;
  const fields = useMemo(() => parsedFields(file), [file]);
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    setLoading(true);
    void load(repo, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result && result.repo !== repo) throw Error();
        setMap(result);
        setError('');
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setMap(null);
          setError('地图读取失败，请检查仓库授权与内容排除策略。');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load, repo, revision, file?.commitSha]);
  async function update() {
    if (!operations?.updateMap || loading) return;
    setLoading(true);
    setError('');
    try {
      await operations.updateMap(repo);
      setRevision((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : '更新失败，请重试');
      setLoading(false);
    }
  }
  const rows = map?.modules.filter((m) =>
    [m.modulePath, ...m.specReferences].join(' ').toLowerCase().includes(term.trim().toLowerCase()),
  );
  return (
    <>
      <section className="ins-sec fr-form-card rp-wide">
        <div className="rp-pair">
          <h3>Fasfile · 默认分支只读</h3>
          {hasFasfile(file) && (
            <div className="rp-switch">
              {['结构化解析', '原始 YAML'].map((title, i) => (
                <Button variant="rimless" embedded key={title} aria-pressed={raw === !!i} onClick={() => setRaw(!!i)}>
                  {title}
                </Button>
              ))}
            </div>
          )}
        </div>
        {file && hasFasfile(file) ? (
          <>
            <p className="rt-sub">
              {file.branch} @ {file.commitSha.slice(0, 8)} · 仅通过仓库 PR 评审合并后同步
            </p>
            {raw ? (
              <pre>{file.rawYaml}</pre>
            ) : (
              <>
                {fields.map(({ title, items }) => (
                  <div key={title} className="rp-field">
                    <b>{title}</b>
                    <div>{items.length ? items.map((s, i) => <code key={i}>{s}</code>) : '未配置'}</div>
                  </div>
                ))}
                {!fields.length && <p>无法解析，请查看原始 YAML。</p>}
                {typeof file.parsedSummary?.constraintsSummary === 'string' && (
                  <details>
                    <summary>完整约束摘要</summary>
                    <pre>{file.parsedSummary.constraintsSummary}</pre>
                  </details>
                )}
              </>
            )}
            {/^https:\/\/[^/@\s]+\//.test(file.reviewPrUrl) && (
              <a className="rp-link" href={file.reviewPrUrl} target="_blank" rel="noreferrer">
                在仓库提 PR 修改 Fasfile ↗
              </a>
            )}
          </>
        ) : (
          <p>当前仓库尚未配置 Fasfile，可从概览发起存量接入。</p>
        )}
      </section>
      <section className="ins-sec fr-form-card rp-wide">
        <div className="rp-pair">
          <h3>主干代码地图</h3>
          {operations?.updateMap && (
            <Button size="sm" disabled={loading} onClick={() => void update()}>
              <RefreshCw size={13} />
              增量更新地图
            </Button>
          )}
        </div>
        <p className="rt-sub">tree-sitter 确定性增量解析 · 不调用 LLM · 遵循内容排除规则</p>
        {loading && <p role="status">正在读取主干地图…</p>}
        {error && (
          <FormError className="rp-bad" as="p">
            {error}
          </FormError>
        )}
        {map ? (
          <>
            <div className="rp-metrics">
              {[
                ['模块数', map.modules.length],
                ['导出符号', map.totalSymbols],
                ['规格测试映射', map.modules.reduce((n, m) => n + m.specReferences.length, 0)],
                ['已排除文件', map.excludedFileCount ?? '—'],
              ].map(([label, value]) => (
                <span key={label}>
                  {label}
                  <strong>{value}</strong>
                </span>
              ))}
            </div>
            <p className="rt-sub">
              {map.branch} @ {map.commitSha.slice(0, 8)} {map.generatedAt && new Date(map.generatedAt).toLocaleString()}
            </p>
            <Input
              type="search"
              aria-label="搜索模块路径或规格编号"
              placeholder="搜索模块路径或规格编号"
              className="field-input rp-query"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
            <DataTable className="rp-modules">
              <thead>
                <tr>
                  <th>模块路径</th>
                  <th>符号</th>
                  <th>规格编号</th>
                  <th>测试文件</th>
                </tr>
              </thead>
              <tbody>
                {rows?.map((m) => (
                  <tr key={m.modulePath}>
                    <td>{m.modulePath}</td>
                    <td>{m.exportedSymbols.length}</td>
                    <td>{m.specReferences.join(' · ') || '—'}</td>
                    <td>{m.testFiles.length}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
            {!rows?.length && <p>未找到匹配的模块</p>}
          </>
        ) : (
          !loading && !error && <p>尚未生成代码地图</p>
        )}
      </section>
    </>
  );
}
