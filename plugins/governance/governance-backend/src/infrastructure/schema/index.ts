// Tables of the governance plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { auditEvent } from './audit-event.js';
export { governanceSchema } from './schema.js';

/** Migration-check table exceptions: audit_event is append-only (no updated_at or version column). */
export const tableExceptions = {
  audit_event: { appendOnly: true },
} as const;
