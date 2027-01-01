import { z } from 'zod';
import { ExecutableGraphSchema, WorkflowGraphLimitsSchema } from '@fasrun/plugin-workflow-common';
import {
  ContentExclusionRuleSchema,
  ModelProviderRuleSchema,
  McpToolRuleSchema,
  NetworkEgressRuleSchema,
} from './security-policy.js';

// Only structural settings are portable. No hooks, literal inputs, repository bindings or user data.
const name = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[\p{L}\p{N} _.·()（）-]+$/u);
const id = z
  .string()
  .max(180)
  .regex(/^[\w.:-]+$/);
const team = { team: name };
export const portablePolicy = z.discriminatedUnion('category', [
  z.strictObject({
    category: z.literal('content_exclusion'),
    name,
    rulePayload: ContentExclusionRuleSchema.pick({ maxAutonomyLevel: true, excludedPaths: true }),
  }),
  z.strictObject({ category: z.literal('network_egress'), name, rulePayload: NetworkEgressRuleSchema }),
  z.strictObject({ category: z.literal('mcp_tool'), name, rulePayload: McpToolRuleSchema }),
  z.strictObject({ category: z.literal('model_provider'), name, rulePayload: ModelProviderRuleSchema }),
]);
const sections = z.strictObject({
  envTemplates: z
    .array(
      z.strictObject({
        name,
        templateVersion: id.max(40),
        timeoutSeconds: z.int().min(10).max(14400),
        executorChain: z
          .array(
            z.strictObject({ executor: z.enum(['claude-code', 'codex', 'agy']), maxAttempts: z.int().min(1).max(10) }),
          )
          .min(1)
          .max(32),
      }),
    )
    .max(200)
    .optional(),
  publishedWorkflows: z
    .array(z.strictObject({ ...team, name, graph: ExecutableGraphSchema, limits: WorkflowGraphLimitsSchema }))
    .max(100)
    .optional(),
  proactiveRules: z
    .array(
      z.strictObject({
        ...team,
        name,
        sourceSystem: id.max(80),
        priority: z.int().min(0).max(1000),
        autoMinConfidence: z.enum(['medium', 'high']),
        cooldownMinutes: z.int().min(0).max(43200),
        dailyLimit: z.int().min(1).max(500),
      }),
    )
    .max(500)
    .optional(),
  securityPolicyTemplates: z.array(portablePolicy).max(200).optional(),
  teamDashboardLayouts: z
    .array(
      z.strictObject({
        ...team,
        layout: z
          .array(z.strictObject({ id, wide: z.boolean() }))
          .max(100)
          .refine((a) => new Set(a.map((v) => v.id)).size === a.length),
      }),
    )
    .max(500)
    .optional(),
});
export const ConfigMigrationBundleSchema = z.strictObject({
  schemaVersion: z.literal(1),
  exportedAt: z.iso.datetime(),
  sourceOrgId: id,
  sections,
});
export type ConfigMigrationBundle = z.infer<typeof ConfigMigrationBundleSchema>;
export type BundleSections = ConfigMigrationBundle['sections'];
export const ConfigBundleDiffSchema = z.strictObject({
  added: z.array(z.string()),
  updated: z.array(z.string()),
  skipped: z.array(z.string()),
  requiresDualApproval: z.array(z.string()),
});
export type ConfigBundleDiff = z.infer<typeof ConfigBundleDiffSchema>;

export const ConfigBundleRequestSchema = ConfigMigrationBundleSchema.extend({
  strategy: z.partialRecord(sections.keyof(), z.enum(['overwrite', 'only_add', 'skip'])).optional(),
});
export type ConfigBundleStrategy = NonNullable<z.infer<typeof ConfigBundleRequestSchema>['strategy']>;
