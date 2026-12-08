// Declarative deterministic condition expressions (SF-5 T004, D-10, R-orchestration-002.S2).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import { z } from 'zod';

export const MAX_CONDITION_DEPTH = 5;

export interface ConditionLeaf {
  readonly condition: string;
  readonly version?: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

export type ConditionGroup =
  | { readonly must: readonly ConditionNode[] }
  | { readonly should: readonly ConditionNode[] }
  | { readonly must_not: readonly ConditionNode[] };

export type ConditionNode = ConditionLeaf | ConditionGroup;

/** Root of a declarative condition expression: strictly one boolean operator (`must` | `should` | `must_not`). */
export type ConditionExpression = ConditionGroup;

const CONDITION_KEY_RE = /^[a-z][a-z0-9_.-]*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

export const ConditionLeafSchema = z
  .object({
    condition: z.string().regex(CONDITION_KEY_RE, 'Condition catalog key must match /^[a-z][a-z0-9_.-]*$/'),
    version: z.string().regex(SEMVER_RE, 'Condition version must be semver x.y.z').optional(),
    params: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

function isConditionLeaf(node: unknown): node is ConditionLeaf {
  return typeof node === 'object' && node !== null && 'condition' in node;
}

function getGroupOperator(node: ConditionGroup): {
  op: 'must' | 'should' | 'must_not';
  children: readonly ConditionNode[];
} {
  if ('must' in node) return { op: 'must', children: node.must };
  if ('should' in node) return { op: 'should', children: node.should };
  return { op: 'must_not', children: node.must_not };
}

/** Validates structure and maximum nesting depth (<= 5) of a condition expression. */
export function validateConditionExpression(input: unknown): ConditionExpression {
  function validateGroup(node: unknown, depth: number, path: string): ConditionGroup {
    if (depth > MAX_CONDITION_DEPTH) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Condition expression at ${path} exceeds maximum nesting depth of ${MAX_CONDITION_DEPTH}`,
        { path, depth, maxDepth: MAX_CONDITION_DEPTH, problemCode: 'orchestration.condition_depth_exceeded' },
      );
    }
    if (typeof node !== 'object' || node === null || Array.isArray(node)) {
      throw new FasrunError(ErrorCodes.VALIDATION_FAILED, `Expected condition group object at ${path}`, {
        path,
        problemCode: 'orchestration.invalid_condition',
      });
    }
    const keys = Object.keys(node);
    const opKeys = keys.filter((k) => k === 'must' || k === 'should' || k === 'must_not');
    if (keys.length !== 1 || opKeys.length !== 1) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Condition group at ${path} must have exactly one root operator (must | should | must_not), got [${keys.join(', ')}]`,
        { path, keys, problemCode: 'orchestration.invalid_condition' },
      );
    }
    const op = opKeys[0] as 'must' | 'should' | 'must_not';
    const rawChildren = (node as Record<string, unknown>)[op];
    if (!Array.isArray(rawChildren) || rawChildren.length === 0) {
      throw new FasrunError(
        ErrorCodes.VALIDATION_FAILED,
        `Condition group "${op}" at ${path} must be a non-empty array`,
        { path, op, problemCode: 'orchestration.invalid_condition' },
      );
    }

    const parsedChildren: ConditionNode[] = rawChildren.map((child, idx) => {
      const childPath = `${path}.${op}[${idx}]`;
      if (isConditionLeaf(child)) {
        const res = ConditionLeafSchema.safeParse(child);
        if (!res.success) {
          throw new FasrunError(
            ErrorCodes.VALIDATION_FAILED,
            `Invalid condition leaf at ${childPath}: ${res.error.issues.map((i) => i.message).join('; ')}`,
            { path: childPath, problemCode: 'orchestration.invalid_condition' },
          );
        }
        return res.data as ConditionLeaf;
      }
      return validateGroup(child, depth + 1, childPath);
    });

    if (op === 'must') return { must: parsedChildren };
    if (op === 'should') return { should: parsedChildren };
    return { must_not: parsedChildren };
  }

  return validateGroup(input, 1, '$');
}

export const ConditionExpressionSchema: z.ZodType<ConditionExpression> = z.custom<ConditionExpression>(
  (val) => {
    try {
      validateConditionExpression(val);
      return true;
    } catch {
      return false;
    }
  },
  { message: `Invalid condition expression (single root must|should|must_not, max depth ${MAX_CONDITION_DEPTH})` },
);

export type ConditionResolver = (
  key: string,
  version?: string,
) => ((params: Readonly<Record<string, unknown>>, context: Readonly<Record<string, unknown>>) => boolean) | undefined;

/** Deterministically evaluates a validated condition expression against `context` using registered condition evaluators. */
export function evaluateConditionExpression(
  expression: ConditionExpression,
  context: Readonly<Record<string, unknown>>,
  resolver: ConditionResolver,
): boolean {
  const validated = validateConditionExpression(expression);

  function evalNode(node: ConditionNode): boolean {
    if (isConditionLeaf(node)) {
      const evaluator = resolver(node.condition, node.version);
      if (!evaluator) {
        throw new FasrunError(
          ErrorCodes.VALIDATION_FAILED,
          `Unregistered condition "${node.condition}"${node.version ? `@${node.version}` : ''}`,
          {
            condition: node.condition,
            ...(node.version ? { version: node.version } : {}),
            problemCode: 'orchestration.unknown_condition',
          },
        );
      }
      return Boolean(evaluator(node.params ?? {}, context));
    }

    const { op, children } = getGroupOperator(node);
    if (op === 'must') {
      return children.every((child) => evalNode(child));
    }
    if (op === 'should') {
      return children.some((child) => evalNode(child));
    }
    return children.every((child) => !evalNode(child));
  }

  return evalNode(validated);
}
