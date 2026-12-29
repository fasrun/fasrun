import { useEffect, useState } from 'react';
import { Input, Button, ConfirmDialog, Dialog, Info, Select, UserAvatar } from '@fasrun/ui';
import type { PersonalAccessToken, ServiceAccount, ServiceAccountToken } from '@fasrun/plugin-identity-common';
import { SecretCopy } from './SecretCopy.js';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';
type Row = { token: PersonalAccessToken | ServiceAccountToken; name: string; creator: string; account?: string };
type Data = { rows: Row[]; accounts: ServiceAccount[]; names: Map<string, string> };
const enc = encodeURIComponent;
const tokens = (id: string) => 'service-accounts/' + enc(id) + '/tokens';
export function OrganizationCredentials({ api, orgId, actorId }: OrganizationInfoProps) {
  const [data, setData] = useState<Data>();
  const [revision, reload] = useState(0);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const [panel, show] = useState<'new' | 'help' | 'secret' | { row: Row; remove: boolean }>();
  const [secret, setSecret] = useState('');
  const [account, choose] = useState('');
  const read = api?.read;
  useEffect(() => {
    if (!read) {
      setData({ rows: [], accounts: [], names: new Map() });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      if (!read) return;
      const list = async <T,>(url: string) => (await read<{ items: T[] }>(url, signal)).items;
      const [all, personal, people] = await Promise.all([
        list<ServiceAccount>('service-accounts?scopeType=organization&scopeRefId=' + enc(orgId)),
        list<PersonalAccessToken>('me/tokens'),
        list<{ id: string; name: string; email: string }>('members'),
      ]);
      const accounts = all.filter(
        (a) => a.orgId === orgId && a.scopeType === 'organization' && a.scopeRefId === orgId && !a.deactivatedAt,
      );
      const rows: Row[] = personal
        .filter((t) => t.orgId === orgId && t.memberId === actorId && !t.revokedAt)
        .map((token) => ({ token, name: token.name, creator: actorId }));
      for (let i = 0; i < accounts.length && !signal.aborted; i += 6) {
        const groups = await Promise.all(
          accounts.slice(i, i + 6).map(async (a) =>
            (await list<ServiceAccountToken>(tokens(a.id)))
              .filter((t) => t.orgId === orgId && t.serviceAccountId === a.id && !t.revokedAt)
              .map((token) => ({
                token,
                name: a.name + ' · ' + token.tokenPrefix,
                account: a.id,
                creator: token.createdBy,
              })),
          ),
        );
        rows.push(...groups.flat());
      }
      if (!signal.aborted)
        setData({
          accounts,
          rows: rows.sort((a, b) => b.token.createdAt.localeCompare(a.token.createdAt)),
          names: new Map(people.map((m) => [m.id, m.name || m.email])),
        });
    }
    void load().catch(() => {
      if (!signal.aborted) fail('凭据读取失败，请重试');
    });
    return () => controller.abort();
  }, [read, actorId, orgId, revision]);
  function close() {
    show(undefined);
    setSecret('');
    fail('');
    choose('');
  }
  async function submit(input?: FormData) {
    if (!api || busy) return;
    setBusy(true);
    fail('');
    try {
      if (panel === 'new' && input) {
        const body = {
          scopes: [account && input.get('scope') === 'directory.sync' ? 'directory.sync' : 'work.view'],
          expiresInDays: Number(input.get('days')),
        };
        const result = account
          ? await api.write(tokens(account), body)
          : await api.write('me/tokens', { ...body, name: (input.get('name') as string).trim() });
        if (!result.plaintextToken) throw Error('未收到凭据，请检查列表后重试');
        setSecret(result.plaintextToken);
        show('secret');
      } else if (typeof panel === 'object' && panel.remove) {
        const { token, account: id } = panel.row;
        await api.write((id ? tokens(id) : 'me/tokens') + '/' + enc(token.id), {}, 'DELETE');
        close();
      } else return;
      setData(undefined);
      reload((n) => n + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message : '操作失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  const alert = error && <p role="alert">{error}</p>;
  return (
    <div className="org-settings org-credentials">
      <header>
        <h2>凭据管理</h2>
        <Button variant="primary" size="sm" disabled={!api || !data} onClick={() => show('new')}>
          新建凭据
        </Button>
      </header>
      <div className="org-hint">
        <Info size={17} />
        开发者调用 Open API 时，需使用凭据进行认证授权。此处仅显示组织服务账号和你本人的凭据。
        <button onClick={() => show('help')}>了解详情</button>
      </div>
      {!panel && error && (
        <div>
          {alert}
          <Button
            onClick={() => {
              fail('');
              reload((n) => n + 1);
            }}
          >
            重试
          </Button>
        </div>
      )}
      <table>
        <thead>
          <tr>
            {['名称', '凭据类型', '创建者', '创建时间', '操作'].map((label) => (
              <th key={label}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data?.rows.map((row) => {
            const { token, creator, account: id, name } = row;
            const user = data.names.get(creator) ?? creator;
            return (
              <tr key={token.id}>
                <td>
                  <button onClick={() => show({ row, remove: false })}>{name}</button>
                  {Date.parse(token.expiresAt) <= Date.now() ? '（已过期）' : ''}
                </td>
                <td>{id ? '组织' : '个人'}</td>
                <td>
                  <span>
                    <UserAvatar size="compact" memberId={creator} name={user} decorative />
                    {user}
                  </span>
                </td>
                <td>{new Date(token.createdAt).toLocaleString('zh-CN', { hour12: false })}</td>
                <td>
                  <button onClick={() => show({ row, remove: true })}>删除</button>
                </td>
              </tr>
            );
          })}
          {!data?.rows.length && (
            <tr>
              <td colSpan={5}>
                {!api ? '预览模式不读取或签发真实凭据' : data ? '暂无凭据' : error ? '暂无数据' : '正在加载…'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {panel === 'new' && (
        <Dialog
          title="新建凭据"
          closeDisabled={busy}
          onClose={close}
          footer={
            <Button type="submit" form="new-credential" variant="primary" disabled={busy}>
              创建
            </Button>
          }
        >
          <form
            id="new-credential"
            className="org-preferences"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(new FormData(e.currentTarget));
            }}
          >
            <fieldset disabled={busy}>
              <label>
                凭据归属
                <Select aria-label="凭据归属" value={account} onValueChange={choose}>
                  <option value="">个人</option>
                  {data?.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      组织 · {a.name}
                    </option>
                  ))}
                </Select>
              </label>
              {!account && (
                <label>
                  名称
                  <Input name="name" required maxLength={120} pattern=".*\S.*" />
                </label>
              )}
              <label>
                有效期（天）
                <Input name="days" required type="number" defaultValue={7} min={1} max={365} />
              </label>
              {account ? (
                <label>
                  权限范围
                  <select key={account} name="scope" defaultValue="work.view">
                    <option value="work.view">查看工作（work.view）</option>
                    <option value="directory.sync">SCIM 目录同步（directory.sync）</option>
                  </select>
                </label>
              ) : (
                <p>个人凭据仅授予查看工作权限（work.view）。组织凭据需选择已有的组织服务账号。</p>
              )}
              {alert}
            </fieldset>
          </form>
        </Dialog>
      )}
      {panel === 'secret' && (
        <Dialog title="凭据已创建" onClose={close}>
          <p>令牌仅显示一次，请立即复制并妥善保管。</p>
          <SecretCopy label="访问 Token" value={secret} />
        </Dialog>
      )}
      {panel === 'help' && (
        <Dialog title="凭据使用说明" onClose={close}>
          <p>个人凭据以你本人的身份访问。组织凭据使用服务账号身份，与个人账号独立。两者均受令牌权限与有效期限制。</p>
          <p>
            通过请求头 Authorization: Bearer &lt;令牌&gt; 调用
            API。请勿将令牌放在网址、日志或代码中。调整权限时请重新签发并撤销旧凭据。
          </p>
        </Dialog>
      )}
      {typeof panel === 'object' &&
        (panel.remove ? (
          <ConfirmDialog
            title="删除凭据"
            confirmLabel="确认删除"
            closeDisabled={busy}
            onConfirm={() => void submit()}
            onClose={close}
          >
            删除后「{panel.row.name}」立即失效，使用该凭据的调用会中断。{alert}
          </ConfirmDialog>
        ) : (
          <Dialog title="凭据详情" onClose={close}>
            <h3>{panel.row.name}</h3>
            <p>令牌前缀：{panel.row.token.tokenPrefix}</p>
            <p>权限：{panel.row.token.scopes.join('、')}</p>
            <p>到期时间：{new Date(panel.row.token.expiresAt).toLocaleString('zh-CN')}</p>
          </Dialog>
        ))}
    </div>
  );
}
