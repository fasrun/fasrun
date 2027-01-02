import { useState, useEffect } from 'react';
import { PageHeader, Button, ConfirmDialog, Input, Alert } from '@fasrun/ui';
import {
  CreateWebhookSubscriptionInputSchema,
  type WebhookSubscriptionRecord,
  type WebhookDeliveryRecord,
} from '@fasrun/plugin-connect-common';
export type WebhookRequest = <T>(
  url: string,
  method?: 'POST' | 'PUT' | 'DELETE',
  body?: object,
  signal?: AbortSignal,
) => Promise<T>;
type Failed = {
  id: string;
  provider: string;
  deliveryId: string;
  receivedAt: string;
  eventType: string;
  payloadSummary: unknown;
};
const base = '/api/connect/v1/webhook-subscriptions',
  inbox = '/api/connect/v1/webhook-inbox/';
const sub = (id: string) => base + '/' + encodeURIComponent(id);

function useRows<T>(request: WebhookRequest, path: string, revision: number) {
  const [page, show] = useState<{ path: string; items?: T[]; error?: boolean }>();
  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    show(undefined);
    void request<{ items: T[] }>(path, undefined, undefined, ctrl.signal)
      .then((r) => {
        if (!ctrl.signal.aborted) show({ path, items: r.items });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) show({ path, error: true });
      });
    return () => ctrl.abort();
  }, [request, path, revision]);
  const current = page?.path === path ? page : undefined;
  return {
    items: current?.items,
    state: current?.error ? (
      <Alert tone="danger">列表加载失败，请刷新重试。</Alert>
    ) : !current?.items?.length ? (
      <p role="status">{current ? '暂无记录' : '正在加载…'}</p>
    ) : null,
  };
}
type Confirm = { title: string; detail: string; url: string; remove?: boolean };
export function WebhookPanels({ request, inbound }: { request: WebhookRequest; inbound: boolean }) {
  const [filter, setFilter] = useState(''),
    [provider, setProvider] = useState(''),
    [selected, select] = useState(''),
    [rev, reload] = useState(0);
  const [confirm, ask] = useState<Confirm>(),
    [busy, mark] = useState(false),
    [notice, say] = useState(''),
    [error, fail] = useState('');
  const [creating, create] = useState(false);
  const failed = useRows<Failed>(
    request,
    inbound ? inbox + 'dead-letters?limit=50' + (provider ? '&provider=' + encodeURIComponent(provider) : '') : '',
    rev,
  );
  const subscriptions = useRows<WebhookSubscriptionRecord>(request, inbound ? '' : base + '?includeDisabled=true', rev);
  const deliveries = useRows<WebhookDeliveryRecord>(request, selected ? sub(selected) + '/deliveries' : '', rev);
  async function send(url: string, method: 'POST' | 'PUT' | 'DELETE', body?: object) {
    if (busy) return;
    mark(true);
    fail('');
    say('');
    try {
      await request(url, method, body);
      if (method === 'DELETE') select('');
      say(inbound ? '重新投递成功。' : url.endsWith('/retry') ? '已重新投递。' : '订阅已更新。');
      create(false);
      reload((n) => n + 1);
    } catch (e) {
      if (url !== base) reload((n) => n + 1);
      const status = (e as { status?: number }).status;
      fail(
        status === 409
          ? method === 'DELETE'
            ? '尚有投递正在进行，请稍后再删除。'
            : '已处理或正在重放，请检查最新状态。'
          : status === 503
            ? url.endsWith('/retry')
              ? '目标订阅地址投递失败或网关不可用，请稍后重试。'
              : '网关或连接器不可用，请稍后重试。'
            : '操作失败，请检查配置与权限。',
      );
    } finally {
      ask(undefined);
      mark(false);
    }
  }
  return (
    <section className="org-settings fr-panel-stack">
      <PageHeader
        level={2}
        density="compact"
        title={inbound ? '入站死信重放（DLQ）' : '外发 Webhook 订阅'}
        actions={
          <>
            <Button onClick={() => reload((n) => n + 1)}>刷新</Button>
            {!inbound && (
              <Button
                variant="primary"
                onClick={() => {
                  fail('');
                  create(true);
                }}
              >
                新建订阅
              </Button>
            )}
          </>
        }
      />
      {notice && <p role="status">{notice}</p>}
      {error && !creating && <Alert tone="danger">{error}</Alert>}
      {inbound ? (
        <>
          <form
            className="fr-view-actions"
            onSubmit={(e) => {
              e.preventDefault();
              setProvider(filter.trim().toLowerCase());
            }}
          >
            <Input
              aria-label="提供方"
              placeholder="提供方，如 github"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <Button type="submit">筛选</Button>
          </form>
          {failed.state}
          {failed.items?.map((row) => (
            <article key={row.id} className="fr-delivery">
              <div className="fr-view-actions">
                <strong>
                  {row.provider} · {row.eventType}
                </strong>
                <code>{row.deliveryId}</code>
                {row.receivedAt}
                <Button
                  disabled={busy}
                  onClick={() =>
                    ask({
                      title: '确认重新投递？',
                      detail: row.deliveryId,
                      url: inbox + encodeURIComponent(row.id) + '/replay',
                    })
                  }
                >
                  重新投递
                </Button>
              </div>
              <details>
                <summary>脱敏摘要</summary>
                <pre>{JSON.stringify(row.payloadSummary, null, 2)}</pre>
              </details>
            </article>
          ))}
        </>
      ) : (
        <>
          {subscriptions.state}
          {subscriptions.items?.map((row) => (
            <article className="fr-delivery" key={row.id}>
              <div className="fr-view-actions">
                <strong>{row.name}</strong>
                <span>{row.enabled ? '已启用' : '已停用'}</span>
                <Button aria-expanded={selected === row.id} onClick={() => select(selected === row.id ? '' : row.id)}>
                  近期投递
                </Button>
                <Button disabled={busy} onClick={() => void send(sub(row.id), 'PUT', { enabled: !row.enabled })}>
                  {row.enabled ? '停用' : '启用'}
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    ask({
                      title: '删除订阅？',
                      detail: row.name + ' 的投递历史也将一并删除，此操作不可撤销。',
                      url: sub(row.id),
                      remove: true,
                    })
                  }
                >
                  删除
                </Button>
              </div>
              <div>
                {row.targetUrl} · {row.eventTypes.join('、')}
              </div>
              {selected === row.id && (
                <>
                  {deliveries.state}
                  {deliveries.items?.slice(0, 50).map((item) => (
                    <div className="fr-view-actions" key={item.id}>
                      <code>{item.eventId}</code>
                      {item.createdAt} ·{' '}
                      {{ failed: '失败', delivered: '已送达', pending: '待投递', retrying: '重试中' }[item.status]} ·{' '}
                      {item.attemptCount} 次 {item.lastStatusCode && 'HTTP ' + item.lastStatusCode}
                      {item.status === 'failed' && (
                        <Button
                          disabled={busy || !row.enabled}
                          onClick={() =>
                            ask({
                              title: '重试失败投递？',
                              detail: item.eventId,
                              url: sub(row.id) + '/deliveries/' + encodeURIComponent(item.id) + '/retry',
                            })
                          }
                        >
                          重试
                        </Button>
                      )}
                    </div>
                  ))}
                </>
              )}
            </article>
          ))}
        </>
      )}
      {confirm && (
        <ConfirmDialog
          closeDisabled={busy}
          title={confirm.title}
          confirmLabel={confirm.remove ? '确认删除' : '确认投递'}
          onClose={() => ask(undefined)}
          onConfirm={() => void send(confirm.url, confirm.remove ? 'DELETE' : 'POST', confirm.remove ? undefined : {})}
        >
          {confirm.detail}
        </ConfirmDialog>
      )}
      {creating && (
        <NewSubscription
          busy={busy}
          error={error}
          close={() => create(false)}
          submit={(data) => void send(base, 'POST', data)}
        />
      )}
    </section>
  );
}
function NewSubscription({
  busy,
  error,
  close,
  submit,
}: {
  busy: boolean;
  error: string;
  close: () => void;
  submit: (data: object) => void;
}) {
  const [name, rename] = useState(''),
    [targetUrl, target] = useState(''),
    [signingSecret, secret] = useState(''),
    [invalid, warn] = useState(false);
  return (
    <ConfirmDialog
      closeDisabled={busy}
      title="新建订阅"
      confirmLabel="创建"
      onClose={close}
      onConfirm={() => {
        const parsed = CreateWebhookSubscriptionInputSchema.safeParse({ name, targetUrl, signingSecret });
        warn(!parsed.success);
        if (parsed.success) submit(parsed.data);
      }}
    >
      <div className="fr-panel-stack">
        <p>工作状态变更时，向目标地址发送签名事件。</p>
        <Input aria-label="订阅名称" placeholder="订阅名称" value={name} onChange={(e) => rename(e.target.value)} />
        <Input
          aria-label="目标地址"
          placeholder="HTTPS 目标地址"
          value={targetUrl}
          onChange={(e) => target(e.target.value)}
        />
        <Input
          aria-label="签名密钥"
          type="password"
          autoComplete="new-password"
          placeholder="签名密钥，至少 16 位"
          value={signingSecret}
          onChange={(e) => secret(e.target.value)}
        />
        {(invalid || error) && (
          <Alert tone="danger">{invalid ? '请填写名称、有效的 HTTPS 地址和 16–512 位签名密钥。' : error}</Alert>
        )}
      </div>
    </ConfirmDialog>
  );
}
