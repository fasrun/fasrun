import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ORGANIZATION_EXECUTION_POLICY,
  effectiveTeamEscalations,
  mergeDecisionLabel,
  mergeGuardLabel,
  OrganizationExecutionPolicySchema,
} from './index.js';

describe('orchestration domain exports alongside the shared workflow graph', () => {
  const policy = DEFAULT_ORGANIZATION_EXECUTION_POLICY;

  it('validates node versions, concurrency and escalation bounds together', () => {
    const parse = (overrides: Partial<typeof policy>) =>
      OrganizationExecutionPolicySchema.safeParse({ ...policy, ...overrides }).success;
    expect(parse({ minNodeVersion: '1.2.3-rc.1' })).toBe(true);
    expect(parse({ minNodeVersion: '1.2.3-01' })).toBe(false);
    expect(parse({ defaultTeamMaxConcurrency: policy.orgMaxConcurrency + 1 })).toBe(false);
    expect(parse({ defaultL2EscalationMinutes: policy.defaultL1EscalationMinutes })).toBe(false);
    expect(parse({ maxL2EscalationMinutes: policy.defaultL2EscalationMinutes - 1 })).toBe(false);
  });

  it('inherits organization defaults and keeps capped escalations ordered', () => {
    const baseline = { ...policy, nodeVersionPolicy: { minSupportedVersion: '1.0.0' } };
    expect(effectiveTeamEscalations(undefined, baseline)).toEqual({
      l1EscalationMinutes: 30,
      l2EscalationMinutes: 60,
    });
    expect(effectiveTeamEscalations({ l1EscalationMinutes: 300, l2EscalationMinutes: 60 }, baseline)).toEqual({
      l1EscalationMinutes: 240,
      l2EscalationMinutes: 241,
    });
  });

  it('distinguishes an approval from an executed merge and translates guard reasons', () => {
    expect(mergeDecisionLabel({ decision: 'auto_approved' })).toBe('规则已放行，等待合并');
    expect(mergeDecisionLabel({ decision: 'auto_approved', autoMerged: true })).toBe('已自动合并');
    expect(mergeDecisionLabel({ decision: 'manual_required' })).toBe('命中强制人工审批护栏');
    expect(mergeDecisionLabel({ decision: 'blocked_by_ai' })).toContain('拦截自动合并');
    expect(mergeDecisionLabel({ decision: 'observed_candidate' })).toContain('观察期命中');
    expect(mergeGuardLabel('ci_config_modified')).toBe('修改 CI 配置');
    expect(mergeGuardLabel('组织规则')).toBe('组织规则');
    expect(mergeGuardLabel('unknown_guard')).toBe('其他强制人工审批条件');
  });
});
