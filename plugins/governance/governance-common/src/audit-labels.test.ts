import { expect, it } from 'vitest';
import { auditActionLabel, classifyAuditEvent, formatAuditHeadline, AUDIT_ACTION_LABELS } from './audit-labels.js';
import { AuditQueryFilterSchema, sanitizeAuditExportDetails } from './audit.js';
it.each([
  ['platform.organization_provisioned', 'config_plugin', 'organization'],
  ['identity.platform_member_invited', 'identity_permission', 'member'],
  ['platform.organization_admin_invite_resent', 'config_plugin', 'organization'],
  ['platform.release_created', 'config_plugin', 'platform'],
  ['governance.platform.trusted_publisher_registered', 'config_plugin', 'plugin'],
  ['identity.platform_role_assigned', 'identity_permission', 'member'],
  ['orchestration.execution.dispatched', 'execution', 'execution'],
  ['orchestration.pr.merged', 'review_sync', 'review'],
  ['orchestration.work_cancelled', 'user_action', 'work'],
  ['environment.node.registered', 'config_plugin', 'machine'],
  ['governance.budget.upserted', 'config_plugin', 'budget'],
  ['governance.security_policy.confirmed', 'config_plugin', 'policy'],
])('classifies and translates %s', (action, category, resource) => {
  expect(classifyAuditEvent(action)).toEqual({ category, resource });
  expect(auditActionLabel(action)).toMatch(/[一-龥]/);
});
it('uses safe headlines for known and new actions', () => {
  for (const action of Object.keys(AUDIT_ACTION_LABELS)) expect(auditActionLabel(action)).not.toBe(action);
  expect(classifyAuditEvent('orchestration.execution.future').category).toBe('execution');
  expect(
    formatAuditHeadline({
      action: 'orchestration.execution.cancelled',
      actorLabel: '林夏',
      details: {},
      businessCodes: ['PY-1051'],
    }),
  ).toBe('林夏 取消执行 PY-1051');
  expect(
    formatAuditHeadline({
      action: 'governance.plugin.security_reviewed',
      actorLabel: '唐棠',
      details: { pluginName: '工单桥接 · 多维表格' },
    }),
  ).toBe('唐棠 通过「工单桥接 · 多维表格」安全审查');
  expect(
    formatAuditHeadline({
      action: 'future.test',
      actorLabel: 'mem_secret',
      details: { rawPrompt: 'private', pluginName: 'mem_abc' },
      businessCodes: ['mem_a'],
    }),
  ).toBe('系统 其他操作');
  expect(sanitizeAuditExportDetails({ nested: [{ sourceCode: 'private', rawPrompt: 'raw', ok: 2 }] })).toEqual({
    nested: [{ ok: 2 }],
  });
  expect(AuditQueryFilterSchema.parse({ includeSummary: 'false' }).includeSummary).toBe(false);
  expect(AuditQueryFilterSchema.safeParse({ q: 'x'.repeat(201) }).success).toBe(false);
});
