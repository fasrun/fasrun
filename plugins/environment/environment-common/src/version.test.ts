// Unit tests for environment contracts and node version policy (SF-6 T001, TC-ENVIRONMENT-002).
import { describe, expect, it } from 'vitest';
import { ExecutionEnvTemplateInputSchema, ExecutionNodeDeclarationSchema, NodeStreamFrameSchema } from './contracts.js';
import { evaluateNodeVersionPolicy } from './version.js';

describe('Environment contracts and node version policy (SF-6 T001)', () => {
  it('TC-ENVIRONMENT-002 accepts supported node semver versions and rejects outdated or out-of-range versions with upgrade hints', () => {
    const policy = { minSupportedVersion: '1.2.0', maxSupportedVersion: '2.0.0' };

    expect(evaluateNodeVersionPolicy('1.2.0', policy)).toEqual({ compatible: true, nodeVersion: '1.2.0' });
    expect(evaluateNodeVersionPolicy('v1.5.3', policy)).toEqual({ compatible: true, nodeVersion: 'v1.5.3' });
    expect(evaluateNodeVersionPolicy('2.0.0', policy)).toEqual({ compatible: true, nodeVersion: '2.0.0' });

    expect(evaluateNodeVersionPolicy('1.2.0-rc.2', policy)).toMatchObject({ reason: 'below_minimum' });
    expect(evaluateNodeVersionPolicy('1.2.0-rc.02', policy)).toMatchObject({ reason: 'invalid_version' });
    expect(evaluateNodeVersionPolicy('1.2.0-rc.10', { minSupportedVersion: '1.2.0-rc.2' }).compatible).toBe(true);
    const outdated = evaluateNodeVersionPolicy('1.1.9', policy);
    expect(outdated.compatible).toBe(false);
    if (!outdated.compatible) {
      expect(outdated.reason).toBe('below_minimum');
      expect(outdated.upgradeHint).toContain('1.2.0');
    }

    const tooNew = evaluateNodeVersionPolicy('2.1.0', policy);
    expect(tooNew.compatible).toBe(false);
    if (!tooNew.compatible) {
      expect(tooNew.reason).toBe('above_maximum');
      expect(tooNew.upgradeHint).toContain('2.0.0');
    }

    const malformed = evaluateNodeVersionPolicy('nightly-latest', policy);
    expect(malformed.compatible).toBe(false);
    if (!malformed.compatible) {
      expect(malformed.reason).toBe('invalid_version');
    }
  });

  it('validates env templates with [claude-code, codex, agy], node declarations, and node stream frames', () => {
    const tpl = ExecutionEnvTemplateInputSchema.parse({
      name: 'default-dev-chain',
      executorChain: [
        { executor: 'claude-code', maxAttempts: 2 },
        { executor: 'codex', maxAttempts: 2 },
        { executor: 'agy', maxAttempts: 2 },
      ],
      requiredLabels: { os: 'macos', arch: 'arm64' },
    });
    expect(tpl.executorChain).toHaveLength(3);
    expect(tpl.timeoutSeconds).toBe(3600);

    const node = ExecutionNodeDeclarationSchema.parse({
      name: 'office-01',
      ownerMemberId: 'mem_01J00000000000000000000001',
      teamIds: ['tem_01J00000000000000000000001'],
      nodeVersion: '1.2.0',
      executors: [
        { executor: 'claude-code', version: '2.1.327', personalSubscriptionLoggedIn: true },
        { executor: 'codex', version: '0.174.0', personalSubscriptionLoggedIn: true },
        { executor: 'agy', version: '1.5.26', personalSubscriptionLoggedIn: true },
      ],
      enabledCallModes: ['personal_subscription', 'team_api'],
      labels: { os: 'macos', arch: 'arm64' },
      certFingerprint: 'sha256:0123456789abcdef0123456789abcdef',
    });
    expect(node.executors.map((e) => e.executor)).toEqual(['claude-code', 'codex', 'agy']);

    const frame = NodeStreamFrameSchema.parse({
      seq: 1,
      ackSeq: 0,
      kind: 'heartbeat',
      nodeId: 'nod_01J00000000000000000000001',
      timestamp: new Date().toISOString(),
    });
    expect(frame.kind).toBe('heartbeat');
  });
});
