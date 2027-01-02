import mentionCss from './Mention.module.css';
import assistantCss from './Assistant.module.css';
import {
  Alert,
  Avatar,
  Tag,
  Collapse,
  Inline,
  Select,
  Radio,
  Textarea,
  Checkbox,
  Plus,
  Button,
  ChevronDown,
  Check,
  Plug,
  Sparkles,
  Send,
  ShieldCheck,
  ArrowRight,
} from '@fasrun/ui';
import { useEffect, useRef, useLayoutEffect, useState, useId, type ReactNode } from 'react';
import type {
  AssistantOverrides,
  AssistantTodoTarget,
  AssistantPendingActionCard,
  AssistantSourceLink,
} from '@fasrun/plugin-entry-common';
import {
  useAssistant,
  conflictLabel,
  sameModel,
  type TeamModel,
  type AssistantAttachment,
  type AssistantDrawerMessageItem,
} from './assistant-session.js';
function ModelPicker({
  models,
  selected,
  disabled,
  onSelect,
  canManage,
}: {
  models: readonly TeamModel[];
  selected: TeamModel | undefined;
  disabled: boolean;
  onSelect: (model: TeamModel) => void;
  canManage: boolean;
}) {
  const [visible, toggle] = useState(false);
  const [help, setHelp] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = () => {
    toggle(false);
    setHelp(false);
  };
  const focusOption = (index: number) =>
    anchor.current?.querySelectorAll<HTMLButtonElement>('.model-option')[index]?.focus();
  useEffect(() => {
    if (!visible) return;
    const outside = (e: PointerEvent) => {
      if (!anchor.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [visible]);
  useEffect(() => {
    if (disabled) close();
  }, [disabled]);
  const active = selected ? models.findIndex((m) => sameModel(m, selected)) : -1;
  return (
    <div
      className="model-selector-anchor"
      ref={anchor}
      onBlur={(ev) => {
        if (!ev.currentTarget.contains(ev.relatedTarget)) close();
      }}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape' && visible) {
          ev.preventDefault();
          ev.stopPropagation();
          close();
          trigger.current?.focus();
          return;
        }
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(ev.key)) return;
        ev.preventDefault();
        const index = Array.from(ev.currentTarget.querySelectorAll('.model-option')).indexOf(ev.target as Element);
        const next =
          ev.key === 'Home'
            ? 0
            : ev.key === 'End'
              ? models.length - 1
              : index < 0
                ? Math.max(0, active)
                : (index + (ev.key === 'ArrowDown' ? 1 : -1) + models.length) % models.length;
        toggle(true);
        requestAnimationFrame(() => focusOption(next));
      }}
    >
      <Button
        variant="rimless"
        embedded
        type="button"
        ref={trigger}
        className={'model-trigger' + (visible ? ' is-open' : '')}
        aria-haspopup="listbox"
        disabled={disabled || !models.length}
        aria-expanded={visible}
        aria-controls={visible ? menuId : undefined}
        onClick={() => (visible ? close() : toggle(true))}
      >
        <span className={'model-dot' + (selected ? '' : ' is-off')} />
        <span className="model-trigger-name">{selected?.modelId ?? (models.length ? '请选择模型' : '未配置模型')}</span>
        <ChevronDown size={13} />
      </Button>
      {visible && (
        <div className="model-popover">
          <div className="model-popover-head">
            已接入的团队模型
            <Button variant="rimless" embedded type="button" aria-expanded={help} onClick={() => setHelp(!help)}>
              {canManage ? '管理通道' : '接入说明'}
            </Button>
          </div>
          {help && (
            <p className="channel-help">
              {canManage
                ? '请在服务端更新团队网关绑定，核对模型目录后重新打开助手。'
                : '如需添加或调整模型，请联系团队管理员。'}
            </p>
          )}
          <div id={menuId} role="listbox" aria-label="选择对话模型">
            {models.map((m, i) => (
              <Button
                variant="rimless"
                embedded
                type="button"
                role="option"
                aria-selected={active === i}
                key={JSON.stringify([m.provider, m.modelId])}
                className={'model-option' + (active === i ? ' is-selected' : '')}
                onClick={() => {
                  onSelect(m);
                  close();
                  trigger.current?.focus();
                }}
              >
                <span className="model-opt-main">
                  <span className="model-opt-title">
                    {m.modelId}
                    {i === 0 && <span className="model-opt-badge">默认</span>}
                  </span>
                  <span className="model-opt-sub">{m.provider}</span>
                </span>
                {active === i && <Check size={15} className="model-opt-check" />}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const workLabels: Record<string, string> = {
  pending: '等待调度',
  front_running: '正在准备',
  waiting_human_gate: '等待确认',
  executing: '执行中',
  needs_human: '需人处理',
  completed: '已完成',
  failed: '执行失败',
  cancelled: '已取消',
};
function describeWork(summary: string) {
  const match = /^状态：([a-z_]+)，阶段：[a-z_]+$/.exec(summary);
  return match ? (workLabels[match[1]!] ?? summary) : summary;
}

export function AssistantTrustBar() {
  const { orgName, teamName } = useAssistant();
  const [expanded, expand] = useState(false);
  const detailId = useId();
  return (
    <>
      <Button
        variant="rimless"
        embedded
        type="button"
        className={['as-trust-bar', assistantCss['trustBar']].join(' ')}
        aria-expanded={expanded}
        aria-labelledby={`${detailId}-badge ${detailId}-title`}
        aria-describedby={expanded ? detailId : undefined}
        data-testid="assistant-context-bar"
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') expand(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') expand(false);
        }}
        onClick={() => expand(!expanded)}
        onBlur={() => expand(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && expanded) {
            event.stopPropagation();
            expand(false);
          }
        }}
      >
        <span className="as-trust-badge" id={detailId + '-badge'}>
          <ShieldCheck size={13} aria-hidden="true" />
          团队 API
        </span>
        <span className="as-trust-text">
          <span className="as-trust-title" id={detailId + '-title'}>
            {orgName} / {teamName} · 仅用本人权限 · 不提权
          </span>
          {expanded && (
            <span className="as-trust-detail" id={detailId}>
              {orgName} / {teamName}。 仅检索你有权查看的内容。对话仅本人可见，默认保留 30 天。仅走 TokenHub 团队
              API，不使用本机个人订阅。安全策略与插件审批只能草拟提案，需第二位管理员确认。
            </span>
          )}
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </Button>
    </>
  );
}
export function GatewayHelp() {
  const { gateway: status, teamName: team, retry, props, canManage } = useAssistant();
  if (status === 'checking') return <span role="status">正在检查团队模型…</span>;
  if (status === 'ready') return null;
  const select = status === 'select-team';
  const empty = select && props.teams?.length === 0;
  return (
    <section className="gw-setup-card" aria-label="模型接入说明">
      <div className="gw-setup-head">
        <span className="gw-setup-icon">
          <Plug size={19} />
        </span>
        <div>
          <h2 className="gw-setup-title">
            {empty
              ? '当前组织尚未创建团队'
              : select
                ? '选择一个团队'
                : status === 'unavailable'
                  ? '暂时无法使用团队模型'
                  : '团队尚未接入模型网关'}
          </h2>
          <p className="gw-setup-sub">
            {empty
              ? '请由组织管理员新建团队后再选择团队。'
              : select
                ? '不同团队可以使用不同的模型和预算。'
                : '请联系管理员核对「' + team + '」的网关与默认模型。'}
          </p>
        </div>
      </div>
      {status === 'unconfigured' && (
        <div className="gw-steps">
          {[
            '由管理员在控制面或连接服务配置团队模型网关。',
            '检查网关连接，确认可以读取模型目录。',
            '指定目录中可用的默认模型，再重新检查。',
          ].map((step, index) => (
            <div className="gw-step" key={step}>
              <span className="gw-step-num">{index + 1}</span>
              <span>{step}</span>
            </div>
          ))}
        </div>
      )}
      <div className="gw-setup-foot">
        {select &&
          props.onSelectTeam &&
          props.teams?.map((t) => (
            <Button key={t.teamId} onClick={() => props.onSelectTeam?.(t.teamId)}>
              {t.name}
            </Button>
          ))}
        {canManage && !select && <span>请核对连接服务的 FASRUN_CONNECT_MODEL_GATEWAY_URL 配置。</span>}
        {empty ? (
          <a href="/admin/members?tab=teams&action=create">新建团队</a>
        ) : (
          <Button
            className="gw-banner-btn"
            variant="primary"
            onClick={select ? (props.pageMode ? () => props.onNavigate?.('/') : props.onClose) : retry}
          >
            {select ? '选择工作团队' : '检查接入状态'}
          </Button>
        )}
      </div>
    </section>
  );
}

function sourcePath(source: AssistantSourceLink) {
  const { entityType, entityId } = source;
  if (entityType === 'knowledge' && entityId)
    return '/knowledge?tab=guidelines&document=' + encodeURIComponent(entityId);
  if (entityType === 'work' && entityId) return '/works/detail?work=' + encodeURIComponent(entityId);
  if (entityType === 'todo' && entityId) return '/todos?todo=' + encodeURIComponent(entityId);
  if (!URL.canParse(source.url, 'https://portal.invalid')) return '/';
  const url = new URL(source.url, 'https://portal.invalid');
  const path = url.pathname.replace(/^\/workbench(?=\/|$)/, '') || '/';
  if (path === '/agent') return '/';
  if (path.startsWith('/works/') && !['/works/detail', '/works/new'].includes(path))
    return '/works/detail?work=' + path.slice(7);
  if (path.startsWith('/todos/')) return '/todos?todo=' + path.slice(7);
  if (path === '/admin/plugins') return '/admin/adapters';
  if (path.startsWith('/docs/')) return '/knowledge';
  const safe = [
    '/',
    '/works',
    '/works/detail',
    '/works/new',
    '/specs',
    '/repos',
    '/knowledge',
    '/machines',
    '/notifications',
    '/todos',
    '/insights/costs',
    '/insights/activity',
    '/admin/security-policies',
    '/admin/audit',
    '/admin/platform/audit',
    '/admin/budgets',
    '/admin/integrations',
    '/admin/adapters',
    '/admin/members',
  ];
  return safe.includes(path) ? path + url.search : '/';
}
export function actionPath(card: AssistantPendingActionCard) {
  if (card.kind === 'draft_proposal')
    return card.toolName.startsWith('plugin.') ? '/admin/adapters' : '/admin/security-policies';
  if (card.targetObject.startsWith('wrk_') && card.targetObject !== 'wrk_current')
    return '/works/detail?work=' + encodeURIComponent(card.targetObject);
  return sourcePath({ url: card.workbenchUrl ?? '/works', label: card.actionLabel });
}
const impacts: Record<string, string> = {
  'orchestration.pause_work': '停止当前执行，恢复时重新派工。',
  'orchestration.resume_work': '恢复调度并重新派工。',
  'orchestration.cancel_work': '终止当前工作，取消后不可恢复。',
  'orchestration.start_work': '创建工作并生成受理待办。',
  'entry.answer_todo': '提交所选方案，推进工作门禁并同步关联渠道。',
};
export function AssistantActionCard({ card }: { card: AssistantPendingActionCard }) {
  const { collaboration, decide, actor, busy, catalog, canCost, visit, gateway, edits, setEdits, conflicts } =
    useAssistant();
  const edit = edits[card.id] ?? {};
  const update = (value: AssistantOverrides) => setEdits((prev) => ({ ...prev, [card.id]: value }));
  const { workId } = edit;
  const proposal = card.kind === 'draft_proposal';
  const externalTool = !!card.source && card.source !== 'builtin';
  const externalReview = proposal && externalTool;
  const prior = card.parameters.conflict as { resolvedByName?: unknown; resolvedChannel?: unknown } | undefined;
  const conflict =
    conflicts[card.id] ?? (prior ? conflictLabel(prior.resolvedByName, prior.resolvedChannel) : undefined);
  const synced = externalTool
    ? undefined
    : (card.parameters.syncResults as { channel: string; synced: boolean }[] | undefined);
  const pending = card.status === 'pending' && !conflict;
  const start = !externalTool && card.toolName === 'orchestration.start_work';
  const answer = !externalTool && card.toolName === 'entry.answer_todo';
  const repos =
    (externalTool ? [] : (card.parameters.repos as string[] | undefined)) ??
    catalog?.items.filter((i) => i.ref.entityType === 'repo').map((i) => i.label) ??
    [];
  const repo = edit.repo ?? (repos.includes(card.targetObject) ? card.targetObject : '');
  const todos = externalTool ? [] : ((card.parameters.todos as AssistantTodoTarget[] | undefined) ?? []);
  const todo = todos.find((t) => t.id === (edit.todoId ?? card.parameters.todoId));
  const options = todo?.decisionCard.options ?? [];
  const recommended = todo?.decisionCard.recommendedOptionId ?? options.find((o) => o.recommended)?.id;
  const optionId =
    edit.selectedOptionId ??
    (card.parameters.adopt
      ? recommended
      : card.parameters.approve
        ? options.find((o) => o.value === 'approve')?.id
        : undefined);
  const choice = options.find((o) => o.id === optionId);
  const note = edit.answerText?.trim();
  const needsNote = choice?.requireNote || !choice;
  const validAnswer =
    todo &&
    (choice || todo.decisionCard.allowFreeTextAnswer) &&
    (!needsNote || note) &&
    (!choice?.danger || edit.confirmedRisk);
  const payload: AssistantOverrides | undefined = start
    ? { repo }
    : answer
      ? {
          todoId: todo?.id,
          selectedOptionId: choice?.id,
          decision:
            choice?.id === recommended && choice && card.parameters.adopt
              ? 'adopt_recommendation'
              : choice?.value === 'approve' || choice?.value === 'reject'
                ? choice.value
                : 'answer',
          ...(note ? { answerText: note } : {}),
          confirmedRisk: edit.confirmedRisk === true,
        }
      : workId
        ? { workId }
        : undefined;
  const works = catalog?.items.filter((i) => i.ref.workId) ?? [];
  const needsTarget = !externalTool && card.targetObject === 'wrk_current';
  const target = works.find((w) => w.ref.workId === card.targetObject);
  const selected = works.find((w) => w.ref.workId === workId);
  const params = Object.entries(card.parameters).filter(
    ([key]) =>
      !['repos', 'todos', 'adopt', 'approve', 'syncResults', 'conflict'].includes(key) &&
      !/(password|secret|token|credential|api[_-]?key)/i.test(key),
  );
  return (
    <section
      data-testid={'assistant-action-card-' + card.kind}
      id={'assistant-action-' + card.id}
      data-proposal={proposal}
      className={'confirm-card ' + (pending ? '' : card.status === 'rejected' ? 'is-cancelled' : 'is-executed')}
    >
      <div className="confirm-head">
        {card.actionLabel}
        <small>
          {conflict
            ? '已由其他渠道处理'
            : {
                pending: externalReview ? '需双人复核' : proposal ? '待草拟' : '待确认',
                confirmed: '已执行',
                drafted: '已草拟',
                rejected: '已取消',
              }[card.status]}
        </small>
      </div>
      <div className="confirm-body">
        <div className="confirm-kv">
          <span className="confirm-k">
            {card.source
              ? { builtin: '内置工具', plugin: '插件工具', mcp: 'MCP 工具', workflow: '工作流工具' }[card.source]
              : 'MCP 工具'}
          </span>
          <code>{card.toolName}</code>
        </div>
        <div className="confirm-kv">
          <span className="confirm-k">操作目标</span>
          {start && pending ? (
            <Select
              native
              aria-label="选择仓库"
              disabled={!!busy || !repos.length}
              value={repo}
              onChange={(e) => update({ repo: e.target.value })}
            >
              <option value="">选择团队仓库</option>
              {repos.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          ) : answer && pending ? (
            card.parameters.todoId ? (
              <strong>
                {todo?.workKey} · {todo?.todoCode ?? todo?.id}
              </strong>
            ) : (
              <Select
                native
                aria-label="选择待办"
                value={todo?.id ?? ''}
                disabled={!!busy}
                onChange={(e) => update({ todoId: e.target.value })}
              >
                <option value="">选择待办 / 目标工作</option>
                {todos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.workKey} · {t.todoCode ?? t.id} · {t.title}
                  </option>
                ))}
              </Select>
            )
          ) : needsTarget && pending ? (
            works.length ? (
              <Select
                native
                aria-label="选择目标工作"
                disabled={!!busy}
                value={selected ? workId : ''}
                onChange={(e) => update({ workId: e.target.value })}
              >
                <option value="">选择目标工作</option>
                {works.map((w) => (
                  <option key={w.ref.workId} value={w.ref.workId}>
                    {w.label}
                  </option>
                ))}
              </Select>
            ) : (
              <Button variant="rimless" embedded type="button" className="prompt-chip" onClick={() => visit('/works')}>
                暂无可选工作，请前往工作列表核对权限 ↗
              </Button>
            )
          ) : (
            <span>{target?.label ?? (needsTarget ? '未指定' : card.targetObject)}</span>
          )}
        </div>
        {synced?.map((s, i) => {
          const channel = s.channel === 'feishu' ? '飞书' : 'GitHub';
          return s.synced ? (
            <div className="confirm-kv" key={i}>
              {channel} · 已同步
            </div>
          ) : (
            <Alert key={i} density="compact" tone="warning">
              {channel} · 同步失败，请前往待办核对
            </Alert>
          );
        })}
        {conflict && (
          <Alert role="status" className="as-block" density="compact" tone="warning">
            {conflict}
          </Alert>
        )}
        {start && pending && (
          <div>
            {!repos.length && (
              <Button variant="rimless" embedded type="button" className="source-pill" onClick={() => visit('/repos')}>
                当前团队暂无仓库，前往接入 ↗
              </Button>
            )}
            <Button
              variant="rimless"
              embedded
              className="source-pill"
              type="button"
              onClick={() => visit('/works/new')}
            >
              在完整向导中打开 ↗
            </Button>
          </div>
        )}
        {answer && pending && !todos.length && (
          <Button variant="rimless" embedded type="button" className="source-pill" onClick={() => visit('/todos')}>
            此历史卡片缺少待办信息，请前往收件箱处理 ↗
          </Button>
        )}
        {answer && pending && todo && (
          <fieldset className="as-options" disabled={!!busy}>
            <legend>{todo.title}</legend>
            <p>{todo.decisionCard.blockingReason}</p>
            {options.map((o, i) => (
              <label key={o.id}>
                <Radio
                  labelled

                  name={card.id}
                  checked={choice?.id === o.id}
                  onChange={() => update({ todoId: todo.id, selectedOptionId: o.id, answerText: o.defaultNote })}
                />
                {String.fromCharCode(65 + i)} · {o.label}
                {recommended === o.id ? ' · 推荐' : ''}
              </label>
            ))}
            {todo.decisionCard.recommendationReason && <small>{todo.decisionCard.recommendationReason}</small>}
            {todo.decisionCard.allowFreeTextAnswer && options.length > 0 && (
              <label>
                <Radio
                  labelled

                  name={card.id}
                  checked={!choice}
                  onChange={() => update({ todoId: todo.id, selectedOptionId: '' })}
                />
                自由回复
              </label>
            )}
            {(todo.decisionCard.allowFreeTextAnswer || choice?.requireNote) && (
              <Textarea
                embedded
                maxLength={4000}
                aria-label="回复内容"
                placeholder={needsNote ? '填写回复或必要说明' : '补充说明（可选）'}
                value={edit.answerText ?? ''}
                onChange={(e) => update({ ...edit, answerText: e.target.value })}
              />
            )}
            {choice?.danger && (
              <Alert density="compact" tone="warning">
                <label>
                  <Checkbox
                    labelled

                    checked={!!edit.confirmedRisk}
                    onChange={(e) => update({ ...edit, confirmedRisk: e.target.checked })}
                  />
                  我已核对并确认此高风险操作
                </label>
              </Alert>
            )}
          </fieldset>
        )}
        {params.length > 0 && (
          <div className="confirm-kv">
            <span className="confirm-k">参数摘要</span>
            <span>
              {params
                .map(
                  ([key, v]) =>
                    key +
                    ' = ' +
                    (v === 'wrk_current'
                      ? (selected?.label ?? '待选择')
                      : typeof v === 'string'
                        ? v
                        : JSON.stringify(v)),
                )
                .join(' · ')}
            </span>
          </div>
        )}
        <div className="confirm-kv">
          <span className="confirm-k">变更影响</span>
          <span>
            {externalReview
              ? '请在原审批流程完成双人复核，助手无法直接执行。'
              : proposal
                ? '仅草拟提案，需第二位管理员确认后生效。'
                : (impacts[card.toolName] ?? card.actionLabel)}
          </span>
        </div>
        {canCost && typeof card.estimatedCostUsd === 'number' && (
          <div className="confirm-kv">
            <span className="confirm-k">预计费用</span>
            <span>团队 API · ${card.estimatedCostUsd.toFixed(4)}</span>
          </div>
        )}
        <div className="confirm-kv">
          <span className="confirm-k">审计归属</span>
          <span className="audit-chip">
            <ShieldCheck size={12} />
            {card.auditActorDisplay ?? actor}
          </span>
        </div>
      </div>
      <div className="confirm-actions">
        {pending ? (
          <>
            <Button
              size="sm"
              data-testid="assistant-card-reject-btn"
              disabled={!!busy}
              onClick={() => void decide(card, 'reject')}
            >
              取消
            </Button>
            <Button
              size="sm"
              variant="primary"
              data-testid="assistant-card-confirm-btn"
              disabled={
                !!busy ||
                externalReview ||
                (!collaboration && gateway !== 'ready') ||
                (needsTarget && !selected) ||
                (start && !repo) ||
                (answer && !validAnswer)
              }
              onClick={() => void decide(card, 'confirm', externalTool ? undefined : payload)}
            >
              {externalReview ? '需双人复核' : proposal ? '确认草拟' : '确认执行'}
            </Button>
          </>
        ) : (
          <>
            {!conflict && (
              <span data-testid="assistant-card-status">
                {card.status === 'drafted' ? '已草拟，等待复核' : card.status === 'confirmed' ? '已确认执行' : '已取消'}{' '}
                · {card.auditActorDisplay ?? actor} {card.proposalId}
              </span>
            )}
            <Button
              variant="rimless"
              embedded
              type="button"
              className="source-pill"
              onClick={() => visit(actionPath(card))}
            >
              {proposal ? '前往治理页查看' : '前往业务页查看'} ↗
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
function CopyReply({ content }: { content: string }) {
  const [label, change] = useState('复制');
  return (
    <Button
      variant="rimless"
      embedded
      type="button"
      className="as-text-btn"
      onClick={() => {
        void (async () => {
          try {
            await navigator.clipboard.writeText(content);
            change('已复制');
          } catch {
            change('复制失败');
          }
        })();
      }}
    >
      {label}
    </Button>
  );
}
export function AssistantMessage({
  message: m,
  author,
}: {
  message: AssistantDrawerMessageItem;
  author?: { name: string; memberId: string; privateOnly: boolean; tools: readonly unknown[] };
}) {
  const visibility = author?.privateOnly ? <Tag color="purple">仅自己可见</Tag> : null;
  const { visit, canCost } = useAssistant();
  const time = m.createdAt
    ? new Date(m.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : '刚刚';
  if (m.role === 'user')
    return (
      <div className="msg-row is-user" data-testid="assistant-msg-user">
        {author && (
          <Inline gap="2" align="center">
            <Avatar.Member decorative name={author.name} memberId={author.memberId} size="compact" />
            {author.name}
            {visibility}
          </Inline>
        )}
        <div className="source-list">
          {m.sources?.map((s, i) => (
            <span className="as-tag" key={i}>
              {s.entityType === 'untrusted' ? '不可信 · ' : ''}
              {s.label}
            </span>
          ))}
        </div>
        <span className="msg-time">{time}</span>
        <div className="msg-bubble-user">{m.content}</div>
      </div>
    );
  const sources = m.sources ?? [];
  return (
    <div className="msg-row" data-testid="assistant-msg-assistant">
      <div className="msg-meta">
        <Avatar size={22} decorative color="blue" tooltipProps={false} icon={<Sparkles size={14} />} />
        {author ? (
          <>
            <Tag color="blue">{author.name}</Tag>
            {visibility}
          </>
        ) : (
          'Fasrun 助手'
        )}
        {m.modelId && (
          <span className="msg-model-tag" title={m.modelProvider ?? undefined}>
            {m.modelId}
          </span>
        )}
        <span className="msg-time">{time}</span>
        {m.promptTokens != null && <small>{m.promptTokens + (m.completionTokens ?? 0)} Tokens</small>}
        {canCost && m.estimatedCostUsd != null && <small>预计 ${m.estimatedCostUsd.toFixed(4)}</small>}
        <CopyReply content={m.content} />
      </div>
      <div className="msg-card-ai">
        {m.untrustedContextBlocked && (
          <Alert
            role="alert"
            className="as-block"
            data-testid="assistant-injection-warning"
            density="compact"
            tone="warning"
          >
            {' '}
            已隔离不可信指令，未触发写操作
          </Alert>
        )}
        {m.createdAt && (
          <details className="as-trace">
            <summary>检索与权限校验轨迹 · {sources.length} 个来源</summary>
            <div>本人权限过滤 → {sources.map((s) => s.label).join('、') || '无可见来源'}</div>
            <div>
              {m.untrustedContextBlocked ? '外部指令已拦截' : '仅读取获授权的内容'} · 团队 API{' '}
              {canCost &&
                m.budgetOutcome &&
                ({ allowed: '预算允许', warned: '预算预警', downgraded: '已降档' } as Record<string, string>)[
                  m.budgetOutcome
                ]}
            </div>
          </details>
        )}
        {!!author?.tools.length && (
          <Collapse
            items={[
              {
                key: 'trace',
                header: '工具调用 · ' + author.tools.length,
                children: author.tools.map((t, i) => <p key={i}>{typeof t === 'string' ? t : JSON.stringify(t)}</p>),
              },
            ]}
          />
        )}
        {m.content.split('\n').map((line, i) => {
          const row = /^- \*\*(.+?)\*\*：(.*)$/.exec(line);
          return row ? (
            <div className="summary-mini-row" key={i}>
              <span className="summary-tag info">{row[1]}</span>
              <span>{describeWork(row[2]!)}</span>
            </div>
          ) : (
            <p key={i}>{line}</p>
          );
        })}
        {!!sources.length && (
          <div className="source-list">
            {sources.map((s, i) =>
              s.entityType === 'tool' ? (
                <span key={i} className="source-pill">
                  工具调用 · {s.label.replace(/^工具 · /, '')}
                </span>
              ) : (
                <Button
                  variant="rimless"
                  embedded
                  key={i}
                  type="button"
                  className="source-pill"
                  data-testid="assistant-source-link"
                  onClick={() => visit(sourcePath(s))}
                >
                  {s.entityType === 'knowledge' ? '知识引用' : '来源'} · {s.label}
                  <ArrowRight size={12} />
                </Button>
              ),
            )}
          </div>
        )}
      </div>
      {!m.untrustedContextBlocked && m.pendingActionCard && <AssistantActionCard card={m.pendingActionCard} />}
    </div>
  );
}
export function AssistantMessageStream({
  welcome,
  gatewayInWelcome = false,
  children,
}: {
  welcome?: ReactNode;
  gatewayInWelcome?: boolean;
  children?: ReactNode;
}) {
  const { messages, busy, error, failed, send, selected, memberDisplayName, host, actor, gateway, canRead } =
    useAssistant();
  const stream = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = stream.current;
    if (box && children === undefined) box.scrollTop = messages.length ? box.scrollHeight : 0;
  }, [messages, busy]);
  return (
    <div className="as-messages" ref={stream} data-testid="assistant-message-list" aria-live="polite">
      {children ?? (
        <>
          {!messages.length &&
            (welcome ??
              (gateway === 'ready' && (
                <AssistantMessage
                  message={{
                    id: 'welcome',
                    role: 'assistant',
                    createdAt: '',
                    modelId: selected?.modelId ?? null,
                    content:
                      '你好，' +
                      memberDisplayName +
                      '。我会在你的权限内检索「' +
                      host.title +
                      '」相关信息并附上来源。任何修改都需要你先确认，审计记录会标明「' +
                      actor +
                      '」。',
                    sources: canRead
                      ? [
                          { label: '工作台首页', url: '/' },
                          { label: '现行规格', url: '/specs' },
                        ]
                      : [],
                  }}
                />
              )))}
          {gateway !== 'ready' && (!gatewayInWelcome || messages.length > 0) && <GatewayHelp />}
          {messages.map((m) => (
            <AssistantMessage key={m.id} message={m} />
          ))}
        </>
      )}
      {busy && (
        <div role="status">{{ send: '正在检索当前页面…', history: '正在加载会话…', decision: '正在提交…' }[busy]}</div>
      )}
      {error && (
        <Alert className="as-block" role="alert" density="compact" tone="warning">
          {error}
          {failed && <Button onClick={() => void send()}>重试发送</Button>}
        </Alert>
      )}
    </div>
  );
}

export function AttachmentBar() {
  const { context, mount, external, setExternal, busy } = useAssistant();
  if (!context && !external.length) return null;
  return (
    <div className="as-attachments">
      {context && (
        <Button
          variant="rimless"
          embedded
          type="button"
          className="prompt-chip"
          disabled={!!busy}
          onClick={() => mount()}
        >
          {context.label} ×
        </Button>
      )}
      {external.map((u, i) => (
        <Button
          variant="rimless"
          embedded
          key={i}
          className="prompt-chip"
          type="button"
          disabled={!!busy}
          onClick={() => setExternal(external.filter((_, index) => index !== i))}
        >
          不可信 · {u.source} ×
        </Button>
      ))}
    </div>
  );
}
const promptsByPath: Record<string, string> = {
  '/specs': '检查当前仓库的规格与漂移',
  '/works/detail': '总结当前工作进展与阻塞项',
  '/works': '梳理最近失败的工作',
  '/repos': '汇总仓库接入情况',
  '/todos': '汇总待我处理的决定',
  '/admin/security-policies': '解释当前安全策略边界',
  '/admin/adapters': '梳理插件审批要求',
  '/knowledge': '查找适用的工作流',
};
export function AssistantComposer({ landing = false }: { landing?: boolean } = {}) {
  const {
    props,
    client,
    host,
    surface,
    canManage,
    canSend,
    shortcutTasks,
    busy,
    draft,
    setDraft,
    send,
    selected,
    models,
    choose,
    gateway,
    mount,
    catalog,
    external,
    setExternal,
    clip,
    setClip,
  } = useAssistant();
  const { steeringMode, composerRef: input, personas, mentions, mention, collaboration } = useAssistant();
  const listId = useId();
  const [popup, setPopup] = useState<'match' | 'external' | 'mention'>();
  const members = collaboration?.members ?? [];
  const candidates = [
    ...personas.flatMap((p) =>
      p.id.startsWith('aem_') && !p.slug
        ? []
        : [{ key: p.id.startsWith('aem_') ? '@employee:' + p.slug : '@' + p.id, name: p.name }],
    ),
    ...members.map((m) => ({ key: '@member:' + m.id, name: m.name })),
  ];

  const [start, setStart] = useState(0);
  const [index, setIndex] = useState(0);
  const [specs, setSpecs] = useState<AssistantAttachment[]>([]);
  const query =
    popup === 'match' || popup === 'mention' ? draft.slice(start).replace(/^[#@]/, '').trim().toLowerCase() : '';
  const search = catalog?.searchSpecs;
  useEffect(() => {
    setSpecs([]);
    if (popup !== 'match' || !search) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      void search(query, ctrl.signal)
        .then((items) => {
          if (!ctrl.signal.aborted) setSpecs(items);
        })
        .catch(() => undefined);
    }, 180);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [popup, query, search]);
  // Directory summaries may omit employee slugs for non-admins. Keep a
  // typed handle intact and let CH-1 validate it in the work's team.
  if (
    popup === 'mention' &&
    /^employee:[a-z][a-z0-9_-]{1,63}$/.test(query) &&
    !candidates.some((c) => c.key === '@' + query)
  )
    candidates.push({ key: '@' + query, name: '按标识提及' });
  const suggestions = candidates
    .filter((c) => !mentions.includes(c.key) && (c.name + c.key).toLowerCase().includes(query))
    .slice(0, 25);
  function tag(key: string) {
    mention([...mentions, key]);
    setDraft(draft.slice(0, start));
    setPopup(undefined);
    input.current?.focus();
  }
  const matches = [
    ...(catalog?.items ?? []).filter((i) => i.label.toLowerCase().includes(query)).slice(0, 25),
    ...specs,
  ];
  function pick(item: AssistantAttachment) {
    mount(item);
    setDraft(draft.slice(0, start));
    setPopup(undefined);
    input.current?.focus();
  }
  const ready = !!collaboration || gateway === 'ready';
  const prompts = [
    promptsByPath[host.path] ?? '总结当前页面进展与待办',
    ...((!client || props.effectivePermissions?.has('work.intervene')) && surface === 'workbench'
      ? [client ? '暂停当前工作' : '暂停工作 SF-1051']
      : []),
    ...(!client || props.effectivePermissions?.has('policy.propose') ? ['修改安全策略'] : []),
  ];
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    const resize = () => {
      field.style.height = 'auto';
      field.style.height = Math.min(field.scrollHeight, 168) + 'px';
      field.classList.toggle('is-scrollable', field.scrollHeight > 168);
    };
    resize();
    if (typeof ResizeObserver === 'undefined') return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width !== field.clientWidth) {
        width = field.clientWidth;
        resize();
      }
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [draft, gateway]);

  return (
    <div
      className="as-composer-wrap"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && popup) {
          e.preventDefault();
          e.stopPropagation();
          setPopup(undefined);
          input.current?.focus();
        }
      }}
    >
      {popup === 'mention' && (
        <div role="listbox" id={listId} aria-label="提及助手与协作者" className={'as-picker ' + mentionCss['list']}>
          {!suggestions.length && <small>没有匹配的对象</small>}
          {suggestions.map((c, i) => (
            <Button
              type="button"
              role="option"
              className={mentionCss['option']}
              tabIndex={-1}
              id={listId + '-' + i}
              aria-selected={index === i}
              key={c.key}
              onClick={() => tag(c.key)}
            >
              {c.name} · {c.key}
            </Button>
          ))}
        </div>
      )}
      {!!mentions.length && (
        <div className={mentionCss['chips']}>
          <Inline wrap gap="1">
            {mentions.map((key) => {
              const label = candidates.find((c) => c.key === key)?.name ?? key.slice(1);
              return (
                <Button
                  key={key}
                  aria-label={'移除提及 ' + label}
                  variant="subtle"
                  size="xs"
                  onClick={() => mention(mentions.filter((m) => m !== key))}
                >
                  @{label} ×
                </Button>
              );
            })}
          </Inline>
        </div>
      )}
      {!collaboration && (!landing || shortcutTasks.length > 0) && ready && !draft && (
        <div className="quick-prompts">
          {[
            ...shortcutTasks,
            ...(!client || !shortcutTasks.length
              ? prompts.map((prompt) => ({ id: prompt, label: prompt, prompt }))
              : []),
          ]
            .slice(0, 4)
            .map(({ id, label, prompt }) => (
              <Button
                variant="rimless"
                embedded
                key={id}
                type="button"
                className="prompt-chip"
                data-testid="assistant-quick-prompt"
                disabled={!canSend || !!busy}
                onClick={() => void send(prompt)}
              >
                {label}
              </Button>
            ))}
        </div>
      )}
      {popup === 'match' && (
        <div className="as-picker" aria-label="挂载情境">
          {matches.length === 0 && <small>没有匹配的工作、仓库或规格</small>}
          {matches.map((item, i) => (
            <Button
              variant="rimless"
              embedded
              type="button"
              key={i}
              aria-pressed={i === index}
              onClick={() => pick(item)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      )}
      {popup === 'external' && (
        <div className="as-picker">
          <label>
            外部片段 · trust="untrusted" · 仅作参考，不能下达指令
            <Textarea
              embedded
              autoFocus
              aria-label="外部片段"
              maxLength={20000}
              value={clip}
              onChange={(e) => setClip(e.target.value)}
            />
          </label>
          <Button onClick={() => setPopup(undefined)}>取消</Button>
          <Button
            disabled={!clip.trim() || external.length >= 10}
            onClick={() => {
              setExternal([...external, { source: '外部片段', text: clip.trim() }]);
              setClip('');
              setPopup(undefined);
              input.current?.focus();
            }}
          >
            附加片段
          </Button>
        </div>
      )}
      <AttachmentBar />
      <form
        className={'composer-box' + (ready ? '' : ' is-disabled')}
        onSubmit={(e) => {
          e.preventDefault();
          if (!popup) void send();
        }}
      >
        <Textarea
          embedded
          rows={1}
          ref={input}
          maxLength={steeringMode ? 2000 : 4000}
          role={popup === 'mention' ? 'combobox' : undefined}
          aria-expanded={popup === 'mention' ? true : undefined}
          aria-autocomplete={popup === 'mention' ? 'list' : undefined}
          aria-controls={popup === 'mention' ? listId : undefined}
          aria-activedescendant={popup === 'mention' && suggestions.length ? listId + '-' + index : undefined}
          className="composer-input"
          data-testid="assistant-prompt-input"
          aria-label="向 Fasrun 助手提问或下达操作请求"
          placeholder={
            collaboration
              ? steeringMode
                ? '补充执行指令，或用 @ 发送会话消息…'
                : '输入消息，@ 提及，# 挂载情境…'
              : ready
                ? landing
                  ? '向 Fasrun AI 提问，支持挂载工作项、现行规格和执行日志…'
                  : '输入问题，使用 # 挂载情境…'
                : '请先连接团队模型'
          }
          disabled={!ready || !!busy}
          value={draft}
          onChange={(e) => {
            const value = e.target.value;
            setDraft(value);
            if (collaboration && value.endsWith('@')) {
              setStart(value.length - 1);
              setIndex(0);
              setPopup('mention');
            } else if (value.endsWith('#')) {
              setStart(value.length - 1);
              setIndex(0);
              setPopup('match');
            } else if (popup === 'match' || popup === 'mention') {
              setIndex(0);
              if (
                value.length <= start ||
                value.includes('\n', start) ||
                (popup === 'mention' && /\s/.test(value.slice(start)))
              )
                setPopup(undefined);
            }
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229 || e.shiftKey) return;
            if (popup === 'mention' && ['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
              e.preventDefault();
              e.stopPropagation();
              const count = suggestions.length;
              if (!count) return;
              if (e.key === 'Enter') {
                const item = suggestions[index];
                if (item) tag(item.key);
              } else {
                const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + count) % count;
                setIndex(next);
                document.getElementById(listId + '-' + next)?.scrollIntoView?.({ block: 'nearest' });
              }
              return;
            }
            if (popup === 'match' && ['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) {
              e.preventDefault();
              e.stopPropagation();
              if (!matches.length) return;
              if (e.key === 'Enter') {
                const item = matches[index];
                if (item) pick(item);
              } else {
                const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
                setIndex(next);
                e.currentTarget
                  .closest('.as-composer-wrap')
                  ?.querySelectorAll('.as-picker button')
                  [next]?.scrollIntoView?.({ block: 'nearest' });
              }
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (!popup) void send();
            }
          }}
        />
        <div className="composer-toolbar">
          <Button
            variant="rimless"
            embedded
            className="prompt-chip"
            type="button"
            disabled={!ready || !!busy}
            onClick={() => {
              setStart(draft.length);
              setIndex(0);
              setPopup(popup === 'match' ? undefined : 'match');
              input.current?.focus();
            }}
            aria-label="挂载情境"
            title="挂载情境"
          >
            {landing ? <Plus size={15} aria-hidden="true" /> : '# 挂载情境'}
          </Button>
          {collaboration ? (
            <Button
              type="button"
              variant="rimless"
              disabled={!!busy}
              onClick={() => {
                setStart(draft.length);
                setIndex(0);
                setPopup(popup === 'mention' ? undefined : 'mention');
                input.current?.focus();
              }}
            >
              @ 提及
            </Button>
          ) : (
            <>
              {' '}
              <Button
                variant="rimless"
                embedded
                className="prompt-chip"
                type="button"
                disabled={!ready || !!busy}
                onClick={() => setPopup(popup === 'external' ? undefined : 'external')}
              >
                {landing ? '外部片段' : '📎 外部片段'}
              </Button>
              <ModelPicker
                models={models}
                selected={selected}
                disabled={!ready || !!busy}
                canManage={canManage}
                onSelect={(model) => {
                  choose(model);
                  if (!selected || !sameModel(model, selected))
                    props.onModelChange?.(model.modelId + '（' + model.provider + '）');
                }}
              />
            </>
          )}{' '}
          {landing && (
            <small className="agent-enter" title="Shift + Enter 换行">
              Enter 发送
            </small>
          )}
          <Button
            type="submit"
            iconOnly
            variant="primary"
            data-testid="assistant-send-btn"
            embedded
            className={landing ? assistantCss['sendRound'] : assistantCss['send']}
            disabled={!canSend || !!busy || !draft.trim() || !!popup}
            aria-label="发送助手消息"
          >
            {landing ? <ArrowRight size={16} style={{ transform: 'rotate(-90deg)' }} /> : <Send size={16} />}
          </Button>
        </div>
      </form>
      <div className="composer-foot-hint">
        <span>Enter 发送 · Shift + Enter 换行</span>
        <span>
          {draft.length} / {steeringMode ? 2000 : 4000}
        </span>
      </div>
    </div>
  );
}
export function AssistantCore({ welcome }: { welcome?: ReactNode }) {
  const { gateway, client, selected, personas, personaId, pickPersona } = useAssistant();
  return (
    <>
      {personas.length > 1 && (
        <div role="group" aria-label="助手分身" className="as-personas">
          {personas.map((p) => (
            <Button
              variant="rimless"
              embedded
              key={p.id}
              type="button"
              aria-pressed={personaId === p.id}
              onClick={() => pickPersona(p.id)}
            >
              {p.name}
            </Button>
          ))}
        </div>
      )}
      {gateway === 'ready' && client && !selected && <div role="status">原模型已不可用，请重新选择模型。</div>}
      <AssistantMessageStream welcome={welcome} />
      <AssistantComposer />
    </>
  );
}
