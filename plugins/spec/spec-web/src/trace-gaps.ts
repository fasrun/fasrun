import type { SpecDriftFindingView, SpecRequirementItem } from './types.js';

// A scan can report a trace gap per scenario or group an entire requirement.
export function traceGaps(spec: SpecRequirementItem, open: readonly SpecDriftFindingView[]) {
  const missing = spec.scenarios.filter((sc) =>
    sc.traceStatus ? ['missing', 'failing'].includes(sc.traceStatus) : !sc.tracedTestIds.length,
  );
  const reported = new Set(open.filter((d) => d.sourceKind === 'missing_test_trace').map((d) => d.scenarioId ?? null));
  const gaps = reported.has(null) ? [] : missing.filter((sc) => !reported.has(sc.id));
  return { missing, gaps };
}
