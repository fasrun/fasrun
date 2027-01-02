import styles from './Inbox.module.css';
import { FormError, Textarea, Button, Inline } from '@fasrun/ui';
import { useState } from 'react';
export interface InboxRelease {
  id: string;
  teamName: string;
  workKey: string;
  workTitle: string;
  triggerName?: string;
  requestedByName?: string;
  reason: string;
  canDecide?: boolean;
  teamSpentUsd?: number;
  teamLimitUsd?: number;
  estimatedCostUsd?: number;
  monthlyLimitUsd: number | null;
  projectedSpendUsd: number | null;
}
const usd = (amount: number | null | undefined) => (amount == null ? '—' : '$' + amount.toFixed(2));
export function BudgetDecision({
  item,
  decide,
}: {
  item: InboxRelease;
  decide: ((id: string, decision: 'approved' | 'rejected', reason: string) => Promise<void>) | undefined;
}) {
  const [note, edit] = useState('');
  const [state, set] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const limit = item.teamLimitUsd ?? item.monthlyLimitUsd;
  const busy = state === 'saving' || state === 'done';
  async function submit(decision: 'approved' | 'rejected') {
    if (!decide || !item.canDecide || busy) return;
    set('saving');
    try {
      await decide(item.id, decision, note.trim());
      set('done');
    } catch {
      set('error');
    }
  }
  return (
    <article className={styles['budgetDecision']}>
      <h2>
        {item.workKey} · {item.workTitle}
      </h2>
      <div>所属团队 {item.teamName}</div>
      <div>触发人 {item.triggerName ?? item.requestedByName ?? '—'}</div>
      <div>
        本月团队 API 消耗 {usd(item.teamSpentUsd)} / {usd(limit)}{' '}
        {limit && limit > 0 && item.teamSpentUsd != null
          ? '（' + Math.round((100 * item.teamSpentUsd) / limit) + '%）'
          : ''}
      </div>
      <div>放行原因 {item.reason}</div>
      <div>
        预计费用 {usd(item.estimatedCostUsd)} 预计累计 {usd(item.projectedSpendUsd)}
      </div>
      {state === 'error' && <FormError as="p">审批失败，请刷新后重试。</FormError>}
      {item.canDecide && decide && (
        <>
          <Textarea
            embedded
            aria-label="审批意见"
            placeholder="审批意见（选填）"
            rows={3}
            maxLength={500}
            disabled={busy}
            value={note}
            onChange={(e) => edit(e.target.value)}
          />
          <Inline gap="3" wrap>
            <Button variant="primary" disabled={busy} onClick={() => void submit('approved')}>
              批准放行
            </Button>
            <Button disabled={busy} onClick={() => void submit('rejected')}>
              拒绝
            </Button>
          </Inline>
        </>
      )}
    </article>
  );
}
