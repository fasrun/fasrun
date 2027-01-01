import { z } from 'zod';
export const RuntimeKey = z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/);
export const RuntimeWrite = z.strictObject({
  key: RuntimeKey,
  kind: z.enum(['var', 'secret']),
  value: z.string().min(1).max(8192).optional(),
  description: z.string().trim().max(256).optional(),
  allowTeamOverride: z.boolean().optional(),
});
export type RuntimeVariableInput = z.infer<typeof RuntimeWrite>;
export interface RuntimeVariableView {
  key: string;
  kind: 'var' | 'secret';
  description: string;
  allowTeamOverride: boolean;
  source: 'organization' | 'team_override';
  organization: string;
  teamOverride: string | null;
  effective: string;
  references: string[];
}
