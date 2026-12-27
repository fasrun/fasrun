import { createContext, useContext, type ReactNode } from 'react';

interface CreateAction {
  label: string;
  onClick: () => void;
  disabled?: boolean | undefined;
}

/** Let the host mirror a page's primary create action with its existing permissions and state. */
export const PageToolbar = createContext<((action: CreateAction) => ReactNode) | null>(null);

export function PageCreateAction(action: CreateAction) {
  const render = useContext(PageToolbar);
  return render?.(action) ?? null;
}
