import { FormError, Button, ConfirmDialog, Pause, Play, RefreshCw, X } from '@fasrun/ui';
import type { LogFrame } from './terminal-stream.js';
import { isLiveRun } from './RunStatus.js';
import { useEffect, useState } from 'react';
import type { InspectorContext } from './WorkInspector.js';
export type Intervention = 'pause' | 'resume' | 'cancel' | 'retry';
const titles = { pause: '暂停', resume: '恢复', cancel: '取消', retry: '重试' };
export function useInterventions({ context, refresh }: { context: InspectorContext | undefined; refresh: () => void }) {
  const [confirm, setConfirm] = useState<Intervention>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!context?.intervene) return { edit: null, buttons: null, feedback: null };
  async function perform(action: Intervention) {
    setConfirm(undefined);
    setBusy(true);
    setFailed(false);
    try {
      await context?.intervene?.(action);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      refresh();
    }
  }
  const buttons = context.availableActions?.map((action) => {
    const Icon = { pause: Pause, resume: Play, retry: RefreshCw, cancel: X }[action];
    return (
      <Button
        variant="rimless"
        embedded
        key={action}
        data-action={action}
        title={titles[action]}
        disabled={busy}
        type="button"
        onClick={() => (action === 'cancel' || action === 'pause' ? setConfirm(action) : void perform(action))}
      >
        <Icon size={13} />
        {titles[action]}
      </Button>
    );
  });
  const feedback = (
    <>
      {failed && <FormError as="span">操作失败，请刷新后重试</FormError>}
      {confirm && (
        <ConfirmDialog
          danger
          title={'确认' + titles[confirm] + '工作'}
          confirmLabel={'确认' + titles[confirm]}
          onConfirm={() => void perform(confirm)}
          onClose={() => setConfirm(undefined)}
        >
          {confirm === 'pause'
            ? '暂停将停止当前执行，恢复时会重新派工。'
            : '取消将停止执行并关闭未决待办，此操作无法撤销。'}
        </ConfirmDialog>
      )}
    </>
  );
  const edit = (
    <>
      {context.paused && <span>已暂停</span>}
      {buttons}
      {feedback}
    </>
  );
  return { edit, buttons, feedback };
}
const reasons: Record<string, string> = {
  no_online_node: '没有在线节点',
  no_matching_labels: '没有符合环境标签的节点',
  concurrency_full: '并发名额已满',
  waiting_quota: '等待可用额度',
  quota_exhausted: '可用额度已耗尽',
  budget_hold: '等待预算放行',
  no_matching_executor: '没有匹配的执行器',
  no_eligible_node: '没有可用节点',
};
type Run = InspectorContext['runs'][number];
export function QueueReason({ run, context }: { run: Run; context: InspectorContext }) {
  const reason = run.queueReason ?? (run.status === 'queued' ? context.queueReason : null);
  return reason ? <span role="status">排队原因 · {reasons[reason] ?? reason}</span> : null;
}

export function useRunLogs(run: Run | undefined, load: InspectorContext['loadLogs'], query: string) {
  const [revision, refresh] = useState(0);
  const [logs, update] = useState<LogFrame[]>();
  const [failed, fail] = useState(false);
  const id = run?.id;
  const status = run?.status;
  const active = isLiveRun(status);
  useEffect(() => {
    if (!id || !load || status === 'queued') return;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const fetchLogs = async () => {
      try {
        if (!document.hidden) {
          const items = await load(id, ctrl.signal);
          if (!ctrl.signal.aborted) {
            // The API returns a rolling snapshot. Keep the rendered stream stable between frames.
            update((previous) =>
              previous?.length === items.length && previous.at(-1)?.seq === items.at(-1)?.seq ? previous : items,
            );
            fail(false);
          }
        }
      } catch {
        if (!ctrl.signal.aborted) fail(true);
      }
      if (!ctrl.signal.aborted && active) timer = setTimeout(() => void fetchLogs(), 1500);
    };
    void fetchLogs();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [id, status, revision, load, active]);
  const keyword = query.trim().toLowerCase();
  const empty = keyword ? '暂无匹配日志' : active ? '等待节点回传日志…' : '暂无执行日志';
  return { logs, failed, empty: logs ? empty : '正在读取日志…', refresh: () => refresh((n) => n + 1) };
}
