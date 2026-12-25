// Five deterministic pre-execution validations for declarative control-flow plans (SF-5 T010, D-11, R-orchestration-003, TC-CF-006, TC-CF-007).
import {
  PlanDocumentSchema,
  type ConditionExpression,
  type ConditionNode,
  type PlanDocument,
  type PlanStep,
} from '@fasrun/plugin-orchestration-common';
import type { StepCatalogEntry } from '@fasrun/plugin-orchestration-node';

export type PlanValidationCategory = 'structure' | 'permission' | 'budget' | 'spec_coverage' | 'gate';

export interface PlanValidationIssue {
  readonly category: PlanValidationCategory;
  readonly code: string;
  readonly message: string;
  readonly stepId?: string;
}

export interface StepCatalogLookup {
  getStep(key: string, version?: string): Pick<StepCatalogEntry, 'kind' | 'requiredPermissions'> | undefined;
}

export interface ConditionCatalogLookup {
  getCondition(key: string, version?: string): unknown;
}

export interface PlanBudgetContext {
  readonly remainingCents: number;
  readonly hardCapCents: number;
}

export interface PlanValidationContext {
  readonly stepCatalog: StepCatalogLookup;
  readonly conditionCatalog?: ConditionCatalogLookup;
  readonly grantedPermissions: readonly string[];
  /** Path prefixes or glob-like patterns excluded by organization content policy (e.g. ".env", "secrets/", "*.pem"). */
  readonly excludedPaths?: readonly string[];
  readonly budget: PlanBudgetContext;
  /** Required task identifiers from the confirmed spec task layer when `plan.phase === 'execution'`. */
  readonly specTasks?: readonly string[];
  /** Human gate roles mandated by the workflow and separation-of-duties policy. */
  readonly requiredGateRoles?: readonly string[];
  /** Recognised gate role identifiers; defaults to Fasrun's 14 built-in roles + 6 dynamic principal domains. */
  readonly validGateRoles?: readonly string[];
}

export type PlanValidationResult =
  | {
      readonly valid: true;
      readonly topologicalOrder: readonly string[];
      readonly estimatedTotalCostCents: number;
      readonly issues: readonly [];
    }
  | {
      readonly valid: false;
      readonly estimatedTotalCostCents: number;
      readonly issues: readonly PlanValidationIssue[];
    };

/** Hardcoded approval/release permissions that an agent step may never request (D-6, R-identity-005). */
const AGENT_FORBIDDEN_APPROVAL_PERMISSIONS = new Set<string>([
  'spec.approve_requirements',
  'spec.approve_design',
  'pr.review',
  'pr.merge',
  'ci.release',
  'budget.release',
  'policy.confirm',
  'plugin.security_review',
  'plugin.approve',
  'platform.upgrade',
]);

export const DEFAULT_VALID_GATE_ROLES: ReadonlySet<string> = new Set<string>([
  'platform_admin',
  'platform_auditor',
  'org_admin',
  'budget_admin',
  'security_admin',
  'env_template_admin',
  'operator',
  'team_lead',
  'member',
  'viewer',
  'requirement_reviewer',
  'design_reviewer',
  'merge_approver',
  'machine_owner',
  'trigger',
  'independent_reviewer',
  'subscriber',
]);

function collectConditionLeaves(expr: ConditionExpression): Array<{ key: string; version?: string }> {
  const leaves: Array<{ key: string; version?: string }> = [];
  const visit = (node: ConditionNode): void => {
    if ('condition' in node) {
      leaves.push({ key: node.condition, ...(node.version ? { version: node.version } : {}) });
      return;
    }
    const children = 'must' in node ? node.must : 'should' in node ? node.should : node.must_not;
    for (const child of children) visit(child);
  };
  visit(expr);
  return leaves;
}

/** Matches a file path against an organization content-exclusion pattern (exact, prefix/, or *.ext). */
export function matchesExcludedPath(targetPath: string, pattern: string): boolean {
  const normalizedTarget = targetPath.replace(/^\/+/, '');
  const normalizedPattern = pattern.replace(/^\/+/, '');
  if (!normalizedPattern) return false;
  if (normalizedTarget === normalizedPattern) return true;
  if (normalizedPattern.endsWith('/')) {
    return normalizedTarget.startsWith(normalizedPattern) || normalizedTarget.includes(`/${normalizedPattern}`);
  }
  if (normalizedPattern.startsWith('*.')) {
    return normalizedTarget.endsWith(normalizedPattern.slice(1));
  }
  return normalizedTarget.startsWith(`${normalizedPattern}/`) || normalizedTarget.endsWith(`/${normalizedPattern}`);
}

/** Computes Kahn topological order; returns cycle member step IDs when a cycle exists. */
function kahnTopologicalSort(steps: readonly PlanStep[]): {
  readonly order: readonly string[];
  readonly cyclicStepIds: readonly string[];
} {
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  const stepIds = new Set(steps.map((s) => s.id));

  for (const step of steps) {
    inDegree.set(step.id, 0);
    dependents.set(step.id, []);
  }
  for (const step of steps) {
    const uniqueDeps = new Set(step.dependsOn);
    for (const dep of uniqueDeps) {
      if (!stepIds.has(dep)) continue;
      dependents.get(dep)!.push(step.id);
      inDegree.set(step.id, (inDegree.get(step.id) ?? 0) + 1);
    }
  }

  // Deterministic queue ordering by step ID so topological order is 100% reproducible.
  const ready = [...inDegree.entries()]
    .filter(([, deg]) => deg === 0)
    .map(([id]) => id)
    .sort();
  const order: string[] = [];

  while (ready.length > 0) {
    const current = ready.shift()!;
    order.push(current);
    const nexts = [...(dependents.get(current) ?? [])].sort();
    for (const nextId of nexts) {
      const updated = (inDegree.get(nextId) ?? 0) - 1;
      inDegree.set(nextId, updated);
      if (updated === 0) {
        ready.push(nextId);
        ready.sort();
      }
    }
  }

  if (order.length < steps.length) {
    const orderedSet = new Set(order);
    const cyclicStepIds = steps
      .map((s) => s.id)
      .filter((id) => !orderedSet.has(id))
      .sort();
    return { order: [], cyclicStepIds };
  }
  return { order, cyclicStepIds: [] };
}

/** Computes strict transitive ancestor sets for every step in an acyclic DAG. */
function computeAncestors(steps: readonly PlanStep[], topoOrder: readonly string[]): Map<string, Set<string>> {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const ancestors = new Map<string, Set<string>>();
  for (const id of topoOrder) {
    const step = byId.get(id)!;
    const set = new Set<string>();
    for (const depId of step.dependsOn) {
      set.add(depId);
      const depAncestors = ancestors.get(depId);
      if (depAncestors) {
        for (const a of depAncestors) set.add(a);
      }
    }
    ancestors.set(id, set);
  }
  return ancestors;
}

/** Computes worst-case monetary cost of one step (agent steps multiplied by 1 + maxRetries; personal subscription = 0). */
export function computeStepBudgetCostCents(step: PlanStep): number {
  if (step.usesPersonalSubscription) return 0;
  const base = step.estimatedCostCents ?? 0;
  if (step.kind === 'agent') {
    const maxRetries = step.retry?.maxRetries ?? 0;
    return base * (1 + maxRetries);
  }
  return base;
}

/**
 * Pure deterministic pre-execution plan validator running all 5 mandatory checks (D-11, R-orchestration-003):
 * 1. Structure (schema, catalog existence, DAG acyclicity, strict ancestor inputs + type match, bounded retries, conditions)
 * 2. Permission (authorization record grants, agent approval prohibition, content exclusion paths)
 * 3. Budget (accumulated cost with `1 + maxRetries` against remaining budget and hard cap; personal subscriptions = 0)
 * 4. Spec coverage (for `execution` phase: bidirectional task <-> step coverage)
 * 5. Human gate (required workflow/SoD gates present, valid roles, positive timeoutSeconds)
 */
export function validatePlan(rawPlan: unknown, ctx: PlanValidationContext): PlanValidationResult {
  const issues: PlanValidationIssue[] = [];

  const parsed = PlanDocumentSchema.safeParse(rawPlan);
  if (!parsed.success) {
    const rawSteps =
      rawPlan && typeof rawPlan === 'object' && Array.isArray((rawPlan as { steps?: unknown }).steps)
        ? ((rawPlan as { steps: unknown[] }).steps as Array<{ id?: unknown }>)
        : [];
    for (const zIssue of parsed.error.issues) {
      const path = zIssue.path;
      let stepId: string | undefined;
      if (path[0] === 'steps' && typeof path[1] === 'number') {
        const candidate = rawSteps[path[1]]?.id;
        if (typeof candidate === 'string' && candidate.length > 0) stepId = candidate;
      }
      const isGatePath = path[0] === 'steps' && path[2] === 'gate';
      issues.push({
        category: isGatePath ? 'gate' : 'structure',
        code: isGatePath ? 'gate.invalid_config' : 'structure.schema_invalid',
        message: `${path.join('.') || 'plan'}: ${zIssue.message}`,
        ...(stepId ? { stepId } : {}),
      });
    }
    return { valid: false, estimatedTotalCostCents: 0, issues };
  }

  const plan: PlanDocument = parsed.data;
  const stepById = new Map<string, PlanStep>();
  const catalogEntries = new Map<string, Pick<StepCatalogEntry, 'kind' | 'requiredPermissions'>>();

  // -------------------------------------------------------------------------
  // 1. Structure check
  // -------------------------------------------------------------------------
  for (const step of plan.steps) {
    if (stepById.has(step.id)) {
      issues.push({
        category: 'structure',
        code: 'structure.duplicate_step_id',
        stepId: step.id,
        message: `Duplicate step id "${step.id}"`,
      });
    } else {
      stepById.set(step.id, step);
    }

    const entry = ctx.stepCatalog.getStep(step.catalogKey, step.catalogVersion);
    if (!entry) {
      issues.push({
        category: 'structure',
        code: 'structure.unknown_catalog_step',
        stepId: step.id,
        message: `Step "${step.id}" references unregistered catalog entry "${step.catalogKey}@${step.catalogVersion}"`,
      });
    } else {
      catalogEntries.set(step.id, entry);
      if (entry.kind !== step.kind) {
        issues.push({
          category: 'structure',
          code: 'structure.catalog_kind_mismatch',
          stepId: step.id,
          message: `Step "${step.id}" kind "${step.kind}" does not match catalog kind "${entry.kind}"`,
        });
      }
    }

    if (step.condition && ctx.conditionCatalog) {
      for (const leaf of collectConditionLeaves(step.condition)) {
        if (!ctx.conditionCatalog.getCondition(leaf.key, leaf.version)) {
          issues.push({
            category: 'structure',
            code: 'structure.unknown_condition',
            stepId: step.id,
            message: `Step "${step.id}" references unregistered condition "${leaf.key}"`,
          });
        }
      }
    }
  }

  // Validate dependency references exist and have no self-loops
  for (const step of plan.steps) {
    for (const depId of step.dependsOn) {
      if (depId === step.id) {
        issues.push({
          category: 'structure',
          code: 'structure.self_dependency',
          stepId: step.id,
          message: `Step "${step.id}" cannot depend on itself`,
        });
      } else if (!stepById.has(depId)) {
        issues.push({
          category: 'structure',
          code: 'structure.missing_dependency',
          stepId: step.id,
          message: `Step "${step.id}" depends on unknown step "${depId}"`,
        });
      }
    }
  }

  // DAG acyclicity via Kahn's algorithm
  const uniqueSteps = [...stepById.values()];
  const { order: topoOrder, cyclicStepIds } = kahnTopologicalSort(uniqueSteps);
  if (cyclicStepIds.length > 0) {
    for (const stepId of cyclicStepIds) {
      issues.push({
        category: 'structure',
        code: 'structure.cycle_detected',
        stepId,
        message: `Step "${stepId}" participates in a dependency cycle`,
      });
    }
  } else {
    // Strict ancestor input provenance and output-to-input type compatibility
    const ancestorsByStep = computeAncestors(uniqueSteps, topoOrder);
    for (const step of uniqueSteps) {
      const ancestors = ancestorsByStep.get(step.id) ?? new Set<string>();
      for (const [inputName, source] of Object.entries(step.inputs)) {
        if (source.from === 'initial') {
          const initialType = plan.initialInputs[source.key];
          if (!initialType) {
            issues.push({
              category: 'structure',
              code: 'structure.missing_initial_input',
              stepId: step.id,
              message: `Step "${step.id}" input "${inputName}" references undeclared initial input "${source.key}"`,
            });
          } else if (initialType !== source.type) {
            issues.push({
              category: 'structure',
              code: 'structure.input_type_mismatch',
              stepId: step.id,
              message: `Step "${step.id}" input "${inputName}" expects type "${source.type}" but initial input "${source.key}" has type "${initialType}"`,
            });
          }
        } else {
          const producer = stepById.get(source.stepId);
          if (!producer) {
            issues.push({
              category: 'structure',
              code: 'structure.input_step_missing',
              stepId: step.id,
              message: `Step "${step.id}" input "${inputName}" references unknown step "${source.stepId}"`,
            });
          } else if (!ancestors.has(source.stepId)) {
            issues.push({
              category: 'structure',
              code: 'structure.input_not_ancestor',
              stepId: step.id,
              message: `Step "${step.id}" input "${inputName}" references non-ancestor step "${source.stepId}"`,
            });
          } else {
            const producedType = producer.outputs[source.outputKey];
            if (!producedType) {
              issues.push({
                category: 'structure',
                code: 'structure.input_output_missing',
                stepId: step.id,
                message: `Step "${step.id}" input "${inputName}" references undeclared output "${source.outputKey}" on ancestor "${source.stepId}"`,
              });
            } else if (producedType !== source.type) {
              issues.push({
                category: 'structure',
                code: 'structure.input_type_mismatch',
                stepId: step.id,
                message: `Step "${step.id}" input "${inputName}" expects type "${source.type}" but "${source.stepId}.${source.outputKey}" produces "${producedType}"`,
              });
            }
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. Permission & content-exclusion check
  // -------------------------------------------------------------------------
  const grantedSet = new Set(ctx.grantedPermissions);
  const excludedPaths = ctx.excludedPaths ?? [];

  for (const step of uniqueSteps) {
    const entry = catalogEntries.get(step.id);
    const requiredPerms = new Set([...step.requiredPermissions, ...(entry?.requiredPermissions ?? [])]);
    for (const perm of requiredPerms) {
      if (step.kind === 'agent' && AGENT_FORBIDDEN_APPROVAL_PERMISSIONS.has(perm)) {
        issues.push({
          category: 'permission',
          code: 'permission.agent_approval_forbidden',
          stepId: step.id,
          message: `Agent step "${step.id}" cannot request approval permission "${perm}"`,
        });
      }
      if (!grantedSet.has(perm)) {
        issues.push({
          category: 'permission',
          code: 'permission.not_granted',
          stepId: step.id,
          message: `Step "${step.id}" requires permission "${perm}" not present in authorization record`,
        });
      }
    }

    if (step.kind === 'agent' && step.dataScope) {
      if (step.dataScope.allowExcluded === true) {
        issues.push({
          category: 'permission',
          code: 'permission.excluded_data_forbidden',
          stepId: step.id,
          message: `Agent step "${step.id}" cannot set dataScope.allowExcluded = true`,
        });
      }
      for (const path of step.dataScope.paths ?? []) {
        const hit = excludedPaths.find((pattern) => matchesExcludedPath(path, pattern));
        if (hit) {
          issues.push({
            category: 'permission',
            code: 'permission.excluded_path_in_scope',
            stepId: step.id,
            message: `Agent step "${step.id}" dataScope path "${path}" violates content-exclusion rule "${hit}"`,
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. Budget check
  // -------------------------------------------------------------------------
  let estimatedTotalCostCents = 0;
  let remainingOverflowStepId: string | undefined;
  let hardCapOverflowStepId: string | undefined;

  for (const step of uniqueSteps) {
    const stepCost = computeStepBudgetCostCents(step);
    estimatedTotalCostCents += stepCost;
    if (remainingOverflowStepId === undefined && estimatedTotalCostCents > ctx.budget.remainingCents) {
      remainingOverflowStepId = step.id;
    }
    if (hardCapOverflowStepId === undefined && estimatedTotalCostCents > ctx.budget.hardCapCents) {
      hardCapOverflowStepId = step.id;
    }
  }

  if (estimatedTotalCostCents > ctx.budget.remainingCents) {
    issues.push({
      category: 'budget',
      code: 'budget.exceeds_remaining',
      ...(remainingOverflowStepId ? { stepId: remainingOverflowStepId } : {}),
      message: `Estimated cost ${String(estimatedTotalCostCents)} cents exceeds remaining budget ${String(ctx.budget.remainingCents)} cents`,
    });
  }
  if (estimatedTotalCostCents > ctx.budget.hardCapCents) {
    issues.push({
      category: 'budget',
      code: 'budget.exceeds_hard_cap',
      ...(hardCapOverflowStepId ? { stepId: hardCapOverflowStepId } : {}),
      message: `Estimated cost ${String(estimatedTotalCostCents)} cents exceeds mandatory hard cap ${String(ctx.budget.hardCapCents)} cents`,
    });
  }

  // -------------------------------------------------------------------------
  // 4. Spec coverage check (bidirectional for execution phase)
  // -------------------------------------------------------------------------
  if (plan.phase === 'execution') {
    const expectedTasks = new Set(ctx.specTasks ?? []);
    const coveredTasks = new Set<string>();

    for (const step of uniqueSteps) {
      const refs = [...(step.taskRefs ?? []), ...(step.taskRef ? [step.taskRef] : [])];
      for (const taskRef of refs) {
        if (!expectedTasks.has(taskRef)) {
          issues.push({
            category: 'spec_coverage',
            code: 'spec_coverage.unknown_task_ref',
            stepId: step.id,
            message: `Step "${step.id}" references unknown spec task "${taskRef}"`,
          });
        } else {
          coveredTasks.add(taskRef);
        }
      }
      if (!refs.length && step.kind === 'agent') {
        issues.push({
          category: 'spec_coverage',
          code: 'spec_coverage.missing_task_ref',
          stepId: step.id,
          message: `Execution-phase agent step "${step.id}" must reference a valid spec task`,
        });
      }
    }

    for (const taskId of expectedTasks) {
      if (!coveredTasks.has(taskId)) {
        issues.push({
          category: 'spec_coverage',
          code: 'spec_coverage.uncovered_task',
          message: `Confirmed spec task "${taskId}" is not covered by any step in the execution plan`,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5. Human gate check
  // -------------------------------------------------------------------------
  const validRoles = ctx.validGateRoles ? new Set(ctx.validGateRoles) : DEFAULT_VALID_GATE_ROLES;
  const coveredGateRoles = new Set<string>();

  for (const step of uniqueSteps) {
    if (step.kind !== 'human_gate') continue;
    if (!step.gate) {
      issues.push({
        category: 'gate',
        code: 'gate.missing_config',
        stepId: step.id,
        message: `Human gate step "${step.id}" must declare gate configuration with requiredRoles and positive timeoutSeconds`,
      });
      continue;
    }
    if (!Number.isInteger(step.gate.timeoutSeconds) || step.gate.timeoutSeconds <= 0) {
      issues.push({
        category: 'gate',
        code: 'gate.invalid_timeout',
        stepId: step.id,
        message: `Human gate step "${step.id}" must declare a positive integer timeoutSeconds`,
      });
    }
    for (const role of step.gate.requiredRoles) {
      if (!validRoles.has(role)) {
        issues.push({
          category: 'gate',
          code: 'gate.unknown_role',
          stepId: step.id,
          message: `Human gate step "${step.id}" declares unknown waiting role "${role}"`,
        });
      } else {
        coveredGateRoles.add(role);
      }
    }
  }

  for (const requiredRole of ctx.requiredGateRoles ?? []) {
    if (!coveredGateRoles.has(requiredRole)) {
      issues.push({
        category: 'gate',
        code: 'gate.required_gate_missing',
        message: `Required human gate for role "${requiredRole}" is missing from the plan`,
      });
    }
  }

  if (issues.length > 0) {
    return { valid: false, estimatedTotalCostCents, issues };
  }

  return {
    valid: true,
    topologicalOrder: topoOrder,
    estimatedTotalCostCents,
    issues: [],
  };
}
