import { useEffect, useState } from 'react';
import { Input, Button, ConfirmDialog, Dialog, Info, Select } from '@fasrun/ui';
import {
  APPROVAL_PERMISSIONS,
  PLATFORM_ONLY_PERMISSIONS,
  PERMISSION_POINTS,
  type ServiceAccount,
  type ServiceAccountToken,
} from '@fasrun/plugin-identity-common';
import { permissionNames } from './MemberGovernance.js';
import { SecretCopy } from './SecretCopy.js';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';

const names: Readonly<Record<string, string>> = { ...permissionNames, 'directory.sync': '同步目录' };
const allowed = [
  ...PERMISSION_POINTS.filter((p) => !APPROVAL_PERMISSIONS.has(p) && !PLATFORM_ONLY_PERMISSIONS.has(p)),
  'directory.sync',
];
const groups = [
  ['工作与研发', /^(work|knowledge|repo|merge)\./],
  ['自动化与运行', /^(automation|schedule|observe|machine|env_template)\./],
  ['组织与接入', /^(member|directory|service_account|integration|plugin)\./],
  ['治理与安全', /^(insight|policy|audit|cost|budget)\./],
] as const;
const root = (id: string) => 'service-accounts/' + encodeURIComponent(id);
const date = (value: string | null) => (value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—');
type Account = ServiceAccount & { tokens: ServiceAccountToken[] };
type Action = { title: string; path: string; description: string; issue?: boolean };
const managed = (a: ServiceAccount) => a.createdBy === 'system:scim';
const message = (e: unknown) => (e instanceof Error ? e.message : '无法完成请求，请重试');

export function OrganizationCredentials({ api, orgId }: OrganizationInfoProps) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [revision, reload] = useState(0);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const [panel, show] = useState<'new' | 'issue' | 'secret' | Action>();
  const [secret, setSecret] = useState('');
  const [account, choose] = useState('');
  const [scopes, pick] = useState<string[]>([]);
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      if (!read) return;
      const { items } = await read<{ items: ServiceAccount[] }>(
        'service-accounts?scopeType=organization&scopeRefId=' + encodeURIComponent(orgId) + '&includeDeactivated=true',
        signal,
      );
      const rows = await Promise.all(
        items
          .filter((a) => a.orgId === orgId && a.scopeType === 'organization' && a.scopeRefId === orgId)
          .map(async (a) => ({
            ...a,
            tokens: managed(a)
              ? []
              : (await read<{ items: ServiceAccountToken[] }>(root(a.id) + '/tokens', signal)).items,
          })),
      );
      if (!signal.aborted) setAccounts(rows);
    }
    void load().catch((e) => {
      if (!signal.aborted) fail(message(e));
    });
    return () => controller.abort();
  }, [read, orgId, revision]);
  const active = accounts?.filter((a) => !managed(a) && !a.deactivatedAt) ?? [];
  function close() {
    show(undefined);
    setSecret('');
    fail('');
    choose('');
    pick([]);
  }
  async function submit(form?: FormData) {
    if (!api || busy) return;
    setBusy(true);
    fail('');
    try {
      let token: string | undefined;
      if (panel === 'new' && form) {
        await api.write('service-accounts', {
          name: (form.get('name') as string).trim(),
          scopeType: 'organization',
          scopeRefId: orgId,
        });
      } else if (panel === 'issue' && form && active.some((a) => a.id === account) && scopes.length) {
        const expiresInDays = Number(form.get('days'));
        if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 365)
          throw Error('有效期应为 1 至 365 天');
        token = (await api.write(root(account) + '/tokens', { scopes, expiresInDays })).plaintextToken;
      } else if (typeof panel === 'object') {
        const result = await api.write(panel.path, {});
        if (panel.issue) token = result.plaintextToken;
      } else return;
      close();
      setAccounts(undefined);
      reload((n) => n + 1);
      if (token) {
        setSecret(token);
        show('secret');
      } else if (panel === 'issue' || (typeof panel === 'object' && panel.issue)) fail('未收到新令牌，请检查签发结果');
    } catch (e) {
      fail(message(e));
    } finally {
      setBusy(false);
    }
  }
  const alert = error && <p role="alert">{error}</p>;
  return (
    <div className="org-settings org-credentials">
      <header>
        <h2>API 凭据</h2>
        <div className="api-actions">
          <Button
            size="sm"
            disabled={!active.length}
            onClick={() => {
              choose(active[0]!.id);
              show('issue');
            }}
          >
            签发访问令牌
          </Button>
          <Button size="sm" variant="primary" disabled={!api || !accounts} onClick={() => show('new')}>
            新建服务账号
          </Button>
        </div>
      </header>
      <div className="org-hint">
        <Info size={17} />
        <div>
          管理外部系统或 CI/CD 调用 Fasrun Open API 的组织服务账号与访问令牌。第三方连接器密钥请在
          <a href="/admin/integrations">「连接器」</a>管理。个人访问令牌（PAT）请在「个人设置 → API 密钥 /
          PAT」自助管理，有效期上限在<a href="/admin/member-security?tab=info">「成员安全设置」</a>配置。
        </div>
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
      {!accounts?.length && !error && (
        <p>{!api ? '预览模式不读取或签发真实凭据' : accounts ? '暂无组织服务账号，请先新建服务账号。' : '正在加载…'}</p>
      )}
      {accounts?.map((a) => (
        <section className="api-account" key={a.id}>
          <div className="api-actions">
            <strong>{a.name}</strong>
            <code>{a.id}</code>
            {managed(a) ? (
              <span>SCIM 2.0 托管 · 只读</span>
            ) : a.deactivatedAt ? (
              <span>已停用</span>
            ) : (
              <Button
                size="sm"
                onClick={() =>
                  show({
                    title: '停用账号',
                    description: '停用「' + a.name + '」将立即吊销其下全部令牌，使用这些令牌的调用将中断。',
                    path: root(a.id) + '/deactivate',
                  })
                }
              >
                停用账号
              </Button>
            )}
          </div>
          {managed(a) ? (
            <p>
              请在<a href="/admin/members?sync=scim">「组织成员 → 组织架构数据同步」</a>中管理 SCIM 令牌
            </p>
          ) : !a.tokens.length ? (
            <p>暂无访问令牌</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    {['令牌前缀', '权限范围', '状态', '创建者', '创建时间', '到期时间', '最近使用时间', '操作'].map(
                      (x) => (
                        <th key={x}>{x}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {a.tokens.map((t) => {
                    const status =
                      t.revokedAt || a.deactivatedAt
                        ? '已吊销'
                        : Date.parse(t.expiresAt) <= Date.now()
                          ? '已过期'
                          : '有效';
                    const path = root(a.id) + '/tokens/' + encodeURIComponent(t.id);
                    return (
                      <tr key={t.id}>
                        <td>
                          <code>{t.tokenPrefix}…</code>
                        </td>
                        <td>
                          {t.scopes.map((s) => (
                            <small key={s} title={s}>
                              {names[s] ?? s}
                            </small>
                          ))}
                        </td>
                        <td>{status}</td>
                        <td>{t.createdBy}</td>
                        <td>{date(t.createdAt)}</td>
                        <td>{date(t.expiresAt)}</td>
                        <td>{date(t.lastUsedAt)}</td>
                        <td>
                          {status === '有效' && (
                            <div className="api-actions">
                              <Button
                                size="xs"
                                onClick={() =>
                                  show({
                                    title: '轮换令牌',
                                    description:
                                      '轮换 ' + t.tokenPrefix + '… 将立即吊销旧令牌，并签发相同权限的新令牌。',
                                    path: path + '/rotate',
                                    issue: true,
                                  })
                                }
                              >
                                轮换令牌
                              </Button>
                              <Button
                                size="xs"
                                onClick={() =>
                                  show({
                                    title: '吊销令牌',
                                    description: '吊销后 ' + t.tokenPrefix + '… 将立即失效，使用该令牌的调用将中断。',
                                    path: path + '/revoke',
                                  })
                                }
                              >
                                吊销令牌
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
      {(panel === 'new' || panel === 'issue') && (
        <Dialog
          title={panel === 'new' ? '新建服务账号' : '签发访问令牌'}
          closeDisabled={busy}
          onClose={close}
          footer={
            <Button
              type="submit"
              form="api-credential"
              variant="primary"
              disabled={busy || (panel === 'issue' && (!account || !scopes.length))}
            >
              {panel === 'new' ? '创建' : '签发'}
            </Button>
          }
        >
          <form
            id="api-credential"
            className="org-preferences"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(new FormData(e.currentTarget));
            }}
          >
            <fieldset disabled={busy}>
              {panel === 'new' ? (
                <label>
                  服务账号名称
                  <Input name="name" required maxLength={200} pattern=".*\S.*" />
                </label>
              ) : (
                <>
                  <label>
                    组织服务账号
                    <Select aria-label="组织服务账号" value={account} onValueChange={choose}>
                      {active.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label>
                    有效期（天）
                    <Input name="days" required type="number" defaultValue={90} min={1} max={365} />
                  </label>
                  <strong>权限范围（可多选）</strong>
                  {groups.map(([title, pattern]) => (
                    <section key={title}>
                      <h4>{title}</h4>
                      <div className="api-scopes">
                        {allowed
                          .filter((p) => pattern.test(p))
                          .map((p) => (
                            <Button
                              key={p}
                              type="button"
                              size="sm"
                              role="checkbox"
                              aria-checked={scopes.includes(p)}
                              value={p}
                              variant={scopes.includes(p) ? 'primary' : 'secondary'}
                              onClick={() => pick(scopes.includes(p) ? scopes.filter((x) => x !== p) : [...scopes, p])}
                            >
                              {scopes.includes(p) ? '✓ ' : ''}
                              {names[p]} <small>{p}</small>
                            </Button>
                          ))}
                      </div>
                    </section>
                  ))}
                </>
              )}
              {alert}
            </fieldset>
          </form>
        </Dialog>
      )}
      {panel === 'secret' && (
        <Dialog title="令牌已签发" onClose={close} footer={<Button onClick={close}>关闭</Button>}>
          <p>令牌仅显示一次，请立即复制并妥善保管。</p>
          <SecretCopy value={secret} label="访问 Token" />
        </Dialog>
      )}
      {typeof panel === 'object' && (
        <ConfirmDialog
          title={panel.title}
          confirmLabel={'确认' + panel.title}
          closeDisabled={busy}
          onClose={close}
          onConfirm={() => void submit()}
        >
          {panel.description}
          {alert}
        </ConfirmDialog>
      )}
    </div>
  );
}
