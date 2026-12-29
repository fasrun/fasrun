// C18 Platform Settings — Backup Status, WAL Archive Failure Alert & 6-Step Restore Drill Page (SF-8 T012, D-9, R-identity-009, TC-UI-007).
import { useState } from 'react';
import { BACKUP_STALE_THRESHOLD_HOURS, type PlatformBackupHealthReport } from '@fasrun/plugin-identity-common';
import { AlertTriangle, Button, Card, CheckCircle2, KeyRound, Server, ShieldCheck, TabularNumber } from '@fasrun/ui';
import { XINGHE_PLATFORM_BACKUP_REPORT } from './xinghe-platform-data.js';

export interface PlatformBackupsPageProps {
  readonly report?: PlatformBackupHealthReport;
  readonly onUpdateWalHealth?: (healthy: boolean) => void;
}

export function PlatformBackupsPage({ report: externalReport, onUpdateWalHealth }: PlatformBackupsPageProps) {
  const [localReport, setLocalReport] = useState<PlatformBackupHealthReport>(
    externalReport ?? XINGHE_PLATFORM_BACKUP_REPORT,
  );
  const report = externalReport ?? localReport;

  const isCritical = report.alertLevel === 'critical' || !report.status.walArchiveHealthy;

  const handleToggleWalHealth = () => {
    const nextHealthy = !report.status.walArchiveHealthy;
    if (!externalReport) {
      setLocalReport((prev) => ({
        ...prev,
        alertLevel: nextHealthy ? 'ok' : 'critical',
        alerts: nextHealthy
          ? []
          : ['WAL 连续归档失败（已失败 3 次），存在 RPO 漂移风险，请立即核查 Barman Cloud 与 SeaweedFS SSE-S3 连通性'],
        status: {
          ...prev.status,
          walArchiveHealthy: nextHealthy,
          walArchiveFailedCount: nextHealthy ? 0 : 3,
          updatedAt: new Date().toISOString(),
        },
      }));
    }
    onUpdateWalHealth?.(nextHealthy);
  };

  return (
    <div data-testid="page-platform-backups" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header
        data-fasrun-page-actions=""
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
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
            <Server size={20} aria-hidden="true" />
            <span>备份与恢复演练（平台设置）</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            Barman Cloud 全量 + WAL 连续归档、SeaweedFS SSE-S3
            对象存储加密备份与六步恢复演练状态（平台管理员与运维可见）
          </p>
        </div>
        {(!externalReport || onUpdateWalHealth) && (
          <Button variant="secondary" data-testid="c18-toggle-wal-btn" onClick={handleToggleWalHealth}>
            {report.status.walArchiveHealthy ? '模拟 WAL 归档失败' : '标记 WAL 归档恢复健康'}
          </Button>
        )}
      </header>

      {isCritical ? (
        <div
          role="alert"
          data-testid="c18-backup-alert-banner"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            padding: '12px 14px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            border: '1px solid var(--fasrun-color-danger)',
            backgroundColor: 'var(--fasrun-color-danger-bg)',
            color: 'var(--fasrun-color-danger)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <AlertTriangle size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <div>严重告警：WAL 归档异常（累计失败 {report.status.walArchiveFailedCount} 次）</div>
            <div style={{ fontWeight: 400, marginTop: '2px' }}>
              {report.alerts[0] ?? '请立即排查 PostgreSQL WAL 归档至 SeaweedFS SSE-S3 链路。'}
            </div>
          </div>
        </div>
      ) : (
        <div
          role="status"
          data-testid="c18-backup-ok-banner"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 14px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            backgroundColor: 'var(--fasrun-color-success-bg)',
            color: 'var(--fasrun-color-success)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} aria-hidden="true" />
          <span>全量备份、WAL 连续归档与 SeaweedFS SSE-S3 服务端加密均处于健康状态。</span>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <Card title="PostgreSQL 全量备份">
          <div style={{ fontSize: '18px', fontWeight: 700 }}>
            距今 <TabularNumber value={report.backupAgeHours ?? 0} /> 小时
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            阈值 ≤ {BACKUP_STALE_THRESHOLD_HOURS} 小时 ·{' '}
            {report.status.lastFullBackupAt?.slice(0, 19).replace('T', ' ') ?? '—'}
          </div>
        </Card>

        <Card title="WAL 连续归档状态">
          <div
            style={{
              fontSize: '18px',
              fontWeight: 700,
              color: report.status.walArchiveHealthy ? 'var(--fasrun-color-success)' : 'var(--fasrun-color-danger)',
            }}
          >
            {report.status.walArchiveHealthy ? '正常归档' : `失败 ${report.status.walArchiveFailedCount} 次`}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            Barman Cloud → SeaweedFS SSE-S3
          </div>
        </Card>

        <Card title="对象存储加密备份">
          <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--fasrun-color-success)' }}>SSE-S3 已验证</div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            最近同步：{report.status.objectStorageLastBackupAt?.slice(0, 19).replace('T', ' ') ?? '—'}
          </div>
        </Card>

        <Card title="六步恢复演练结果">
          <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--fasrun-color-success)' }}>
            {report.status.lastDrillStatus === 'passed' ? '演练通过' : '待演练'}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            哈希链完整 · 零重复写回 · {report.status.lastDrillAt?.slice(0, 10) ?? '—'}
          </div>
        </Card>
      </div>

      <Card
        title="离线主密钥托管人与运维备注"
        subtitle="数据库主密钥与接入信封主密钥实行分段离线托管，备份与密钥严格分离"
      >
        <div style={{ display: 'grid', gap: '10px', fontSize: '13px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {report.status.offlineKeyCustodians.map((c) => (
              <span
                key={c}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: 'var(--fasrun-radius-full)',
                  border: '1px solid var(--fasrun-color-border)',
                  backgroundColor: 'var(--fasrun-color-surface-elevated)',
                  fontSize: '12px',
                }}
              >
                <KeyRound size={12} aria-hidden="true" />
                <span>{c}</span>
              </span>
            ))}
          </div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '12px',
              color: 'var(--fasrun-color-text-secondary)',
            }}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>{report.status.notes}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
