import { describe, expect, it } from 'vitest';
import {
  matchWorkflowTemplate,
  STANDARD_PROCESS_TEMPLATES,
  type WorkflowMatchContext,
  type WorkflowTemplate,
} from './index.js';

const templates = STANDARD_PROCESS_TEMPLATES.map((t) => ({ ...t, id: t.templateKey, isBuiltinDefault: true }));
const route = (ctx: WorkflowMatchContext) => matchWorkflowTemplate(templates, ctx);
describe('TC-WF-001 deterministic workflow routing', () => {
  it.each<[WorkflowMatchContext, string]>([
    [{ workType: 'maintenance', specLevel: 'small' }, 'small-change'],
    [{ workType: 'bug', specLevel: 'standard' }, 'standard-bugfix'],
    [{ workType: 'feature', specLevel: 'standard' }, 'three-layer-feature'],
    [{ workType: 'feature', repoCount: 2 }, 'three-layer-feature'],
    [{ workType: 'feature', estimatedDays: 3 }, 'three-layer-feature'],
    [{ workType: 'exploration', missingExpected: true }, 'clarify-first'],
    [{ workType: 'bug', missingReproduction: true }, 'clarify-first'],
    [{ workType: 'maintenance', source: 'scan', severity: 'critical' }, 'dependency-security-fix'],
  ])('matches %o', (ctx, id) => {
    expect(route({ ...ctx, repoFallbackWorkflowId: 'clarify-first' })).toMatchObject({
      matched: { id },
      fallbackUsed: false,
    });
  });
  it('requires all groups, excludes bots and incompatible work types', () => {
    for (const ctx of [{ isBot: true }, { severity: 'low' }, { source: 'github' }]) {
      expect(route({ workType: 'maintenance', source: 'scan', severity: 'high', ...ctx }).fallbackUsed).toBe(true);
    }
    expect(route({ workType: 'bug', repoCount: 2, specLevel: 'small' }).fallbackUsed).toBe(true);
    expect(route({ workType: 'exploration', specLevel: 'small' }).fallbackUsed).toBe(true);
  });
  it('ranks specificity, custom revisions, stable ties and weak candidates', () => {
    const conditions = [{ type: 'all', rules: ['feature', 'standard'] }];
    const base = { name: 'custom', conditions };
    const candidates: WorkflowTemplate[] = [
      { name: 'weak' },
      ...templates,
      base,
      { ...base, name: 'second' },
      {
        ...base,
        name: 'special',
        conditions: [...conditions, { type: 'none', rules: ['bot'] }],
        isBuiltinDefault: true,
      },
    ];
    const result = matchWorkflowTemplate(candidates, { workType: 'feature', specLevel: 'standard' });
    expect(result.candidates.map((t) => t.name)).toEqual([
      'special',
      'custom',
      'second',
      '新功能（三层规格）',
      'weak',
      '自举研发（双执行器）',
    ]);
    expect(result.matchedRules).toEqual(['feature', 'standard', 'bot']);
    expect(result.reason).toContain('排除');
  });
  it('honors valid fallback IDs only after rules, then uses organization defaults', () => {
    const ctx = {
      workType: 'feature',
      repoFallbackWorkflowId: 'small-change',
      orgFallbackWorkflowKey: 'clarify-first',
    } as const;
    expect(route(ctx)).toMatchObject({ matched: { id: 'small-change' }, fallbackUsed: true, matchedRules: [] });
    expect(route({ ...ctx, repoFallbackWorkflowId: 'missing' }).matched?.id).toBe('clarify-first');
    expect(route({ workType: 'feature' }).matched?.id).toBe('three-layer-feature');
    expect(matchWorkflowTemplate([], ctx).matched).toBeNull();
  });
});
