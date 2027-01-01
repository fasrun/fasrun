// Tables of the orchestration plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { controlFlowVersion, dataObject, stepRun, work, workDiscussionLink } from './core.js';
export { planCache } from './plan-cache.js';
export { proactiveRuleRun, proactiveObservation, proactivePolicy, proactiveRule } from './proactive-work.js';
export { mergeAutoRule, mergeRiskAssessment } from './risk-merge.js';
export { scheduleRule } from './schedule-rule.js';
export { orchestrationSchema } from './schema.js';

/** Migration-check table exceptions: control_flow_version and data_object are append-only (SF-5 D-12). */
export const tableExceptions = {
  control_flow_version: { appendOnly: true },
  data_object: { appendOnly: true },
} as const;
export { teamExecutionPolicy } from './team-execution-policy.js';
export * from './organization-execution-policy.js';
