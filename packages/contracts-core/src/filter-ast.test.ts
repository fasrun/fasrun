import { it, expect } from 'vitest';
import { evaluateFilterAst, SafeFilterASTSchema, validateFilterAst } from './filter-ast.js';
it('bounds filter complexity and restricts direct fields', () => {
  const leaf = { field: 'a', op: 'gte', value: 1 };
  const ast = validateFilterAst({ and: [leaf, { not: { or: [{ field: 'b', op: 'exists' }] } }] }, ['a', 'b']);
  expect(evaluateFilterAst(ast, { a: 2 })).toBe(true);
  expect(evaluateFilterAst(ast, { a: '2' })).toBe(false);
  expect(() => validateFilterAst(leaf, ['b'])).toThrow();
  for (const input of [{ ...leaf, field: 'a.b' }, { not: ast }, { and: Array(33).fill(leaf) }, { ...leaf, op: 'eval' }])
    expect(SafeFilterASTSchema.safeParse(input).success).toBe(false);
});
