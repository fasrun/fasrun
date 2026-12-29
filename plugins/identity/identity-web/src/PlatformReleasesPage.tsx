// C17 Platform Settings — Platform Releases & Staging Acceptance Upgrade Gate Page (SF-8 T012, D-9, R-identity-009, TC-UI-007).
import { useState } from 'react';
import type { PlatformReleaseRecord, ReleaseType, StagingAcceptanceStatus } from '@fasrun/plugin-identity-common';
import { AlertTriangle, Button, Card, CheckCircle2, Play, ShieldCheck } from '@fasrun/ui';
import { XINGHE_PLATFORM_RELEASES } from './xinghe-platform-data.js';

export interface PlatformReleasesPageProps {
  readonly releases?: readonly PlatformReleaseRecord[];
  readonly onApproveRelease?: (releaseId: string) => void | Promise<void>;
}

const RELEASE_TYPE_LABELS: Readonly<Record<ReleaseType, string>> = {
  patch: '修订版（patch）',
  minor: '次版本（minor）',
  major: '主版本（major）',
};

const STAGING_LABELS: Readonly<
  Record<StagingAcceptanceStatus, { readonly label: string; readonly bg: string; readonly color: string }>
> = {
  passed: { label: '验证环境验收通过', bg: 'var(--fasrun-color-success-bg)', color: 'var(--fasrun-color-success)' },
  failed: { label: '验证环境验收失败', bg: 'var(--fasrun-color-danger-bg)', color: 'var(--fasrun-color-danger)' },
  not_run: { label: '未做验证环境验收', bg: 'var(--fasrun-color-warning-bg)', color: 'var(--fasrun-color-warning)' },
};

export function PlatformReleasesPage({ releases: initialReleases, onApproveRelease }: PlatformReleasesPageProps) {
  const [localReleases, setLocalReleases] = useState<readonly PlatformReleaseRecord[]>(
    initialReleases ?? XINGHE_PLATFORM_RELEASES,
  );
  const releases = initialReleases ?? localReleases;

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const handleApprove = async (rel: PlatformReleaseRecord) => {
    const requiresStaging = rel.releaseType === 'minor' || rel.releaseType === 'major';
    if (requiresStaging && rel.stagingAcceptanceStatus !== 'passed') {
      setError(
        `升级放行门禁拦截：${rel.componentVersion}（${RELEASE_TYPE_LABELS[rel.releaseType]}）缺少验证环境验收通过记录，禁止放行升级！`,
      );
      setNotice(null);
      return;
    }

    setError(null);
    if (!initialReleases) {
      setLocalReleases((prev) =>
        prev.map((r) =>
          r.id === rel.id
            ? { ...r, approvalStatus: 'approved', approvedBy: '平台管理员', approvedAt: new Date().toISOString() }
            : r,
        ),
      );
    }
    if (onApproveRelease) {
      setBusy(true);
      setNotice(null);
      try {
        await onApproveRelease(rel.id);
      } catch {
        setError('放行失败，请检查验收状态与权限后重试。');
        return;
      } finally {
        setBusy(false);
      }
    }
    setNotice(
      `已批准放行版本 ${rel.componentVersion}（验收编号：${rel.stagingAcceptanceRef ?? '补丁直通'}），已写入平台审计链。`,
    );
  };

  return (
    <div data-testid="page-platform-releases" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header>
        <h1
          style={{
            margin: 0,
            fontSize: '20px',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Play size={20} aria-hidden="true" />
          <span>版本与升级放行（平台设置）</span>
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          管理控制平面组件与执行节点版本兼容区间；次版本 / 主版本升级必须附带验证环境验收通过记录方可放行
        </p>
      </header>

      {error ? (
        <div
          role="alert"
          data-testid="c17-gate-error"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor: 'var(--fasrun-color-danger-bg)',
            color: 'var(--fasrun-color-danger)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          data-testid="c17-gate-notice"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor: 'var(--fasrun-color-success-bg)',
            color: 'var(--fasrun-color-success)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      <Card title="平台发布与升级放行清单" subtitle="严禁短时 Agent 身份或无验证环境验收记录的次版本/主版本绕过门禁">
        <div style={{ display: 'grid', gap: '12px' }}>
          {releases.map((rel) => {
            const stg = STAGING_LABELS[rel.stagingAcceptanceStatus];
            return (
              <div
                key={rel.id}
                data-testid={`c17-release-row-${rel.componentVersion}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: 'var(--fasrun-radius, 3px)',
                  border: '1px solid var(--fasrun-color-border)',
                }}
              >
                <div style={{ display: 'grid', gap: '4px', maxWidth: '720px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '15px', fontFamily: 'var(--fasrun-font-mono)' }}>
                      v{rel.componentVersion}
                    </strong>
                    <span style={pillStyle}>{RELEASE_TYPE_LABELS[rel.releaseType]}</span>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        backgroundColor: stg.bg,
                        color: stg.color,
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      {stg.label}
                    </span>
                    {rel.stagingAcceptanceRef ? (
                      <code style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                        {rel.stagingAcceptanceRef}
                      </code>
                    ) : null}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>{rel.notes}</div>
                  <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                    节点兼容区间：<code>{rel.minNodeVersion}</code> – <code>{rel.maxNodeVersion ?? 'latest'}</code>
                  </div>
                </div>

                <div>
                  {rel.approvalStatus === 'draft' ? (
                    <Button
                      variant="primary"
                      data-testid={`c17-approve-${rel.componentVersion}`}
                      disabled={busy}
                      onClick={() => void handleApprove(rel)}
                    >
                      <ShieldCheck size={14} aria-hidden="true" />
                      <span>批准放行升级</span>
                    </Button>
                  ) : (
                    <span
                      data-testid={`c17-status-${rel.componentVersion}`}
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--fasrun-color-success)',
                      }}
                    >
                      {rel.approvalStatus === 'rolled_out' ? '已完成滚动升级' : '已批准放行'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

const pillStyle: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 'var(--fasrun-radius-full)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface-elevated)',
  fontSize: '11px',
  color: 'var(--fasrun-color-text-secondary)',
};
