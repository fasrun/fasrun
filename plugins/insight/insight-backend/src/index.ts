export type { InsightQueryService } from '@fasrun/plugin-insight-node';
export {
  registerInsightRoutes,
  type RegisterInsightRoutesOptions,
  type ResolveAllowedObserveTeamsFn,
} from './application/insight-routes.js';
export {
  aggregateTraceUsage,
  buildSpanTree,
  createInsightQueryService,
  type CreateInsightQueryServiceOptions,
  type ListTraceAuditEventsFn,
} from './application/insight-service.js';
export {
  createJaegerV3HttpAdapter,
  parseJaegerV3Spans,
  type CreateJaegerV3HttpAdapterOptions,
  type JaegerV3HttpAdapter,
} from './application/jaeger-adapter.js';
export {
  createPostgresInsightTelemetryStore,
  type PostgresInsightTelemetryStore,
} from './infrastructure/insight-repository.js';
export { insightPlugin as default, insightPlugin } from './starter/plugin.js';
