import { useContext, useEffect, useState, useRef } from 'react';
import { PluginBoundary, Button, Empty, Alert, Skeleton, Tag } from '@fasrun/ui';
import { DeclarativeCardSchema, type DeclarativeCard, type CardAction } from '@fasrun/frontend-plugin-api';
import { AppShellContext, useScopeModel, useActionFlow } from './runtime-context.js';
export interface CardRequest {
  orgId: string;
  activeTeamId: string | null;
  locale: string;
  timeZone: string;
}
export interface DeclarativeCardRendererProps {
  pluginId: string;
  pluginName: string;
  card: DeclarativeCard;
  read?: (endpoint: string, ctx: CardRequest, signal: AbortSignal) => Promise<unknown>;
  invoke?: (actionId: string, ctx: CardRequest) => Promise<unknown>;
  embedded?: boolean;
}
export function DeclarativeCardRenderer(props: DeclarativeCardRendererProps) {
  return (
    <PluginBoundary pluginId={props.pluginId} pluginName={props.pluginName}>
      <Card {...props} />
    </PluginBoundary>
  );
}
function Card({ pluginId, card: raw, read, invoke, embedded }: DeclarativeCardRendererProps) {
  const card = DeclarativeCardSchema.parse(raw);
  const { orgId, activeTeamId, permissions, revision } = useScopeModel();
  const app = useContext(AppShellContext)!;
  const { locale, timeZone } = app;
  const run = useActionFlow();
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  }, [read]);
  const [tick, reload] = useState(0);
  const [state, set] = useState<{ key: string; sections?: DeclarativeCard['sections']; error?: boolean }>();
  const { endpoint, teamScoped, refreshIntervalSec } = card.dataBinding ?? {};
  const team = teamScoped === false ? null : activeTeamId;
  const key = JSON.stringify([pluginId, orgId, team, locale, timeZone, endpoint]);
  const version = revision?.[pluginId];
  const missing = teamScoped && !team;
  useEffect(() => {
    if (!endpoint || missing) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const read = reader.current;
        if (!read) throw Error();
        const value = await read(endpoint, { orgId, activeTeamId: team, locale, timeZone }, controller.signal);
        if (controller.signal.aborted) return;
        const result = Array.isArray(value) ? value : (value as { sections?: unknown } | null)?.sections;
        const sections =
          value === null || (Array.isArray(result) && !result.length)
            ? []
            : DeclarativeCardSchema.shape.sections.parse(result);
        // Only the reviewed manifest may define actions. Never accept executable data from bindings.
        if (sections.some((s) => s.type === 'actions')) throw Error();
        set({ key, sections });
      } catch {
        if (!controller.signal.aborted) set({ key, error: true });
      }
      if (refreshIntervalSec && !controller.signal.aborted)
        timer = setTimeout(() => void load(), refreshIntervalSec * 1000);
    };
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [key, missing, endpoint, team, orgId, locale, timeZone, version, tick, refreshIntervalSec]);
  const refresh = () => {
    set(undefined);
    reload((t) => t + 1);
  };
  const handle = (a: CardAction) => {
    const nav = a.kind === 'navigate' || a.kind === 'open_detail';
    void run({
      key: pluginId + ':' + a.actionId,
      permission: a.permissionPoint,
      confirmMessage: a.confirmMessage,
      execute: () => {
        if (nav) return app.navigate(a.path ?? a.actionId);
        if (!a.kind && a.actionId === 'refresh') return refresh();
        if (!invoke) throw Error();
        return invoke(a.actionId, { orgId, activeTeamId: team, locale, timeZone });
      },
      ...(!nav && a.kind ? { invalidate: [pluginId], success: '操作成功' } : {}),
    });
  };
  const data = state?.key === key ? state : undefined;
  const sections = endpoint
    ? [...(data?.sections ?? []), ...card.sections.filter((s) => s.type === 'actions')]
    : card.sections;
  return (
    <section className="fr-live-card" aria-label={card.title}>
      <style>
        {
          '.fr-live-card{display:grid;gap:var(--fasrun-space-3);color:var(--fasrun-text-primary)}.fr-live-card ul{padding:0;margin:0;list-style:none}.fr-live-card li,.fr-live-card header,.fr-live-card footer{display:flex;flex-wrap:wrap;gap:var(--fasrun-space-2);align-items:center;justify-content:space-between}.fr-live-card footer{justify-content:flex-start}'
        }
      </style>
      <header>
        {!embedded && <strong>{card.title}</strong>}
        {endpoint && !missing && <Button onClick={refresh}>刷新</Button>}
      </header>
      {missing ? (
        <Empty compact title="请选择团队" />
      ) : endpoint && !data ? (
        <Skeleton />
      ) : data?.error ? (
        <>
          <Alert tone="warning">卡片数据暂不可用</Alert>
          <Button onClick={refresh}>重试</Button>
        </>
      ) : (
        <>
          {data?.sections?.length === 0 && <Empty compact title="暂无数据" />}
          {sections.map((s, i) => {
            switch (s.type) {
              case 'empty':
                return <Empty compact key={i} title={s.title} description={s.description} />;
              case 'status':
                return (
                  <Tag
                    key={i}
                    color={
                      ({ success: 'green', warning: 'yellow', danger: 'red', info: 'blue', neutral: 'gray' } as const)[
                        s.tone
                      ]
                    }
                  >
                    {s.label}
                  </Tag>
                );
              case 'actions':
                return (
                  <footer key={i}>
                    {s.items
                      .filter((a) => !a.permissionPoint || permissions.has(a.permissionPoint))
                      .map((a) => (
                        <Button key={a.actionId} onClick={() => handle(a)}>
                          {a.label}
                        </Button>
                      ))}
                  </footer>
                );
              default:
                return (
                  <ul key={i}>
                    {s.items.map((v, j) => (
                      <li key={j}>
                        <span>{v.label}</span>
                        <strong>
                          {v.value}
                          {'unit' in v ? v.unit : null}
                        </strong>
                      </li>
                    ))}
                  </ul>
                );
            }
          })}
        </>
      )}
    </section>
  );
}
