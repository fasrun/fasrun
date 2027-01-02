import { PageHeader, Radio, DataTable, Alert, Button, Input } from '@fasrun/ui';
import { useState, type FormEvent } from 'react';
import {
  buildLevel1TelemetryPayload,
  LEVEL1_MIN_GROUP_MEMBERS,
  PRODUCT_TELEMETRY_ENDPOINT,
  UpdateTelemetryConfigInputSchema,
  type ProductTelemetryLevel,
  type TelemetryConfigRecord,
  type TelemetryGroupSnapshot,
  type TelemetryReportRecord,
} from '@fasrun/plugin-insight-common';
import { XINGHE_TELEMETRY_CONFIG, XINGHE_TELEMETRY_GROUP_SNAPSHOTS } from './xinghe-usage-data.js';

export interface PlatformTelemetryPageProps {
  readonly initialConfig?: TelemetryConfigRecord;
  readonly groupSnapshots?: readonly TelemetryGroupSnapshot[];
  readonly onSaveTelemetryConfig?: (next: {
    readonly level: ProductTelemetryLevel;
    readonly dataAgreementRef: string | null;
  }) => void | Promise<void>;
  readonly onPreviewTelemetry?: () => Promise<unknown>;
  readonly onSendTelemetry?: () => Promise<{ status: string; report?: unknown }>;
  readonly reports?: readonly TelemetryReportRecord[];
  readonly onRefreshReports?: () => Promise<void>;
}

const levels = [
  ['仅本地采集', '默认关闭上报，不向遥测端点发起网络连接。'],
  ['匿名聚合周报', '仅发送版本、部署规模与至少 ' + LEVEL1_MIN_GROUP_MEMBERS + ' 人的分组指标，不含自由文本。'],
  ['假名化事件流', '须先登记数据协议。成员与组织标识经假名化处理，端点不可达时直接丢弃。'],
] as const;
const statuses = {
  preview: '本地预览',
  sent: '上报成功',
  dropped_unreachable: '端点不可达，已按零积压策略丢弃',
  skipped_disabled: '已关闭上报，本次跳过',
};
function previewContent(value: unknown) {
  if (value && typeof value === 'object' && 'payload' in value)
    return {
      payload: value.payload,
      suppressedGroupCount: 'suppressedGroupCount' in value ? value.suppressedGroupCount : undefined,
    };
  return value;
}
export function PlatformTelemetryPage({
  initialConfig = XINGHE_TELEMETRY_CONFIG,
  groupSnapshots = XINGHE_TELEMETRY_GROUP_SNAPSHOTS,
  onSaveTelemetryConfig,
  onPreviewTelemetry,
  onSendTelemetry,
  reports,
  onRefreshReports,
}: PlatformTelemetryPageProps) {
  const [level, select] = useState(initialConfig.level);
  const [saved, setSaved] = useState(initialConfig.level);
  const [agreement, edit] = useState(initialConfig.dataAgreementRef ?? '');
  const [busy, setBusy] = useState(false);
  const [notice, notify] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<unknown>();
  async function save(e: FormEvent) {
    e.preventDefault();
    notify('');
    const input = { level, dataAgreementRef: level === 2 ? agreement.trim() : null };
    if (!UpdateTelemetryConfigInputSchema.safeParse(input).success) {
      setError('请登记有效的数据协议编号（2 至 64 位字母、数字、点、下划线或连字符）。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (onSaveTelemetryConfig) await onSaveTelemetryConfig(input);
      setSaved(level);
      notify('已保存遥测级别 ' + level);
    } catch {
      setError('保存失败，请核对数据协议与平台权限。');
    } finally {
      setBusy(false);
    }
  }
  async function run(action: 'preview' | 'send' | 'refresh') {
    setBusy(true);
    setError('');
    notify('');
    let refreshing = action === 'refresh';
    try {
      if (action === 'preview') {
        setPreview(undefined);
        if (onPreviewTelemetry) setPreview(previewContent(await onPreviewTelemetry()));
        else {
          const now = new Date();
          setPreview(
            buildLevel1TelemetryPayload({
              periodStart: new Date(now.getTime() - 7 * 86400000).toISOString(),
              periodEnd: now.toISOString(),
              productVersion: '0.0.0-local',
              enabledFeatures: [],
              groupSnapshots,
            }),
          );
        }
      } else if (action === 'send' && saved > 0 && onSendTelemetry) {
        const { status } = await onSendTelemetry();
        if (status === 'sent' || status === 'dropped_unreachable' || status === 'skipped_disabled')
          notify(statuses[status]);
        else setError('未能确认上报结果，请查看下方记录。');
      }
      refreshing = true;
      if (onRefreshReports) await onRefreshReports();
    } catch {
      setError(
        refreshing
          ? '记录刷新失败，请重试刷新。'
          : action === 'preview'
            ? '报文预览失败，请重试。'
            : '上报请求失败，请核对台账后再试。',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div data-testid="page-platform-telemetry" className="pa-page">
      <PageHeader
        level={1}
        title="产品遥测"
        subtitle={
          <>
            当前生效 · <strong data-testid="c16-current-level">级别 {saved}</strong> ·{' '}
            {saved === 0 ? '零外连' : levels[saved][0]}
          </>
        }
      />
      <section className="pa-panel">
        <h2>采集与上报</h2>
        <form className="pa-form" onSubmit={(e) => void save(e)}>
          <fieldset className="pa-checklist" disabled={busy}>
            <legend>遥测级别</legend>
            {levels.map(([title, description], i) => (
              <label key={i}>
                <Radio
                  labelled

                  name="level"
                  data-testid={'c16-level-radio-' + i}
                  checked={level === i}
                  onChange={() => {
                    select(i as ProductTelemetryLevel);
                    notify('');
                    setError('');
                  }}
                />
                <span>
                  级别 {i} · {title}
                  <small>{description}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {level === 2 && (
            <label>
              数据协议编号
              <Input
                aria-required="true"
                maxLength={64}
                disabled={busy}
                data-testid="c16-agreement-input"
                value={agreement}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
          )}
          <p>
            官方遥测端点（只读） · <code>{PRODUCT_TELEMETRY_ENDPOINT}</code>
          </p>
          <div className="pa-actions">
            <Button type="submit" variant="primary" disabled={busy} data-testid="c16-save-btn">
              保存设置
            </Button>
            {(onPreviewTelemetry || groupSnapshots.length > 0) && (
              <Button disabled={busy} data-testid="c16-preview-btn" onClick={() => void run('preview')}>
                预览 Level 1 脱敏报文
              </Button>
            )}
            {saved > 0 && onSendTelemetry && (
              <Button disabled={busy || level !== saved} onClick={() => void run('send')}>
                立即测试上报
              </Button>
            )}
          </div>
        </form>
        {notice && (
          <div role="status" data-testid="c16-saved">
            {notice}
          </div>
        )}
        {error && (
          <div data-testid="c16-error">
            <Alert tone="danger">{error}</Alert>
          </div>
        )}
        {preview !== undefined && (
          <>
            <h2>Level 1 脱敏报文 · 仅本地预览</h2>
            <pre className="pa-telemetry-preview" data-testid="c16-level1-preview">
              {JSON.stringify(preview, null, 2)}
            </pre>
          </>
        )}
      </section>
      {(reports || onRefreshReports) && (
        <section className="pa-panel">
          <PageHeader
            level={2}
            density="compact"
            title="遥测上报与预览记录"
            actions={
              <>
                {onRefreshReports && (
                  <Button disabled={busy} onClick={() => void run('refresh')}>
                    刷新记录
                  </Button>
                )}
              </>
            }
          />
          {reports?.length ? (
            <div className="pa-scroll">
              <DataTable>
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>级别</th>
                    <th>状态</th>
                    <th>剔除小分组数</th>
                    <th>周期</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r) => (
                    <tr key={r.id}>
                      <th scope="row">{new Date(r.createdAt).toLocaleString('zh-CN', { hour12: false })}</th>
                      <td>级别 {r.level}</td>
                      <td>{statuses[r.status]}</td>
                      <td>{r.suppressedGroupCount}</td>
                      <td>
                        {r.periodStart.slice(0, 10)} 至 {r.periodEnd.slice(0, 10)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
          ) : (
            <p>{reports ? '暂无记录' : '记录暂不可用，请刷新。'}</p>
          )}
        </section>
      )}
    </div>
  );
}
