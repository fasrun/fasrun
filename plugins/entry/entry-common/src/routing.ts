import { z } from 'zod';
import { QuietHoursSchema } from '@fasrun/contracts-core';
export const RoutingPolicySchema = z.strictObject({
  rules: z
    .array(
      z.strictObject({
        topic: z.string().regex(/^(?:\*|[a-z][a-z0-9_.-]{0,100})$/),
        severity: z.enum(['*', 'info', 'warning', 'error']),
        channels: z.array(z.enum(['in_app', 'feishu', 'email'])).max(3),
      }),
    )
    .max(64)
    .refine((rows) => new Set(rows.map((r) => r.topic + ':' + r.severity)).size === rows.length),
  quietHours: QuietHoursSchema.optional(),
  dutyChatId: z
    .string()
    .regex(/^oc_[A-Za-z0-9_-]{4,128}$/)
    .optional(),
});
export type RoutingPolicy = z.infer<typeof RoutingPolicySchema>;
