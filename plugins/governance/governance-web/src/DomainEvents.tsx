import { useEffect, useState } from 'react';
import { Alert, Button } from '@fasrun/ui';
export type EventRequest = <T>(path: string, method?: 'POST', body?: object, signal?: AbortSignal) => Promise<T>;
type Letter = {
  meta: { topic: string; eventId: string };
  attempts: number;
  lastError?: string;
  nextAttemptAt: string;
  payload: unknown;
};
const root = '/api/governance/v1/domain-events/';
export function DomainEvents({ request, retry }: { request: EventRequest; retry: boolean }) {
  const [items, setItems] = useState<Letter[]>(),
    [revision, refresh] = useState(0),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [notice, announce] = useState('');
  useEffect(() => {
    const ctrl = new AbortController();
    setItems(undefined);
    void request<{ items: Letter[] }>(root + 'dead-letters?limit=50', undefined, undefined, ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setItems(res.items);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('死信队列加载失败，请刷新重试。');
      });
    return () => ctrl.abort();
  }, [request, revision]);
  async function send(id: string) {
    if (busy) return;
    setBusy(true);
    fail('');
    announce('');
    try {
      await request(root + encodeURIComponent(id) + '/retry', 'POST', {});
      announce('已重新提交派发。');
      refresh((n) => n + 1);
    } catch (e) {
      fail((e as { status?: number }).status === 409 ? '事件已处理或正在派发，请刷新列表。' : '重试失败，请稍后再试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="fr-panel-stack">
      <div className="fr-view-actions">
        <h2>域事件死信队列</h2>
        <Button
          onClick={() => {
            fail('');
            refresh((n) => n + 1);
          }}
        >
          刷新
        </Button>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <p role="status">{notice}</p>}
      {!error && !items?.length && <p>{items ? '暂无死信' : '正在加载…'}</p>}
      {items?.map(({ meta, attempts, lastError, nextAttemptAt, payload }) => (
        <article className="fr-delivery" key={meta.eventId}>
          <div className="fr-view-actions">
            <strong>{meta.topic}</strong>
            <code>{meta.eventId}</code>
            {retry && (
              <Button disabled={busy} onClick={() => void send(meta.eventId)}>
                重试派发
              </Button>
            )}
          </div>
          <div>
            尝试 {attempts} 次 · 下次派发 {nextAttemptAt} · {lastError || '无错误摘要'}
          </div>
          <details>
            <summary>脱敏载荷</summary>
            <pre>{JSON.stringify(payload, null, 2)}</pre>
          </details>
        </article>
      ))}
    </section>
  );
}
