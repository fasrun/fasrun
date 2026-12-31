import { useState } from 'react';
import { Button, Input, Select } from '@fasrun/ui';
import type { ProactiveFeishuGroup } from '@fasrun/plugin-orchestration-common';
import type { AutomationApi, Catalog } from './AutomationPanel.js';
import type { Run } from './proactive-shared.js';

export function FeishuGroupSettings({
  groups,
  repos,
  api,
  busy,
  run,
}: {
  groups: readonly ProactiveFeishuGroup[];
  repos: Catalog['repos'];
  api: AutomationApi;
  busy: boolean;
  run: Run;
}) {
  const { teamId, updateFeishuGroup: update } = api;
  const [editing, edit] = useState<ProactiveFeishuGroup>();
  const [repo, setRepo] = useState(repos[0]?.repo ?? '');
  function select(group?: ProactiveFeishuGroup) {
    edit(group);
    setRepo(group && repos.some((r) => r.repo === group.repo) ? group.repo : (repos[0]?.repo ?? ''));
  }
  async function save(form: HTMLFormElement) {
    if (!update || busy || !repos.some((r) => r.repo === repo)) return;
    const fields = new FormData(form);
    const id = fields.get('chatId'),
      name = fields.get('chatName');
    if (typeof id !== 'string' || typeof name !== 'string') return;
    const change = {
      teamId,
      repo,
      chatId: id.trim(),
      ...(name.trim() ? { chatName: name.trim() } : {}),
      enabled: true,
    };
    if (await run(() => update(change), '飞书监听群已保存')) {
      form.reset();
      select();
    }
  }
  return (
    <>
      <strong>已绑定监听群（{groups.length}）</strong>
      {groups.map((group) => (
        <section className="pw-box pw-form" key={group.chatId}>
          <div className="pw-line">
            <strong>{group.chatName || group.chatId}</strong>
            <small>{group.enabled ? '仅观察' : '已停用'}</small>
          </div>
          {group.chatName && <code>{group.chatId}</code>}
          <div>
            默认仓库 {group.repo}
            {!repos.some((r) => r.repo === group.repo) && '（已解绑）'}
          </div>
          {update && (
            <div className="pw-line">
              <Button size="sm" disabled={busy || !repos.length} onClick={() => select(group)}>
                编辑
              </Button>
              <Button
                size="sm"
                disabled={busy || !repos.some((r) => r.repo === group.repo)}
                onClick={() =>
                  void run(
                    () => update({ ...group, enabled: !group.enabled }),
                    group.enabled ? '已停用监听' : '已启用监听',
                  )
                }
              >
                {group.enabled ? '停用' : '启用'}
              </Button>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(() => update({ teamId, chatId: group.chatId, remove: true }), '飞书监听群已移除').then(
                    (ok) => {
                      if (ok && editing?.chatId === group.chatId) select();
                    },
                  )
                }
              >
                移除
              </Button>
            </div>
          )}
        </section>
      ))}
      {!repos.length ? (
        <p>请先前往「代码仓库」绑定团队仓库。</p>
      ) : (
        update && (
          <form
            key={editing?.chatId ?? 'new'}
            className="pw-form pw-box"
            onSubmit={(event) => {
              event.preventDefault();
              void save(event.currentTarget);
            }}
          >
            <strong>{editing ? '编辑监听群' : '添加监听群'}</strong>
            <small>
              请将机器人加入目标群，开通群消息接收和群成员读取权限。所有群成员均需绑定本组织的有效飞书账号。
            </small>
            <label>
              飞书群 ID
              <Input
                name="chatId"
                placeholder="oc_…"
                pattern="oc_[A-Za-z0-9_\-]{4,128}"
                required
                maxLength={131}
                defaultValue={editing?.chatId ?? ''}
                readOnly={!!editing}
                disabled={busy}
              />
            </label>
            <label>
              群名称备注（选填）
              <Input name="chatName" maxLength={120} defaultValue={editing?.chatName ?? ''} disabled={busy} />
            </label>
            <label>
              默认仓库
              <Select value={repo} onValueChange={setRepo} disabled={busy}>
                {repos.map((r) => (
                  <option key={r.id} value={r.repo}>
                    {r.repo}
                  </option>
                ))}
              </Select>
            </label>
            <div className="pw-line">
              <Button type="submit" size="sm" variant="primary" disabled={busy}>
                {editing && !editing.enabled ? '保存并启用' : '保存监听群'}
              </Button>
              {editing && (
                <Button type="button" size="sm" disabled={busy} onClick={() => select()}>
                  取消
                </Button>
              )}
            </div>
          </form>
        )
      )}
    </>
  );
}
