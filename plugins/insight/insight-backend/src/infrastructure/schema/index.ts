export { insightSchema } from './schema.js';
export { usageAttributionDaily, workFeedback } from './m5-insight.js';
export { metricSample, telemetryLog, traceSpan } from './telemetry.js';
export {
  hoursBaseline,
  productEvent,
  telemetryConfig,
  telemetryReport,
  usageDailyRollup,
} from './usage-and-telemetry.js';

/**
 * Migration-check table exceptions (SF-8 T007, D-7, R-insight-004):
 * - product_event: append-only (no updated_at / version; UPDATE/DELETE blocked by trigger)
 * - telemetry_config / telemetry_report: platform-level tables without org_id or tenant RLS
 */
export const tableExceptions = {
  product_event: { appendOnly: true },
  telemetry_config: { platformLevel: true },
  telemetry_report: { platformLevel: true },
} as const;
