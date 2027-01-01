import { safeText } from './proactive-trace.js';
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
  if (c.operator === 'exists') {
    const present = Array.isArray(value) ? value.length > 0 : Boolean(value?.trim());
    return c.value === false ? !present : present;
  }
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
export function explainProactiveRuleMatch(rule: Predicate, event: Event) {
  const failedClauses: string[] = [];
  if (!rule.enabled) failedClauses.push('规则已停用');
  if (rule.sourceSystem.toLowerCase() !== event.sourceSystem.toLowerCase()) failedClauses.push('来源系统不匹配');
  if (!matchesRepoPattern(rule.repoPattern, event.repo))
    failedClauses.push('仓库模式不匹配（' + safeText(rule.repoPattern) + '）');
  const group = rule.conditionGroup;
  if (group) {
    const identify = (c: ConditionClause, i: number) => '第 ' + (i + 1) + ' 条（' + safeText(c.field) + '）';
    group.must.forEach((c, i) => {
      if (!test(c, event)) failedClauses.push('必选条件' + identify(c, i) + '未命中');
    });
    if (group.should.length && !group.should.some((c) => test(c, event)))
      failedClauses.push('任选条件均未命中：' + group.should.map(identify).join('、'));
    group.mustNot.forEach((c, i) => {
      if (test(c, event)) failedClauses.push('命中排除条件' + identify(c, i));
    });
  } else {
    const labels = new Set(event.labels.map((x) => x.toLowerCase()));
    rule.matchLabels.forEach((x, i) => {
      if (!labels.has(x.toLowerCase())) failedClauses.push('第 ' + (i + 1) + ' 个标签未命中');
    });
    for (const [k, v] of Object.entries(rule.matchFields))
      if (!Object.hasOwn(event.fields, k) || event.fields[k] !== v)
        failedClauses.push('字段「' + safeText(k) + '」不匹配');
  }
  return {
    matched: failedClauses.length === 0,
    failedClauses,
    summary: failedClauses.join('；') || '来源、仓库与条件均匹配',
  };
}
export function matchesProactiveRule(rule: Predicate, event: Event) {
  return explainProactiveRuleMatch(rule, event).matched;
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

export function observeOnlySource(sourceSystem: string) {
  return ['feishu', 'feishu_bitable', 'feishu_group'].includes(sourceSystem.trim().toLowerCase());
}

export function guardReason(
  rule: Pick<CreateProactiveRulePayload, 'dailyLimit' | 'autoMinConfidence'>,
  event: Event,
  usage: { count: number; duplicate: boolean },
  blocked: boolean,
) {
  if (usage.duplicate) return 'cooldown_deduped';
  if (observeOnlySource(event.sourceSystem)) return 'feishu_observe_only';
  if (event.confidence === 'low' || (event.confidence === 'medium' && rule.autoMinConfidence !== 'medium'))
    return 'below_confidence_threshold';
  if (usage.count >= (rule.dailyLimit ?? 20)) return 'daily_limit_reached';
  if (blocked) return 'budget_blocked';
  return undefined;
}
