import { useState, useRef, useEffect, type ReactNode, type FormEvent } from 'react';
import { personName } from '@fasrun/plugin-identity-common';
import { Search, Plus, X, PenLine, PanelLeft } from '@fasrun/ui';
import { roleLabelZh } from './role-labels.js';
import { TeamMemberTree, systemNodes, inNode } from './TeamMemberTree.js';
import type { DirectoryData, MemberApi, Person } from './MemberManagement.js';

const sources: Record<string, string> = { idp: '身份提供方', invite: '手动邀请', local: '本地账号' };
const pageSize = 11;
type Action = '邀请成员' | '授角色' | '5 步离职' | '重新激活' | '撤销角色';
type Props = {
  data: DirectoryData;
  api?: MemberApi;
  onManage?: (action: Action, id?: string) => void;
  onInvitations?: () => void;
  orgTools: ReactNode;
};
type Panel =
  | { kind: 'create' }
  | { kind: 'assign'; people: Person[] }
  | { kind: 'manage'; person: Person }
  | { kind: 'rename'; person: Person };
function memberName(person: Person) {
  return personName(person.name) ?? personName(person.email.split('@')[0]);
}
function memberSummary(person: Person) {
  const roles = [...new Set(person.roles.map((r) => roleLabelZh(r.roleCode)))];
  return [...roles, person.email].join(' · ');
}

function Badges({ person, revoke }: { person: Person; revoke?: ((id: string) => void) | undefined }) {
  return (
    <div className="tm-badges">
      {person.roles.map((r) => (
        <span key={r.assignmentId}>
          <span>{r.scopeName}</span>
          <span>{roleLabelZh(r.roleCode)}</span>
          {revoke && r.scopeType === 'team' && r.roleCode !== 'machine_owner' && (
            <button
              type="button"
              aria-label={'撤销角色 ' + roleLabelZh(r.roleCode)}
              onClick={() => revoke(r.assignmentId)}
            >
              ×
            </button>
          )}
        </span>
      ))}
      {!person.roles.length && '—'}
    </div>
  );
}
function Editor({ panel, data, api, close, onManage }: Props & { panel: Panel; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [error, fail] = useState('');
  useEffect(() => {
    const el = ref.current!;
    const trigger = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);
  const title = { create: '添加子部门', assign: '分配部门', manage: '成员详情', rename: '编辑姓名' }[panel.kind];
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!api || busy || panel.kind === 'manage') return;
    const form = new FormData(e.currentTarget);
    const base = 'teams/' + encodeURIComponent(data.teamId!);
    const path = base + '/departments';
    setBusy(true);
    fail('');
    try {
      if (panel.kind === 'rename') {
        const { id, membershipId, memberVersion } = panel.person;
        const raw = form.get('name');
        const name = typeof raw === 'string' ? personName(raw) : undefined;
        if (!name || /\p{Cc}/u.test(name)) throw Error('请输入成员姓名，不能使用角色名称');
        await api.write(
          base + '/members/' + encodeURIComponent(id) + '/name',
          { name, membershipId, memberVersion },
          'PATCH',
        );
      } else if (panel.kind === 'create') {
        const raw = form.get('name');
        const name = typeof raw === 'string' ? raw.trim() : '';
        if (!name) throw Error('请输入部门名称');
        await api.write(path, { name });
      } else {
        const selection = panel.people.map(({ membershipId, version }) => ({ membershipId, version }));
        await api.write(path + '/assign', {
          departmentId: form.get('department') === 'unassigned' ? null : form.get('department'),
          selection,
        });
      }
      api.refresh();
      close();
    } catch (err) {
      fail(err instanceof Error ? err.message : '保存失败，请重试');
      setBusy(false);
    }
  }
  const act = (action: Action, id: string) => {
    close();
    onManage?.(action, id);
  };
  const person = panel.kind === 'manage' ? panel.person : undefined;
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="mi-panel tm-editor"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={(e) => void save(e)}>
        <header>
          <h2>{title}</h2>
          <button type="button" disabled={busy} aria-label="关闭" onClick={close}>
            <X size={16} />
          </button>
        </header>
        <p>所属团队 · {data.teams[0]?.name}</p>
        {panel.kind === 'rename' && (
          <>
            <p>{panel.person.email}</p>
            <label>
              成员姓名
              <input
                name="name"
                defaultValue={personName(panel.person.name) ?? ''}
                required
                maxLength={200}
                placeholder="请输入姓名"
              />
            </label>
            <p>修改后，该成员在本组织各团队中的姓名都会更新。登录账号和权限保持不变。</p>
          </>
        )}
        {panel.kind === 'create' && (
          <label>
            子部门名称
            <input name="name" maxLength={80} required />
          </label>
        )}
        {panel.kind === 'assign' && (
          <>
            <p>已选择 {panel.people.length} 位成员</p>
            <label>
              主属部门
              <select name="department" required defaultValue="">
                <option value="" disabled>
                  请选择部门
                </option>
                {(data.departments ?? []).map((d) => (
                  <option value={d.id} key={d.id}>
                    {d.name}
                  </option>
                ))}
                <option value="unassigned">移出部门，保留团队成员身份</option>
              </select>
            </label>
          </>
        )}
        {person && (
          <>
            <h3>{memberName(person) ?? '未设置姓名'}</h3>
            <span>{person.email}</span>
            <p>主属部门 · {data.departments?.find((d) => d.id === person.departmentId)?.name ?? '未分配部门'}</p>
            <Badges
              person={person}
              revoke={onManage && data.canAdmin && person.status === 'active' ? (id) => act('撤销角色', id) : undefined}
            />

            {onManage &&
              data.canAdmin &&
              (person.status === 'active' ? (
                <>
                  <button type="button" className="tm-primary" onClick={() => act('授角色', person.id)}>
                    授角色
                  </button>
                  <button type="button" className="mi-risk" onClick={() => act('5 步离职', person.id)}>
                    组织级操作 · 5 步离职
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => act('重新激活', person.id)}>
                  重新激活
                </button>
              ))}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {!person && (
          <footer>
            <button type="button" disabled={busy} onClick={close}>
              取消
            </button>
            <button className="tm-primary" type="submit" disabled={busy}>
              {busy
                ? '保存中…'
                : panel.kind === 'create'
                  ? '创建部门'
                  : panel.kind === 'rename'
                    ? '保存姓名'
                    : '确认分配'}
            </button>
          </footer>
        )}
      </form>
    </dialog>
  );
}
export function TeamMemberTable(props: Props) {
  const { data, orgTools, api, onManage, onInvitations } = props;
  const { members, departments = [], teams } = data;
  const [treeClosed, setTreeClosed] = useState(false);
  const [current, choose] = useState('root'),
    [query, search] = useState(''),
    [role, filterRole] = useState(''),
    [filter, filterBy] = useState('');
  const [page, go] = useState(1),
    [ids, select] = useState<string[]>([]),
    [panel, show] = useState<Panel>();
  const table = useRef<HTMLDivElement>(null);
  const team = teams.find((t) => t.id === data.teamId);
  if (!team || !data.teamId)
    return (
      <section className="tm-empty">
        <h2>请选择具体团队</h2>
        <p>请从左上角切换到要管理的团队，查看团队组织架构和成员。</p>
        <div className="tm-tools">{orgTools}</div>
      </section>
    );
  const department = departments.find((d) => d.id === current);
  const node = department || current in systemNodes ? current : 'root';
  const label = department?.name ?? systemNodes[node as keyof typeof systemNodes] ?? team.name;
  const roles = [...new Set(members.flatMap((m) => m.roles.map((r) => r.roleCode)))];
  const rows = members.filter(
    (m) =>
      inNode(m, node) &&
      (!role || m.roles.some((r) => r.roleCode === role)) &&
      (!filter || m.status === filter || m.source === filter) &&
      ((memberName(m) ?? '') + ' ' + m.email).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(rows.length / pageSize)),
    number = Math.min(page, pages),
    start = (number - 1) * pageSize;
  const visible = rows.slice(start, start + pageSize);
  const available = visible.filter((m) => m.status === 'active' && m.membershipId && m.version);
  const selected = available.filter((m) => ids.includes(m.id));
  function reset(next = 1) {
    select([]);
    go(next);
    if (table.current) table.current.scrollTop = 0;
  }
  const actions = (
    <div className="tm-tools">
      {orgTools}
      {onManage && (
        <button className="tm-primary" onClick={() => onManage('邀请成员', team.id)}>
          <Plus size={14} />
          邀请成员
        </button>
      )}
    </div>
  );
  return (
    <div className="tm-layout">
      <TeamMemberTree
        data={data}
        node={node}
        closed={treeClosed}
        onCollapse={() => setTreeClosed(true)}
        choose={(id) => {
          choose(id);
          reset();
        }}
        onCreate={api ? () => show({ kind: 'create' }) : undefined}
        onInvitations={onInvitations}
      />
      <section className="tm-main">
        <header>
          <div className="tm-heading">
            {treeClosed && (
              <button
                type="button"
                aria-expanded={false}
                aria-label="展开组织架构"
                title="展开组织架构"
                onClick={() => setTreeClosed(false)}
              >
                <PanelLeft size={15} />
              </button>
            )}
            <h2>{label}的成员列表</h2>
          </div>
          {actions}
        </header>
        <div className="tm-bar">
          <strong>
            成员 <span>{rows.length}</span>
          </strong>
          <label>
            <Search size={15} />
            <input
              type="search"
              aria-label="搜索成员"
              placeholder="搜索成员（姓名、邮箱）"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                reset();
              }}
            />
          </label>
          <select
            aria-label="筛选角色"
            value={role}
            onChange={(e) => {
              filterRole(e.target.value);
              reset();
            }}
          >
            <option value="">全部角色</option>
            {roles.map((r) => (
              <option value={r} key={r}>
                {roleLabelZh(r)}
              </option>
            ))}
          </select>
          <select
            aria-label="筛选来源或状态"
            value={filter}
            onChange={(e) => {
              filterBy(e.target.value);
              reset();
            }}
          >
            <option value="">全部来源 / 状态</option>
            {Object.entries(sources).map(([key, text]) => (
              <option key={key} value={key}>
                来源：{text}
              </option>
            ))}
            <option value="active">状态：活跃</option>
            <option value="deactivated">状态：已停用</option>
          </select>
        </div>
        {!!selected.length && (
          <div className="tm-batch">
            已选 {selected.length} 人
            <button className="tm-primary" onClick={() => show({ kind: 'assign', people: selected })}>
              分配部门
            </button>
            <button onClick={() => select([])}>取消选择</button>
          </div>
        )}
        <div className="tm-scroll" ref={table}>
          <table aria-label="团队成员">
            <thead>
              <tr>
                {api && (
                  <th>
                    <input
                      type="checkbox"
                      aria-label="选择本页成员"
                      checked={!!available.length && selected.length === available.length}
                      disabled={!available.length}
                      onChange={(e) => select(e.target.checked ? available.map((m) => m.id) : [])}
                    />
                  </th>
                )}
                <th>成员</th>
                <th>团队 · 角色</th>
                <th>来源</th>
                <th>状态</th>
                <th>最近活跃</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((m) => {
                const display = memberName(m);
                const label = display ?? m.email;
                const summary = memberSummary(m);
                const checked = ids.includes(m.id),
                  active = m.status === 'active';
                return (
                  <tr
                    key={m.id}
                    data-testid={'c4-member-row-' + m.id}
                    aria-selected={checked}
                    onClick={() => show({ kind: 'manage', person: m })}
                  >
                    {api && (
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          aria-label={'选择 ' + label}
                          type="checkbox"
                          disabled={!available.includes(m)}
                          checked={checked}
                          onChange={(e) => select(e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id))}
                        />
                      </td>
                    )}
                    <td>
                      <div className="tm-person">
                        <span aria-hidden="true">{Array.from(label)[0]?.toUpperCase()}</span>
                        <div>
                          <div className="tm-person-name">
                            <strong title={label}>{display ?? '未设置姓名'}</strong>
                            {api && data.canAdmin && active && m.membershipId && m.memberVersion && (
                              <button
                                type="button"
                                className="tm-rename"
                                title="编辑姓名"
                                aria-label={'编辑姓名 ' + label}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  show({ kind: 'rename', person: m });
                                }}
                              >
                                <PenLine size={15} />
                              </button>
                            )}
                          </div>
                          <small title={summary}>{summary}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Badges person={m} />
                    </td>
                    <td data-source={m.source}>{sources[m.source ?? ''] ?? '—'}</td>
                    <td className={active ? 'tm-active' : ''}>{active ? '活跃' : '已停用'}</td>
                    <td>—</td>
                    <td>
                      <button aria-label={'管理 ' + label}>{data.canAdmin && api ? '管理' : '查看'}</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && (
            <div className="tm-empty">
              没有符合条件的成员
              <button
                onClick={() => {
                  choose('root');
                  search('');
                  filterRole('');
                  filterBy('');
                  reset();
                }}
              >
                重置筛选条件
              </button>
            </div>
          )}
        </div>
        <footer>
          <span>
            第 {rows.length ? start + 1 : 0}–{start + visible.length} 位，共 {rows.length} 位 ·{' '}
            {Object.entries(sources)
              .map(([key, text]) => text + ' ' + rows.filter((m) => m.source === key).length)
              .join(' · ')}
          </span>
          <div>
            <button disabled={number === 1} onClick={() => reset(number - 1)}>
              上一页
            </button>
            {Array.from({ length: pages }, (_, i) => i + 1)
              .filter((n) => Math.abs(n - number) <= 2)
              .map((n) => (
                <button key={n} aria-current={n === number ? 'page' : undefined} onClick={() => reset(n)}>
                  {n}
                </button>
              ))}
            <button disabled={number === pages} onClick={() => reset(number + 1)}>
              下一页
            </button>
          </div>
        </footer>
      </section>
      {panel && (
        <Editor
          {...props}
          panel={panel}
          close={() => {
            show(undefined);
            select([]);
          }}
        />
      )}
    </div>
  );
}
