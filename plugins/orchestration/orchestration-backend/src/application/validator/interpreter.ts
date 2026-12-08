// Deterministic reference plan interpreter strictly gated by validatePlan (SF-5 T010, D-11, TC-CF-006, TC-CF-007).
import type { DataTypeName, PlanDocument, PlanStep } from '@fasrun/plugin-orchestration-common';
import { validatePlan, type PlanValidationContext, type PlanValidationResult } from './validate-plan.js';

export interface StepExecutionHandler {
  (step: PlanStep, resolvedInputs: Readonly<Record<string, unknown>>): Record<string, unknown>;
}

export type PlanExecutionOutcome =
  | {
      readonly status: 'rejected';
      readonly executedSteps: readonly [];
      readonly validation: Extract<PlanValidationResult, { valid: false }>;
    }
  | {
      readonly status: 'waiting_human_gate';
      readonly waitingStepId: string;
      readonly executedSteps: readonly string[];
      readonly outputs: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
    }
  | {
      readonly status: 'completed';
      readonly executedSteps: readonly string[];
      readonly outputs: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
    };

function defaultTypedValue(type: DataTypeName, label: string): unknown {
  switch (type) {
    case 'string':
      return `val:${label}`;
    case 'number':
      return 1;
    case 'boolean':
      return true;
    case 'data_ref':
      return `ref://orchestration/output/${label}@0000000000000000000000000000000000000000000000000000000000000000`;
    case 'json':
    case 'spec_layer':
    case 'pull_request':
    case 'review_decision':
      return { producedBy: label, kind: type };
  }
}

/**
 * Validates `rawPlan` via `validatePlan` BEFORE running any step.
 * - Invalid plan: executes strictly 0 steps (`executedSteps: []`) and returns `{ status: 'rejected', ... }`.
 * - Valid plan: executes deterministically in topological order until completion or pausing at an unresolved `human_gate`.
 */
export function executeValidatedPlan(input: {
  readonly plan: unknown;
  readonly validationContext: PlanValidationContext;
  readonly initialValues?: Readonly<Record<string, unknown>>;
  readonly gateDecisions?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly onStepExecute?: StepExecutionHandler;
}): PlanExecutionOutcome {
  const validation = validatePlan(input.plan, input.validationContext);
  if (!validation.valid) {
    return {
      status: 'rejected',
      executedSteps: [],
      validation,
    };
  }

  const plan = input.plan as PlanDocument;
  const stepById = new Map(plan.steps.map((s) => [s.id, s]));
  const executedSteps: string[] = [];
  const outputs: Record<string, Readonly<Record<string, unknown>>> = {};
  const initialValues = input.initialValues ?? {};

  for (const stepId of validation.topologicalOrder) {
    const step = stepById.get(stepId)!;

    if (step.kind === 'human_gate' && !input.gateDecisions?.[step.id]) {
      return {
        status: 'waiting_human_gate',
        waitingStepId: step.id,
        executedSteps,
        outputs,
      };
    }

    const resolvedInputs: Record<string, unknown> = {};
    for (const [inputName, src] of Object.entries(step.inputs)) {
      if (src.from === 'initial') {
        resolvedInputs[inputName] =
          src.key in initialValues ? initialValues[src.key] : defaultTypedValue(src.type, `initial.${src.key}`);
      } else {
        resolvedInputs[inputName] = outputs[src.stepId]?.[src.outputKey];
      }
    }

    executedSteps.push(step.id);

    if (step.kind === 'human_gate' && input.gateDecisions?.[step.id]) {
      outputs[step.id] = input.gateDecisions[step.id]!;
    } else if (input.onStepExecute) {
      outputs[step.id] = input.onStepExecute(step, resolvedInputs);
    } else {
      const produced: Record<string, unknown> = {};
      for (const [outKey, outType] of Object.entries(step.outputs)) {
        produced[outKey] = defaultTypedValue(outType, `${step.id}.${outKey}`);
      }
      outputs[step.id] = produced;
    }
  }

  return {
    status: 'completed',
    executedSteps,
    outputs,
  };
}
