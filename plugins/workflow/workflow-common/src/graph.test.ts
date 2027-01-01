import { describe, expect, it } from 'vitest';
import {
  WorkflowGraphSchema,
  PlanDocumentSchema,
  WorkflowGraphEventSchema,
  WorkflowCommandSchema,
  computeStructureSignature,
  evaluateConditionExpression,
  ConditionExpressionSchema,
} from './index.js';

const step = { id: 'a', kind: 'system', catalogKey: 'echo', catalogVersion: '1.0.0' };
const plan = { schemaVersion: 1, phase: 'execution', workflowVersion: '1', steps: [step] };

describe('workflow contracts', () => {
  it('preserves the legacy graph signature and strict step validation', () => {
    const graph = WorkflowGraphSchema.parse(plan);
    expect(graph).toEqual(PlanDocumentSchema.parse(plan));
    expect(computeStructureSignature(graph)).toBe('77e744461fd147587d397ec55658bee03c779fd6138d152e692c20e8e9deb69d');
    expect(WorkflowGraphSchema.safeParse({ ...plan, steps: [{ ...step, script: 'unsafe' }] }).success).toBe(false);
    expect(
      WorkflowGraphSchema.safeParse({ ...plan, steps: [{ ...step, errorStrategy: { mode: 'fail_branch' } }] }).success,
    ).toBe(false);
  });
  it('includes waits and failure topology without binding signatures to node ids', () => {
    function signature(id: string, target: string, waitKind = 'timer') {
      return computeStructureSignature(
        WorkflowGraphSchema.parse({
          ...plan,
          steps: [
            { ...step, waitKind, errorStrategy: { mode: 'fail_branch', targetStepId: target } },
            { ...step, id, catalogKey: 'fail' },
            { ...step, id: 'c', catalogKey: 'other' },
          ],
        }),
      );
    }
    expect(signature('b', 'b')).toBe(signature('d', 'd'));
    expect(signature('b', 'b')).not.toBe(signature('b', 'c'));
    expect(signature('b', 'b')).not.toBe(signature('b', 'b', 'human'));
  });
  it('evaluates only registered conditions', () => {
    const expression = ConditionExpressionSchema.parse({ must: [{ condition: 'ok' }] });
    expect(evaluateConditionExpression(expression, {}, () => () => true)).toBe(true);
    expect(() => evaluateConditionExpression(expression, {}, () => undefined)).toThrow();
  });
  it('validates nested groups and resolves the pinned condition version with short-circuit evaluation', () => {
    const leaf = { condition: 'enabled', version: '1.0.0', params: { flag: true } };
    const nested = { must: [{ should: [{ must_not: [leaf] }, leaf] }] };
    const expression = ConditionExpressionSchema.parse(nested);
    expect(
      evaluateConditionExpression(expression, {}, (key, version) =>
        key === 'enabled' && version === '1.0.0' ? (params) => params.flag === true : undefined,
      ),
    ).toBe(true);
    expect(() => evaluateConditionExpression(expression, {}, () => undefined)).toThrow(/enabled.*@1\.0\.0/);
    const deep = { must: [{ must: [{ must: [nested] }] }] };
    for (const invalid of [
      null,
      [],
      {},
      { must: [] },
      { must: [leaf], should: [leaf] },
      { must: [{ condition: 'bad key' }] },
      deep,
    ]) {
      expect(ConditionExpressionSchema.safeParse(invalid).success).toBe(false);
    }
  });
  it('rejects free text, checkpoints and unknown failure codes on the event channel', () => {
    const event = {
      orgId: 'org',
      runId: 'r',
      stepId: 's',
      at: new Date().toISOString(),
      type: 'node_failed',
      errorCode: 'WORKFLOW_STEP_FAILED',
      errorKind: 'permanent',
    };
    expect(WorkflowGraphEventSchema.parse(event)).toEqual(event);
    for (const extra of [{ errorCode: 'secret' }, { stack: 'trace' }, { waitToken: 'token' }, { payload: {} }]) {
      expect(WorkflowGraphEventSchema.safeParse({ ...event, ...extra }).success).toBe(false);
    }
    expect(WorkflowCommandSchema.safeParse({ type: 'pause', payload: 'extra' }).success).toBe(false);
  });
});
