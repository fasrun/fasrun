// Tables of the governance plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { auditEvent } from './audit-event.js';
export { budgetPolicy, budgetRelease } from './budget-policy.js';
export { pluginConfig, pluginInstallation, pluginReviewRequest, pluginTrustedPublisher } from './plugin-governance.js';
export { governanceSchema } from './schema.js';
export { securityPolicy, securityPolicyProposal } from './security-policy.js';

/**
 * Migration-check table exceptions:
 * - audit_event: append-only (no updated_at or version column)
 * - plugin_trusted_publisher: platform-level trusted publisher allowlist without org_id or tenant RLS
 */
export const tableExceptions = {
  audit_event: { appendOnly: true },
  plugin_trusted_publisher: { platformLevel: true },
} as const;
export { domainEventOutbox } from './domain_event_outbox.js';
export * from './tasks.js';
