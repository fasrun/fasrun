// Unit tests for declarative PlanDocument, structure signatures, and ConditionExpression (SF-5 T004, D-10, R-orchestration-002.S2).
// TC-ORCHESTRATION-004 — R-orchestration-002.S2: deterministic condition evaluation, max depth 5 enforcement, unknown condition rejection, ID-invariant structure signature.
import { ErrorCodes, isFasrunError } from '@fasrun/contracts-core';
import { describe, expect, it } from 'vitest';
import {
  computeStructureSignature,
  evaluateConditionExpression,
  MAX_CONDITION_DEPTH,
  PlanDocumentSchema,
  validateConditionExpression,
  type ConditionExpression,
  type ConditionResolver,
  type PlanDocument,
} from './index.js';

const resolver: ConditionResolver = (key) => {
  if (key === 'env.eq') return (params, ctx) => ctx.env === params.value;
  if (key === 'role.has') return (params, ctx) => Array.isArray(ctx.roles) && ctx.roles.includes(params.role);
  if (key === 'risk.high') return (_params, ctx) => ctx.risk === 'high';
  return undefined;
};

describe('ConditionExpression validation & deterministic evaluation (R-orchestration-002.S2)', () => {
  it('TC-ORCHESTRATION-004 evaluates must/should/must_not deterministically up to depth 5 and rejects depth > 5 or unregistered conditions', () => {
    const expr: ConditionExpression = {
      must: [
        { condition: 'env.eq', params: { value: 'staging' } },
        {
          should: [
            { condition: 'role.has', params: { role: 'design_reviewer' } },
            { must_not: [{ condition: 'risk.high' }] },
          ],
        },
      ],
    };

    const ctxAllow = { env: 'staging', roles: ['member'], risk: 'low' };
    const ctxDeny = { env: 'staging', roles: ['member'], risk: 'high' };
    const ctxRoleOverride = { env: 'staging', roles: ['design_reviewer'], risk: 'high' };

    // Deterministic across repeated runs
    expect(evaluateConditionExpression(expr, ctxAllow, resolver)).toBe(true);
    expect(evaluateConditionExpression(expr, ctxAllow, resolver)).toBe(true);
    expect(evaluateConditionExpression(expr, ctxDeny, resolver)).toBe(false);
    expect(evaluateConditionExpression(expr, ctxRoleOverride, resolver)).toBe(true);

    // Depth 5 passes
    const depth5: ConditionExpression = {
      must: [{ should: [{ must: [{ must_not: [{ should: [{ condition: 'risk.high' }] }] }] }] }],
    };
    expect(MAX_CONDITION_DEPTH).toBe(5);
    expect(evaluateConditionExpression(depth5, { risk: 'low' }, resolver)).toBe(true);

    // Depth 6 rejected with orchestration.condition_depth_exceeded
    const depth6 = {
      must: [{ should: [{ must: [{ must_not: [{ should: [{ must: [{ condition: 'risk.high' }] }] }] }] }] }],
    };
    let depthErr: unknown;
    try {
      validateConditionExpression(depth6);
    } catch (e) {
      depthErr = e;
    }
    expect(isFasrunError(depthErr, ErrorCodes.VALIDATION_FAILED)).toBe(true);
    expect((depthErr as { details?: { problemCode?: string } }).details?.problemCode).toBe(
      'orchestration.condition_depth_exceeded',
    );

    // Multi-root operator object rejected
    expect(() =>
      validateConditionExpression({
        must: [{ condition: 'risk.high' }],
        should: [{ condition: 'env.eq', params: { value: 'prod' } }],
      }),
    ).toThrow(/exactly one root operator/);

    // Empty array or non-object rejected
    expect(() => validateConditionExpression({ must: [] })).toThrow(/non-empty array/);
    expect(() => validateConditionExpression('invalid')).toThrow(/Expected condition group/);

    // Unregistered condition rejected with orchestration.unknown_condition
    let unknownErr: unknown;
    try {
      evaluateConditionExpression({ must: [{ condition: 'not.registered', version: '1.0.0' }] }, {}, resolver);
    } catch (e) {
      unknownErr = e;
    }
    expect(isFasrunError(unknownErr, ErrorCodes.VALIDATION_FAILED)).toBe(true);
    expect((unknownErr as { details?: { problemCode?: string } }).details?.problemCode).toBe(
      'orchestration.unknown_condition',
    );
  });

  it('TC-ORCHESTRATION-004 validates PlanDocument and produces a step-ID-invariant structure signature', () => {
    const planA: PlanDocument = PlanDocumentSchema.parse({
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: 'wf_1.0.0',
      initialInputs: { confirmedSpec: 'spec_layer' },
      steps: [
        {
          id: 'step_alpha',
          kind: 'agent',
          catalogKey: 'spec.implement',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: { spec: { from: 'initial', key: 'confirmedSpec', type: 'spec_layer' } },
          outputs: { prRef: 'pull_request' },
          requiredPermissions: ['code.write'],
          taskRef: 'T001',
        },
        {
          id: 'step_beta',
          kind: 'human_gate',
          catalogKey: 'gate.review',
          catalogVersion: '1.0.0',
          dependsOn: ['step_alpha'],
          inputs: { pr: { from: 'step', stepId: 'step_alpha', outputKey: 'prRef', type: 'pull_request' } },
          outputs: { decision: 'review_decision' },
          requiredPermissions: ['pr.review'],
          gate: { requiredRoles: ['design_reviewer'], timeoutSeconds: 3600 },
        },
      ],
    });

    // Identical structure with renamed step IDs and reversed array order -> identical signature!
    const planRenamed: PlanDocument = PlanDocumentSchema.parse({
      ...planA,
      steps: [
        {
          ...planA.steps[1]!,
          id: 's_999',
          dependsOn: ['s_111'],
          inputs: { pr: { from: 'step', stepId: 's_111', outputKey: 'prRef', type: 'pull_request' } },
        },
        {
          ...planA.steps[0]!,
          id: 's_111',
        },
      ],
    });

    expect(computeStructureSignature(planA)).toBe(computeStructureSignature(planRenamed));

    // Changing taskRef or gate role changes the signature!
    const planDifferentTask: PlanDocument = PlanDocumentSchema.parse({
      ...planA,
      steps: [{ ...planA.steps[0]!, taskRef: 'T002' }, planA.steps[1]!],
    });
    expect(computeStructureSignature(planA)).not.toBe(computeStructureSignature(planDifferentTask));

    const planDifferentGate: PlanDocument = PlanDocumentSchema.parse({
      ...planA,
      steps: [
        planA.steps[0]!,
        { ...planA.steps[1]!, gate: { requiredRoles: ['security_reviewer'], timeoutSeconds: 3600 } },
      ],
    });
    expect(computeStructureSignature(planA)).not.toBe(computeStructureSignature(planDifferentGate));
  });
});
