import { z } from 'zod';

export const PLUGIN_PUBLIC_TOKEN_PREFIX = '--fasrun-' as const;
export const PLUGIN_ALLOWED_SLOTS = ['page', 'nav_item', 'workbench_card', 'detail_tab'] as const;

/** Shared by the live registry and the CLI. Unknown kinds fail closed. */
export function allowedExtensionSlot(slot: {
  kind: string;
  surface?: string | undefined;
  group?: string | undefined;
  semanticGroup?: string | undefined;
  path?: string | undefined;
  replacesBuiltInId?: string | undefined;
}): boolean {
  if (!PLUGIN_ALLOWED_SLOTS.some((kind) => kind === slot.kind) || slot.replacesBuiltInId !== undefined) return false;
  if (slot.surface !== undefined && slot.surface !== 'workbench') return false;
  if (
    slot.kind === 'nav_item' &&
    ((slot.group !== undefined && slot.group !== 'extensions') ||
      (slot.semanticGroup !== undefined && slot.semanticGroup !== '扩展'))
  )
    return false;
  if (slot.path !== undefined) {
    const path = slot.path.trim();
    if (!path || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path) || /[?#\\]/.test(path)) return false;
    try {
      const normalized = decodeURIComponent(path).replace(/^\/+/, '');
      if (/^admin(?:\/|$)/i.test(normalized) || normalized.split('/').some((part) => part === '..' || part === '.'))
        return false;
    } catch {
      return false;
    }
  }
  return true;
}

const label = z.string().trim().min(1).max(200);
const text = z.string().max(2000);
const metric = z.strictObject({ label, value: z.union([text, z.number()]), unit: label.optional() });
// Deliberately exclude URL escapes, scheme-relative paths, dot segments and query overrides.
const localPath = /^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)*$/;
export const CardBindingSchema = z.strictObject({
  endpoint: z
    .string()
    .max(512)
    .refine((p) => localPath.test(p) && p.startsWith('/api/') && !p.startsWith('/api/admin/')),
  refreshIntervalSec: z.int().min(5).max(86400).optional(),
  teamScoped: z.boolean().optional(),
});
export const CardActionSchema = z
  .strictObject({
    label,
    actionId: label,
    kind: z.enum(['navigate', 'open_detail', 'invoke_capability']).optional(),
    path: z.string().optional(),
    permissionPoint: label.optional(),
    confirmMessage: label.optional(),
  })
  .refine((a) => {
    if (!a.kind || a.kind === 'invoke_capability') return a.path === undefined && /^[\w.-]+$/.test(a.actionId);
    const path = a.path ?? a.actionId;
    return localPath.test(path) && !/^\/api(?:\/|$)/i.test(path) && allowedExtensionSlot({ kind: 'page', path });
  });
export type CardAction = z.infer<typeof CardActionSchema>;
export const DeclarativeSectionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('metrics'), items: z.array(metric) }),
  z.strictObject({
    type: z.literal('status'),
    label,
    tone: z.enum(['info', 'success', 'warning', 'danger', 'neutral']),
  }),
  z.strictObject({ type: z.literal('list'), items: z.array(z.strictObject({ label, value: text.optional() })) }),
  z.strictObject({ type: z.literal('empty'), title: label, description: text.optional() }),
  z.strictObject({ type: z.literal('actions'), items: z.array(CardActionSchema) }),
]);
export const DeclarativeCardSchema = z.strictObject({
  title: label,
  sections: z.array(DeclarativeSectionSchema).min(1),
  dataBinding: CardBindingSchema.optional(),
  layout: z
    .strictObject({
      defaultSpan: z.union([z.literal(1), z.literal(2)]).optional(),
      minSpan: z.union([z.literal(1), z.literal(2)]).optional(),
    })
    .optional(),
});
export type DeclarativeSection = z.infer<typeof DeclarativeSectionSchema>;
export type DeclarativeCard = z.infer<typeof DeclarativeCardSchema>;
