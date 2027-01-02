import { useState } from 'react';
import { PageHeader, Alert, Button, Input, Select, Switch, ConfirmDialog, Drawer } from '@fasrun/ui';
import type { RuntimeVariableView, RuntimeVariableInput } from '@fasrun/plugin-connect-common';
export type { RuntimeVariableInput, RuntimeVariableView } from '@fasrun/plugin-connect-common';
interface LibraryApi {
  variables: (team?: string) => Promise<{ items: RuntimeVariableView[] }>;
  changeVariable: (change: RuntimeVariableInput | string, team?: string) => Promise<unknown>;
}
export function VariableLibrary({ api, team }: { api: LibraryApi; team?: string | undefined }) {
  const [rows, set] = useState<RuntimeVariableView[]>(),
    [edit, open] = useState<RuntimeVariableView | null>(),
    [remove, confirm] = useState<string>();
  const [busy, mark] = useState(false),
    [error, fail] = useState(false),
    [kind, choose] = useState('secret');
  async function reload(change?: RuntimeVariableInput | string) {
    mark(true);
    fail(false);
    try {
      if (change) {
        await api.changeVariable(change, team);
        open(undefined);
        confirm(undefined);
        set(undefined);
      }
      set((await api.variables(team)).items);
    } catch {
      fail(true);
      confirm(undefined);
    } finally {
      mark(false);
    }
  }
  const warning = <Alert tone="danger">操作未完成，请核对变量名、授权和密钥服务后重试。</Alert>;
  return (
    <section className="pa-panel">
      <PageHeader
        level={2}
        density="compact"
        title={team ? '团队变量覆写' : '变量与密钥库'}
        actions={
          <>
            <div className="pa-actions">
              <Button loading={busy} onClick={() => void reload()}>
                {rows ? '刷新' : '查看变量'}
              </Button>
              {!team && (
                <Button
                  onClick={() => {
                    choose('secret');
                    open(null);
                  }}
                >
                  新增变量或密钥
                </Button>
              )}
            </div>
          </>
        }
      />
      <p>
        密钥仅显示 SHA-256 指纹。通过 <code>{'${{ vars.KEY }}'}</code> 或 <code>{'${{ secrets.KEY }}'}</code> 引用。
      </p>
      {error && edit === undefined && warning}
      {rows?.length === 0 && <p>暂无变量或密钥</p>}
      {rows?.map((r) => (
        <article key={r.key} className="pa-form">
          <PageHeader
            level={3}
            density="compact"
            title={
              <>
                {r.key} · {r.kind === 'secret' ? '密钥' : '变量'}
              </>
            }
            actions={
              <>
                <div className="pa-actions">
                  {team && !r.allowTeamOverride ? (
                    '继承自组织 · 只读'
                  ) : (
                    <Button
                      disabled={busy}
                      onClick={() => {
                        choose(r.kind);
                        open(r);
                      }}
                    >
                      {team ? '设置覆写' : r.kind === 'secret' ? '轮换或设置' : '编辑'}
                    </Button>
                  )}
                  {(!team || r.teamOverride !== null) && (
                    <Button disabled={busy} onClick={() => confirm(r.key)}>
                      {team ? '恢复继承' : '删除'}
                    </Button>
                  )}
                </div>
              </>
            }
          />
          {r.description && <p>{r.description}</p>}
          <div className="pa-form fr-variable-values">
            {team && (
              <>
                <span>组织默认 · {r.organization}</span>
                <span>本团队覆写 · {r.teamOverride ?? '未覆写'}</span>
              </>
            )}
            <span>当前生效 · {r.effective}</span>
            <span>引用位置 · {r.references.join('、') || '暂无引用'}</span>
          </div>
        </article>
      ))}
      {remove && (
        <ConfirmDialog
          title={team ? '恢复继承组织默认值？' : '删除此键及所有团队覆写？'}
          confirmLabel="确认"
          onClose={() => confirm(undefined)}
          onConfirm={() => {
            if (!busy) void reload(remove);
          }}
        >
          {remove}
        </ConfirmDialog>
      )}
      {edit !== undefined && (
        <Drawer
          mask
          footer={null}
          title={edit?.key ?? '新增变量或密钥'}
          onClose={() => open(undefined)}
          closeDisabled={busy}
          size="detail"
        >
          <form
            className="pa-form"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const value = (data.get('value') as string | null) ?? '';
              void reload({
                key: edit?.key ?? (data.get('key') as string | null) ?? '',
                kind: kind === 'secret' ? 'secret' : 'var',
                ...(value ? { value } : {}),
                ...(!team
                  ? {
                      description: (data.get('description') as string | null) ?? '',
                      allowTeamOverride: data.has('allow'),
                    }
                  : {}),
              });
            }}
          >
            {!edit && (
              <>
                <label>
                  变量名
                  <Input name="key" pattern="[A-Z][A-Z0-9_]{1,63}" placeholder="API_KEY" required />
                </label>
                <Select
                  aria-label="类型"
                  value={kind}
                  onValueChange={choose}
                  options={[
                    { value: 'secret', label: '密钥' },
                    { value: 'var', label: '变量' },
                  ]}
                />
              </>
            )}
            <label>
              {kind === 'secret' ? '新密钥' : '变量值'}
              <Input
                type={kind === 'secret' ? 'password' : 'text'}
                name="value"
                autoComplete="new-password"
                required={!edit || !!team}
                placeholder={edit && !team ? '留空保持原值' : ''}
              />
            </label>
            {!team && (
              <>
                <label>
                  说明
                  <Input name="description" defaultValue={edit?.description ?? ''} />
                </label>
                <label>
                  允许团队覆写 <Switch name="allow" defaultChecked={edit?.allowTeamOverride ?? false} />
                </label>
                {edit?.allowTeamOverride && <p>关闭后会清除已有团队覆写。</p>}
              </>
            )}
            {error && warning}
            <Button htmlType="submit" variant="primary" loading={busy}>
              保存
            </Button>
          </form>
        </Drawer>
      )}
    </section>
  );
}
