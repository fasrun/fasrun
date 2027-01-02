import {
  PageHeader,
  FormError,
  DataTable,
  ConfigSkeleton,
  Input,
  Button,
  ConfirmDialog,
  Dialog,
  Plus,
  Avatar,
} from '@fasrun/ui';
import { DirectoryMenu } from './DirectoryMenu.js';
import {
  TeamMemberPicker,
  DirectorySearch,
  type PickerDepartment,
  type PickerPerson,
  type PickerGroup,
} from './TeamMemberPicker.js';
import { useEffect, useState } from 'react';
import type { TeamInfoProps } from './TeamInfoPage.js';
import { XINGHE_ORG_MEMBERS } from './AdminMembersRolesPage.js';

type Directory = {
  items: PickerGroup[];
  departments?: PickerDepartment[];
  people: (PickerPerson & { department: string | null })[];
};
type Edit = '创建用户组' | '重命名用户组' | '添加成员' | '删除用户组';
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
  const group = groups.find((g) => g.id === selection) ?? (editor ? undefined : groups[0]);
  const members = new Set(group?.memberIds);
  const visible =
    data?.people.filter(
      (m) => members.has(m.id) && (m.name + ' ' + m.email).toLowerCase().includes(search.trim().toLowerCase()),
    ) ?? [];
  function open(mode?: Edit, target = group) {
    if (busy) return;
    fail('');
    if (target) {
      select(target.id);
      if (target.id !== group?.id) setSearch('');
    }
    rename(mode === '重命名用户组' ? (target?.name ?? '') : '');
    edit(mode);
  }
  async function apply(remove?: string, chosen?: string[]) {
    if (!data || busy) return;
    const create = editor === '创建用户组';
    if (!create && !group) return;
    const deleting = editor === '删除用户组';
    const adding = editor === '添加成员';
    const payload = remove ? { remove } : deleting ? {} : adding ? { add: chosen } : { name: name.trim() };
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
              if (remove) return { ...g, memberIds: g.memberIds.filter((m) => m !== remove) };
              if (adding) return { ...g, memberIds: [...g.memberIds, ...(chosen ?? [])] };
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
    <FormError as="p">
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
    </FormError>
  );
  if (!data) return message || <ConfigSkeleton />;
  const action = (
    <Button variant="primary" size="sm" onClick={() => open('创建用户组')}>
      创建用户组
    </Button>
  );
  return (
    <div className="team-user-groups">
      <aside>
        <PageHeader
          level={2}
          density="compact"
          title="用户组"
          actions={
            <>
              <Button
                iconOnly
                size="sm"
                variant="primary"
                disabled={busy}
                aria-label="新建用户组"
                onClick={() => open('创建用户组')}
              >
                <Plus size={16} />
              </Button>
            </>
          }
        />

        <DirectorySearch label="搜索用户组" value={filter} change={setFilter} />
        {groups.map((g) => (
          <div key={g.id} className="team-group-row" data-active={group?.id === g.id}>
            <Button
              variant="rimless"
              embedded
              type="button"
              disabled={busy}
              aria-pressed={g.id === group?.id}
              title={g.name}
              onClick={() => {
                select(g.id);
                setSearch('');
              }}
            >
              {g.name}
            </Button>
            <DirectoryMenu
              label={'用户组操作 ' + g.name}
              disabled={busy}
              actions={[
                { label: '重命名', run: () => open('重命名用户组', g) },
                { label: '删除', run: () => open('删除用户组', g) },
              ]}
            />
          </div>
        ))}
      </aside>
      <section>
        {!editor && message}
        {group ? (
          <>
            <PageHeader
              level={2}
              density="compact"
              title={
                <>
                  {group.name} <small>({members.size})</small>
                </>
              }
              actions={
                <>
                  <DirectorySearch label="搜索用户名、邮箱" value={search} change={setSearch} />
                  <Button size="sm" variant="primary" onClick={() => open('添加成员')}>
                    添加成员
                  </Button>
                </>
              }
            />
            <DataTable>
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
                        <Avatar.Member memberId={m.id} name={m.name} decorative />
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
            </DataTable>
            {!visible.length && <p>{search ? '没有匹配的成员' : '暂无成员'}</p>}
          </>
        ) : (
          <div className="team-group-empty">
            {data.items.length ? (
              '没有匹配的用户组'
            ) : (
              <>
                <h2>暂无用户组</h2>
                <p>可将本团队成员加入多个用户组。</p>
                {action}
              </>
            )}
          </div>
        )}
      </section>
      {editor === '添加成员' ? (
        <TeamMemberPicker
          teamName={teamName}
          people={data.people.filter((p) => !members.has(p.id))}
          groups={data.items}
          departments={data.departments ?? []}
          busy={busy}
          message={message}
          onClose={() => open()}
          onAdd={(values) => void apply(undefined, values)}
        />
      ) : editor === '删除用户组' ? (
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
                <Button disabled={busy || !name.trim()} variant="primary" onClick={() => void apply()}>
                  确定
                </Button>
              </>
            }
          >
            <label className="field-group">
              用户组名称
              <Input value={name} maxLength={64} disabled={busy} onChange={(e) => rename(e.target.value)} />
            </label>
            {message}
          </Dialog>
        )
      )}
    </div>
  );
}
