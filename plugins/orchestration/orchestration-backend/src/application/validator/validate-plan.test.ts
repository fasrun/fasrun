// Deterministic pre-execution 5-check plan validator & fast-check property tests (SF-5 T010, D-11, R-orchestration-003).
// TC-CF-006 — R-orchestration-003.S1: 7+ invalid plans rejected before execution with exact category/stepId and 0 executed steps.
// TC-CF-007 — R-orchestration-003.S2: fast-check property tests prove all valid random plans terminate cleanly and all invalid plans execute 0 steps.
import type { DataTypeName, PlanDocument, PlanStep } from '@fasrun/plugin-orchestration-common';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createConditionCatalogRegistry, createStepCatalogRegistry } from '../catalog-registry.js';
import { executeValidatedPlan } from './interpreter.js';
import {
  computeStepBudgetCostCents,
  matchesExcludedPath,
  validatePlan,
  type PlanValidationContext,
} from './validate-plan.js';

function createDefaultCatalogs() {
  const stepCatalog = createStepCatalogRegistry();
  stepCatalog.registerStep({
    key: 'spec.load',
    version: '1.0.0',
    kind: 'system',
    description: 'Load confirmed spec layer',
    requiredPermissions: ['work.view'],
    deterministic: true,
    execute: () => Promise.resolve({ outputs: { spec: { layer: 'tasks' } } }),
  });
  stepCatalog.registerStep({
    key: 'agent.implement',
    version: '1.0.0',
    kind: 'agent',
    description: 'Implement a task via coding agent',
    requiredPermissions: ['work.answer'],
    deterministic: false,
    execute: () => Promise.resolve({ outputs: {} }),
  });
  stepCatalog.registerStep({
    key: 'gate.review',
    version: '1.0.0',
    kind: 'human_gate',
    description: 'Human review gate',
    requiredPermissions: ['work.view'],
    deterministic: true,
    execute: () => Promise.resolve({ outputs: {} }),
  });
  stepCatalog.registerStep({
    key: 'connect.open_pr',
    version: '1.0.0',
    kind: 'system',
    description: 'Open pull request',
    requiredPermissions: ['work.create'],
    deterministic: true,
    execute: () => Promise.resolve({ outputs: { pr: { number: 1 } } }),
  });

  const conditionCatalog = createConditionCatalogRegistry();
  conditionCatalog.registerCondition({
    key: 'spec.ready',
    version: '1.0.0',
    description: 'Spec is ready',
    evaluate: () => true,
  });

  return { stepCatalog, conditionCatalog };
}

function makeBaseContext(overrides: Partial<PlanValidationContext> = {}): PlanValidationContext {
  const { stepCatalog, conditionCatalog } = createDefaultCatalogs();
  return {
    stepCatalog,
    conditionCatalog,
    grantedPermissions: ['work.view', 'work.create', 'work.answer'],
    excludedPaths: ['.env', 'secrets/', '*.pem'],
    budget: { remainingCents: 1000, hardCapCents: 2000 },
    specTasks: ['T001', 'T002'],
    requiredGateRoles: ['requirement_reviewer'],
    ...overrides,
  };
}

function makeValidExecutionPlan(): PlanDocument {
  return {
    schemaVersion: 1,
    phase: 'execution',
    workflowVersion: 'wf-1.0.0',
    initialInputs: { workRef: 'data_ref' },
    steps: [
      {
        id: 'step_load',
        kind: 'system',
        catalogKey: 'spec.load',
        catalogVersion: '1.0.0',
        dependsOn: [],
        inputs: { work: { from: 'initial', key: 'workRef', type: 'data_ref' } },
        outputs: { specDoc: 'spec_layer' },
        requiredPermissions: ['work.view'],
        estimatedCostCents: 10,
      },
      {
        id: 'step_impl_1',
        kind: 'agent',
        catalogKey: 'agent.implement',
        catalogVersion: '1.0.0',
        dependsOn: ['step_load'],
        inputs: { spec: { from: 'step', stepId: 'step_load', outputKey: 'specDoc', type: 'spec_layer' } },
        outputs: { patch: 'data_ref' },
        requiredPermissions: ['work.answer'],
        retry: { maxRetries: 1 },
        taskRef: 'T001',
        dataScope: { paths: ['src/app.ts'], allowExcluded: false },
        estimatedCostCents: 100,
      },
      {
        id: 'step_impl_2',
        kind: 'agent',
        catalogKey: 'agent.implement',
        catalogVersion: '1.0.0',
        dependsOn: ['step_impl_1'],
        inputs: { prev: { from: 'step', stepId: 'step_impl_1', outputKey: 'patch', type: 'data_ref' } },
        outputs: { finalPatch: 'data_ref' },
        requiredPermissions: ['work.answer'],
        retry: { maxRetries: 2 },
        taskRef: 'T002',
        dataScope: { paths: ['src/service.ts'], allowExcluded: false },
        estimatedCostCents: 150,
      },
      {
        id: 'step_gate',
        kind: 'human_gate',
        catalogKey: 'gate.review',
        catalogVersion: '1.0.0',
        dependsOn: ['step_impl_2'],
        inputs: { diff: { from: 'step', stepId: 'step_impl_2', outputKey: 'finalPatch', type: 'data_ref' } },
        outputs: { decision: 'review_decision' },
        requiredPermissions: ['work.view'],
        gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 3600 },
        estimatedCostCents: 0,
      },
    ],
  };
}

describe('Five deterministic pre-execution validations (R-orchestration-003.S1, D-11)', () => {
  it('TC-CF-006 accepts a valid plan and rejects all 7 invalid plan categories with exact stepId and 0 executed steps', () => {
    const ctx = makeBaseContext();

    // Baseline valid plan passes validation and computes exact worst-case cost: 10 + 100*(1+1) + 150*(1+2) + 0 = 660
    const validPlan = makeValidExecutionPlan();
    const validRes = validatePlan(validPlan, ctx);
    expect(validRes.valid).toBe(true);
    expect(validRes.estimatedTotalCostCents).toBe(660);

    // 1) Structure violation: cycle + unknown catalog step
    const cyclicPlan: PlanDocument = {
      ...makeValidExecutionPlan(),
      steps: [
        { ...makeValidExecutionPlan().steps[0]!, dependsOn: ['step_impl_1'] },
        { ...makeValidExecutionPlan().steps[1]!, catalogKey: 'unknown.step', dependsOn: ['step_load'] },
        makeValidExecutionPlan().steps[2]!,
        makeValidExecutionPlan().steps[3]!,
      ],
    };
    const r1 = executeValidatedPlan({ plan: cyclicPlan, validationContext: ctx });
    expect(r1.status).toBe('rejected');
    expect(r1.executedSteps).toHaveLength(0);
    if (r1.status === 'rejected') {
      expect(
        r1.validation.issues.some((i) => i.category === 'structure' && i.code === 'structure.cycle_detected'),
      ).toBe(true);
      expect(
        r1.validation.issues.some(
          (i) =>
            i.category === 'structure' && i.code === 'structure.unknown_catalog_step' && i.stepId === 'step_impl_1',
        ),
      ).toBe(true);
    }

    // 2) Input from non-ancestor step (sibling/descendant) + type mismatch
    const nonAncestorPlan = makeValidExecutionPlan();
    const badSiblingSteps: PlanStep[] = [
      nonAncestorPlan.steps[0]!,
      {
        ...nonAncestorPlan.steps[1]!,
        // References step_impl_2 (descendant, NOT ancestor!)
        inputs: {
          spec: { from: 'step', stepId: 'step_load', outputKey: 'specDoc', type: 'string' },
          future: { from: 'step', stepId: 'step_impl_2', outputKey: 'finalPatch', type: 'data_ref' },
        },
      },
      nonAncestorPlan.steps[2]!,
      nonAncestorPlan.steps[3]!,
    ];
    const r2 = executeValidatedPlan({
      plan: { ...nonAncestorPlan, steps: badSiblingSteps },
      validationContext: ctx,
    });
    expect(r2.status).toBe('rejected');
    expect(r2.executedSteps).toHaveLength(0);
    if (r2.status === 'rejected') {
      expect(
        r2.validation.issues.some(
          (i) => i.category === 'structure' && i.code === 'structure.input_not_ancestor' && i.stepId === 'step_impl_1',
        ),
      ).toBe(true);
      expect(
        r2.validation.issues.some(
          (i) => i.category === 'structure' && i.code === 'structure.input_type_mismatch' && i.stepId === 'step_impl_1',
        ),
      ).toBe(true);
    }

    // 3) Permission violation (missing permission + excluded path in agent dataScope + allowExcluded=true)
    const permPlan = makeValidExecutionPlan();
    const permSteps: PlanStep[] = [
      permPlan.steps[0]!,
      {
        ...permPlan.steps[1]!,
        requiredPermissions: ['work.answer', 'pr.merge'],
        dataScope: { paths: ['src/app.ts', 'secrets/prod.key'], allowExcluded: true },
      },
      permPlan.steps[2]!,
      permPlan.steps[3]!,
    ];
    const r3 = executeValidatedPlan({
      plan: { ...permPlan, steps: permSteps },
      validationContext: ctx,
    });
    expect(r3.status).toBe('rejected');
    expect(r3.executedSteps).toHaveLength(0);
    if (r3.status === 'rejected') {
      const permIssues = r3.validation.issues.filter((i) => i.category === 'permission' && i.stepId === 'step_impl_1');
      expect(permIssues.map((i) => i.code)).toEqual(
        expect.arrayContaining([
          'permission.agent_approval_forbidden',
          'permission.not_granted',
          'permission.excluded_data_forbidden',
          'permission.excluded_path_in_scope',
        ]),
      );
    }

    // 4) Budget violation (worst-case cost with 1 + maxRetries exceeds remaining & hard cap)
    const r4 = executeValidatedPlan({
      plan: makeValidExecutionPlan(),
      validationContext: makeBaseContext({ budget: { remainingCents: 500, hardCapCents: 600 } }),
    });
    expect(r4.status).toBe('rejected');
    expect(r4.executedSteps).toHaveLength(0);
    if (r4.status === 'rejected') {
      expect(r4.validation.issues.some((i) => i.category === 'budget' && i.code === 'budget.exceeds_remaining')).toBe(
        true,
      );
      expect(r4.validation.issues.some((i) => i.category === 'budget' && i.code === 'budget.exceeds_hard_cap')).toBe(
        true,
      );
    }

    // Positive control: personal subscription steps do not count toward monetary budget (D-11)
    const personalSubPlan = makeValidExecutionPlan();
    const subSteps = personalSubPlan.steps.map((s) =>
      s.kind === 'agent' ? { ...s, usesPersonalSubscription: true } : s,
    );
    const subRes = validatePlan(
      { ...personalSubPlan, steps: subSteps },
      makeBaseContext({ budget: { remainingCents: 50, hardCapCents: 50 } }),
    );
    expect(subRes.valid).toBe(true);
    expect(subRes.estimatedTotalCostCents).toBe(10);

    // 5) Spec coverage violation (T002 uncovered and step_impl_2 points to unknown T999)
    const covPlan = makeValidExecutionPlan();
    const covSteps = covPlan.steps.map((s) => (s.id === 'step_impl_2' ? { ...s, taskRef: 'T999' } : s));
    const r5 = executeValidatedPlan({
      plan: { ...covPlan, steps: covSteps },
      validationContext: ctx,
    });
    expect(r5.status).toBe('rejected');
    expect(r5.executedSteps).toHaveLength(0);
    if (r5.status === 'rejected') {
      expect(
        r5.validation.issues.some(
          (i) =>
            i.category === 'spec_coverage' && i.code === 'spec_coverage.unknown_task_ref' && i.stepId === 'step_impl_2',
        ),
      ).toBe(true);
      expect(
        r5.validation.issues.some((i) => i.category === 'spec_coverage' && i.code === 'spec_coverage.uncovered_task'),
      ).toBe(true);
    }

    // 6) Missing required human gate role (workflow/SoD requires merge_approver, plan only has requirement_reviewer)
    const r6 = executeValidatedPlan({
      plan: makeValidExecutionPlan(),
      validationContext: makeBaseContext({ requiredGateRoles: ['requirement_reviewer', 'merge_approver'] }),
    });
    expect(r6.status).toBe('rejected');
    expect(r6.executedSteps).toHaveLength(0);
    if (r6.status === 'rejected') {
      expect(r6.validation.issues.some((i) => i.category === 'gate' && i.code === 'gate.required_gate_missing')).toBe(
        true,
      );
    }

    // 7) Human gate missing timeoutSeconds / non-positive timeoutSeconds (caught under 'gate' category with stepId)
    const badTimeoutPlan = makeValidExecutionPlan();
    const badTimeoutSteps = badTimeoutPlan.steps.map((s) =>
      s.id === 'step_gate' ? { ...s, gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 0 } } : s,
    );
    const r7 = executeValidatedPlan({
      plan: { ...badTimeoutPlan, steps: badTimeoutSteps },
      validationContext: ctx,
    });
    expect(r7.status).toBe('rejected');
    expect(r7.executedSteps).toHaveLength(0);
    if (r7.status === 'rejected') {
      expect(r7.validation.issues.some((i) => i.category === 'gate' && i.stepId === 'step_gate')).toBe(true);
    }

    // 7b) Human gate completely omitting gate config
    const missingGateCfgPlan = makeValidExecutionPlan();
    const missingGateCfgSteps = missingGateCfgPlan.steps.map((s) => {
      if (s.id !== 'step_gate') return s;
      const copy = { ...s };
      delete copy.gate;
      return copy;
    });
    const r7b = executeValidatedPlan({
      plan: { ...missingGateCfgPlan, steps: missingGateCfgSteps },
      validationContext: ctx,
    });
    expect(r7b.status).toBe('rejected');
    expect(r7b.executedSteps).toHaveLength(0);
    if (r7b.status === 'rejected') {
      expect(
        r7b.validation.issues.some(
          (i) => i.category === 'gate' && i.code === 'gate.missing_config' && i.stepId === 'step_gate',
        ),
      ).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// fast-check Property-Based Tests (TC-CF-007, R-orchestration-003.S2)
// ---------------------------------------------------------------------------
const VALID_DATA_TYPES: readonly DataTypeName[] = ['string', 'number', 'boolean', 'data_ref', 'spec_layer'];

const validPlanScenarioArb = fc
  .record({
    taskCount: fc.integer({ min: 1, max: 5 }),
    includeGate: fc.boolean(),
    includeExtraSystem: fc.boolean(),
    retries: fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 5, maxLength: 5 }),
    costs: fc.array(fc.integer({ min: 10, max: 120 }), { minLength: 5, maxLength: 5 }),
    outputTypes: fc.array(fc.constantFrom(...VALID_DATA_TYPES), { minLength: 6, maxLength: 6 }),
    timeoutSeconds: fc.integer({ min: 60, max: 86400 }),
    budgetSlack: fc.integer({ min: 0, max: 500 }),
  })
  .map((cfg) => {
    const specTasks = Array.from({ length: cfg.taskCount }, (_, i) => `T${String(i + 1).padStart(3, '0')}`);
    const steps: PlanStep[] = [];

    const rootOutType = cfg.outputTypes[0] ?? 'spec_layer';
    steps.push({
      id: 'step_0',
      kind: 'system',
      catalogKey: 'spec.load',
      catalogVersion: '1.0.0',
      dependsOn: [],
      inputs: { init: { from: 'initial', key: 'seed', type: 'data_ref' } },
      outputs: { out: rootOutType },
      requiredPermissions: ['work.view'],
      estimatedCostCents: 5,
    });

    // Build acyclic task-covering agent steps, each wiring inputs strictly from an earlier ancestor.
    for (let i = 0; i < cfg.taskCount; i++) {
      const prevStep = steps[steps.length - 1]!;
      const prevType = prevStep.outputs.out ?? 'data_ref';
      const thisOutType = cfg.outputTypes[(i + 1) % cfg.outputTypes.length] ?? 'data_ref';
      steps.push({
        id: `step_agent_${String(i + 1)}`,
        kind: 'agent',
        catalogKey: 'agent.implement',
        catalogVersion: '1.0.0',
        dependsOn: [prevStep.id],
        inputs: { prev: { from: 'step', stepId: prevStep.id, outputKey: 'out', type: prevType } },
        outputs: { out: thisOutType },
        requiredPermissions: ['work.answer'],
        retry: { maxRetries: cfg.retries[i] ?? 0 },
        taskRef: specTasks[i]!,
        dataScope: { paths: [`src/mod_${String(i)}.ts`], allowExcluded: false },
        estimatedCostCents: cfg.costs[i] ?? 20,
      });
    }

    if (cfg.includeExtraSystem) {
      const last = steps[steps.length - 1]!;
      steps.push({
        id: 'step_sys_pr',
        kind: 'system',
        catalogKey: 'connect.open_pr',
        catalogVersion: '1.0.0',
        dependsOn: [last.id],
        inputs: {
          artifact: { from: 'step', stepId: last.id, outputKey: 'out', type: last.outputs.out ?? 'data_ref' },
        },
        outputs: { pr: 'pull_request' },
        requiredPermissions: ['work.create'],
        estimatedCostCents: 1,
      });
    }

    const requiredGateRoles: string[] = [];
    if (cfg.includeGate) {
      const last = steps[steps.length - 1]!;
      requiredGateRoles.push('requirement_reviewer');
      steps.push({
        id: 'step_human_gate',
        kind: 'human_gate',
        catalogKey: 'gate.review',
        catalogVersion: '1.0.0',
        dependsOn: [last.id],
        inputs: {},
        outputs: { decision: 'review_decision' },
        requiredPermissions: ['work.view'],
        gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: cfg.timeoutSeconds },
        estimatedCostCents: 0,
      });
    }

    const totalCost = steps.reduce((sum, s) => sum + computeStepBudgetCostCents(s), 0);
    const plan: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: 'wf-prop-1',
      initialInputs: { seed: 'data_ref' },
      steps,
    };
    const ctx = makeBaseContext({
      specTasks,
      requiredGateRoles,
      budget: {
        remainingCents: totalCost + cfg.budgetSlack,
        hardCapCents: totalCost + cfg.budgetSlack + 100,
      },
    });
    return { plan, ctx, expectGate: cfg.includeGate };
  });

type DefectKind =
  | 'cycle'
  | 'non_ancestor_input'
  | 'ungranted_permission'
  | 'excluded_path'
  | 'budget_overrun'
  | 'uncovered_task'
  | 'missing_required_gate'
  | 'zero_gate_timeout';

const defectKindArb = fc.constantFrom<DefectKind>(
  'cycle',
  'non_ancestor_input',
  'ungranted_permission',
  'excluded_path',
  'budget_overrun',
  'uncovered_task',
  'missing_required_gate',
  'zero_gate_timeout',
);

describe('fast-check property tests for validator/interpreter soundness (R-orchestration-003.S2, TC-CF-007)', () => {
  it('TC-CF-007 every randomly generated valid plan passes validation and executes cleanly to completion or human_gate', () => {
    fc.assert(
      fc.property(validPlanScenarioArb, ({ plan, ctx, expectGate }) => {
        const validation = validatePlan(plan, ctx);
        expect(validation.valid).toBe(true);

        const outcome = executeValidatedPlan({ plan, validationContext: ctx });
        if (expectGate) {
          expect(outcome.status).toBe('waiting_human_gate');
          if (outcome.status === 'waiting_human_gate') {
            expect(outcome.waitingStepId).toBe('step_human_gate');
            expect(outcome.executedSteps.length).toBe(plan.steps.length - 1);
          }
        } else {
          expect(outcome.status).toBe('completed');
          expect(outcome.executedSteps.length).toBe(plan.steps.length);
        }
      }),
      { numRuns: 120 },
    );
  });

  it('TC-CF-007 every randomly mutated invalid plan fails validation and executes strictly 0 steps', () => {
    fc.assert(
      fc.property(validPlanScenarioArb, defectKindArb, ({ plan, ctx }, defect) => {
        let mutatedPlan: unknown = plan;
        let mutatedCtx: PlanValidationContext = ctx;

        switch (defect) {
          case 'cycle': {
            const steps = plan.steps.map((s, idx) =>
              idx === 0 ? { ...s, dependsOn: [plan.steps[plan.steps.length - 1]!.id] } : s,
            );
            mutatedPlan = { ...plan, steps };
            break;
          }
          case 'non_ancestor_input': {
            const last = plan.steps[plan.steps.length - 1]!;
            const steps = plan.steps.map((s, idx) =>
              idx === 0
                ? {
                    ...s,
                    inputs: {
                      ...s.inputs,
                      badRef: { from: 'step' as const, stepId: last.id, outputKey: 'out', type: 'data_ref' as const },
                    },
                  }
                : s,
            );
            mutatedPlan = { ...plan, steps };
            break;
          }
          case 'ungranted_permission': {
            const steps = plan.steps.map((s, idx) =>
              idx === 1 ? { ...s, requiredPermissions: [...s.requiredPermissions, 'repo.settings'] } : s,
            );
            mutatedPlan = { ...plan, steps };
            break;
          }
          case 'excluded_path': {
            const steps = plan.steps.map((s) =>
              s.id === 'step_agent_1' ? { ...s, dataScope: { paths: ['.env'], allowExcluded: false } } : s,
            );
            mutatedPlan = { ...plan, steps };
            break;
          }
          case 'budget_overrun': {
            mutatedCtx = { ...ctx, budget: { remainingCents: 0, hardCapCents: 0 } };
            break;
          }
          case 'uncovered_task': {
            mutatedCtx = { ...ctx, specTasks: [...(ctx.specTasks ?? []), 'T_UNCOVERED'] };
            break;
          }
          case 'missing_required_gate': {
            mutatedCtx = { ...ctx, requiredGateRoles: [...(ctx.requiredGateRoles ?? []), 'merge_approver'] };
            break;
          }
          case 'zero_gate_timeout': {
            mutatedPlan = {
              ...plan,
              steps: [
                ...plan.steps,
                {
                  id: 'step_bad_gate',
                  kind: 'human_gate',
                  catalogKey: 'gate.review',
                  catalogVersion: '1.0.0',
                  dependsOn: [plan.steps[0]!.id],
                  inputs: {},
                  outputs: {},
                  requiredPermissions: ['work.view'],
                  gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: -5 },
                },
              ],
            };
            break;
          }
        }

        const validation = validatePlan(mutatedPlan, mutatedCtx);
        expect(validation.valid).toBe(false);
        if (!validation.valid) {
          expect(validation.issues.length).toBeGreaterThan(0);
        }

        let callbackCalls = 0;
        const outcome = executeValidatedPlan({
          plan: mutatedPlan,
          validationContext: mutatedCtx,
          onStepExecute: () => {
            callbackCalls += 1;
            return {};
          },
        });
        expect(outcome.status).toBe('rejected');
        expect(outcome.executedSteps).toHaveLength(0);
        expect(callbackCalls).toBe(0);
      }),
      { numRuns: 150 },
    );
  });

  it('covers edge branches in validator, matchesExcludedPath, and interpreter (SF-5 T018)', () => {
    // matchesExcludedPath edge cases
    expect(matchesExcludedPath('a/b.ts', '')).toBe(false);
    expect(matchesExcludedPath('/a/secrets/key.txt', 'secrets/')).toBe(true);
    expect(matchesExcludedPath('sub/.env', '.env')).toBe(true);

    const ctx = makeBaseContext();

    // Non-object rawPlan -> schema_invalid
    const nullRes = validatePlan(null, ctx);
    expect(nullRes.valid).toBe(false);
    expect(nullRes.issues[0]?.code).toBe('structure.schema_invalid');

    // Schema-invalid gate config (timeoutSeconds <= 0) -> gate.invalid_config
    const badGateSchemaPlan = {
      ...makeValidExecutionPlan(),
      steps: [
        ...makeValidExecutionPlan().steps,
        {
          id: 'bad_gate',
          kind: 'human_gate',
          catalogKey: 'gate.review',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: {},
          requiredPermissions: ['work.view'],
          gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 0 },
        },
      ],
    };
    const badGateSchemaRes = validatePlan(badGateSchemaPlan, ctx);
    expect(badGateSchemaRes.valid).toBe(false);
    expect(badGateSchemaRes.issues.some((i) => i.code === 'gate.invalid_config')).toBe(true);

    // Duplicate stepId, catalog kind mismatch, unknown condition inside must/should/must_not, self & missing dependency
    const edgePlan: PlanDocument = {
      schemaVersion: 1,
      phase: 'execution',
      workflowVersion: 'wf-1.0.0',
      initialInputs: { workRef: 'data_ref', count: 'number' },
      steps: [
        {
          id: 'dup_step',
          kind: 'agent',
          catalogKey: 'spec.load', // kind mismatch: catalog is system
          catalogVersion: '1.0.0',
          dependsOn: ['dup_step', 'ghost_dep'],
          inputs: {
            missingInit: { from: 'initial', key: 'nope', type: 'string' },
            wrongInitType: { from: 'initial', key: 'count', type: 'string' },
            ghostStep: { from: 'step', stepId: 'ghost_step', outputKey: 'out', type: 'string' },
          },
          outputs: { out: 'string' },
          requiredPermissions: ['work.view'],
          dataScope: { allowExcluded: false },
          condition: {
            must: [
              { condition: 'spec.ready', version: '1.0.0' },
              { should: [{ condition: 'missing.cond' }] },
              { must_not: [{ condition: 'spec.ready' }] },
            ],
          },
        },
        {
          id: 'dup_step',
          kind: 'system',
          catalogKey: 'spec.load',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: { out: 'string' },
          requiredPermissions: ['work.view'],
        },
        {
          id: 'consumer_missing_output',
          kind: 'system',
          catalogKey: 'spec.load',
          catalogVersion: '1.0.0',
          dependsOn: ['dup_step'],
          inputs: {
            badOut: { from: 'step', stepId: 'dup_step', outputKey: 'no_such_key', type: 'string' },
          },
          outputs: {},
          requiredPermissions: ['work.view'],
        },
        {
          id: 'gate_unknown_role',
          kind: 'human_gate',
          catalogKey: 'gate.review',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {},
          outputs: {},
          requiredPermissions: ['work.view'],
          gate: { requiredRoles: ['alien_role'], timeoutSeconds: 60 },
        },
      ],
    };
    const { stepCatalog, conditionCatalog } = createDefaultCatalogs();
    const edgeRes = validatePlan(edgePlan, {
      stepCatalog,
      conditionCatalog,
      grantedPermissions: ['work.view'],
      budget: { remainingCents: 1000, hardCapCents: 2000 },
      validGateRoles: ['requirement_reviewer'],
    });
    expect(edgeRes.valid).toBe(false);
    const codes = new Set(edgeRes.issues.map((i) => i.code));
    expect(codes.has('structure.duplicate_step_id')).toBe(true);
    expect(codes.has('structure.catalog_kind_mismatch')).toBe(true);
    expect(codes.has('structure.unknown_condition')).toBe(true);
    expect(codes.has('structure.self_dependency')).toBe(true);
    expect(codes.has('structure.missing_dependency')).toBe(true);
    expect(codes.has('gate.unknown_role')).toBe(true);
    expect(codes.has('spec_coverage.missing_task_ref')).toBe(true);

    // Acyclic plan exercising missing_initial_input, input_type_mismatch, input_step_missing, input_output_missing
    const acyclicBadInputs: PlanDocument = {
      schemaVersion: 1,
      phase: 'front',
      workflowVersion: 'wf-1.0.0',
      initialInputs: { count: 'number' },
      steps: [
        {
          id: 's1',
          kind: 'system',
          catalogKey: 'spec.load',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: {
            a: { from: 'initial', key: 'missing_key', type: 'string' },
            b: { from: 'initial', key: 'count', type: 'boolean' },
          },
          outputs: { doc: 'string' },
          requiredPermissions: ['work.view'],
        },
        {
          id: 's2',
          kind: 'system',
          catalogKey: 'spec.load',
          catalogVersion: '1.0.0',
          dependsOn: ['s1'],
          inputs: {
            c: { from: 'step', stepId: 'no_step', outputKey: 'x', type: 'string' },
            d: { from: 'step', stepId: 's1', outputKey: 'no_key', type: 'string' },
          },
          outputs: {},
          requiredPermissions: ['work.view'],
        },
      ],
    };
    const acyclicRes = validatePlan(acyclicBadInputs, makeBaseContext({ requiredGateRoles: [] }));
    expect(acyclicRes.valid).toBe(false);
    const acyclicCodes = new Set(acyclicRes.issues.map((i) => i.code));
    expect(acyclicCodes.has('structure.missing_initial_input')).toBe(true);
    expect(acyclicCodes.has('structure.input_type_mismatch')).toBe(true);
    expect(acyclicCodes.has('structure.input_step_missing')).toBe(true);
    expect(acyclicCodes.has('structure.input_output_missing')).toBe(true);

    // Interpreter with provided initialValues, gateDecisions, onStepExecute, and all DataTypeName outputs
    const fullPlan: PlanDocument = {
      schemaVersion: 1,
      phase: 'front',
      workflowVersion: 'wf-1.0.0',
      initialInputs: { workRef: 'data_ref' },
      steps: [
        {
          id: 's_types',
          kind: 'system',
          catalogKey: 'spec.load',
          catalogVersion: '1.0.0',
          dependsOn: [],
          inputs: { ref: { from: 'initial', key: 'workRef', type: 'data_ref' } },
          outputs: { s: 'string', n: 'number', b: 'boolean', j: 'json', d: 'data_ref', sp: 'spec_layer' },
          requiredPermissions: ['work.view'],
        },
        {
          id: 's_gate',
          kind: 'human_gate',
          catalogKey: 'gate.review',
          catalogVersion: '1.0.0',
          dependsOn: ['s_types'],
          inputs: {},
          outputs: { approved: 'boolean' },
          requiredPermissions: ['work.view'],
          gate: { requiredRoles: ['requirement_reviewer'], timeoutSeconds: 60 },
        },
        {
          id: 's_cb',
          kind: 'system',
          catalogKey: 'spec.load',
          catalogVersion: '1.0.0',
          dependsOn: ['s_gate'],
          inputs: { ok: { from: 'step', stepId: 's_gate', outputKey: 'approved', type: 'boolean' } },
          outputs: { done: 'boolean' },
          requiredPermissions: ['work.view'],
        },
      ],
    };
    const execNoCb = executeValidatedPlan({
      plan: fullPlan,
      validationContext: makeBaseContext(),
      initialValues: { workRef: 'ref://custom/work/1@v1' },
      gateDecisions: { s_gate: { approved: true } },
    });
    expect(execNoCb.status).toBe('completed');
    if (execNoCb.status === 'completed') {
      expect(execNoCb.outputs['s_types']?.['j']).toEqual({ kind: 'json', producedBy: 's_types.j' });
    }

    const execWithCb = executeValidatedPlan({
      plan: fullPlan,
      validationContext: makeBaseContext(),
      initialValues: { workRef: 'ref://custom/work/1@v1' },
      gateDecisions: { s_gate: { approved: true } },
      onStepExecute: (step) => ({ fromCb: step.id }),
    });
    expect(execWithCb.status).toBe('completed');
    if (execWithCb.status === 'completed') {
      expect(execWithCb.outputs['s_cb']).toEqual({ fromCb: 's_cb' });
    }
  });
});
