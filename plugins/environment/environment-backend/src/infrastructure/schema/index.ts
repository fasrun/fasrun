// Tables of the environment plugin live only in its own schema (tech plan 2.1); row types stay in this layer.
export { executionEnvTemplate, executionNode, executionRun, nodeCertificateRevocation } from './core.js';
export { environmentSchema } from './schema.js';

/** Migration-check table exceptions: node_certificate_revocation is append-only (SF-6 D-1). */
export const tableExceptions = {
  node_certificate_revocation: { appendOnly: true },
} as const;
