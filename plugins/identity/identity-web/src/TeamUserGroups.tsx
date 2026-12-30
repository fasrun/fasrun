import { TEAM_GROUP_ROLES } from '@fasrun/plugin-identity-common';
import { roleLabelZh } from './role-labels.js';
import { useEffect, useState } from 'react';
import { Input, Button, ConfirmDialog, Dialog, PenLine, Plus, UserAvatar } from '@fasrun/ui';
import type { TeamInfoProps } from './TeamInfoPage.js';
import { XINGHE_ORG_MEMBERS } from './AdminMembersRolesPage.js';

type Group = { roleCodes?: string[]; id: string; name: string; memberIds: string[] };
type Directory = {
  canAdmin?: boolean;
  items: Group[];
  people: { id: string; name: string; email: string; department: string | null }[];
};
type Edit = '绑定角色' | '创建用户组' | '重命名用户组' | '添加成员' | '删除用户组';
export function TeamUserGroups({ teamId, teamName, api }: TeamInfoProps) {
  const base = 'teams/' + encodeURIComponent(teamId) + '/user-groups';
  const [data, setData] = useState<Directory | undefined>(() =>
    api
      ? undefined
      : {
          items: [],
          people: XINGHE_ORG_MEMBERS.filter((m) => m.teamName === teamName && m.active).map((m) => ({
            ...m,
            department: null,
          })),
        },
  );
  const [selection, select] = useState('');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editor, edit] = useState<Edit>();
  const [name, rename] = useState('');
  const [chosen, choose] = useState<string[]>([]);
  const [busy, save] = useState(false);
  const [error, fail] = useState('');
  const [revision, reload] = useState(0);
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const ctrl = new AbortController();
    void read<Directory & { teamId: string }>(base, ctrl.signal)
      .then((result) => {
        if (ctrl.signal.aborted) return;
        if (result.teamId !== teamId) throw Error();
        setData(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('用户组读取失败，请重试');
      });
    return () => ctrl.abort();
  }, [read, base, teamId, revision]);
  const groups = data?.items.filter((g) => g.name.toLowerCase().includes(filter.trim().toLowerCase())) ?? [];
  const group = groups.find((g) => g.id === selection) ?? groups[0];
  const members = new Set(group?.memberIds);
  const visible =
    data?.people.filter(
      (m) => members.has(m.id) && (m.name + ' ' + m.email).toLowerCase().includes(search.trim().toLowerCase()),
    ) ?? [];
  function open(mode?: Edit) {
    if (busy) return;
    fail('');
    rename(mode === '重命名用户组' ? (group?.name ?? '') : '');
    choose(mode === '绑定角色' ? (group?.roleCodes ?? []) : []);
    edit(mode);
  }
  async function apply(remove?: string) {
    if (!data || busy) return;
    const create = editor === '创建用户组';
    if (!create && !group) return;
    const deleting = editor === '删除用户组';
    const adding = editor === '添加成员';
    const payload =
      editor === '绑定角色'
        ? { roles: chosen }
        : remove
          ? { remove }
          : deleting
            ? {}
            : adding
              ? { add: chosen }
              : { name: name.trim() };
    save(true);
    fail('');
    try {
      const result = await api?.write(
        create ? base : base + '/' + encodeURIComponent(group!.id),
        payload,
        create ? undefined : deleting ? 'DELETE' : 'PATCH',
      );
      const id = create ? (result?.id ?? crypto.randomUUID()) : group!.id;
      const items = create
        ? [...data.items, { id, name: name.trim(), memberIds: [] }]
        : deleting
          ? data.items.filter((g) => g.id !== id)
          : data.items.map((g) => {
              if (g.id !== id) return g;
              if (editor === '绑定角色') return { ...g, roleCodes: chosen };
              if (remove) return { ...g, memberIds: g.memberIds.filter((m) => m !== remove) };
              if (adding) return { ...g, memberIds: [...g.memberIds, ...chosen] };
              return { ...g, name: name.trim() };
            });
      setData({ ...data, items });
      select(id);
      setFilter('');
      setSearch('');
      edit(undefined);
      if (api) reload((r) => r + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message : '保存失败，请重试');
    } finally {
      save(false);
    }
  }
  const message = error && (
    <p role="alert">
      {error}{' '}
      <Button
        size="xs"
        onClick={() => {
          fail('');
          reload((r) => r + 1);
        }}
      >
        刷新
      </Button>
    </p>
  );
  if (!data) return message || <p role="status">正在读取用户组…</p>;
  const action = (
    <Button variant="primary" size="sm" onClick={() => open('创建用户组')}>
      创建用户组
    </Button>
  );
  return (
    <div className="team-user-groups">
      <aside>
        <header>
          <h2>用户组</h2>
          <Button iconOnly size="xs" variant="primary" aria-label="新建用户组" onClick={() => open('创建用户组')}>
            <Plus size={16} />
          </Button>
        </header>
        <Input
          type="search"
          aria-label="搜索用户组"
          placeholder="搜索用户组"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {groups.map((g) => (
          <button
            key={g.id}
            disabled={busy}
            aria-pressed={group?.id === g.id}
            onClick={() => {
              select(g.id);
              setSearch('');
            }}
          >
            <span>{g.name}</span>
            {g.memberIds.length}
          </button>
        ))}
      </aside>
      <section>
        {!editor && message}
        {group ? (
          <>
            <header>
              <h2>
                {group.name} <small>({members.size})</small>
              </h2>
              <Button size="xs" variant="ghost" iconOnly aria-label="重命名用户组" onClick={() => open('重命名用户组')}>
                <PenLine size={14} />
              </Button>
              <Button size="xs" onClick={() => open('绑定角色')}>
                绑定角色
              </Button>
              <Button size="xs" variant="ghost" onClick={() => open('删除用户组')}>
                删除用户组
              </Button>
              <Input
                type="search"
                aria-label="搜索用户名、邮箱"
                placeholder="搜索用户名、邮箱"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Button size="sm" variant="primary" onClick={() => open('添加成员')}>
                添加成员
              </Button>
            </header>
            <p>
              绑定角色{'\u3000'}
              {group.roleCodes?.length
                ? group.roleCodes.map((code) => (
                    <span key={code} className="team-role-chip">
                      {roleLabelZh(code)}
                    </span>
                  ))
                : '未绑定'}
            </p>
            <table>
              <thead>
                <tr>
                  <th>用户名</th>
                  <th>邮箱</th>
                  <th>部门</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <span>
                        <UserAvatar memberId={m.id} name={m.name} decorative />
                        {m.name}
                      </span>
                    </td>
                    <td>{m.email}</td>
                    <td>{m.department ?? '—'}</td>
                    <td>
                      <Button size="xs" variant="ghost" disabled={busy} onClick={() => void apply(m.id)}>
                        移出用户组
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visible.length && <p>{search ? '没有匹配的成员' : '暂无成员'}</p>}
          </>
        ) : (
          <div className="team-group-empty">
            {data.items.length ? (
              '没有匹配的用户组'
            ) : (
              <>
                <h2>暂无用户组</h2>
                <p>可将本团队成员加入多个用户组。成员会继承用户组绑定的团队角色。</p>
                {action}
              </>
            )}
          </div>
        )}
      </section>
      {editor === '删除用户组' ? (
        <ConfirmDialog danger title={editor} confirmLabel="删除" onClose={() => open()} onConfirm={() => void apply()}>
          删除「{group?.name}」后，成员将失去通过此组获得的角色，仍保留在团队中。{message}
        </ConfirmDialog>
      ) : (
        editor && (
          <Dialog
            title={editor}
            onClose={() => open()}
            footer={
              <>
                <Button disabled={busy} onClick={() => open()}>
                  取消
                </Button>
                <Button
                  disabled={busy || (editor === '添加成员' ? !chosen.length : editor !== '绑定角色' && !name.trim())}
                  variant="primary"
                  onClick={() => void apply()}
                >
                  确定
                </Button>
              </>
            }
          >
            {editor === '绑定角色' ? (
              <div className="team-group-choices">
                <p>
                  「{group?.name}」的 {members.size} 位成员将继承选中的团队角色。取消勾选不影响其他来源的授权。
                </p>
                {TEAM_GROUP_ROLES.map((code) => (
                  <label key={code}>
                    <input
                      type="checkbox"
                      checked={chosen.includes(code)}
                      disabled={busy || (!data.canAdmin && code === 'team_lead')}
                      onChange={(e) => choose(e.target.checked ? [...chosen, code] : chosen.filter((v) => v !== code))}
                    />
                    {roleLabelZh(code)}
                  </label>
                ))}
              </div>
            ) : editor === '添加成员' ? (
              <div className="team-group-choices">
                {members.size === data.people.length && <p>暂无可添加的成员</p>}
                {data.people
                  .filter((m) => !members.has(m.id))
                  .map((m) => (
                    <label key={m.id}>
                      <input
                        type="checkbox"
                        checked={chosen.includes(m.id)}
                        disabled={busy || (chosen.length >= 200 && !chosen.includes(m.id))}
                        onChange={(e) =>
                          choose(e.target.checked ? [...chosen, m.id] : chosen.filter((id) => id !== m.id))
                        }
                      />
                      {m.name} · {m.email}
                    </label>
                  ))}
              </div>
            ) : (
              <label>
                用户组名称
                <Input value={name} maxLength={64} disabled={busy} onChange={(e) => rename(e.target.value)} />
              </label>
            )}
            {message}
          </Dialog>
        )
      )}
    </div>
  );
}
