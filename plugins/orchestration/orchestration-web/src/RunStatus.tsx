import {
  ExecutionSpinner,
  Ban,
  CheckCircle2,
  Clock,
  EXECUTION_STATUS_META,
  Hand,
  MessageSquare,
  XCircle,
} from '@fasrun/ui';

const states = {
  queued: { label: EXECUTION_STATUS_META.queued.label, Icon: Clock },
  preparing: { label: '准备中', Icon: ExecutionSpinner },
  running: { label: EXECUTION_STATUS_META.running.label, Icon: ExecutionSpinner },
  waiting_input: { label: EXECUTION_STATUS_META.waiting_input.label, Icon: MessageSquare },
  completed: { label: EXECUTION_STATUS_META.completed.label, Icon: CheckCircle2 },
  failed: { label: EXECUTION_STATUS_META.failed.label, Icon: XCircle },
  cancelled: { label: EXECUTION_STATUS_META.cancelled.label, Icon: Ban },
  taken_over: { label: '已接管', Icon: Hand },
};

export function runStatus(state: string) {
  return Object.hasOwn(states, state) ? states[state as keyof typeof states] : undefined;
}

export function isLiveRun(state: string | undefined) {
  return state === 'running' || state === 'preparing' || state === 'waiting_input';
}

export function RunStatusBadge({
  state,
  className = '',
  fallback,
}: {
  state: string | undefined;
  className?: string;
  fallback?: string;
}) {
  const meta = state ? runStatus(state) : undefined;
  return (
    <span className={'wi-run-status ' + className} data-state={state}>
      {meta && <meta.Icon size={13} aria-hidden="true" />}
      {meta?.label ?? fallback ?? state}
    </span>
  );
}
