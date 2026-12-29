// C16 Platform Settings — 3-Level Product Telemetry Management Page (SF-8 T012, D-9, R-insight-004, TC-UI-007).
import { useState, type FormEvent } from 'react';
import {
  buildLevel1TelemetryPayload,
  LEVEL1_MIN_GROUP_MEMBERS,
  PRODUCT_TELEMETRY_ENDPOINT,
  type ProductTelemetryLevel,
  type TelemetryConfigRecord,
  type TelemetryGroupSnapshot,
} from '@fasrun/plugin-insight-common';
import {
  AlertTriangle,
  Button,
  Card,
  CheckCircle2,
  Eye,
  ShieldCheck,
  SlidersHorizontal,
  TabularNumber,
} from '@fasrun/ui';
import { XINGHE_TELEMETRY_CONFIG, XINGHE_TELEMETRY_GROUP_SNAPSHOTS } from './xinghe-usage-data.js';

export interface PlatformTelemetryPageProps {
  readonly initialConfig?: TelemetryConfigRecord;
  readonly groupSnapshots?: readonly TelemetryGroupSnapshot[];
  readonly onSaveTelemetryConfig?: (next: {
    readonly level: ProductTelemetryLevel;
    readonly dataAgreementRef: string | null;
  }) => void | Promise<void>;
}

const LEVEL_OPTIONS: ReadonlyArray<{
  readonly level: ProductTelemetryLevel;
  readonly title: string;
  readonly desc: string;
}> = [
  {
    level: 0,
    title: '级别 0 — 仅本地采集（默认 · 零外连）',
    desc: '产品事件仅在本地白名单存储（保留 90 天），严禁向外部遥测端点发起任何网络连接。',
  },
  {
    level: 1,
    title: '级别 1 — 每周匿名聚合摘要',
    desc: `仅发送版本、部署规模桶与 >= ${LEVEL1_MIN_GROUP_MEMBERS} 人分组的聚合指标，自动剔除 < ${LEVEL1_MIN_GROUP_MEMBERS} 人小组，零文本字段。`,
  },
  {
    level: 2,
    title: '级别 2 — 假名化事件流（须登记数据协议）',
    desc: '须先登记签署的数据协议编号；所有成员/组织标识经部署私钥 HMAC-SHA256 不可逆假名化，端点不可达时直接丢弃不积压。',
  },
];

export function PlatformTelemetryPage({
  initialConfig = XINGHE_TELEMETRY_CONFIG,
  groupSnapshots = XINGHE_TELEMETRY_GROUP_SNAPSHOTS,
  onSaveTelemetryConfig,
}: PlatformTelemetryPageProps) {
  const [level, setLevel] = useState<ProductTelemetryLevel>(initialConfig.level);
  const [agreementRef, setAgreementRef] = useState<string>(initialConfig.dataAgreementRef ?? '');
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [previewJson, setPreviewJson] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedRef = agreementRef.trim();
    if (level === 2 && !trimmedRef) {
      setError('安全合规拦截：启用级别 2 假名化遥测前，必须填写已签署的数据协议编号（dataAgreementRef）。');
      setSavedNotice(null);
      return;
    }
    setError(null);
    if (onSaveTelemetryConfig) {
      setBusy(true);
      setSavedNotice(null);
      try {
        await onSaveTelemetryConfig({ level, dataAgreementRef: trimmedRef || null });
      } catch {
        setError('保存失败，请检查遥测配置与权限后重试。');
        return;
      } finally {
        setBusy(false);
      }
    }
    setSavedNotice(
      level === 0
        ? '已保存遥测级别 0：本部署严格保持零外连，仅本地白名单存储。'
        : level === 1
          ? `已保存遥测级别 1：每周聚合摘要将自动剔除 < ${LEVEL1_MIN_GROUP_MEMBERS} 人分组。`
          : `已保存遥测级别 2（数据协议：${trimmedRef}），已启用部署私钥 HMAC-SHA256 假名化。`,
    );
  };

  const handlePreviewLevel1 = () => {
    const payload = buildLevel1TelemetryPayload({
      periodStart: '2026-12-08T00:00:00.000Z',
      periodEnd: '2026-12-15T00:00:00.000Z',
      productVersion: '0.4.2',
      enabledFeatures: ['governance', 'connect.jira', 'entry.assistant', 'insight.usage'],
      groupSnapshots,
    });
    setPreviewJson(JSON.stringify(payload, null, 2));
  };

  return (
    <div data-testid="page-platform-telemetry" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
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
          <SlidersHorizontal size={20} aria-hidden="true" />
          <span>产品遥测（平台设置）</span>
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          三级别产品遥测本地采集与自托管上报控制（与 OpenTelemetry 运维遥测严格分离，Zod 白名单拒绝任何自由文本）
        </p>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 'var(--fasrun-space-3)',
        }}
      >
        <Card title="当前遥测级别">
          <div data-testid="c16-current-level" style={{ fontSize: '22px', fontWeight: 700 }}>
            级别 <TabularNumber value={level} />
          </div>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            {level === 0 ? '零外连（仅本地采集）' : level === 1 ? '匿名周报摘要（>=5人分组）' : 'HMAC-SHA256 假名化'}
          </div>
        </Card>
        <Card title="官方遥测端点（只读）">
          <code style={{ fontSize: '13px', fontWeight: 600 }}>{PRODUCT_TELEMETRY_ENDPOINT}</code>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            端点不可达时直接丢弃，不积压本地队列
          </div>
        </Card>
        <Card title="假名化密钥引用">
          <code style={{ fontSize: '13px', fontWeight: 600 }}>{initialConfig.hmacKeyRef}</code>
          <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', marginTop: '4px' }}>
            部署私有密钥，永不外发
          </div>
        </Card>
      </div>

      <Card title="配置产品遥测级别" subtitle="仅平台管理员可修改；级别 0 为默认出厂状态且保证零外连">
        <form onSubmit={(event) => void handleSave(event)} style={{ display: 'grid', gap: '12px' }}>
          <div style={{ display: 'grid', gap: '8px' }}>
            {LEVEL_OPTIONS.map((opt) => (
              <label
                key={opt.level}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '10px 12px',
                  borderRadius: 'var(--fasrun-radius, 3px)',
                  border:
                    level === opt.level
                      ? '1px solid var(--fasrun-color-accent)'
                      : '1px solid var(--fasrun-color-border)',
                  backgroundColor:
                    level === opt.level ? 'var(--fasrun-color-accent-soft)' : 'var(--fasrun-color-surface)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="telemetry-level"
                  data-testid={`c16-level-radio-${opt.level}`}
                  checked={level === opt.level}
                  onChange={() => {
                    setLevel(opt.level);
                    setError(null);
                  }}
                />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '13px' }}>{opt.title}</div>
                  <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)', marginTop: '2px' }}>
                    {opt.desc}
                  </div>
                </div>
              </label>
            ))}
          </div>

          <label style={{ display: 'grid', gap: '4px', fontSize: '12px', maxWidth: '420px' }}>
            <span>数据协议编号（仅级别 2 必填，例如 DPA-XINGHE-2026-01）</span>
            <input
              type="text"
              aria-label="数据协议编号"
              data-testid="c16-agreement-input"
              placeholder="例如：DPA-XINGHE-2026-01"
              value={agreementRef}
              onChange={(e) => setAgreementRef(e.target.value)}
              style={{
                padding: '7px 10px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                border: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface)',
                color: 'var(--fasrun-color-text-primary)',
                fontSize: '13px',
              }}
            />
          </label>

          {error ? (
            <div
              role="alert"
              data-testid="c16-error"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                backgroundColor: 'var(--fasrun-color-danger-bg)',
                color: 'var(--fasrun-color-danger)',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              <AlertTriangle size={14} aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {savedNotice ? (
            <div
              role="status"
              data-testid="c16-saved"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                backgroundColor: 'var(--fasrun-color-success-bg)',
                color: 'var(--fasrun-color-success)',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>{savedNotice}</span>
            </div>
          ) : null}

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button type="submit" variant="primary" disabled={busy} data-testid="c16-save-btn">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>保存遥测级别</span>
            </Button>
            {!!groupSnapshots.length && (
              <Button variant="secondary" data-testid="c16-preview-btn" onClick={handlePreviewLevel1}>
                <Eye size={14} aria-hidden="true" />
                <span>预览 Level 1 脱敏报文</span>
              </Button>
            )}
          </div>
        </form>
      </Card>

      {previewJson ? (
        <Card
          title="Level 1 每周匿名摘要报文预览"
          subtitle={`已自动剔除人数少于 ${LEVEL1_MIN_GROUP_MEMBERS} 人的小组（suppressedGroupCount > 0），零自由文本`}
          testId="c16-level1-preview"
        >
          <pre
            style={{
              margin: 0,
              padding: '10px 12px',
              borderRadius: 'var(--fasrun-radius, 3px)',
              backgroundColor: 'var(--fasrun-color-surface-elevated)',
              fontFamily: 'var(--fasrun-font-mono)',
              fontSize: '12px',
              overflowX: 'auto',
            }}
          >
            {previewJson}
          </pre>
        </Card>
      ) : null}
    </div>
  );
}
