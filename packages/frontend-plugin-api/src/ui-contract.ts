import { z } from 'zod';

export const PLUGIN_PUBLIC_TOKEN_PREFIX = '--fasrun-' as const;
export const PLUGIN_ALLOWED_SLOTS = ['page', 'nav_item', 'workbench_card', 'detail_tab'] as const;

/** Shared by the live registry and the CLI. Unknown kinds fail closed. */
export function allowedExtensionSlot(slot: {
  kind: string;
  surface?: string;
  group?: string;
  semanticGroup?: string;
  path?: string;
  replacesBuiltInId?: string;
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
const action = z.strictObject({ label, actionId: label });
export const DeclarativeSectionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('metrics'), items: z.array(metric) }),
  z.strictObject({
    type: z.literal('status'),
    label,
    tone: z.enum(['info', 'success', 'warning', 'danger', 'neutral']),
  }),
  z.strictObject({ type: z.literal('list'), items: z.array(z.strictObject({ label, value: text.optional() })) }),
  z.strictObject({ type: z.literal('empty'), title: label, description: text.optional() }),
  z.strictObject({ type: z.literal('actions'), items: z.array(action) }),
]);
export const DeclarativeCardSchema = z.strictObject({
  title: label,
  sections: z.array(DeclarativeSectionSchema).min(1),
});
export type DeclarativeSection = z.infer<typeof DeclarativeSectionSchema>;
export type DeclarativeCard = z.infer<typeof DeclarativeCardSchema>;
