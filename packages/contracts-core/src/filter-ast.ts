import { z } from 'zod';
const scalar = z.union([z.string().max(4096), z.number().finite(), z.boolean(), z.null()]);
const field = z
  .string()
  .regex(/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/)
  .refine((s) => !['__proto__', 'prototype', 'constructor'].includes(s));
const leaf = z.union([
  z.strictObject({ field, op: z.enum(['eq', 'neq']), value: scalar }),
  z.strictObject({ field, op: z.enum(['in', 'not_in']), value: z.array(scalar).max(256) }),
  z.strictObject({ field, op: z.enum(['gte', 'lte']), value: z.union([z.string().max(4096), z.number().finite()]) }),
  z.strictObject({ field, op: z.literal('contains'), value: z.string().max(4096) }),
  z.strictObject({ field, op: z.literal('exists'), value: z.boolean().optional() }),
]);
export type SafeFilterAST =
  z.infer<typeof leaf> | { and: SafeFilterAST[] } | { or: SafeFilterAST[] } | { not: SafeFilterAST };
// Bound recursion before descending, including malformed inputs and cyclic objects.
function valid(input: unknown, allowed?: ReadonlySet<string>): input is SafeFilterAST {
  let count = 0;
  function visit(n: unknown, depth: number): boolean {
    if (depth > 4 || !n || typeof n !== 'object' || Array.isArray(n)) return false;
    if (Object.getPrototypeOf(n) !== Object.prototype && Object.getPrototypeOf(n) !== null) return false;
    const keys = Object.keys(n);
    if (keys.some((key) => !Object.hasOwn(Object.getOwnPropertyDescriptor(n, key)!, 'value'))) return false;
    const group = keys[0];
    if (keys.length === 1 && group) {
      const v = (n as Record<string, unknown>)[group];
      if (group === 'not') return visit(v, depth + 1);
      if (group === 'and' || group === 'or')
        return (
          Array.isArray(v) && v.length > 0 && v.length <= 32 && Array.from(v).every((child) => visit(child, depth + 1))
        );
    }
    if (++count > 32 || !Object.hasOwn(n, 'field') || !Object.hasOwn(n, 'op')) return false;
    const parsed = leaf.safeParse(n);
    return parsed.success && (!allowed || allowed.has(parsed.data.field));
  }
  return visit(input, 1);
}
export const SafeFilterASTSchema = z.custom<SafeFilterAST>(
  (v) => valid(v),
  'Invalid filter or exceeded depth/condition limit',
);
export function validateFilterAst(ast: unknown, allowedFields: readonly string[] | ReadonlySet<string>): SafeFilterAST {
  if (!valid(ast, new Set(allowedFields))) throw new Error('Invalid filter or undeclared field');
  return ast;
}
export function evaluateFilterAst(ast: SafeFilterAST, record: Readonly<Record<string, unknown>>): boolean {
  function matches(n: SafeFilterAST): boolean {
    if ('and' in n) return n.and.every(matches);
    if ('or' in n) return n.or.some(matches);
    if ('not' in n) return !matches(n.not);
    const v = Object.getOwnPropertyDescriptor(record, n.field)?.value as unknown;
    if (n.op === 'exists') return (v !== undefined && v !== null) === (n.value ?? true);
    if (v === undefined) return false;
    switch (n.op) {
      case 'eq':
        return v === n.value;
      case 'neq':
        return v !== n.value;
      case 'contains':
        return (typeof v === 'string' || Array.isArray(v)) && v.includes(n.value);
      case 'in':
      case 'not_in':
        return n.value.some((x) => x === v) === (n.op === 'in');
      case 'gte':
      case 'lte':
        return (
          (typeof v === 'string' || typeof v === 'number') &&
          typeof v === typeof n.value &&
          (n.op === 'gte' ? v >= n.value : v <= n.value)
        );
    }
  }
  return matches(SafeFilterASTSchema.parse(ast));
}

export const FILTER_FIELDS = {
  works: ['status', 'workType', 'repo', 'teamId', 'source', 'priority', 'createdBy', 'hasAutopilot'],
  audit: ['action', 'actorId', 'category', 'riskLevel', 'source', 'teamId', 'requestId', 'createdAt'],
} as const;
export function parseViewFilter(value: unknown, target: keyof typeof FILTER_FIELDS): SafeFilterAST {
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  if (!raw || new TextEncoder().encode(raw).length > 8192) throw new Error('Invalid filter size');
  return validateFilterAst(typeof value === 'string' ? JSON.parse(raw) : value, FILTER_FIELDS[target]);
}
