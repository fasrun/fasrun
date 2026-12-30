import { mandatoryDelivery, optionalFeishuDelivery, normalizeNotificationEventType } from '@fasrun/plugin-entry-common';

// One card has a single delivery status. Never include an opted-out item in a mixed card.
export async function canDeliverFeishuBatch(
  batch: readonly Record<string, unknown>[],
  preference: (topic: string) => Promise<{ channels: readonly string[]; mandatory: boolean } | undefined>,
) {
  const checked = new Set<string>();
  for (const item of batch) {
    const topic = item['topic'];
    if (typeof topic !== 'string' || !topic) return false;
    if ((mandatoryDelivery(topic) && !optionalFeishuDelivery(topic)) || checked.has(topic)) continue;
    const key = normalizeNotificationEventType(topic);
    const specific = key === topic ? undefined : await preference(topic);
    const policy = specific?.mandatory ? specific : ((await preference(key)) ?? specific);
    if (optionalFeishuDelivery(topic) && !policy?.channels.includes('feishu')) return false;
    if (policy && !policy.mandatory && !policy.channels.includes('feishu')) return false;
    checked.add(topic);
  }
  return batch.length > 0;
}
