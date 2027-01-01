import { z } from 'zod';
const hour = z.number().int().min(0).max(23);
export const QuietHoursSchema = z
  .strictObject({
    enabled: z.boolean(),
    startHour: hour,
    endHour: hour,
    timeZone: z
      .string()
      .min(1)
      .max(80)
      .refine((t) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: t });
          return true;
        } catch {
          return false;
        }
      }),
  })
  .refine((q) => !q.enabled || q.startHour !== q.endHour);
export type QuietHours = z.infer<typeof QuietHoursSchema>;
export function inQuietHours(q: QuietHours | undefined, at: Date) {
  if (!q?.enabled) return false;
  const h = Number(
    new Intl.DateTimeFormat('en', { timeZone: q.timeZone, hour: 'numeric', hourCycle: 'h23' }).format(at),
  );
  return q.startHour < q.endHour ? h >= q.startHour && h < q.endHour : h >= q.startHour || h < q.endHour;
}
