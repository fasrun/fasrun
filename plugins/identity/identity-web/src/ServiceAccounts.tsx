import { FormError, Select, Input, Button, ConfirmDialog } from '@fasrun/ui';
import { useState, type FormEvent } from 'react';
import { TEAM_SERVICE_SCOPES, type ServiceAccountToken } from '@fasrun/plugin-identity-common';
import type { MemberApi } from './MemberManagement.js';
import { SecretCopy } from './SecretCopy.js';

export function ServiceAccounts({ api }: { api: MemberApi }) {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [secret, setSecret] = useState(''),
    [selected, select] = useState('');
  const [tokens, setTokens] = useState<readonly ServiceAccountToken[]>([]);
  const [confirm, setConfirm] = useState<{ title: string; path: string; danger: boolean } | null>(null);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    fail('');
    setSecret('');
    try {
      await fn();
    } catch (error) {
      fail(error instanceof Error ? error.message : '服务账号操作失败');
    } finally {
      setBusy(false);
    }
  }
  async function load(id: string) {
    setTokens([]);
    select('');
    if (!id) return;
    if (!api.listTokens) throw Error('无法读取令牌列表');
    setTokens(await api.listTokens(id));
    select(id);
  }
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form);
    const team = api.data.teamId;
    if (!team) return;
    void run(async () => {
      await api.write('service-accounts', {
        name: data.get('name'),
        scopeType: 'team',
        scopeRefId: team,
      });
      form.reset();
      api.refresh();
    });
  }
  function mutate(path: string, body: object = {}) {
    void run(async () => {
      const res = await api.write(path, body);
      if (res.plaintextToken) setSecret(res.plaintextToken);
      if (path.endsWith('/deactivate')) {
        select('');
        api.refresh();
      } else await load(selected);
    });
  }
  return (
    <>
      <form className="mi-row" onSubmit={create}>
        <Input name="name" aria-label="服务账号名称" placeholder="服务账号名称" required maxLength={200} />
        <span>当前团队 · {api.data.teams.find((t) => t.id === api.data.teamId)?.name}</span>
        <Button type="submit" disabled={busy}>
          创建服务账号
        </Button>
      </form>
      {error && <FormError as="p">{error}</FormError>}
      {secret && (
        <>
          <p>新 Token 仅展示一次，请立即复制并妥善保管。</p>
          <SecretCopy value={secret} label="新 Token" hide={() => setSecret('')} />
        </>
      )}
      {api.data.accounts.map((a) => {
        const root = 'service-accounts/' + a.id;
        return (
          <div key={a.id}>
            <div className="mi-row">
              <strong className="mi-grow">{a.name}</strong>
              <Button disabled={busy} onClick={() => void run(() => load(selected === a.id ? '' : a.id))}>
                {selected === a.id ? '收起' : '管理 Token'}
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => setConfirm({ danger: true, title: '停用服务账号', path: root + '/deactivate' })}
              >
                停用服务账号
              </Button>
            </div>
            {selected === a.id && (
              <>
                <form
                  className="mi-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    mutate(root + '/tokens', {
                      scopes: data.getAll('permission'),
                      expiresInDays: Number(data.get('days')),
                    });
                  }}
                >
                  <label>
                    权限范围（可多选）
                    <Select native name="permission" multiple required defaultValue={['work.view']}>
                      {Array.from(TEAM_SERVICE_SCOPES).map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </Select>
                  </label>
                  <label>
                    有效天数
                    <Input name="days" type="number" min={1} max={365} defaultValue={90} required />
                  </label>
                  <Button type="submit" disabled={busy}>
                    签发 Token
                  </Button>
                </form>
                {tokens.map((t) => (
                  <div className="mi-row" key={t.id}>
                    <span className="mi-grow">
                      {t.tokenPrefix}… · {t.scopes.join('、')}
                      <small>到期 {new Date(t.expiresAt).toLocaleDateString()}</small>
                    </span>
                    {t.revokedAt
                      ? '已吊销'
                      : (['rotate', 'revoke'] as const).map((op) => {
                          const title = op === 'rotate' ? '轮换 Token' : '吊销 Token';
                          return (
                            <Button
                              key={op}
                              variant={op === 'revoke' ? 'danger' : 'secondary'}
                              disabled={busy}
                              onClick={() =>
                                setConfirm({
                                  danger: op === 'revoke',
                                  title,
                                  path: root + '/tokens/' + t.id + '/' + op,
                                })
                              }
                            >
                              {title}
                            </Button>
                          );
                        })}
                  </div>
                ))}
              </>
            )}
          </div>
        );
      })}
      {confirm && (
        <ConfirmDialog
          danger={confirm.danger}
          title={confirm.title}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            mutate(confirm.path);
            setConfirm(null);
          }}
          confirmLabel={'确认' + confirm.title}
        >
          该操作将立即使原有凭据失效，请确认依赖该凭据的自动化任务已做好切换准备。
        </ConfirmDialog>
      )}
    </>
  );
}
