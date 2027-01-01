import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { FasrunLocale } from '@fasrun/ui';
export interface AppShell {
  theme: 'light' | 'dark';
  locale: FasrunLocale;
  timeZone: string;
  navigate(path: string): void;
  notify(message: string, tone?: 'success' | 'error'): void;
  confirm?(message: string): Promise<boolean> | boolean;
}
export interface ScopeModel {
  orgId: string;
  activeTeamId: string | null;
  permissions: ReadonlySet<string>;
  entityRef?: string;
  invalidate(keys: readonly string[]): void | Promise<void>;
  revision?: Readonly<Record<string, number>>;
}
export const AppShellContext = createContext<AppShell | null>(null);
export const ScopeModelContext = createContext<ScopeModel | null>(null);
export function useScopeModel() {
  const scope = useContext(ScopeModelContext);
  if (!scope) throw new Error('Missing ScopeModelContext');
  return scope;
}
export function ScopeModelProvider({ value, children }: { value: Partial<ScopeModel>; children: ReactNode }) {
  const parent = useScopeModel();
  return <ScopeModelContext.Provider value={{ ...parent, ...value }}>{children}</ScopeModelContext.Provider>;
}
interface Action {
  key: string;
  permission?: string | undefined;
  confirmMessage?: string | undefined;
  guardDirtyOrConfirm?: () => boolean | Promise<boolean>;
  execute: () => unknown;
  invalidate?: readonly string[];
  success?: string;
}
export class ActionFlowRunner {
  private readonly busy = new Set<string>();
  async run(action: Action, shell: AppShell, scope: ScopeModel, current = () => true) {
    if (this.busy.has(action.key)) return false;
    this.busy.add(action.key);
    try {
      if (action.permission && !scope.permissions.has(action.permission)) {
        shell.notify('当前账号无权执行此操作', 'error');
        return false;
      }
      if (action.guardDirtyOrConfirm && !(await action.guardDirtyOrConfirm())) return false;
      if (action.confirmMessage && !(await shell.confirm?.(action.confirmMessage))) return false;
      if (!current()) return false;
      await action.execute();
      if (!current()) return true;
      if (action.invalidate?.length) await scope.invalidate(action.invalidate);
      if (action.success) shell.notify(action.success, 'success');
      return true;
    } catch {
      if (current()) shell.notify('操作失败，请稍后重试', 'error');
      return false;
    } finally {
      this.busy.delete(action.key);
    }
  }
}
export function useActionFlow() {
  const shell = useContext(AppShellContext),
    scope = useScopeModel();
  if (!shell) throw new Error('Missing AppShellContext');
  const key = JSON.stringify([scope.orgId, scope.activeTeamId, scope.entityRef]);
  const active = useRef({ key, scope });
  active.current = { key, scope };
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const runner = useMemo(() => new ActionFlowRunner(), [key]);
  return (action: Action) =>
    runner.run(
      action,
      shell,
      scope,
      () =>
        mounted.current &&
        active.current.key === key &&
        (!action.permission || active.current.scope.permissions.has(action.permission)),
    );
}
