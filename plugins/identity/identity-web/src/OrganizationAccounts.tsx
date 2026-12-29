import { useEffect, useState, type ReactNode } from 'react';
import { Button, ChevronRight, ConfirmDialog, Dialog, Info, ProviderLogo } from '@fasrun/ui';
import type { AccountProviders } from '@fasrun/plugin-identity-common';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';
import { SettingSwitch } from './OrganizationSecurity.js';
const labels = { feishu: '飞书（服务商应用）', slack: 'Slack' };
type Provider = keyof typeof labels;
type Profile = { accountProviders: AccountProviders | null; accountBindings?: Provider[] };
export function OrganizationAccounts({ api, children }: OrganizationInfoProps & { children: ReactNode }) {
  const [profile, load] = useState<Profile | undefined>(api ? undefined : { accountProviders: { feishu: false } });
  const [detail, select] = useState<Provider>();
  const [busy, working] = useState(false),
    [error, fail] = useState(''),
    [modal, show] = useState('');
  const [revision, retry] = useState(0);
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    void read<Profile>('organization/info', controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) load(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('账号集成加载失败');
      });
    return () => controller.abort();
  }, [read, revision]);
  if (!profile)
    return error ? (
      <Button
        onClick={() => {
          fail('');
          retry((v) => v + 1);
        }}
      >
        重试
      </Button>
    ) : (
      <p>正在加载…</p>
    );
  const bound = profile.accountBindings ?? [];
  const providers = profile.accountProviders ?? {
    feishu: bound.includes('feishu'),
    ...(bound.includes('slack') ? { slack: false } : {}),
  };
  const options = Object.keys(labels) as Provider[];
  const available = options.filter((k) => providers[k] === undefined);
  async function change(k: Provider, value: boolean | undefined) {
    if (busy || !profile) return;
    working(true);
    fail('');
    const next = { ...providers };
    if (value === undefined) delete next[k];
    else next[k] = value;
    try {
      await api?.write('organization', { accountProviders: next }, 'PATCH');
      load({ ...profile, accountProviders: next });
      show('');
      select(value === undefined ? undefined : k);
    } catch {
      fail('更新失败，请检查连接器状态或稍后重试');
    } finally {
      working(false);
    }
  }
  const status = (k: Provider) => (
    <div className="oa-status">
      启用状态<span>{!providers[k] ? '未开启' : bound.includes(k) ? '已开启' : '绑定失效'}</span>
    </div>
  );
  const help = (
    <button className="os-link" type="button" onClick={() => show('账号集成帮助')}>
      {detail ? '帮助手册' : '了解更多'}
    </button>
  );
  return (
    <div className="org-settings oa-page">
      {detail ? (
        <>
          <h2>
            <button onClick={() => select(undefined)}>账号集成</button> <ChevronRight size={16} /> {labels[detail]}
          </h2>
          <div className="org-hint">
            <Info size={17} />
            <span>
              配置需要启用的集成功能，支持{detail === 'feishu' ? '飞书消息通知和目录同步' : 'Slack 目录同步'}。{help}
            </span>
          </div>
          <section>
            <b>基础信息</b>
            <p>
              1. 请在连接器中配置{detail === 'feishu' ? '飞书应用 ID 和应用密钥' : 'Slack 访问令牌'}，并完成连接检查。
              <br />
              2. 同步通讯录，确认外部账号与组织成员的关联。
            </p>
            <div className="oa-status">
              绑定信息<span>{bound.includes(detail) ? '已绑定' : '未绑定'}</span>
            </div>
          </section>
          {detail === 'feishu' && (
            <section>
              <SettingSwitch
                title="消息通知"
                value={!!providers.feishu}
                disabled={busy || (!bound.includes(detail) && !providers.feishu)}
                onChange={(v) => void change(detail, v)}
              />
              {status(detail)}
            </section>
          )}
          <section>
            <b>更多操作 </b>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => show('移除集成')}>
              移除集成
            </Button>
          </section>
        </>
      ) : (
        <>
          <h2>账号集成</h2>
          <div className="org-hint">
            <Info size={17} />
            <span>集成第三方企业服务平台，实现用户目录同步、外部账号关联和消息通知。{help}</span>
          </div>
          <div className="oa-actions">
            <Button variant="primary" size="sm" disabled={!available.length} onClick={() => show('添加账号集成')}>
              添加账号集成
            </Button>
          </div>
          {options
            .filter((k) => providers[k] !== undefined)
            .map((k) => (
              <article key={k}>
                <header>
                  <i>{k === 'feishu' ? <ProviderLogo platform="feishu" size={24} /> : 'S'}</i>
                  <strong>{labels[k]}</strong>
                  <button onClick={() => select(k)}>
                    查看详情 <ChevronRight size={16} />
                  </button>
                </header>
                <div>
                  <b>{k === 'feishu' ? '消息通知' : '目录同步'}</b>
                  {k === 'feishu' ? (
                    status(k)
                  ) : (
                    <div className="oa-status">
                      绑定信息<span>{bound.includes(k) ? '已绑定' : '未绑定'}</span>
                    </div>
                  )}
                </div>
              </article>
            ))}
          {!Object.keys(providers).length && <p>暂无账号集成</p>}
          <article className="oa-card">
            <header>
              <strong>SCIM 2.0 配置</strong>
            </header>
            <div style={{ padding: 16 }}>
              <p>
                服务基址 <code>{typeof window === 'undefined' ? '' : window.location.origin}/scim/v2</code>
              </p>
              <p>Users 同步成员资料和启停状态，Groups 同步由 SCIM 管理的团队及成员关系。</p>
              <p>
                默认通过当前站点的 /scim/v2 直接接入，无需另配反向代理。多网关部署也可将 /scim/v2 直接路由至
                Core。在「凭据管理」新建凭据，选择组织服务账号，签发仅含 directory.sync 权限的令牌，在身份提供商中选择
                Bearer 认证，填入该令牌。停用成员会触发五步离职。
              </p>
            </div>
          </article>
          {api?.read && <DeliveryFailures api={api} />}
        </>
      )}
      <details>
        <summary>飞书 / Slack 连接器目录同步与关联</summary>
        {children}
      </details>
      {!modal && error && <p role="alert">{error}</p>}
      {modal === '移除集成' && detail ? (
        <ConfirmDialog
          title={modal}
          confirmLabel="移除"
          closeDisabled={busy}
          onClose={() => show('')}
          onConfirm={() => void change(detail, undefined)}
        >
          移除{labels[detail]}后将停用该项集成，已有成员、账号关联和连接器会保留。{error && <p role="alert">{error}</p>}
        </ConfirmDialog>
      ) : (
        modal && (
          <Dialog title={modal} closeDisabled={busy} onClose={() => show('')}>
            {modal === '添加账号集成'
              ? available.map((k) => (
                  <Button key={k} disabled={busy} onClick={() => void change(k, false)}>
                    {labels[k]}
                  </Button>
                ))
              : '在此添加飞书或 Slack，配置可用的连接器后，通过目录同步与关联导入成员。开启飞书通知还需配置消息网关并完成个人账号绑定。'}
            {error && <p role="alert">{error}</p>}
          </Dialog>
        )
      )}
    </div>
  );
}

type Delivery = {
  id: string;
  channel: string;
  attempts: number;
  recipientMemberId: string;
  lastError: string;
  updatedAt: string;
};
function DeliveryFailures({ api }: { api: NonNullable<OrganizationInfoProps['api']> }) {
  const [rows, setRows] = useState<Delivery[]>();
  const [error, fail] = useState('');
  const [pending, mark] = useState('');
  const [revision, reload] = useState(0);
  const read = api.read;
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    fail('');
    void read<{ items: Delivery[] }>('notification-outbox?status=failed&limit=50', controller.signal)
      .then(({ items }) => {
        if (!controller.signal.aborted) setRows(items);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('加载失败，请确认组织管理员权限后重试');
      });
    return () => controller.abort();
  }, [read, revision]);
  async function retry(id: string) {
    mark(id);
    try {
      await api.write('notification-outbox/' + encodeURIComponent(id) + '/retry', {});
      setRows((current) => current?.filter((row) => row.id !== id));
      reload((n) => n + 1);
    } catch {
      fail('重新投递失败，请刷新后重试');
    } finally {
      mark('');
    }
  }
  return (
    <article className="oa-failures">
      <header>
        <strong>通知投递失败记录</strong>
        <Button size="sm" disabled={!!pending} onClick={() => reload((n) => n + 1)}>
          刷新
        </Button>
      </header>
      {error && <p role="alert">{error}</p>}
      {!error && !rows?.length && <div>{rows ? '暂无失败的飞书或邮件投递' : '正在加载…'}</div>}
      {rows?.map((row) => (
        <div className="oa-failure" key={row.id}>
          <div>
            <strong>{row.channel === 'email' ? '邮件' : '飞书'}</strong> · {row.lastError || '投递失败'}
            <small>
              {row.recipientMemberId} · <time dateTime={row.updatedAt}>{new Date(row.updatedAt).toLocaleString()}</time>{' '}
              · 已尝试 {row.attempts} 次
            </small>
          </div>
          <Button size="sm" disabled={!!pending} onClick={() => void retry(row.id)}>
            {pending === row.id ? '提交中…' : '重试'}
          </Button>
        </div>
      ))}
    </article>
  );
}
