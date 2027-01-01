import { redactSecretString } from '@fasrun/contracts-core';
import {
  inboundTicketMapping,
  defaultMappings,
  type IntegrationProvider,
  type MappingPreviewInput,
  type MappingPreviewResult,
} from '@fasrun/plugin-connect-common';

function clean(v: unknown) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  const text = String(v).trim();
  if (
    /token|passwd|password|secret|authorization|cookie|credential|(?:api|access)[_ -]?key|private[_ -]?key|bearer|gh[pousr]_|github_pat_|sk-[a-z0-9]{10}|eyJ[\w-]{8,}\.|https?:\/\/|密钥|凭据|密码|口令/i.test(
      text,
    )
  )
    return '[REDACTED]';
  return redactSecretString(text).slice(0, 500);
}
export function previewMapping(
  provider: IntegrationProvider,
  input: MappingPreviewInput,
  recent?: Record<string, unknown>,
  teamId?: string,
): MappingPreviewResult {
  const jira = provider === 'jira';
  const raw: Record<string, unknown> = input.sample ??
    recent ?? {
      title: jira ? '示例缺陷' : 'Example issue',
      externalKey: jira ? 'DEMO-42' : '#42',
      status: jira ? 'To Do' : 'open',
      priority: 'High',
      issueType: 'Bug',
      labels: ['bug', 'P1'],
    };
  const sourceKind = input.sample ? 'custom_sample' : recent ? 'recent_inbox_event' : 'builtin_sample';
  const signal = raw.proactive && typeof raw.proactive === 'object' ? (raw.proactive as Record<string, unknown>) : {};
  const ticket = signal.fields && typeof signal.fields === 'object' ? (signal.fields as Record<string, unknown>) : {};
  const rawLabels = raw.labels ?? signal.labels;
  const labels = Array.isArray(rawLabels) ? rawLabels.slice(0, 100).map(clean).filter(Boolean) : [];
  const sourceSample = {
    title: clean(raw.title ?? raw.summary ?? signal.title),
    externalKey: clean(raw.externalKey ?? raw.issueKey ?? raw.number ?? signal.externalEventId),
    status: clean(raw.jiraStatus ?? raw.status ?? raw.state ?? ticket.status ?? ticket.state),
    priority: clean(raw.priority ?? ticket.priority),
    issueType: clean(raw.issueType ?? raw.issuetype ?? raw.type ?? ticket.issueType ?? ticket.type),
    labels,
    ...(teamId ? { teamId } : {}),
  };
  // Only normalized public ticket fields are addressable. Never read arbitrary payload keys from the draft.
  const mapping = inboundTicketMapping({ ...input.mappings, teamId });
  const defaults = defaultMappings(provider).fieldMapping;
  const fields = new Map([
    ['title', sourceSample.title],
    ['summary', sourceSample.title],
    ['number', sourceSample.externalKey],
    ['key', sourceSample.externalKey],
    ['state', sourceSample.status],
    ['status', sourceSample.status],
    ['priority', sourceSample.priority],
    ['type', sourceSample.issueType],
    ['issuetype', sourceSample.issueType],
    ['labels', labels.find((l) => /^p[0-3]$/i.test(l)) ?? sourceSample.priority],
  ]);
  const read = (key: 'title' | 'priority' | 'type' | 'status') =>
    fields.get(mapping.field(key, defaults[key].field)) ?? '';
  const status = read('status'),
    matched = status ? mapping.status(status) : undefined;
  const warnings: string[] = [];
  if (!matched)
    warnings.push(status ? '外部状态「' + status + '」未配置映射，将回退默认状态' : '缺少可读取的状态，将回退默认状态');
  const matches = input.mappings.teamStatusMapping.filter((r) => r.ticketStatus.toLowerCase() === status.toLowerCase());
  const scope = matches.some((r) => r.teamId === teamId) ? teamId : 'default';
  if (matches.filter((r) => r.teamId === scope).length > 1) warnings.push('状态映射冲突，将采用首条匹配规则');
  const title = read('title');
  if (!title) warnings.push('缺少可读取的标题，将使用默认标题');
  const types = [...labels, read('type')].map((t) => t.toLowerCase());
  const has = (...keys: string[]) => types.some((t) => keys.includes(t));
  const workType = has('bug', 'defect', 'type:bug', 'jira:type:bug', '缺陷', '故障')
    ? 'bug'
    : has('maintenance', '维护', 'dependencies')
      ? 'maintenance'
      : has('exploration', '探索')
        ? 'exploration'
        : 'feature';
  const priority = read('priority').toLowerCase();
  const level = /^p[0-3]$/.test(priority)
    ? priority.toUpperCase()
    : ['highest', 'critical', 'blocker'].includes(priority)
      ? 'P0'
      : priority === 'high'
        ? 'P1'
        : ['low', 'lowest'].includes(priority)
          ? 'P3'
          : 'P2';
  return {
    sourceKind,
    sourceSample,
    mappedWork: {
      title: title || sourceSample.externalKey || '外部工单',
      workType,
      priority: level,
      labels,
      fasrunStatus: matched ?? 'todo',
      mappedTeamId: teamId ?? null,
    },
    warnings,
  };
}
