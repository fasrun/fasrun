import {
  PageHeader,
  FormError,
  Alert,
  DataTable,
  ConfigSkeleton,
  Input,
  Button,
  ConfirmDialog,
  Dialog,
  Info,
  Select,
  ChevronRight,
  Avatar,
} from '@fasrun/ui';
import { useEffect, useState } from 'react';
import type { ServiceAccount, ServiceAccountToken } from '@fasrun/plugin-identity-common';
import { CredentialScopes } from './CredentialScopes.js';
import { SecretCopy } from './SecretCopy.js';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';

const root = (id: string) => 'service-accounts/' + encodeURIComponent(id);
const date = (value: string | null) => (value ? new Date(value).toLocaleString('sv-SE', { hourCycle: 'h23' }) : '—');
function tokenStatus(token: ServiceAccountToken) {
  return token.revokedAt ? '已吊销' : Date.parse(token.expiresAt) <= Date.now() ? '已过期' : '有效';
}
function Creator({ record }: { record: Pick<ServiceAccount, 'createdBy' | 'creatorName'> }) {
  const name = record.createdBy === 'system:scim' ? 'SCIM 2.0' : record.creatorName?.trim();
  if (!name) return <>—</>;
  return (
    <span className="api-creator">
      <Avatar.Member name={name} memberId={record.createdBy} size="option" decorative />
      <span>{name}</span>
    </span>
  );
}

type Account = ServiceAccount & { tokens: ServiceAccountToken[] };
type TokenAction = '轮换' | '吊销';
type Panel =
  | { kind: 'issue'; account?: Account }
  | { kind: 'secret'; token: string }
  | { kind: '停用'; account: Account }
  | { kind: TokenAction; account: Account; tokens: ServiceAccountToken[] };
const managed = (a: ServiceAccount) => a.createdBy === 'system:scim';
const message = (e: unknown) => (e instanceof Error ? e.message : '无法完成请求，请重试');

export function OrganizationCredentials({ api, orgId }: OrganizationInfoProps) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [revision, reload] = useState(0);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const [panel, show] = useState<Panel>();
  const [detailId, view] = useState('');
  const [selectedToken, selectToken] = useState('');
  const [targetId, target] = useState('');
  const [name, rename] = useState('');
  const [createdId, remember] = useState('');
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
  const detail = accounts?.find((a) => a.id === detailId);
  const token =
    detail?.tokens.find((t) => t.id === selectedToken) ??
    detail?.tokens.find((t) => tokenStatus(t) === '有效') ??
    detail?.tokens[0];
  const actionToken = panel && 'tokens' in panel ? panel.tokens.find((t) => t.id === targetId) : undefined;
  function refresh() {
    reload((n) => n + 1);
  }
  function close() {
    show(undefined);
    if (panel?.kind !== 'secret') fail('');
    rename('');
    pick([]);
    target('');
    if (createdId) refresh();
    remember('');
  }
  async function submit(form?: FormData) {
    if (!api || !panel || busy || panel.kind === 'secret') return;
    setBusy(true);
    fail('');
    let newId = createdId;
    try {
      let plaintext: string | undefined;
      if (panel.kind === 'issue') {
        if (!form || !scopes.length) return;
        const expiresInDays = Number(form.get('days'));
        if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 365)
          throw Error('有效期应为 1 至 365 天');
        if (!panel.account && !newId) {
          if (!name.trim()) throw Error('请输入服务账号名称');
          const result = await api.write('service-accounts', {
            name: name.trim(),
            scopeType: 'organization',
            scopeRefId: orgId,
          });
          if (!result.serviceAccount?.id) throw Error('未收到服务账号 ID，请刷新列表确认创建结果');
          newId = result.serviceAccount.id;
          remember(newId);
        }
        plaintext = (await api.write(root(panel.account?.id ?? newId) + '/tokens', { scopes, expiresInDays }))
          .plaintextToken;
      } else if (panel.kind === '停用') {
        await api.write(root(panel.account.id) + '/deactivate', {});
      } else {
        if (!actionToken || tokenStatus(actionToken) !== '有效') throw Error('请选择有效的访问令牌');
        const path = root(panel.account.id) + '/tokens/' + encodeURIComponent(actionToken.id);
        const result = await api.write(path + (panel.kind === '轮换' ? '/rotate' : '/revoke'), {});
        if (panel.kind === '轮换') plaintext = result.plaintextToken;
      }
      if ((panel.kind === '轮换' || panel.kind === 'issue') && !plaintext)
        throw Error('未收到新令牌，请关闭弹窗并检查签发结果');
      close();
      if (!createdId) refresh();
      selectToken('');
      if (plaintext) show({ kind: 'secret', token: plaintext });
    } catch (e) {
      fail((newId ? '账号已创建，签发未确认。' : '') + message(e));
    } finally {
      setBusy(false);
    }
  }
  function actions(a: Account, tokens: ServiceAccountToken[]) {
    if (managed(a)) return <a href="/admin/members?sync=scim">管理 SCIM 令牌</a>;
    if (a.deactivatedAt) return '已停用';
    const valid = tokens.filter((t) => tokenStatus(t) === '有效');
    return (
      <div className="api-actions">
        {!valid.length ? (
          <Button type="button" onClick={() => show({ kind: 'issue', account: a })}>
            签发
          </Button>
        ) : (
          (['轮换', '吊销'] as const).map((kind) => (
            <Button
              variant="rimless"
              embedded
              type="button"
              key={kind}
              className={kind === '吊销' ? 'mi-risk' : undefined}
              onClick={() => {
                target(valid.length === 1 ? valid[0]!.id : '');
                show({ kind, account: a, tokens: valid });
              }}
            >
              {kind}
            </Button>
          ))
        )}
        {!detail && (
          <Button
            variant="rimless"
            embedded
            type="button"
            className="mi-risk"
            onClick={() => show({ kind: '停用', account: a })}
          >
            停用
          </Button>
        )}
      </div>
    );
  }
  const alert = error && <FormError as="p">{error}</FormError>;
  return (
    <div className="org-settings org-credentials">
      {detail ? (
        <div className="api-detail">
          <nav aria-label="凭据详情导航">
            <Button
              type="button"
              onClick={() => {
                view('');
                selectToken('');
              }}
            >
              API 凭据
            </Button>
            <ChevronRight size={17} />
            <h2>凭据详情</h2>
          </nav>
          <h3>名称</h3>
          <div>{detail.name}</div>
          <h3>访问令牌</h3>
          {managed(detail) ? (
            <p>
              SCIM 2.0 托管 · 只读，请在<a href="/admin/members?sync=scim">「组织成员 → 组织架构数据同步」</a>中管理
              SCIM 令牌。
            </p>
          ) : (
            <>
              <div className="api-token-hint">
                <Info size={16} />
                为保障信息安全，访问令牌仅在签发或轮换时可查看和复制。
              </div>
              <div className="api-token-bar">
                {token ? (
                  <Select aria-label="查看访问令牌" value={token.id} onValueChange={selectToken}>
                    {detail.tokens.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.tokenPrefix + '… · ' + tokenStatus(t) + ' · ' + date(t.createdAt)}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span>暂无访问令牌</span>
                )}
                {!detail.deactivatedAt &&
                  (!token || tokenStatus(token) === '有效' || !detail.tokens.some((t) => tokenStatus(t) === '有效')) &&
                  actions(detail, token ? [token] : [])}
              </div>
              {token && (
                <>
                  <div className="api-token-info">
                    <span>
                      签发人 <Creator record={token} />
                    </span>
                    <span>到期时间 {date(token.expiresAt)}</span>
                    <span>最近使用时间 {date(token.lastUsedAt)}</span>
                  </div>
                  <h3>范围</h3>
                  <CredentialScopes key={token.id} value={token.scopes} />
                </>
              )}
            </>
          )}
          <h3>创建者</h3>
          <Creator record={detail} />
          <h3>创建时间</h3>
          <div>{date(detail.createdAt)}</div>
          <h3>服务账号 ID</h3>
          <code>{detail.id}</code>
          {!managed(detail) && (
            <footer>
              {detail.deactivatedAt ? (
                '已停用'
              ) : (
                <Button size="sm" variant="danger" onClick={() => show({ kind: '停用', account: detail })}>
                  停用账号
                </Button>
              )}
            </footer>
          )}
        </div>
      ) : (
        <>
          <PageHeader
            level={2}
            density="compact"
            title="API 凭据"
            actions={
              <>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!api || !accounts}
                  onClick={() => show({ kind: 'issue' })}
                >
                  新建服务账号
                </Button>
              </>
            }
          />
          <Alert className="org-hint" density="compact" tone="info">
            管理外部系统或 CI/CD 调用 Fasrun Open API 的组织服务账号与访问令牌。
          </Alert>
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
          {!accounts?.length &&
            !error &&
            (api && !accounts ? (
              <ConfigSkeleton heading={false} />
            ) : (
              <p>{!api ? '预览模式不读取或签发真实凭据' : '暂无组织服务账号，请先新建服务账号。'}</p>
            ))}
          {!!accounts?.length && (
            <div className="api-list">
              <DataTable aria-label="服务账号列表">
                <thead>
                  <tr>
                    {['名称', '凭据类型', '创建者', '创建时间', '操作'].map((heading) => (
                      <th key={heading}>{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr className="api-account" key={a.id}>
                      <td>
                        <Button
                          type="button"
                          title={a.name}
                          onClick={() => {
                            view(a.id);
                            selectToken('');
                          }}
                        >
                          {a.name}
                        </Button>
                      </td>
                      <td>{managed(a) ? 'SCIM 2.0 托管 · 只读' : '组织'}</td>
                      <td>
                        <Creator record={a} />
                      </td>
                      <td>{date(a.createdAt)}</td>
                      <td>{actions(a, a.tokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
          )}
        </>
      )}
      {panel?.kind === 'issue' && (
        <Dialog
          className="credential-editor"
          size="large"
          title={panel.account || createdId ? '签发访问令牌' : '新建服务账号'}
          closeDisabled={busy}
          onClose={close}
          footer={
            <>
              <Button disabled={busy} onClick={close}>
                取消
              </Button>
              <Button
                type="submit"
                form="api-credential"
                variant="primary"
                disabled={busy || (!panel.account && !name.trim()) || !scopes.length}
              >
                {panel.account || createdId ? '确认签发' : '创建并签发'}
              </Button>
            </>
          }
        >
          <form
            id="api-credential"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(new FormData(e.currentTarget));
            }}
          >
            <fieldset disabled={busy}>
              <Alert className="org-hint" density="compact" tone="info">
                组织服务账号可使用访问令牌调用 Fasrun Open API。请仅授予所需权限，令牌签发后仅显示一次。
              </Alert>
              <div className="credential-fields">
                <label>
                  <span className="os-required">名称</span>
                  <Input
                    name="name"
                    required
                    maxLength={64}
                    placeholder="请输入"
                    readOnly={!!panel.account || !!createdId}
                    value={panel.account?.name ?? name}
                    onChange={(e) => rename(e.target.value)}
                  />
                </label>
                <label>
                  <span>凭据类型</span>
                  <Input readOnly value="组织" />
                </label>
                <label>
                  <span className="os-required">有效期（天）</span>
                  <Input name="days" required type="number" defaultValue={90} min={1} max={365} />
                </label>
              </div>
              <strong className="os-required">范围</strong>
              <CredentialScopes value={scopes} onChange={pick} />
              {alert}
            </fieldset>
          </form>
        </Dialog>
      )}
      {panel?.kind === 'secret' && (
        <Dialog title="令牌已签发" onClose={close} footer={<Button onClick={close}>关闭</Button>}>
          <p>令牌仅显示一次，请立即复制并妥善保管。</p>
          <SecretCopy value={panel.token} label="访问 Token" />
        </Dialog>
      )}
      {panel && 'account' in panel && panel.kind !== 'issue' && (
        <ConfirmDialog
          danger={panel.kind !== '轮换'}
          title={panel.kind === '停用' ? '停用账号' : panel.kind + '令牌'}
          confirmLabel={'确认' + panel.kind}
          closeDisabled={busy}
          onClose={close}
          onConfirm={() => void submit()}
        >
          {panel.kind === '停用' ? (
            '停用「' + panel.account.name + '」将立即吊销其下全部令牌，使用这些令牌的调用将中断。'
          ) : (
            <>
              {panel.tokens.length > 1 && (
                <Select
                  aria-label="选择目标令牌"
                  value={targetId}
                  onValueChange={(id) => {
                    target(id);
                    fail('');
                  }}
                >
                  <option value="" disabled>
                    请选择访问令牌
                  </option>
                  {panel.tokens.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.tokenPrefix + '… · ' + date(t.createdAt)}
                    </option>
                  ))}
                </Select>
              )}
              {actionToken && (
                <p>
                  {panel.account.name} 的令牌 {actionToken.tokenPrefix}… 将立即失效。
                  {panel.kind === '轮换' ? '系统会签发相同权限的新令牌。' : '使用该令牌的调用将中断。'}
                </p>
              )}
            </>
          )}
          {alert}
        </ConfirmDialog>
      )}
    </div>
  );
}
