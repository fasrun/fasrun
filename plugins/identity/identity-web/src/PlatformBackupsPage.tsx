import {
  PageHeader,
  FormError,
  Checkbox,
  Alert,
  Button,
  DatePicker,
  Input,
  Select,
  Drawer,
  Switch,
  Textarea,
} from '@fasrun/ui';
import { useEffect, useState, type FormEvent } from 'react';
import {
  BACKUP_STALE_THRESHOLD_HOURS,
  UpdatePlatformBackupStatusInputSchema,
  type UpdatePlatformBackupStatusPayload,
  type PlatformBackupHealthReport,
} from '@fasrun/plugin-identity-common';
import { XINGHE_PLATFORM_BACKUP_REPORT } from './xinghe-platform-data.js';

export interface PlatformBackupsPageProps {
  readonly report?: PlatformBackupHealthReport;
  readonly onUpdateWalHealth?: (healthy: boolean) => void;
  readonly canEdit?: boolean;
  readonly onSaveBackupStatus?: (payload: UpdatePlatformBackupStatusPayload) => Promise<PlatformBackupHealthReport>;
}
const checks = [
  '拉取全量与 WAL 快照',
  '独立实例还原',
  '校验审计哈希链完整性',
  '确认零重复写回开关',
  '核验业务与对象存储完整性',
  '离线密钥回库封存',
];
const drillLabels = { passed: '通过', failed: '失败', not_run: '尚未演练' };
function display(time: string | null) {
  return time ? new Date(time).toLocaleString('zh-CN', { hour12: false }) : '尚未登记';
}
function localTime(value: string | null) {
  if (!value) return '';
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}
function BackupTime({ name, value, label }: { name: string; value: string | null; label: string }) {
  const [time, set] = useState(localTime(value));
  return (
    <div className="pa-backup-time">
      <div>
        <span>{label}</span>
        <DatePicker
          aria-label={label}
          showTime="seconds"
          value={time.replace('T', ' ')}
          onValueChange={(v) => set(v.replace(' ', 'T'))}
        />
        <Input type="hidden" name={name} value={time} />
      </div>
      <Button onClick={() => set(localTime(new Date().toISOString()))}>设为当前时间</Button>
    </div>
  );
}
function BackupEditor({
  drill,
  report,
  onSave,
  onClose,
  onSaved,
}: {
  drill: boolean;
  report: PlatformBackupHealthReport;
  onSave: NonNullable<PlatformBackupsPageProps['onSaveBackupStatus']>;
  onClose: () => void;
  onSaved: (next: PlatformBackupHealthReport) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [start] = useState(Date.now);
  const s = report.status;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const field = (name: string) => (data.get(name) as string).trim();
    const date = (key: string, previous: string | null) => {
      const time = field(key);
      if (!time) return null;
      const d = new Date(time);
      return localTime(previous) === localTime(d.toISOString()) ? previous : d.toISOString();
    };
    let payload;
    if (drill) {
      const status = field('lastDrillStatus');
      const done = data.getAll('step');
      if (status === 'passed' && done.length !== checks.length) {
        setError('通过演练前请完成全部六步核查。');
        return;
      }
      const summary = checks.map((c, i) => (done.includes(String(i)) ? '✓ ' : '未完成 ') + c).join('；');
      const duration = field('minutes') ? field('minutes') + ' 分钟' : Math.ceil((Date.now() - start) / 1000) + ' 秒';
      const notes = '恢复演练 ' + done.length + '/6 · 耗时 ' + duration + ' · ' + summary;
      // Replace only the generated line, leaving the inspection notes intact.
      const previous = s.notes.replace(/(?:^|\n)恢复演练 [0-6]\/6 · 耗时 [^\n]* · [^\n]*离线密钥回库封存$/, '');
      payload = {
        lastDrillAt: new Date().toISOString(),
        lastDrillStatus: status,
        notes: [previous, notes].filter(Boolean).join('\n'),
      };
    } else {
      payload = {
        lastFullBackupAt: date('lastFullBackupAt', s.lastFullBackupAt),
        objectStorageLastBackupAt: date('objectStorageLastBackupAt', s.objectStorageLastBackupAt),
        walArchiveHealthy: data.has('walArchiveHealthy'),
        walArchiveFailedCount: Number(field('walArchiveFailedCount')),
        offlineKeyCustodians: field('offlineKeyCustodians')
          .split(/[,，\n]/)
          .map((v) => v.trim())
          .filter(Boolean),
        notes: field('notes'),
      };
    }
    const parsed = UpdatePlatformBackupStatusInputSchema.safeParse(payload);
    if (!parsed.success) {
      setError('请检查巡检数值、托管人（最多 20 位）和备注（含演练记录限 2000 字）。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      onSaved(await onSave(parsed.data));
    } catch {
      setBusy(false);
      setError('保存失败，请检查权限和登记内容后重试。');
    }
  }
  return (
    <Drawer
      mask
      footer={null}
      size="md"
      title={drill ? '登记六步恢复演练' : '更新备份巡检状态'}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="pa-form" onSubmit={(e) => void submit(e)}>
        {drill ? (
          <>
            <fieldset className="pa-checklist">
              <legend>逐项核查实际演练结果</legend>
              {checks.map((step, i) => (
                <label key={step}>
                  <Checkbox labelled name="step" value={i} />
                  {i + 1}. {step}
                </label>
              ))}
            </fieldset>
            <label>
              演练结果
              <Select name="lastDrillStatus" defaultValue="passed">
                <option value="passed">通过</option>
                <option value="failed">失败</option>
              </Select>
            </label>
            <label>
              耗时（分钟）
              <Input type="number" min="1" step="1" name="minutes" placeholder="留空按打开表单至提交的时间计时" />
            </label>
          </>
        ) : (
          <>
            <BackupTime name="lastFullBackupAt" label="最近全量备份时间" value={s.lastFullBackupAt} />
            <label className="pa-toggle">
              <Switch name="walArchiveHealthy" defaultChecked={s.walArchiveHealthy} />
              WAL 归档健康
            </label>
            <label>
              WAL 归档失败次数
              <Input
                required
                name="walArchiveFailedCount"
                type="number"
                min="0"
                step="1"
                defaultValue={s.walArchiveFailedCount}
              />
            </label>
            <BackupTime name="objectStorageLastBackupAt" label="对象存储同步时间" value={s.objectStorageLastBackupAt} />
            <label>
              离线主密钥托管人
              <Textarea
                name="offlineKeyCustodians"
                defaultValue={s.offlineKeyCustodians.join('\n')}
                placeholder="逗号或换行分隔"
              />
            </label>
            <label>
              运维备注
              <Textarea name="notes" defaultValue={s.notes} maxLength={2000} />
            </label>
          </>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" variant="primary" disabled={busy}>
          {drill ? '提交演练记录' : '保存巡检状态'}
        </Button>
      </form>
    </Drawer>
  );
}
export function PlatformBackupsPage({
  report: external,
  onUpdateWalHealth,
  canEdit,
  onSaveBackupStatus,
}: PlatformBackupsPageProps) {
  const [report, set] = useState(external ?? XINGHE_PLATFORM_BACKUP_REPORT);
  useEffect(() => {
    if (external) set(external);
  }, [external]);
  const [editor, open] = useState<'inspection' | 'drill'>();
  const s = report.status;
  const critical = report.alertLevel === 'critical' || !s.walArchiveHealthy;
  function simulate() {
    const healthy = !s.walArchiveHealthy;
    if (!external)
      set({
        ...report,
        alertLevel: healthy ? 'ok' : 'critical',
        alerts: healthy ? [] : ['WAL 连续归档失败'],
        status: { ...s, walArchiveHealthy: healthy, walArchiveFailedCount: healthy ? 0 : 3 },
      });
    onUpdateWalHealth?.(healthy);
  }
  return (
    <div className="pa-page" data-testid="page-platform-backups">
      <PageHeader
        level={1}
        title="备份与恢复演练"
        subtitle={<>全量备份超过 {BACKUP_STALE_THRESHOLD_HOURS} 小时或 WAL 归档异常时触发告警。</>}
        actions={
          <>
            {canEdit && onSaveBackupStatus && (
              <div className="pa-actions">
                <Button onClick={() => open('drill')}>登记六步恢复演练</Button>
                <Button variant="primary" onClick={() => open('inspection')}>
                  更新备份巡检状态
                </Button>
              </div>
            )}
            {!onSaveBackupStatus && canEdit !== false && (!external || onUpdateWalHealth) && (
              <Button data-testid="c18-toggle-wal-btn" onClick={simulate}>
                {s.walArchiveHealthy ? '模拟 WAL 归档失败' : '恢复 WAL 归档健康'}
              </Button>
            )}
          </>
        }
      />
      {critical ? (
        <FormError data-testid="c18-backup-alert-banner" as="div">
          <Alert tone="warning">{report.alerts.join(' · ') || 'WAL 归档异常，请检查备份状态。'}</Alert>
        </FormError>
      ) : (
        <p className="pa-healthy" data-testid="c18-backup-ok-banner" role="status">
          备份与 WAL 归档正常
        </p>
      )}
      <div className="pa-overview">
        <div>
          最近全量备份<strong>{display(s.lastFullBackupAt)}</strong>
        </div>
        <div>
          WAL 归档
          <strong>
            {s.walArchiveHealthy ? '健康' : '异常'} · 失败 {s.walArchiveFailedCount} 次
          </strong>
        </div>
        <div>
          对象存储同步<strong>{display(s.objectStorageLastBackupAt)}</strong>
        </div>
      </div>
      <section className="pa-panel">
        <h2>恢复演练</h2>
        <p>
          {drillLabels[s.lastDrillStatus]} · {display(s.lastDrillAt)}
        </p>
        <ol className="pa-drill-steps">
          {checks.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p>离线主密钥托管人 · {s.offlineKeyCustodians.join('、') || '尚未登记'}</p>
        {s.notes && <p className="pa-notes">{s.notes}</p>}
      </section>
      {editor && canEdit && onSaveBackupStatus && (
        <BackupEditor
          drill={editor === 'drill'}
          report={report}
          onSave={onSaveBackupStatus}
          onClose={() => open(undefined)}
          onSaved={(next) => {
            set(next);
            open(undefined);
          }}
        />
      )}
    </div>
  );
}
