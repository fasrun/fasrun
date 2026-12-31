import type { ReactNode } from 'react';
import type { InspectorContext } from './WorkInspector.js';

export function workTracePath(work: string, trace?: string | null, team?: string | null) {
  return (
    '/works?' +
    new URLSearchParams({ tab: 'traces', work, ...(trace ? { trace } : {}), ...(team ? { team } : {}) }).toString()
  );
}

export function WorkTraceLink({
  context,
  trace,
  label,
  children,
}: {
  context: InspectorContext;
  trace: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <a
      className="wi-right"
      title="查看调用链路"
      aria-label={label}
      href={workTracePath(context.id, trace, context.teamId)}
      onClick={(event) => {
        if (
          !context.openTrace ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return;
        event.preventDefault();
        context.openTrace(context.id, trace);
      }}
    >
      {children}
    </a>
  );
}
