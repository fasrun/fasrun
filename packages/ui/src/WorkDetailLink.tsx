import { createContext, useContext, type ComponentPropsWithoutRef } from 'react';

type OpenWork = (workId: string, tab?: 'executions', runId?: string) => void;
export const WorkNavigation = createContext<OpenWork | undefined>(undefined);

export function WorkDetailLink({
  workId,
  runId,
  ...props
}: Omit<ComponentPropsWithoutRef<'a'>, 'href' | 'onClick'> & { workId: string; runId?: string }) {
  const open = useContext(WorkNavigation);
  const href =
    '/works/detail?work=' +
    encodeURIComponent(workId) +
    (runId ? '&tab=executions&run=' + encodeURIComponent(runId) : '');
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (
          !open ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        event.preventDefault();
        if (runId) open(workId, 'executions', runId);
        else open(workId);
      }}
    />
  );
}
