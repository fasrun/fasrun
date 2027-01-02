import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  AvatarGroup,
  Drawer,
  Badge,
  Button,
  Collapse,
  ConfirmDialog,
  ExecutionSpinner,
  Inline,
  SectionCard,
  Stack,
  StatusBadge,
  TabBar,
  Tag,
  Textarea,
  WorkStatusBadge,
} from '@fasrun/ui';
import {
  AssistantComposer,
  AssistantMessage,
  AssistantMessageStream,
  DecisionEvidence,
  SessionGate,
  useAssistant,
  type ContextAssistantDrawerProps,
  type DecisionInput,
} from '@fasrun/plugin-entry-web';
import {
  DeliverySummary,
  previewPrs,
  RunClock,
  runStatus,
  RunInstructions,
  RunProgress,
  RunTerminal,
  useRunLogs,
  type DetailedWorkModel,
} from '@fasrun/plugin-orchestration-web';
import type { PortalAuthSession } from '../../auth.js';
import {
  portalApi,
  scopedStreamUrl,
  type Work,
  type WorkContext,
  type WorkSessionSnapshot,
} from '../api/portal-api.js';
import { ScopeChanged } from '../api/login.js';
import { statusOf } from '../TenantHome.js';
import css from './WorkSession.module.css';

type Snapshot = { viewer: string; room: WorkSessionSnapshot; detail: WorkContext };
type Run = WorkContext['runs'][number];
type Command = 'takeover' | 'handback' | 'pause' | 'resume';
const statusLabel = (state: string) => (state === 'paused' ? '已暂停' : (runStatus(state)?.label ?? '状态未知'));
const controls = { takeover: '接管', handback: '交还', pause: '暂停', resume: '恢复' };
const events = [
  'session.message_created',
  'session.action_updated',
  'session.participant_updated',
  'inbox.item_updated',
  'work.gate_created',
  'todo.updated',
  'execution.updated',
  'execution.status',
  'execution.log',
];
export function useWorkRoom(
  auth: PortalAuthSession | undefined,
  workId: string | undefined,
  todoId: string | null,
  works: readonly Work[],
  permissions: ReadonlySet<string> | undefined,
  active: boolean,
  stream?: EventTarget,
): Room {
  const [snapshot, store] = useState<Snapshot>();
  const [failed, fail] = useState(false);
  const [inboxRevision, recount] = useState(0);
  // Preserve the in-flight read during event bursts, then fetch the latest state once.
  const reload = useRef<() => void>(() => {});
  const refresh = useCallback(() => {
    reload.current();
    recount((v) => v + 1);
  }, []);
  const [counts, count] = useState<Map<string, number>>(new Map());
  const org = auth?.orgId,
    team = auth?.teamId,
    me = auth?.user.memberId;
  const [pendingCommand, setCommand] = useState<{ workId: string; runId: string | undefined; action: Command }>();
  const [receipts, record] = useState<
    {
      runId: string;
      messageId: string;
      text: string;
      sentAt: string;
      status: 'sent' | 'deferred';
    }[]
  >([]);
  const allowed = active && !!auth && !!permissions?.has('work.view');
  const current =
    allowed &&
    workId &&
    snapshot?.room.session.workId === workId &&
    snapshot.viewer === me &&
    snapshot.room.session.orgId === org &&
    (!team || snapshot.room.session.contextRef.teamId === team)
      ? snapshot
      : undefined;
  const work = works.find((w) => w.id === workId);
  const room = current?.room;
  const detail = current?.detail;
  const run = detail?.runs[0];
  const command =
    pendingCommand && pendingCommand.workId === workId && pendingCommand.runId === run?.id
      ? pendingCommand.action
      : undefined;
  const ask = (action?: Command) => setCommand(action && workId ? { workId, runId: run?.id, action } : undefined);
  const roomTeam = room?.session.contextRef?.teamId;
  useEffect(() => {
    if (!allowed) return;
    const ctrl = new AbortController();
    void portalApi
      .inbox(ctrl.signal, team)
      .then((items) => {
        const result = new Map<string, number>();
        for (const item of items)
          if (item.workId && item.source === 'todo' && (!team || team === item.teamId))
            result.set(item.workId, (result.get(item.workId) ?? 0) + 1);
        if (!ctrl.signal.aborted) count(result);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [org, me, team, allowed, inboxRevision]);
  useEffect(() => {
    fail(false);
    store(undefined);
    setCommand(undefined);
    record([]);
    if (!allowed || !workId || !me) return;
    const id = workId,
      viewer = me;
    const ctrl = new AbortController();
    const { signal } = ctrl;
    let loaded = false;
    let loading = false,
      dirty = false;
    function load() {
      if (loading) {
        dirty = true;
        return;
      }
      loading = true;
      void Promise.all([portalApi.workSession(id, signal), portalApi.workContext(id, signal)])
        .then(([room, detail]) => {
          if (signal.aborted) return;
          if (
            room.session.orgId !== org ||
            room.session.workId !== workId ||
            detail.id !== workId ||
            (team && room.session.contextRef.teamId !== team) ||
            (detail.teamId && room.session.contextRef.teamId !== detail.teamId)
          )
            throw new ScopeChanged('会话范围变化');
          loaded = true;
          store({
            viewer,
            room: {
              ...room,
              messages: room.messages.filter(
                (m) =>
                  m.orgId === org &&
                  m.conversationId === room.session.id &&
                  (m.visibility !== 'private_only' || m.ownerMemberId === me),
              ),
            },
            detail,
          });
          fail(false);
        })
        .catch((err: unknown) => {
          const denied =
            err instanceof ScopeChanged ||
            (err instanceof Error && 'status' in err && [401, 403, 404].includes(Number(err.status)));
          if (!signal.aborted && (!loaded || denied)) {
            loaded = false;
            store(undefined);
            fail(true);
          }
        })
        .finally(() => {
          loading = false;
          if (dirty && !signal.aborted) {
            dirty = false;
            load();
          }
        });
    }
    reload.current = load;
    load();
    return () => {
      ctrl.abort();
      reload.current = () => {};
    };
  }, [org, team, me, workId, allowed]);
  const currentRoom = useRef(room);
  currentRoom.current = room;
  useEffect(() => {
    if (!allowed || !org || (!stream && typeof EventSource === 'undefined')) return;
    // Standalone bridge consumers don't have the shell stream.
    const own = stream
      ? undefined
      : new EventSource(
          scopedStreamUrl('/api/entry/v1/events/stream' + (workId ? '?workId=' + encodeURIComponent(workId) : ''), {
            orgId: org,
            teamId: team ?? null,
          }),
        );
    const source = stream ?? own!;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pendingRoom = false,
      pendingCounts = false;
    const changed = (event: Event) => {
      // The visible terminal already follows the log stream through useRunLogs.
      if (event.type === 'execution.log') return;
      let payload: { workId?: string; memberId?: string } = {};
      if (event instanceof MessageEvent && event.data) {
        try {
          payload = (JSON.parse(String(event.data)) as { payload?: typeof payload }).payload ?? {};
        } catch {
          return;
        }
      }
      // GET session and read both emit participant_updated. Refresh only on
      // actual joins, otherwise two active tabs would continuously wake each other.
      if (
        event.type === 'session.participant_updated' &&
        (!payload.memberId ||
          payload.memberId === me ||
          currentRoom.current?.participants.some((p) => p.memberId === payload.memberId))
      )
        return;
      pendingCounts ||= !event.type.startsWith('execution.') && !event.type.startsWith('session.');
      pendingRoom ||= !!workId && (!payload.workId || payload.workId === workId);
      if (document.hidden || timer || (!pendingRoom && !pendingCounts)) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (pendingCounts) recount((v) => v + 1);
        if (pendingRoom) reload.current();
        pendingCounts = pendingRoom = false;
      }, 220);
    };
    for (const name of [...events, 'open']) source.addEventListener(name, changed);
    document.addEventListener('visibilitychange', changed);
    return () => {
      clearTimeout(timer);
      for (const name of [...events, 'open']) source.removeEventListener(name, changed);
      own?.close();
      document.removeEventListener('visibilitychange', changed);
    };
  }, [org, team, me, allowed, workId, stream]);
  // The server resolves both capabilities against the work's team, including in all-teams scope.
  const ended = ['completed', 'cancelled'].includes(detail?.workStatus ?? work?.status ?? '');
  const intervene = !ended && !!permissions?.has('work.intervene') && (detail?.availableActions?.length ?? 0) > 0;
  const waiting =
    !!run &&
    !ended &&
    !['taken_over', 'completed', 'cancelled', 'failed'].includes(run.status) &&
    (!!detail?.paused || ['preparing', 'queued', 'waiting_input', 'paused'].includes(run.status));
  const steering = !ended && !!run && (waiting ? !!run.canQueueSteer : run.status === 'running' && !!run.canSteer);
  const members = new Map<string, string>();
  for (const person of room?.participants ?? []) members.set(person.memberId, person.name || person.memberId);
  for (const person of detail?.approvers ?? []) members.set(person.memberId, person.name);
  for (const person of room?.mentionableMembers ?? []) members.set(person.id, person.name);
  if (work?.triggerMemberName) members.set(work.triggerMemberId, work.triggerMemberName);
  if (auth) members.set(auth.user.memberId, auth.user.name);
  const collaboration: ContextAssistantDrawerProps['collaboration'] =
    room && workId
      ? {
          teamId: roomTeam ?? undefined,
          members: room.mentionableMembers ?? Array.from(members, ([id, name]) => ({ id, name })),
          steering,
          refresh,
          async send(body, mentions, steer) {
            if (steer && steering && run) {
              const result = await portalApi.steer(workId, run.id, body);
              if (currentRoom.current?.session.id === room.session.id)
                record((old) => [...old, { ...result, text: body, runId: run.id }]);
            } else await portalApi.sendSession(room.session.id, body, mentions);
            refresh();
          },
        }
      : undefined;
  return {
    auth,
    workId,
    todoId,
    work,
    works,
    room,
    detail,
    run,
    failed,
    allowed,
    counts,
    refresh,
    collaboration,
    members,
    command,
    ask,
    receipts,
    intervene,
    waiting,
  };
}
interface Room {
  auth: PortalAuthSession | undefined;
  workId: string | undefined;
  todoId: string | null;
  work: Work | undefined;
  works: readonly Work[];
  room: WorkSessionSnapshot | undefined;
  detail: WorkContext | undefined;
  run: Run | undefined;
  failed: boolean;
  allowed: boolean;
  counts: Map<string, number>;
  refresh: () => void;
  collaboration: ContextAssistantDrawerProps['collaboration'];
  members: Map<string, string>;
  command: Command | undefined;
  ask: (c?: Command) => void;
  receipts: (NonNullable<Run['instructions']>[number] & { runId: string })[];
  intervene: boolean;
  waiting: boolean;
}
export const RoomContext = createContext<Room | undefined>(undefined);
export function WorkThreads({ onPick, query, only }: { onPick: () => void; query: string; only: boolean }) {
  const state = useContext(RoomContext);
  const { props, busy } = useAssistant();
  if (!state?.allowed) return null;
  const { counts, works } = state;
  const status = (w: Work) => (w.id === state.workId ? (state.detail?.workStatus ?? w.status) : w.status);
  const running = (w: Work) =>
    w.id === state.workId && state.run
      ? state.run.status === 'running'
      : w.status === 'executing' || w.latestRun?.status === 'running';
  const rank = (w: Work) => (counts.has(w.id) ? 0 : running(w) ? 1 : 2);
  const rows = works
    .filter(
      (w) =>
        (!only || counts.has(w.id)) &&
        (!state.auth?.teamId || !w.teamId || state.auth.teamId === w.teamId) &&
        (!['completed', 'cancelled', 'archived'].includes(w.status) || counts.has(w.id)) &&
        [w.workKey, w.repo, w.title].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => rank(a) - rank(b) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  return (
    <section className={css['list']}>
      <h3 className={css['railTitle']}>进行中工作会话（{rows.length}）</h3>
      {!rows.length && <small>暂无进行中工作</small>}
      {rows.map((w) => (
        <Button
          key={w.id}
          variant="rimless"
          embedded
          className={css['thread']}
          disabled={!!busy}
          aria-current={state.workId === w.id}
          onClick={() => {
            props.onNavigate?.('/agent?work=' + encodeURIComponent(w.id));
            onPick();
          }}
        >
          <Inline align="center" gap="1">
            {w.workKey ?? w.id}
            <Badge count={counts.get(w.id) ?? 0} />
            <WorkStatusBadge status={statusOf(status(w))} />
          </Inline>
          <strong>
            {running(w) && <ExecutionSpinner inline />}
            {w.title}
          </strong>
          {w.repo && <Tag>{w.repo}</Tag>}
        </Button>
      ))}
    </section>
  );
}
export function WorkControls() {
  const { props } = useAssistant();
  const { room, members, work, detail, run, refresh, command, ask, workId, intervene } = useContext(RoomContext)!;
  const [note, edit] = useState('');
  const [busy, lock] = useState(false);
  const [failed, fail] = useState(false);
  const acting = useRef(false);
  if (!workId || !detail) return null;
  const repo = work?.repo || detail.repo;
  const options: Command[] = (detail.availableActions ?? []).filter((a) => a === 'pause' || a === 'resume');
  if (run?.status === 'taken_over') options.splice(0, options.length, 'handback');
  else if (run && ['running', 'waiting_input'].includes(run.status)) options.push('takeover');
  const close = () => {
    ask(undefined);
    edit('');
  };
  async function act() {
    if (!intervene || !command || !workId || busy || acting.current || !options.includes(command)) return;
    acting.current = true;
    lock(true);
    fail(false);
    try {
      if (command === 'handback' || command === 'takeover') await portalApi[command](workId, note.trim());
      else await portalApi.intervene(workId, command);
      close();
      refresh();
    } catch {
      fail(true);
      close();
      refresh();
    } finally {
      acting.current = false;
      lock(false);
    }
  }
  return (
    <div className={css['controls']}>
      <Inline gap="2" align="center" wrap>
        <WorkStatusBadge status={statusOf(detail.workStatus ?? work?.status ?? 'received')} />
        {repo && <Tag>{repo}</Tag>}
        {room?.participants.length ? (
          <AvatarGroup
            label="会话参与者"
            members={room.participants.map(({ memberId }) => ({ memberId, name: members.get(memberId) ?? memberId }))}
          />
        ) : null}
        {run && (
          <>
            <Tag>{(run.executionCode ?? '执行') + ' · ' + statusLabel(run.status)}</Tag>
            <RunClock run={run} compact />
          </>
        )}
        <Button variant="link" onClick={() => props.onNavigate?.('/works/detail?work=' + encodeURIComponent(workId))}>
          查看工作详情
        </Button>
        {intervene &&
          options.map((a) => (
            <Button
              key={a}
              variant={a === 'takeover' ? 'danger-outline' : a === 'handback' ? 'primary' : 'default'}
              disabled={busy}
              onClick={() => ask(a)}
            >
              {controls[a]}
            </Button>
          ))}
      </Inline>
      {failed && <Alert tone="danger">操作失败，请检查最新执行状态或权限。</Alert>}
      {intervene && command && options.includes(command) && (
        <ConfirmDialog
          closeDisabled={busy}
          title={'确认' + controls[command] + '执行？'}
          onConfirm={() => void act()}
          onClose={close}
        >
          {command === 'takeover'
            ? '节点将停止自动执行，保留工作分支供人工处理。'
            : command === 'handback'
              ? '交还后将继续自动执行。'
              : '请确认变更当前执行状态。'}
          {(command === 'handback' || command === 'takeover') && (
            <Textarea
              aria-label="人工说明"
              placeholder={command === 'handback' ? '说明已完成的修复及后续执行要求' : '说明接管原因与人工处理计划'}
              value={note}
              maxLength={2000}
              onChange={(e) => edit(e.target.value)}
            />
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
function Logs({ run, workId }: { run: Run; workId: string }) {
  const [query, set] = useState('');
  const load = useCallback((id: string, signal: AbortSignal) => portalApi.runLogs(workId, id, signal), [workId]);
  const { logs, empty, failed, refresh } = useRunLogs(run, load, query);
  return failed ? (
    <Button onClick={refresh}>重试加载日志</Button>
  ) : (
    <div className={css['logs']}>
      <RunTerminal
        logs={logs}
        live={run.status === 'running'}
        query={query}
        onQuery={set}
        empty={empty}
        running={<RunClock run={run} compact />}
      />
    </div>
  );
}
function Execution({ run }: { run: Run }) {
  const { workId, detail, receipts } = useContext(RoomContext)!;
  const { props } = useAssistant();
  const instructions = run.instructions ?? [];
  const pending = receipts.filter((r) => r.runId === run.id && !instructions.some((i) => i.messageId === r.messageId));
  const updated = pending.length ? { ...run, instructions: [...instructions, ...pending] } : run;
  return (
    <Stack gap="2">
      <Collapse
        items={[
          {
            key: run.id,
            header: '执行记录 · ' + (run.executionCode ?? run.attemptNumber) + ' · ' + statusLabel(run.status),
            children: (
              <Stack gap="2">
                {run.progress && <RunProgress progress={run.progress} />}
                {workId && detail?.canObserve !== false && props.effectivePermissions?.has('observe.view') ? (
                  <Logs run={run} workId={workId} />
                ) : (
                  <small>没有日志查看权限</small>
                )}
              </Stack>
            ),
          },
        ]}
      />
      {!!updated.instructions?.length && (
        <div className={css['receipt']}>
          <RunInstructions run={updated} steer={undefined} />
        </div>
      )}
    </Stack>
  );
}
function Delivery() {
  const { work, detail: context, auth, room } = useContext(RoomContext)!;
  const { props } = useAssistant();
  if (!context || !auth || (!context.deliverySummary && !context.prChain?.length && !context.reviewPrs?.length))
    return null;
  const title = work?.title ?? context.title ?? room?.session.title ?? context.id;
  const model: DetailedWorkModel = {
    id: context.id,
    orgId: auth.orgId,
    teamId: context.teamId ?? work?.teamId ?? '',
    teamName: auth.teamName ?? '',
    key: work?.workKey ?? context.workKey ?? context.id,
    title,
    summary: context.goal ?? title,
    repository: work?.repo ?? context.repo ?? '',
    sourceChannel: work?.source ?? context.source ?? '',
    triggerMemberName: work?.triggerMemberName ?? context.triggerMemberName ?? '',
    status: statusOf(context.workStatus ?? work?.status ?? 'received'),
    autonomyLevel: null,
    lastExecutionFailed: context.runs[0]?.status === 'failed',
    activeDurationMs: 0,
    latestExecutionId: context.runs[0]?.id ?? '',
    latestTraceId: work?.latestTraceId ?? '',
    specPrs: [],
    planSteps: [],
    reviewPrs: context.reviewPrs ?? work?.reviewPrs ?? [],
  };
  const data = { work: model, context, layers: context.layers ?? [] };
  return (
    <DeliverySummary
      {...data}
      prs={previewPrs(data)}
      archived={['completed', 'cancelled'].includes(context.workStatus ?? work?.status ?? '')}
      open={() => props.onNavigate?.('/works/detail?work=' + encodeURIComponent(context.id) + '&tab=review')}
    />
  );
}
type Todo = WorkSessionSnapshot['activeTodos'][number];
function Gate({ todo }: { todo: Todo }) {
  const { todoId, detail, work, auth, refresh, room } = useContext(RoomContext)!;
  const { props } = useAssistant();
  const member = auth!.user.memberId;
  const selected = todoId === todo.id;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: 'center' });
  }, [selected]);
  const selfMerge =
    todo.kind === 'merge_approval' &&
    (todo.triggerMemberId ?? work?.triggerMemberId ?? room?.session.ownerMemberId) === member;
  const disabled =
    !props.effectivePermissions?.has('work.answer') ||
    (!todo.assigneeMemberIds.includes(member) && !todo.escalatedToMemberIds?.includes(member)) ||
    selfMerge;
  async function resolve(input: DecisionInput) {
    const option = todo.decisionCard.options.find((o) => o.id === input.selectedOptionId);
    try {
      await portalApi.resolve(
        todo.id,
        option?.id,
        input.decision ?? option?.value ?? 'answer',
        input.freeTextAnswer,
        input.confirmedRisk,
        input.formData,
        input.additionalContext,
        input.targetNodeId,
      );
    } finally {
      refresh();
    }
  }
  return (
    <div
      ref={ref}
      data-testid={'session-gate-' + todo.id}
      id={'inline-gate-' + todo.id}
      data-highlighted={selected}
      className={css['gate']}
    >
      <div className={css['gateHead']}>
        <StatusBadge tone="warning" dot>
          待决策
        </StatusBadge>
        {todo.todoCode}
      </div>
      <SectionCard title={todo.title} subtitle={todo.decisionCard.blockingReason}>
        <Stack gap="2">
          <DecisionEvidence todo={todo} data={detail} onNavigate={props.onNavigate} />
          <SessionGate key={todo.id} selfMerge={selfMerge} todo={todo} disabled={disabled} resolve={resolve} />
        </Stack>
      </SectionCard>
    </div>
  );
}
function Timeline({ room, detail }: { room: WorkSessionSnapshot; detail: WorkContext }) {
  const { members, auth, todoId } = useContext(RoomContext)!;
  const read = useRef('');
  const last = room?.messages.at(-1)?.id;
  const sessionId = room?.session.id;
  useEffect(() => {
    if (!sessionId || !last) return;
    const mark = () => {
      if (document.hidden || read.current === last) return;
      read.current = last;
      void portalApi.readSession(sessionId, last).catch(() => {
        if (read.current === last) read.current = '';
      });
    };
    mark();
    document.addEventListener('visibilitychange', mark);
    return () => document.removeEventListener('visibilitychange', mark);
  }, [sessionId, last]);
  const { personas } = useAssistant();
  const rows: { key: string; date: string; node: ReactNode }[] = [];
  const gates = new Map(room.activeTodos.filter((t) => t.status === 'pending').map((t) => [t.id, t]));
  for (const m of room.messages) {
    const key = m.id,
      date = m.createdAt;
    if (m.messageKind === 'gate_card' && m.linkedTodoId) {
      const todo = gates.get(m.linkedTodoId);
      if (todo) {
        rows.push({ key, date, node: <Gate todo={todo} /> });
        gates.delete(todo.id);
      } else if (!room.messages.some((x) => x.linkedTodoId === m.linkedTodoId && x.messageKind === 'gate_decision'))
        rows.push({ key, date, node: <StatusBadge tone="neutral">此闸门已关闭或无需你处理</StatusBadge> });
      continue;
    }
    if (m.authorKind === 'system_event' || m.messageKind === 'gate_decision') {
      rows.push({
        key,
        date,
        node: (
          <Alert density="compact" tone={m.messageKind === 'gate_decision' ? 'success' : 'info'}>
            {m.messageKind === 'gate_decision' ? '已决议 · ' : ''}
            {m.content}
          </Alert>
        ),
      });
      continue;
    }
    const memberId = m.authorMemberId ?? m.ownerMemberId;
    const role = m.authorEmployeeId ?? m.authorPersonaId ?? 'general';
    const name =
      m.role === 'user' ? (members.get(memberId) ?? memberId) : (personas.find((p) => p.id === role)?.name ?? role);
    const message = m.ownerMemberId === auth?.user.memberId ? m : { ...m, pendingActionCard: null };
    rows.push({
      key,
      date,
      node: (
        <div className={m.visibility === 'private_only' ? css['privateReply'] : css['discussion']}>
          {m.role === 'user' && m.mentions?.length ? (
            <Inline wrap gap="1">
              {m.mentions.map((value, index) => {
                if (typeof value !== 'string') return null;
                const label = value.startsWith('@member:')
                  ? members.get(value.slice(8))
                  : personas.find((person) => person.id === value.slice(1) || '@employee:' + person.slug === value)
                      ?.name;
                return (
                  <Tag key={index} color="blue">
                    {label ? '@' + label : value}
                  </Tag>
                );
              })}
            </Inline>
          ) : null}
          <AssistantMessage
            message={message}
            author={{ name, memberId, privateOnly: m.visibility === 'private_only', tools: m.toolCalls ?? [] }}
          />
        </div>
      ),
    });
  }
  for (const todo of gates.values()) rows.push({ key: todo.id, date: todo.createdAt, node: <Gate todo={todo} /> });
  for (const run of detail.runs)
    rows.push({ key: run.id, date: run.startedAt ?? run.updatedAt, node: <Execution run={run} /> });
  if (detail.deliverySummary || detail.reviewPrs?.length || detail.prChain?.length)
    rows.push({
      key: 'delivery',
      date:
        detail.runs[0]?.finishedAt ??
        detail.runs[0]?.updatedAt ??
        detail.steps.at(-1)?.updatedAt ??
        room.session.updatedAt,
      node: <Delivery />,
    });
  rows.sort((a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0));
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!todoId) end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [todoId, rows.length]);
  return (
    <div className={css['timeline']}>
      <Stack gap="3">
        {!rows.length && <small>开始这项工作的第一轮讨论</small>}
        {rows.map((r) => (
          <div key={r.key}>{r.node}</div>
        ))}
        <div ref={end} />
      </Stack>
    </div>
  );
}
export function WorkConversation() {
  const { allowed, failed, refresh, room, detail, run, waiting, intervene, ask } = useContext(RoomContext)!;
  const { steeringMode } = useAssistant();
  if (!allowed || failed)
    return (
      <Alert tone="danger" action={allowed ? <Button onClick={refresh}>重试</Button> : undefined}>
        工作会话不可用，请检查团队和权限。
      </Alert>
    );
  if (!room || !detail) return <span role="status">正在打开工作会话…</span>;
  return (
    <>
      <WorkControls key={room.session.id} />
      <AssistantMessageStream>
        <Timeline room={room} detail={detail} />
      </AssistantMessageStream>
      <div className={css['mode']}>
        <Inline gap="2" align="center">
          {run?.status === 'taken_over' ? (
            <>
              <StatusBadge tone="warning">已人工接管</StatusBadge>
              {intervene && (
                <Button variant="primary" size="xs" onClick={() => ask('handback')}>
                  交还执行
                </Button>
              )}
            </>
          ) : steeringMode ? (
            <>
              <StatusBadge tone="primary" dot>
                {waiting ? '插话排队' : '补充指令'}
              </StatusBadge>
              <small>输入 @ 可切换为点名成员或专职员工讨论</small>
              {intervene && run && ['running', 'waiting_input'].includes(run.status) && (
                <Button variant="danger-outline" size="xs" onClick={() => ask('takeover')}>
                  快捷接管
                </Button>
              )}
            </>
          ) : (
            <StatusBadge tone="info">工作会话 · 参与者可见</StatusBadge>
          )}
        </Inline>
      </div>
      <AssistantComposer />
    </>
  );
}
export function WorkPanel({ narrow, close }: { narrow: boolean; close: () => void }) {
  const [key, select] = useState('活规格');
  const { detail, work, failed, allowed, refresh } = useContext(RoomContext)!;
  const { canCost } = useAssistant();
  if (!detail)
    return narrow ? (
      <Drawer title="工作上下文" mask size="preview" footer={null} onClose={close}>
        {failed || !allowed ? (
          <Alert tone="danger" action={allowed ? <Button onClick={refresh}>重试</Button> : undefined}>
            工作上下文不可用
          </Alert>
        ) : (
          <span role="status">正在加载工作上下文…</span>
        )}
      </Drawer>
    ) : null;
  const costs = detail.runs.flatMap((r) =>
    r.costCents == null || r.callMode === 'personal_subscription' ? [] : [r.costCents],
  );
  const cost = work?.costCents ?? (costs.length ? costs.reduce((a, b) => a + b, 0) : undefined);
  const diff = detail.deliverySummary ?? detail.runs[0]?.delivery;
  const content = (
    <>
      <TabBar
        label="工作上下文"
        activeKey={key}
        onSelect={select}
        variant="pill"
        tabs={['活规格', '计划', '评审 Diff', '预算与审计'].map((label) => ({ key: label, label }))}
      />
      <Stack gap="3">
        {key === '活规格' && (
          <>
            {detail.goal}
            <small>{detail.specDirectory}</small>
            {detail.layers?.length
              ? detail.layers.map((l) => (
                  <SectionCard key={l.id} title={l.layer + ' · v' + l.version} subtitle={l.status}>
                    {l.content}
                  </SectionCard>
                ))
              : '暂无规格记录'}
          </>
        )}
        {key === '计划' &&
          (detail.steps?.length
            ? detail.steps.map((s) => (
                <SectionCard key={s.stepId} title={s.title ?? s.catalogKey} subtitle={s.status}>
                  {s.summary}
                </SectionCard>
              ))
            : '暂无计划')}
        {key === '评审 Diff' && (
          <>
            {diff ? (
              <>
                <pre className={css['diff']}>{diff.diffStat}</pre>
                {diff.changedFiles.map((path) => (
                  <small key={path}>{path}</small>
                ))}
                {detail.deliverySummary?.aiReviewSummary}
              </>
            ) : (
              '暂无变更摘要'
            )}
            <Delivery />
          </>
        )}
        {key === '预算与审计' && (
          <>
            {canCost && cost != null ? (
              <strong>工作费用 ${(cost / 100).toFixed(2)}</strong>
            ) : (
              <small>暂无可见费用</small>
            )}
            {detail.auditEvents?.length
              ? detail.auditEvents.map((row) => (
                  <p key={row.id}>
                    {row.actorName} · {row.action} · {new Date(row.createdAt).toLocaleString()}
                  </p>
                ))
              : '暂无可见审计记录'}
          </>
        )}
      </Stack>
    </>
  );
  return narrow ? (
    <Drawer title="工作上下文" mask size="preview" footer={null} onClose={close}>
      <div data-testid="agent-info">{content}</div>
    </Drawer>
  ) : (
    <section role="complementary" aria-label="工作上下文" className={css['panel']} data-testid="agent-info">
      {content}
    </section>
  );
}
