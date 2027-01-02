import { useRef, useState } from 'react';
import { Alert, Button, ConfirmDialog, Inline, Input, Select, Stack, Textarea } from '@fasrun/ui';
import type { TodoItem } from '@fasrun/plugin-entry-common';
import type { WorkbenchActions } from './types.js';
export type DecisionInput = Parameters<WorkbenchActions['resolveTodo']>[0];
export function sessionUrl(todo: TodoItem) {
  return '/agent?' + new URLSearchParams({ work: todo.workId, todo: todo.id }).toString();
}
export function canHandle(todo: TodoItem, member?: string) {
  return (
    todo.status === 'pending' &&
    !!member &&
    (todo.assigneeMemberIds.includes(member) || !!todo.escalatedToMemberIds?.includes(member))
  );
}
export function batchOption(todo: TodoItem, member?: string) {
  const option = recommended(todo);
  if (
    !canHandle(todo, member) ||
    !option ||
    option.danger ||
    option.requireNote ||
    !['approve', 'retry', 'continue', 'yes', 'accept', 'adopt_recommendation'].includes(option.value) ||
    todo.escalationLevel > 0 ||
    todo.gateId?.startsWith('experiment-review:') ||
    !['spec_review', 'code_review', 'acceptance', 'waiting_input', 'needs_human'].includes(todo.kind) ||
    todo.decisionCard.approvalFormSchema?.some((f) => f.required) ||
    /reject|cancel|delete|force|merge|拒绝|取消|删除|清空|销毁|强制|永久|撤销授权|高风险|合并/i.test(
      [option.id, option.value, option.label, option.description, todo.title, todo.decisionCard.blockingReason].join(
        ' ',
      ),
    )
  )
    return;
  return option;
}
export function Rework({
  todo,
  busy,
  submit,
}: {
  todo: TodoItem;
  busy: boolean;
  submit: (input: DecisionInput) => void;
}) {
  const [mode, set] = useState<'add_context_rerun' | 'route_back'>();
  const [note, edit] = useState('');
  const targets = todo.decisionCard.reworkTargets ?? [];
  const [selection, choose] = useState('');
  const target = targets.some((t) => t.id === selection) ? selection : (targets[0]?.id ?? '');
  const back = mode === 'route_back';
  if (!targets.length && !todo.decisionCard.supportsContextRerun) return null;
  const label = back ? '返工原因' : '补充上下文';
  return (
    <Stack gap="2">
      <Inline gap="2" wrap>
        {todo.decisionCard.supportsContextRerun && (
          <Button
            disabled={busy}
            variant="secondary"
            aria-expanded={mode === 'add_context_rerun'}
            onClick={() => set(mode === 'add_context_rerun' ? undefined : 'add_context_rerun')}
          >
            补充上下文并重跑
          </Button>
        )}
        {!!targets.length && (
          <Button
            disabled={busy}
            variant="danger-outline"
            aria-expanded={back}
            onClick={() => set(back ? undefined : 'route_back')}
          >
            退回返工
          </Button>
        )}
      </Inline>
      {mode && (
        <>
          {back && (
            <Select aria-label="返工阶段" value={target} onValueChange={choose}>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          )}
          <Textarea
            aria-label={label}
            placeholder={label + '（必填）'}
            required
            maxLength={2000}
            value={note}
            onChange={(e) => edit(e.target.value)}
          />
          <Button
            disabled={busy || !note.trim() || (back && !targets.some((t) => t.id === target))}
            onClick={() =>
              submit({
                todoId: todo.id,
                adoptedRecommendation: false,
                decision: mode,
                additionalContext: note.trim(),
                ...(back ? { targetNodeId: target } : {}),
              })
            }
          >
            {back ? '确认退回' : '确认重跑'}
          </Button>
        </>
      )}
    </Stack>
  );
}
export function SessionGate({
  todo,
  resolve,
  disabled,
  selfMerge = false,
}: {
  selfMerge?: boolean;
  todo: TodoItem;
  resolve: (input: DecisionInput) => Promise<void>;
  disabled: boolean;
}) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [note, edit] = useState('');
  const [busy, lock] = useState(false);
  const [error, fail] = useState(false);
  const [risk, confirm] = useState<DecisionInput>();
  const [done, finish] = useState(false);
  const data = approvalData(todo, fields);
  const card = todo.decisionCard;
  const submitting = useRef(false);
  async function submit(input: DecisionInput) {
    if (submitting.current || busy || disabled || done || selfMerge) return;
    submitting.current = true;
    lock(true);
    fail(false);
    confirm(undefined);
    try {
      await resolve(input);
      finish(true);
    } catch {
      fail(true);
    } finally {
      submitting.current = false;
      lock(false);
    }
  }
  if (done) return <Alert tone="success">已提交决议</Alert>;
  if (selfMerge) return <small>发起人不可审批自己的合并。</small>;
  if (disabled) return <small>仅可查看，需由指定处理人决策。</small>;
  return (
    <Stack gap="2">
      <ApprovalFields todo={todo} fields={fields} busy={busy} onChange={setFields} />
      {(card.allowFreeTextAnswer || card.options.some((o) => o.requireNote)) && (
        <Textarea aria-label="决策说明" value={note} onChange={(e) => edit(e.target.value)} maxLength={2000} />
      )}
      <Inline gap="2" wrap>
        {card.options.map((o) => {
          const danger = o.danger || o.value === 'reject' || /删除|取消|强制|销毁|清空|永久|撤销授权/.test(o.label);
          return (
            <Button
              key={o.id}
              variant={danger ? 'danger-outline' : o.value === 'approve' ? 'primary' : 'default'}
              disabled={busy || !data || (o.requireNote && !note.trim())}
              onClick={() => {
                const input = {
                  todoId: todo.id,
                  selectedOptionId: o.id,
                  adoptedRecommendation: o.id === recommended(todo)?.id,
                  ...(data && card.approvalFormSchema ? { formData: data } : {}),
                  ...(note.trim() && (o.requireNote || card.allowFreeTextAnswer)
                    ? { freeTextAnswer: note.trim() }
                    : {}),
                };
                if (danger) confirm({ ...input, confirmedRisk: true });
                else void submit(input);
              }}
            >
              {o.value === 'approve' ? '批准并继续' : o.label}
            </Button>
          );
        })}
        {card.allowFreeTextAnswer && (
          <Button
            disabled={!note.trim() || busy || !data}
            onClick={() =>
              void submit({
                todoId: todo.id,
                adoptedRecommendation: false,
                freeTextAnswer: note.trim(),
                ...(data && card.approvalFormSchema ? { formData: data } : {}),
              })
            }
          >
            提交回答并继续
          </Button>
        )}
      </Inline>
      <Rework key={todo.id} todo={todo} busy={busy} submit={(input) => void submit(input)} />
      {risk && (
        <ConfirmDialog title="确认提交决定？" onClose={() => confirm(undefined)} onConfirm={() => void submit(risk)}>
          {card.options.find((o) => o.id === risk.selectedOptionId)?.label} · 此操作可能终止工作，请确认风险。
        </ConfirmDialog>
      )}
      {error && <Alert tone="danger">提交未成功，请核对权限及最新待办状态。</Alert>}
    </Stack>
  );
}
export function approvalData(item: TodoItem, fields: Record<string, string> = {}) {
  const values: Record<string, string | number | boolean> = {};
  for (const field of item.decisionCard.approvalFormSchema ?? []) {
    const raw = fields[field.key];
    if (!raw?.trim()) {
      if (field.required) return null;
      continue;
    }
    if (field.type === 'number' && !Number.isFinite(Number(raw))) return null;
    values[field.key] = field.type === 'number' ? Number(raw) : field.type === 'boolean' ? raw === 'true' : raw;
  }
  return values;
}
export function recommended(todo: TodoItem) {
  const { options, recommendedOptionId } = todo.decisionCard;
  return options.find((o) => o.id === recommendedOptionId) ?? options.find((o) => o.recommended);
}

export function ApprovalFields({
  todo,
  fields,
  busy,
  onChange,
}: {
  todo: TodoItem;
  fields: Record<string, string> | undefined;
  busy: boolean;
  onChange: (fields: Record<string, string>) => void;
}) {
  return (
    <>
      {todo.decisionCard.approvalFormSchema?.map((field) => {
        const value = fields?.[field.key] ?? '';
        const set = (text: string) => onChange({ ...fields, [field.key]: text });
        return (
          <Inline gap="2" key={field.key}>
            <span>
              {field.label}
              {field.required ? '（必填）' : ''}
            </span>
            {field.type === 'select' || field.type === 'boolean' ? (
              <Select aria-label={field.label} value={value} onValueChange={set} disabled={busy}>
                <option value="">请选择</option>
                {(field.type === 'boolean' ? ['true', 'false'] : field.options)?.map((v) => (
                  <option key={v} value={v}>
                    {field.type === 'boolean' ? (v === 'true' ? '是' : '否') : v}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                type={field.type === 'number' ? 'number' : 'text'}
                aria-label={field.label}
                value={value}
                maxLength={4000}
                onChange={(ev) => set(ev.target.value)}
                disabled={busy}
              />
            )}
          </Inline>
        );
      })}
    </>
  );
}
