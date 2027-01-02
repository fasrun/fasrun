import { useEffect, useState, type ReactNode } from 'react';
import { FormError, ConfigSkeleton, Button, Dialog, Input } from '@fasrun/ui';
import {
  PROACTIVE_MODE_RANK,
  PROACTIVE_DEGRADED_REASONS,
  type ProactiveCalibrationSummary,
  type ProactiveMode,
  type ProactiveOrganizationSummary,
  type UpsertProactivePolicyPayload,
} from '@fasrun/plugin-orchestration-common';
import type { AutomationApi } from './AutomationPanel.js';

export interface OrganizationApi {
  orgId: string;
  summary: () => Promise<ProactiveOrganizationSummary>;
  stop: () => Promise<unknown>;
  policy: (payload: UpsertProactivePolicyPayload) => Promise<unknown>;
}
export type ProactiveNotify = (message: string, tone: 'success' | 'info' | 'error') => void;
export interface AdminProactiveWorkPageProps {
  notify?: ProactiveNotify;
  onNavigate?: (path: string) => void;
  automation?: AutomationApi;
  organization?: OrganizationApi;
  governance?: boolean;
  organizationTimezone?: string;
}
export const modes = { off: '关闭', observe: '观察', auto: '自动' };
export function formatTime(value: string | null, timezone: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—';
  try {
    return new Date(value).toLocaleString('zh-CN', { timeZone: timezone, hour12: false });
  } catch {
    return new Date(value).toISOString();
  }
}
export function Metrics({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="pw-metrics">
      {items.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
export class RuleValidationError extends Error {}
export type ActionNotice = string | { message: string; tone: 'info' | 'success' };
export type Run = <T>(task: () => Promise<T>, message?: string | ((output: T) => ActionNotice)) => Promise<boolean>;
export function useProactiveData<T>(load: (signal: AbortSignal) => Promise<T>, notify?: ProactiveNotify) {
  const [data, setData] = useState<T>(),
    [revision, refresh] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setError('');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('加载失败，请刷新重试');
      });
    return () => controller.abort();
  }, [load, revision]);
  const run: Run = async (task, message) => {
    if (busy) return false;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const output = await task();
      const result = typeof message === 'function' ? message(output) : (message ?? '已保存');
      const text = typeof result === 'string' ? result : result.message;
      if (notify) notify(text, typeof result === 'string' ? 'success' : result.tone);
      else setNotice(text);
      refresh((x) => x + 1);
      return true;
    } catch (e) {
      const detail =
        e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) ? e.message : '操作失败，请检查填写内容和权限后重试';
      if (notify && !(e instanceof RuleValidationError)) notify(detail, 'error');
      else setError(detail);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const feedback = (
    <>
      {notice && <span role="status">{notice}</span>}
      {error && (
        <FormError as="span">
          {error}{' '}
          <Button size="sm" onClick={() => refresh((x) => x + 1)}>
            刷新
          </Button>
        </FormError>
      )}
      {!data && !error && <ConfigSkeleton />}
    </>
  );
  return { data, run, busy, error, feedback, setError };
}
export function degradationLabel(reason: string | null | undefined) {
  return reason && Object.hasOwn(PROACTIVE_DEGRADED_REASONS, reason)
    ? PROACTIVE_DEGRADED_REASONS[reason as keyof typeof PROACTIVE_DEGRADED_REASONS]
    : undefined;
}
export function estimatedUsd(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? '$' + value.toFixed(2) : '—';
}
function Calibration({ value, detail = false }: { value: ProactiveCalibrationSummary; detail?: boolean }) {
  const breakdown = value.ignoreReasonBreakdown;
  const reasons = Object.entries(
    breakdown && typeof breakdown === 'object' && !Array.isArray(breakdown) ? breakdown : {},
  )
    .filter(([, n]) => Number.isFinite(n) && n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  return (
    <div>
      已观察 {value.observingDays} 天 · 人工采纳率{' '}
      {value.adoptionRate === null ? '暂无' : Math.round(value.adoptionRate * 100) + '%'} · 近 7 天预计费用{' '}
      {estimatedUsd(value.estimatedWeeklyCostUsd)}
      {detail && (
        <>
          <p>主要忽略原因 {reasons.map(([key, n]) => key + '（' + n + '）').join('、') || '暂无'}</p>
          <p>{value.recommendation}</p>
        </>
      )}
    </div>
  );
}
export function ModeSelector({
  value,
  api,
  run,
  busy,
  error,
  calibration,
  ceiling = 'auto',
}: {
  value: ProactiveMode;
  api: OrganizationApi | AutomationApi;
  run: Run;
  busy: boolean;
  error: string;
  calibration?: ProactiveCalibrationSummary | undefined;
  ceiling?: ProactiveMode;
}) {
  const [dialog, open] = useState<'auto' | 'guided' | 'stop'>(),
    [dismissed, dismiss] = useState(false),
    [reason, setReason] = useState('');
  const team = 'teamId' in api;
  const save = async (mode: ProactiveMode) => {
    if (
      await run(
        () =>
          api.policy({
            scopeType: team ? 'team' : 'organization',
            scopeRefId: team ? api.teamId : api.orgId,
            mode,
            ...(dialog === 'guided' ? { highConfidenceOnly: true } : {}),
            ...(mode === 'auto' ? { confirmReason: reason.trim(), orgAdminConfirmed: true } : {}),
          }),
        '接收模式已更新',
      )
    )
      open(undefined);
  };
  return (
    <div className="pw-line">
      {team && calibration?.readyForAuto && ceiling === 'auto' && value === 'observe' && !dismissed && (
        <section className="pw-recommend" aria-label="自动接收建议">
          <div>
            <strong>{calibration.recommendation}</strong>
            <Calibration value={calibration} />
          </div>
          {api.admin && (
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() => {
                setReason('');
                open('guided');
              }}
            >
              切换自动（仅高置信度）
            </Button>
          )}
          <Button size="sm" variant="ghost" aria-label="关闭放权建议" onClick={() => dismiss(true)}>
            关闭
          </Button>
        </section>
      )}
      <strong>{team ? '团队接收模式' : '组织接收上限'}</strong>
      <div className="pw-segment">
        {(['off', 'observe', 'auto'] as const).map((mode) => {
          const hint =
            PROACTIVE_MODE_RANK[mode] > PROACTIVE_MODE_RANK[ceiling]
              ? '超出组织接收上限'
              : mode === 'auto' && team && !api.admin
                ? '仅组织管理员可确认自动接收'
                : '';
          return (
            <Button
              variant="rimless"
              embedded
              key={mode}
              type="button"
              title={hint}
              aria-pressed={value === mode}
              disabled={busy || !!hint}
              onClick={() => {
                if (mode === value) return;
                if (mode === 'auto') {
                  setReason('');
                  open('auto');
                } else void save(mode);
              }}
            >
              {modes[mode]}
            </Button>
          );
        })}
      </div>
      {!team && (
        <Button size="sm" variant="danger" disabled={busy || value !== 'auto'} onClick={() => open('stop')}>
          一键急停
        </Button>
      )}
      {dialog && (
        <Dialog
          title={
            dialog === 'stop' ? '全组织降级为观察' : dialog === 'guided' ? '确认自动接收（仅高置信度）' : '确认自动接收'
          }
          onClose={() => open(undefined)}
          closeDisabled={busy}
          footer={
            <>
              <Button size="sm" disabled={busy} onClick={() => open(undefined)}>
                取消
              </Button>
              <Button
                size="sm"
                variant={dialog === 'stop' ? 'danger' : 'primary'}
                disabled={busy || (dialog !== 'stop' && !reason.trim())}
                onClick={() => {
                  if (dialog === 'stop' && !team)
                    void run(api.stop, '已停止全组织自动接收').then((ok) => {
                      if (ok) open(undefined);
                    });
                  else void save('auto');
                }}
              >
                {dialog === 'stop' ? '确认急停' : '确认启用'}
              </Button>
            </>
          }
        >
          <div className="pw-form" data-fasrun-form="">
            {dialog === 'stop' ? (
              <p>所有自动接收的团队将改为仅观察，已关闭的团队保持关闭。已创建的工作不受影响。</p>
            ) : (
              <>
                {calibration && <Calibration value={calibration} detail />}
                {dialog === 'guided' && <strong>仅自动接收高置信度事件，中、低置信度事件保留在观察队列。</strong>}
                <p>命中已授权规则的事件将直接启动工作。飞书群事件仍需人工转为工作。</p>
                <label>
                  确认原因
                  <Input
                    required
                    name="confirmReason"
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
              </>
            )}
            {error && <FormError as="span">{error}</FormError>}
          </div>
        </Dialog>
      )}
    </div>
  );
}
