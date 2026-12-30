import type {
  ConditionClause,
  CreateProactiveRulePayload,
  EvaluateProactiveEventPayload as Event,
  ProactiveRuleRecord,
} from '@fasrun/plugin-orchestration-common';

type Predicate = Pick<
  ProactiveRuleRecord,
  'sourceSystem' | 'enabled' | 'repoPattern' | 'matchLabels' | 'matchFields' | 'conditionGroup'
>;

// Bounded wildcard matching without user-supplied regular expressions.
export function matchesRepoPattern(pattern: string, repo: string) {
  const parts = pattern.toLowerCase().split('*'),
    name = repo.toLowerCase();
  if (parts.length === 1) return parts[0] === name;
  const start = parts.shift()!,
    end = parts.pop()!;
  if (!name.startsWith(start) || !name.endsWith(end)) return false;
  let offset = start.length;
  for (const part of parts) {
    const i = name.indexOf(part, offset);
    if (i < 0) return false;
    offset = i + part.length;
  }
  return offset <= name.length - end.length;
}

function test(c: ConditionClause, e: Event) {
  const key = c.field;
  const value =
    key === 'fingerprint'
      ? (e.fingerprint ?? e.externalEventId)
      : key === 'labels'
        ? e.labels
        : key === 'repo' ||
            key === 'title' ||
            key === 'sourceSystem' ||
            key === 'confidence' ||
            key === 'externalEventId'
          ? e[key]
          : Object.hasOwn(e.fields, key)
            ? e.fields[key]
            : undefined;
  if (c.operator === 'exists') return value !== undefined && value !== '';
  if (value === undefined) return false;
  const normalize = (x: string) => (key === 'labels' ? x.toLowerCase() : x);
  const values = (Array.isArray(value) ? value : [value]).map(normalize);
  const target = normalize(String(c.value));
  switch (c.operator) {
    case 'eq':
      return values.includes(target);
    case 'neq':
      return !values.includes(target);
    case 'in':
    case 'not_in': {
      const choices = Array.isArray(c.value) ? c.value.map(String) : target.split(',').map((s) => s.trim());
      const match = choices.some((x) => values.includes(normalize(x)));
      return c.operator === 'in' ? match : !match;
    }
    case 'contains':
    case 'not_contains': {
      const match = Array.isArray(value) ? values.includes(target) : value.includes(target);
      return c.operator === 'contains' ? match : !match;
    }
    case 'gte':
    case 'lte': {
      const a = Number(value),
        b = Number(target);
      return (
        typeof value === 'string' &&
        !!value.trim() &&
        !!target.trim() &&
        Number.isFinite(a) &&
        Number.isFinite(b) &&
        (c.operator === 'gte' ? a >= b : a <= b)
      );
    }
  }
}
export function matchesProactiveRule(rule: Predicate, event: Event) {
  if (
    !rule.enabled ||
    rule.sourceSystem.toLowerCase() !== event.sourceSystem.toLowerCase() ||
    !matchesRepoPattern(rule.repoPattern, event.repo)
  )
    return false;
  const group = rule.conditionGroup;
  if (group)
    return (
      group.must.every((c) => test(c, event)) &&
      (!group.should.length || group.should.some((c) => test(c, event))) &&
      !group.mustNot.some((c) => test(c, event))
    );
  const labels = new Set(event.labels.map((x) => x.toLowerCase()));
  return (
    rule.matchLabels.every((x) => labels.has(x.toLowerCase())) &&
    Object.entries(rule.matchFields).every(([k, v]) => Object.hasOwn(event.fields, k) && event.fields[k] === v)
  );
}

export function proactiveContext(event: Event) {
  const { eventType, issueType, severity, priority } = event.fields;
  const labels = event.labels.map((l) => l.toLowerCase());
  const scan =
    ['dependabot_alert', 'code_scanning_alert'].includes(eventType ?? '') ||
    labels.some((l) => ['security_scan', 'code_scan', 'security'].includes(l));
  const maintenance =
    eventType === 'dependabot_alert' || labels.some((l) => ['dependencies', 'maintenance', '维护'].includes(l));
  const bug =
    scan ||
    event.sourceSystem === 'alert' ||
    ['workflow_run', 'check_run'].includes(eventType ?? '') ||
    [...labels, issueType?.toLowerCase()].some(
      (l) => l && ['bug', 'defect', '缺陷', 'type:bug', 'jira:type:bug', '故障'].includes(l),
    );
  const workType = maintenance ? 'maintenance' : bug ? 'bug' : 'feature';
  const high = [severity, priority, ...labels].some(
    (l) => l && ['critical', 'high', 'fatal', 'highest', 'p0', 'p1'].includes(l.toLowerCase()),
  );
  return {
    workType,
    source: scan ? 'scan' : 'webhook',
    specLevel: bug || scan ? 'standard' : '',
    severity: high ? 'high' : (severity ?? ''),
  } as const;
}

export const reasons = {
  feishu_observe_only: '飞书群事件仅限观察，需人工转为工作',
  below_confidence_threshold: '事件置信度低于自动放行门槛',
  cooldown_deduped: '相同事件指纹仍在冷却期',
  daily_limit_reached: '规则近 24 小时自动建单已达上限',
  budget_blocked: '团队 API 预算已达硬上限',
  pending_limit_reached: '团队待决定数量已达上限',
  pre_auth_invalid: '预授权已失效，请重新检查规则授权',
  repository_mismatch: '仓库与团队或项目不匹配',
};
export function guardReason(
  rule: Pick<CreateProactiveRulePayload, 'dailyLimit' | 'autoMinConfidence'>,
  event: Event,
  usage: { count: number; duplicate: boolean },
  blocked: boolean,
) {
  if (['feishu', 'feishu_group'].includes(event.sourceSystem.toLowerCase())) return 'feishu_observe_only';
  if (event.confidence === 'low' || (event.confidence === 'medium' && rule.autoMinConfidence !== 'medium'))
    return 'below_confidence_threshold';
  if (usage.duplicate) return 'cooldown_deduped';
  if (usage.count >= (rule.dailyLimit ?? 20)) return 'daily_limit_reached';
  if (blocked) return 'budget_blocked';
  return undefined;
}
