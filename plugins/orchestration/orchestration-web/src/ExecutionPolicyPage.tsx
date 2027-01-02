import { type ReactNode, useEffect, useEffectEvent, useState } from 'react';
import { FormError, Alert, Button, type ShellToast } from '@fasrun/ui';

const titles = {
  queue: '并发与队列默认值',
  pending: '待决定积压阈值',
  budget: '预算降级与超预算豁免',
  timeouts: '超时升级规则与节点版本基线',
  autopilot: '自动探索与棘轮策略',
};
type Group = keyof typeof titles;
type Edit<Form> = { patch: Partial<Form>; readyAt: number; failure?: string };

type GroupProps = {
  title: string;
  disabled: boolean;
  reset?: () => void;
  canReset: boolean;
  retry?: () => void;
  error?: string | undefined;
};

export function PolicyGroup({
  title,
  disabled,
  reset,
  canReset,
  retry,
  error,
  children,
}: GroupProps & { children: ReactNode }) {
  return (
    <fieldset disabled={disabled}>
      <legend>
        <span className="ep-group-heading">
          <span>{title}</span>
          {reset && (
            <Button
              type="button"
              variant="ghost"
              disabled={!canReset}
              aria-label={'重置' + title}
              title="恢复本组默认值并自动保存"
              onClick={reset}
            >
              重置
            </Button>
          )}
        </span>
      </legend>
      {error && (
        <FormError as="div">
          {error}{' '}
          {retry && (
            <Button size="sm" type="button" onClick={retry}>
              重试
            </Button>
          )}
        </FormError>
      )}
      <div className="ep-fields">
        <div className="ep-row ep-columns" aria-hidden="true">
          <span>配置项</span>
          <span>策略设置</span>
        </div>
        {children}
      </div>
    </fieldset>
  );
}

export function PolicyRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="ep-row">
      {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
      <div className="ep-value">{children}</div>
    </div>
  );
}

export type PolicyFeedback = {
  notify?: (message: string) => void;
  toast?: (item: ShellToast) => void;
  markDirty?: (dirty: boolean) => void;
};

type Editor<Form, Response> = {
  data: Response;
  draft: Form;
  editable: (group: Group) => boolean;
  change: (group: Group, patch: Partial<Form>, delay?: number) => void;
  groupProps: (group: Group, defaults: Partial<Form>) => GroupProps;
};

type PageProps<Form, Response> = PolicyFeedback & {
  teamId?: string;
  connected: boolean;
  load: (signal: AbortSignal) => Promise<Response>;
  save: (patch: Partial<Form>) => Promise<Response>;
  fields: (data: Response) => Form;
  validate: (patch: Partial<Form>, data: Response) => string | undefined;
  canEditGroup?: (group: Group, data: Response) => boolean;
  extraDirty?: boolean;
  onReset?: (group: Group) => void;
  children: (editor: Editor<Form, Response>) => ReactNode;
};

export function ExecutionPolicyPage<
  Form extends { autopilot?: object | undefined },
  Response extends { canEdit: boolean; clampedFields?: string[] },
>({
  teamId,
  connected,
  load,
  save,
  fields,
  validate,
  canEditGroup,
  extraDirty,
  onReset,
  children,
  markDirty,
  notify,
  toast,
}: PageProps<Form, Response>) {
  const organization = teamId === undefined;
  const scope = organization ? '组织' : '团队';
  const [data, setData] = useState<Response>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [revision, refresh] = useState(0);
  const [edits, setEdits] = useState<Partial<Record<Group, Edit<Form>>>>({});
  const [saving, setSaving] = useState<Group>();
  const dirty = !!extraDirty || Object.keys(edits).length > 0;
  useEffect(() => {
    markDirty?.(dirty);
    return () => markDirty?.(false);
  }, [dirty, markDirty]);

  const reload = useEffectEvent(async (signal: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const loaded = await load(signal);
      if (signal.aborted) return;
      setData(loaded);
      if (!loaded.canEdit) setEdits({});
    } catch (err) {
      if (!signal.aborted) setError(err instanceof Error ? err.message : '获取执行策略失败');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  });
  useEffect(() => {
    if (!connected || teamId === '') return;
    const controller = new AbortController();
    void reload(controller.signal);
    return () => controller.abort();
  }, [teamId, connected, revision]);

  // Organization updates merge individual ceilings. A team may send {} to clear its overrides.
  function merge<T extends Partial<Form>>(base: T, patch: Partial<Form>) {
    if (organization && patch.autopilot) {
      return { ...base, ...patch, autopilot: { ...base.autopilot, ...patch.autopilot } };
    }
    return { ...base, ...patch };
  }
  const saved = data && fields(data);
  const draft = saved && Object.values(edits).reduce<Form>((value, edit) => merge(value, edit.patch), saved);
  function editable(group: Group) {
    return !!data?.canEdit && (canEditGroup?.(group, data) ?? true);
  }
  function change(group: Group, patch: Partial<Form>, delay = 0) {
    if (!editable(group)) return;
    const readyAt = Date.now() + delay;
    setEdits((prev) => ({ ...prev, [group]: { patch: merge(prev[group]?.patch ?? {}, patch), readyAt } }));
  }
  function issue(group: Group) {
    const edit = edits[group];
    if (!data || !edit) return;
    return edit.failure ?? validate(edit.patch, data);
  }

  // Serialize partial writes. A response updates the baseline, never another group's
  // draft or edits made while this request was in flight.
  const next = (Object.keys(edits) as Group[])
    .filter((group) => editable(group) && !issue(group))
    .sort((a, b) => edits[a]!.readyAt - edits[b]!.readyAt)[0];
  const edit = next && edits[next];
  const persist = useEffectEvent(async (group: Group, current: Edit<Form>) => {
    if (!connected || loading || !saved || saving || edits[group] !== current || !editable(group) || issue(group))
      return;
    const payload = { ...current.patch };
    for (const key in payload) {
      if (JSON.stringify(payload[key]) === JSON.stringify(saved[key])) delete payload[key];
    }
    if (organization && current.patch.autopilot && saved.autopilot) {
      const baseline = saved.autopilot;
      const changes = Object.entries(current.patch.autopilot).filter(
        ([key, value]) => Reflect.get(baseline, key) !== value,
      );
      if (!changes.length) delete payload.autopilot;
      else payload.autopilot = Object.fromEntries(changes);
    }
    const finish = (failure?: string) =>
      setEdits((prev) => {
        if (prev[group] !== current) return prev;
        const remaining = { ...prev };
        if (failure) remaining[group] = { ...current, failure };
        else delete remaining[group];
        return remaining;
      });
    if (!Object.keys(payload).length) return finish();
    setSaving(group);
    const id = 'execution-policy-' + (teamId ?? 'organization');
    const timer = setTimeout(() => toast?.({ id, tone: 'loading', message: '保存中', closable: false }), 300);
    try {
      const result = await save(payload);
      // PUT returns the refreshed effective policy. Avoid a second request racing the next edit.
      setData(result);
      setError('');
      finish();
      const message = result.clampedFields?.length
        ? '已按组织上限钳位：' + result.clampedFields.join('、')
        : scope + '执行策略已保存';
      if (toast) toast({ id, tone: 'success', message });
      else notify?.(message);
    } catch (err) {
      const failure = err instanceof Error && err.message ? err.message : '执行策略保存失败';
      finish(failure);
      toast?.({ id, tone: 'error', message: failure });
    } finally {
      clearTimeout(timer);
      setSaving(undefined);
    }
  });
  useEffect(() => {
    if (!next || !edit || saving || loading) return;
    const timer = setTimeout(() => void persist(next, edit), Math.max(0, edit.readyAt - Date.now()));
    return () => clearTimeout(timer);
  }, [next, edit, saving, loading]);

  function groupProps(group: Group, defaults: Partial<Form>): GroupProps {
    return {
      title: titles[group],
      // Keep the team budget navigation link available in read-only mode.
      disabled: (organization || group !== 'budget') && !editable(group),
      canReset: editable(group),
      error: issue(group),
      ...(data?.canEdit && {
        reset: () => {
          onReset?.(group);
          change(group, defaults);
        },
      }),
      ...(edits[group]?.failure && { retry: () => change(group, {}) }),
    };
  }
  return (
    <section
      className="ep-policy"
      data-testid={organization ? 'page-admin-execution-governance' : 'page-admin-execution-policy'}
    >
      <header>
        <h2>{organization ? '组织执行策略' : '执行策略'}</h2>
        {connected && data && (
          <Button variant="ghost" disabled={loading || !!saving} onClick={() => refresh((n) => n + 1)}>
            {loading ? '刷新中' : '刷新'}
          </Button>
        )}
      </header>
      <Alert className="ep-note">
        {data && !data.canEdit
          ? organization
            ? '只读 · 仅组织管理员可修改组织执行策略'
            : '只读 · 当前账号无执行策略修改权限'
          : '更改后自动保存。重置仅恢复当前分组的默认值。'}
      </Alert>
      {error && (
        <FormError as="p">
          {error}{' '}
          <Button size="sm" disabled={loading || !!saving} onClick={() => refresh((n) => n + 1)}>
            重试
          </Button>
        </FormError>
      )}
      {!connected || teamId === '' ? (
        <p>{teamId === '' ? '请选择团队' : '请连接服务后查看' + scope + '执行策略'}</p>
      ) : data && draft ? (
        <div className="ep-groups" aria-busy={loading}>
          {children({ data, draft, editable, change, groupProps })}
        </div>
      ) : (
        !error && (
          <div className="ep-groups" aria-busy="true">
            {Object.keys(titles).map((k) => (
              <div className="ep-skeleton" key={k} />
            ))}
          </div>
        )
      )}
    </section>
  );
}
