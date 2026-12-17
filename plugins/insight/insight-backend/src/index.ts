export type {
  InsightQueryService,
  M5InsightService,
  PersonalInsightScopeContext,
  ProductTelemetryService,
  UsageInsightScopeContext,
  UsageInsightService,
  WorkFeedbackTargetInfo,
} from '@fasrun/plugin-insight-node';
export {
  registerInsightRoutes,
  type RegisterInsightRoutesOptions,
  type ResolveAllowedObserveTeamsFn,
  type ResolvePersonalInsightScopeFn,
  type ResolveUsageInsightScopeFn,
} from './application/insight-routes.js';
export {
  createM5InsightService,
  type CreateM5InsightServiceOptions,
  type ResolveWorkFeedbackTargetFn,
} from './application/m5-insight-service.js';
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
  attachProductEventSubscriber,
  createDefaultFetchTransport,
  createProductTelemetryService,
  pseudonymizeIdentifier,
  type CreateProductTelemetryServiceOptions,
  type TelemetryHttpTransport,
  type TelemetryTransportRequest,
  type TelemetryTransportResult,
} from './application/product-telemetry-service.js';
export {
  createUsageInsightService,
  type CreateUsageInsightServiceOptions,
} from './application/usage-insight-service.js';
export {
  createM5InsightRepository,
  type M5InsightRepository,
  type UpsertUsageAttributionDailyInput,
  type UpsertWorkFeedbackInput,
} from './infrastructure/m5-insight-repository.js';
export {
  createPostgresInsightTelemetryStore,
  type PostgresInsightTelemetryStore,
} from './infrastructure/insight-repository.js';
export {
  createProductTelemetryRepository,
  type ProductTelemetryRepository,
} from './infrastructure/product-telemetry-repository.js';
export {
  createUsageInsightRepository,
  type UpsertDailyRollupInput,
  type UsageInsightRepository,
} from './infrastructure/usage-repository.js';
export { insightPlugin as default, insightPlugin } from './starter/plugin.js';
