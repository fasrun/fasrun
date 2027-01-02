import { Button, Input, Select, MinusCircle, Plus } from '@fasrun/ui';
import { useId, useMemo } from 'react';
import { auditActionLabel, type AuditCondition } from '@fasrun/plugin-governance-common';
import type { GovernanceAuditEventView } from './types.js';

const fields = { actor: '操作人', action: '操作类型', team: '所属团队', requestId: '请求号' };
const operators = { contains: '包含', excludes: '不包含', equals: '等于' };
type Field = AuditCondition['field'];
export function defaultConditions(platformOnly = false): AuditCondition[] {
  return (['actor', 'action', platformOnly ? 'requestId' : 'team'] as const).map((field) => ({
    field,
    operator: 'contains',
    value: '',
  }));
}

export function auditActorLabel(e: Pick<GovernanceAuditEventView, 'actorId' | 'actorName' | 'actorDisplay'>) {
  const name = e.actorName?.trim() || e.actorDisplay?.trim();
  if (name && name !== e.actorId && !/(mem|mbr|sac)_/i.test(name)) return name;
  if (e.actorId.startsWith('nod_')) return '执行节点';
  if (e.actorId === 'pr-poller') return '合并请求同步任务';
  if (e.actorId === 'system:startup') return '系统初始化';
  if (e.actorId === 'system:heartbeat-watchdog') return '节点心跳检测';
  if (/^(sys|system|scheduler|worker)(:|$)/i.test(e.actorId)) return '系统';
  if (e.actorId.startsWith('sac_')) return '服务账号';
  return '未知操作人';
}

function values(e: GovernanceAuditEventView, field: Field) {
  switch (field) {
    case 'actor':
      return [auditActorLabel(e), e.actorDisplay || '', e.actorId];
    case 'action':
      return [auditActionLabel(e.action), e.action];
    case 'team':
      return [e.teamName, e.teamId, e.details.teamName, e.details.teamId].filter(
        (v): v is string => typeof v === 'string',
      );
    case 'requestId':
      return [e.requestId];
  }
}

export function matchesConditions(e: GovernanceAuditEventView, conditions: AuditCondition[]) {
  return conditions.every(({ field, operator, value }) => {
    const key = value.toLowerCase();
    const match = values(e, field).some((v) =>
      operator === 'equals' ? v.toLowerCase() === key : v.toLowerCase().includes(key),
    );
    return operator === 'excludes' ? !match : match;
  });
}

export function AuditConditions({
  platformOnly = false,
  rows,
  conditions,
  change,
}: {
  platformOnly?: boolean;
  rows: readonly GovernanceAuditEventView[];
  conditions: AuditCondition[];
  change: (next: AuditCondition[]) => void;
}) {
  const id = useId();
  const options = useMemo(() => {
    const choices: Record<Field, Set<string>> = {
      actor: new Set(),
      action: new Set(),
      team: new Set(),
      requestId: new Set(),
    };
    for (const row of rows) {
      for (const field of Object.keys(fields) as Field[]) {
        const value = values(row, field).find(Boolean);
        if (value && choices[field].size < 200) choices[field].add(value);
      }
    }
    return choices;
  }, [rows]);
  const patch = (index: number, partial: Partial<AuditCondition>) =>
    change(conditions.map((c, i) => (i === index ? { ...c, ...partial } : c)));
  const missing = defaultConditions(platformOnly).find((c) => !conditions.some((v) => v.field === c.field));
  return (
    <section className="audit-conditions" aria-label="筛选条件">
      <strong>筛选条件</strong>
      {conditions.map(({ field, operator, value }, index) => (
        <div className="audit-condition" key={index}>
          <Button
            variant="rimless"
            embedded
            type="button"
            aria-label={'移除' + fields[field] + '条件'}
            onClick={() => change(conditions.filter((_, i) => i !== index))}
          >
            <MinusCircle size={23} strokeWidth={1.3} />
          </Button>
          <span>{index > 0 ? '且' : ''}</span>
          <Select
            aria-label={'筛选字段 ' + (index + 1)}
            value={field}
            onValueChange={(next) => patch(index, { field: next as Field, value: '' })}
          >
            {Object.entries(fields)
              .filter(([key]) => !platformOnly || key !== 'team')
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
          </Select>
          <Select
            aria-label={fields[field] + '匹配方式'}
            value={operator}
            onValueChange={(next) => patch(index, { operator: next as AuditCondition['operator'] })}
          >
            {Object.entries(operators).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
          <Input
            aria-label={fields[field]}
            autoComplete="off"
            list={id + index}
            placeholder="请选择..."
            showCount={false}
            maxLength={200}
            value={value}
            onChange={(e) => patch(index, { value: e.target.value })}
          />
          <datalist id={id + index}>
            {Array.from(options[field], (v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </div>
      ))}
      <div className="audit-condition-actions">
        {conditions.length < 3 && missing && (
          <Button variant="rimless" embedded type="button" onClick={() => change([...conditions, missing])}>
            <Plus size={14} />
            添加条件
          </Button>
        )}
        {conditions.some((c) => c.value) && (
          <Button variant="rimless" embedded type="button" onClick={() => change(defaultConditions(platformOnly))}>
            重置
          </Button>
        )}
      </div>
    </section>
  );
}
