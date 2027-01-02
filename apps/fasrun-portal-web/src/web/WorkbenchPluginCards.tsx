import { Button } from '@fasrun/ui';
import { allowedExtensionSlot } from '@fasrun/frontend-plugin-api';
import type { TenantData, WorkbenchCard } from './api/portal-api.js';
import type { ExecutionScope } from './ExecutionScope.js';
import { isArchivedWork } from '@fasrun/plugin-orchestration-web';

function Readiness({ data, card }: { data: TenantData; card: WorkbenchCard }) {
  const active = data.workList.filter((w) => !isArchivedWork(w.status));
  const checks = active.flatMap((w) =>
    w.progress?.releaseCheck
      ? [w.progress.releaseCheck]
      : (w.reviewPrs ?? [])
          .filter((pr) => pr.status !== 'merged' && pr.status !== 'closed')
          .map((pr) => ({
            highRisk: pr.riskLevel === 'high' || !!pr.aiBlockingIssuesCount,
            blocked: !!pr.gateBlocker,
            changedFiles: pr.executionScopeCheck?.changedFilesCount,
            failed: !!pr.externalChecks?.some((c) => c.status === 'failed'),
          })),
  );
  const high = checks.filter((c) => c.highRisk).length;
  const large = checks.filter((c) => (c.changedFiles ?? 0) >= card.warnChangedFiles).length;
  const queued = active.filter(
    (w) => w.progress?.mergeQueued || w.reviewPrs?.some((pr) => pr.status === 'merge_queued'),
  ).length;
  const failed = active.filter(
    (w) =>
      w.progress?.releaseCheck?.failed ||
      w.progress?.failedChecks ||
      w.status === 'failed' ||
      w.reviewPrs?.some((pr) => pr.externalChecks?.some((c) => c.status === 'failed')),
  ).length;
  const blocked = data.todos.filter((t) => t.status === 'pending').length;
  const stats = data.summary?.overview?.repoStats;
  const drifts = stats ? Object.values(stats).reduce((n, row) => n + row.openDrifts, 0) : null;
  const issues =
    failed ||
    blocked ||
    checks.some((c) => c.blocked) ||
    (card.requireZeroHighRiskFindings && high) ||
    (card.requireSpecFreshness && drifts);
  const status = issues
    ? '未就绪'
    : !active.length
      ? '暂无进行中的工作'
      : (card.requireSpecFreshness && drifts === null) || !checks.length
        ? '待核验'
        : large
          ? '变更较多，请复核'
          : '未发现阻塞';
  return (
    <>
      <strong>{status}</strong>
      <p>
        待合并 {queued} · 高风险 {high} · 检查失败 {failed} · 待处理 {blocked}
      </p>
      <small>
        规格漂移 {drifts ?? '待同步'} · 变更达到 {card.warnChangedFiles} 个文件的 PR 有 {large} 个
      </small>
    </>
  );
}

export function WorkbenchPluginCards({
  data,
  navigate,
  scope,
}: {
  data: TenantData;
  navigate: (path: string) => void;
  scope: ExecutionScope;
}) {
  if (data.pluginCards === null) return <p role="status">扩展卡片加载失败，请刷新重试。</p>;
  if (!data.pluginCards?.length) return null;
  return (
    <section className="ext-cards" aria-label="工作台扩展卡片">
      {data.pluginCards.map((card) => (
        <article key={card.id} data-tone={card.highlightTone}>
          <header>
            <b>{card.title}</b>
            {card.badgeText && <span className="ext-tag">{card.badgeText}</span>}
            {data.permissions.has('plugin.approve') && (
              <Button variant="rimless" embedded className="ext-link" onClick={() => navigate('/admin/plugins')}>
                配置 ↗
              </Button>
            )}
          </header>
          {card.pluginName === 'fasrun.builtin.release-readiness' ? (
            <Readiness data={data} card={card} />
          ) : (
            <>
              <p>{card.summary}</p>
              <div className="ext-actions">
                {card.quickLinks.map(({ url, label }, i) => {
                  if (/[\s\\]/u.test(url)) return null;
                  if (
                    !card.pluginName.startsWith('fasrun.builtin.') &&
                    (!/^\/[a-zA-Z0-9_/-]+$/.test(url) || !allowedExtensionSlot({ kind: 'page', path: url }))
                  )
                    return null;
                  if (url.startsWith('/') && !url.startsWith('//'))
                    return (
                      <Button
                        variant="rimless"
                        embedded
                        key={i}
                        className="ext-link"
                        onClick={() => navigate(url.startsWith('/admin/') ? url : scope.href(url))}
                      >
                        {label}
                      </Button>
                    );
                  return /^https:\/\/[^/]/i.test(url) ? (
                    <a key={i} href={url} target="_blank" rel="noopener noreferrer">
                      {label} ↗
                    </a>
                  ) : null;
                })}
              </div>
            </>
          )}
        </article>
      ))}
    </section>
  );
}
