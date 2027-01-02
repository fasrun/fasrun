import members from './Members.module.css';
import {
  FormError,
  Action,
  DataTable,
  Checkbox,
  Button,
  Dialog,
  Input,
  Avatar,
  ConfirmDialog,
  Search,
  Select,
  Plus,
  DetailDrawer,
  PenLine,
  PanelLeft,
} from '@fasrun/ui';
import sheet from './TeamMemberTable.module.css';
import { TeamMemberDetail } from './TeamMemberDetail.js';
import { TeamMemberPicker } from './TeamMemberPicker.js';
import { useId, useState, useRef, type ReactNode, type FormEvent } from 'react';
import { personName } from '@fasrun/plugin-identity-common';
import { MemberDetails, RoleChecks, departmentPath } from './MemberGovernance.js';
import { memberName, roleLabelZh } from './role-labels.js';
import { TeamMemberTree, systemNodes, inNode, teamRoster } from './TeamMemberTree.js';
import type { DirectoryData, MemberApi, Person } from './MemberManagement.js';

const sources: Record<string, string> = { idp: '身份提供方', invite: '手动邀请', local: '本地账号' };
const pageSize = 11;
type Action = '邀请成员' | '授角色' | '5 步离职' | '重新激活' | '撤销角色';
type Props = {
  data: DirectoryData;
  orgName?: string;
  initialNode?: string;
  api?: MemberApi;
  onManage?: (action: Action, id?: string) => void;
  onInvitations?: () => void;
  orgTools: ReactNode;
  rowActions?: (id: string) => ReactNode;
};
type Panel =
  | { kind: 'create'; parent?: string | undefined; edit?: string; deleting?: boolean }
  | { kind: 'batch'; people: Person[] }
  | { kind: 'assign'; people: Person[] }
  | { kind: 'manage'; personId: string }
  | { kind: 'rename'; personId: string };
function memberSummary(person: Person, label: string) {
  const roles = [...new Set(person.roles.map((r) => roleLabelZh(r.roleCode)))];
  return [...roles.filter((role) => role !== label), person.email].join(' · ');
}

function Badges({ person, revoke }: { person: Person; revoke?: ((id: string) => void) | undefined }) {
  return (
    <div className="tm-badges">
      {person.roles.map((r) => (
        <span key={r.assignmentId}>
          <span>{r.scopeName}</span>
          <span title={r.source === 'group' ? '继承角色，请前往用户组调整' : undefined}>
            {roleLabelZh(r.roleCode)}
            {r.source === 'group' && ' · 组：' + r.groupName}
          </span>
          {revoke && r.source !== 'group' && r.scopeType === 'team' && r.roleCode !== 'machine_owner' && (
            <Button
              variant="rimless"
              embedded
              type="button"
              className={sheet['trigger']}
              aria-label={'撤销角色 ' + roleLabelZh(r.roleCode)}
              onClick={() => revoke(r.assignmentId)}
            >
              ×
            </Button>
          )}
        </span>
      ))}
      {!person.roles.length && '—'}
    </div>
  );
}
function Editor({ panel, data, api, close, onManage }: Props & { panel: Panel; close: () => void }) {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState('');
  const formId = useId();
  const dept = panel.kind === 'create' ? data.departments?.find((d) => d.id === panel.edit) : undefined;
  const title = {
    create: dept ? '设置部门信息' : '添加部门',
    batch: '批量叠加授角色',
    assign: '分配部门',
    manage: data.teamId ? '权限与交接' : '成员详情',
    rename: '编辑姓名',
  }[panel.kind];
  const person = 'personId' in panel ? data.members.find((p) => p.id === panel.personId) : undefined;
  if ('personId' in panel && !person)
    return (
      <DetailDrawer mask title={title} onClose={close}>
        该成员已移出团队
      </DetailDrawer>
    );
  const departments = data.departments ?? [];
  function canParent(id: string) {
    // Count the moved subtree as well as its new ancestors.
    let depth = 0,
      current: string | null | undefined = id;
    while (current && depth < 6) {
      if (current === dept?.id) return false;
      current = departments.find((d) => d.id === current)?.parentId;
      depth++;
    }
    function height(parent: string): number {
      return 1 + Math.max(0, ...departments.filter((d) => d.parentId === parent).map((d) => height(d.id)));
    }
    return depth + (dept ? height(dept.id) : 1) <= 6;
  }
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
        const { id, membershipId, memberVersion } = person!;
        const raw = form.get('name');
        const name = typeof raw === 'string' ? personName(raw) : undefined;
        if (!name || /\p{Cc}/u.test(name)) throw Error('请输入成员姓名，不能使用角色名称');
        await api.write(
          base + '/members/' + encodeURIComponent(id) + '/name',
          {
            name,
            membershipId,
            memberVersion,
            ...(form.get('title') || person!.title ? { title: form.get('title') || null } : {}),
          },
          'PATCH',
        );
        if (id === api.actorId) await api.refreshScopes?.();
      } else if (panel.kind === 'create') {
        const raw = form.get('name');
        const name = typeof raw === 'string' ? raw.trim() : '';
        if (!name) throw Error('请输入部门名称');
        const body = {
          name,
          parentId: dept ? form.get('parent') || null : (panel.parent ?? null),
          leadMemberId: form.get('lead') || null,
          sortOrder: Number(form.get('sort')),
        };
        if (dept) await api.write(path + '/' + dept.id, body, 'PATCH');
        else await api.write(path, body);
      } else if (panel.kind === 'batch') {
        const roleCodes = form.getAll('roleCodes');
        if (!roleCodes.length) throw Error('请至少选择一个角色');
        await api.write('roles/assign-batch', {
          scopeType: 'team',
          scopeRefId: data.teamId,
          memberIds: panel.people.map((m) => m.id),
          roleCodes,
        });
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

  if (panel.kind === 'create') {
    if (panel.edit && !dept)
      return (
        <Dialog title="部门信息" onClose={close}>
          该部门已不存在，请刷新后重试。
        </Dialog>
      );
    if (panel.deleting && dept && api)
      return (
        <ConfirmDialog
          title="删除部门"
          danger
          confirmLabel="确认删除"
          closeDisabled={busy}
          onClose={close}
          onConfirm={() => {
            setBusy(true);
            void api.write('teams/' + data.teamId + '/departments/' + dept.id, {}, 'DELETE').then(
              () => {
                api.refresh();
                close();
              },
              (e: unknown) => {
                fail(e instanceof Error ? e.message : '删除失败');
                setBusy(false);
              },
            );
          }}
        >
          删除「{dept.name}」将解除成员与该部门的关联，成员仍保留在团队中。
          {error && <FormError as="p">{error}</FormError>}
        </ConfirmDialog>
      );
    return (
      <Dialog
        title={title}
        closeDisabled={busy}
        onClose={close}
        footer={
          <>
            <Button disabled={busy} onClick={close}>
              取消
            </Button>
            <Button form={formId} variant="primary" disabled={busy} type="submit">
              确定
            </Button>
          </>
        }
      >
        <form className="team-create-form department-form" id={formId} onSubmit={(e) => void save(e)}>
          <label className="field-group">
            <span className="os-required">部门名称</span>
            <Input
              data-initial-focus
              name="name"
              required
              maxLength={255}
              placeholder="请输入"
              defaultValue={dept?.name}
              disabled={busy}
            />
          </label>
          <label className="field-group">
            部门负责人
            <Select
              aria-label="部门负责人"
              searchable
              groupLabel="成员"
              name="lead"
              defaultValue={dept?.leadMemberId ?? ''}
              disabled={busy}
            >
              <option value="">请选择</option>
              {data.members
                .filter((m) => m.status === 'active' && !m.suspended)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {memberName(m)} · {m.email}
                  </option>
                ))}
            </Select>
          </label>
          {dept && (
            <>
              <label className="field-group">
                上级部门
                <Select aria-label="上级部门" name="parent" defaultValue={dept.parentId ?? ''} disabled={busy}>
                  <option value="">团队根目录</option>
                  {data.departments
                    ?.filter((d) => canParent(d.id))
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {departmentPath(data, d.id)}
                      </option>
                    ))}
                </Select>
              </label>
              <label className="field-group">
                排序
                <Input type="number" name="sort" min="0" defaultValue={dept.sortOrder ?? 0} disabled={busy} />
              </label>
            </>
          )}
          {error && <FormError as="p">{error}</FormError>}
        </form>
      </Dialog>
    );
  }
  return (
    <>
      <DetailDrawer
        mask
        title={title}
        onClose={() => {
          if (!busy) close();
        }}
      >
        <div className={'mi mi-panel tm-editor ' + members['editor']}>
          {panel.kind === 'manage' && person ? (
            <MemberDetails api={api} data={data} person={person} act={act} badges={<Badges person={person} />} />
          ) : (
            <form onSubmit={(e) => void save(e)}>
              {panel.kind === 'batch' && <RoleChecks admin={data.canAdmin} scope="team" />}
              <p>所属团队 · {data.teams[0]?.name}</p>
              {panel.kind === 'rename' && (
                <>
                  <p>{person!.email}</p>
                  <label>
                    成员姓名
                    <Input
                      name="name"
                      defaultValue={personName(person!.name) ?? ''}
                      required
                      maxLength={200}
                      placeholder={memberName(person!)}
                    />
                  </label>
                  <label>
                    职位
                    <Input name="title" maxLength={120} defaultValue={person!.title ?? ''} />
                  </label>{' '}
                  <p>修改后，该成员在本组织各团队中的姓名都会更新。登录账号和权限保持不变。</p>
                </>
              )}
              {panel.kind === 'assign' && (
                <>
                  <p>已选择 {panel.people.length} 位成员</p>
                  <label>
                    主属部门
                    <Select native name="department" required defaultValue="">
                      <option value="" disabled>
                        请选择部门
                      </option>
                      {(data.departments ?? []).map((d) => (
                        <option value={d.id} key={d.id}>
                          {departmentPath(data, d.id)}
                        </option>
                      ))}
                      <option value="unassigned">移出部门，保留团队成员身份</option>
                    </Select>
                  </label>
                </>
              )}
              {error && <FormError as="p">{error}</FormError>}
              {panel.kind !== 'manage' && (
                <footer>
                  <Button variant="rimless" embedded type="button" disabled={busy} onClick={close}>
                    取消
                  </Button>
                  <Button variant="primary" className="tm-primary" type="submit" disabled={busy}>
                    {busy ? '保存中…' : panel.kind === 'rename' ? '保存姓名' : '确认分配'}
                  </Button>
                </footer>
              )}
            </form>
          )}
        </div>
      </DetailDrawer>
    </>
  );
}
export function TeamMemberTable(props: Props) {
  const { data, orgTools, api, onManage, onInvitations } = props;
  const { orgName = '全部团队' } = props;
  const [treeClosed, setTreeClosed] = useState(false);
  const [current, choose] = useState(data.teamId ? 'root' : (props.initialNode ?? 'root')),
    [query, search] = useState(''),
    [role, filterRole] = useState(''),
    [filter, filterBy] = useState('');
  const [page, go] = useState(1),
    [ids, select] = useState<string[]>([]),
    [panel, show] = useState<Panel>();
  const compact = !!data.teamId;
  const [detailId, setDetailId] = useState<string>();
  const detail = compact && detailId ? data.members.find((m) => m.id === detailId) : undefined;
  const [addTo, setAddTo] = useState<string>();
  const destination = data.departments?.find((d) => d.id === addTo);
  const [addError, failAdd] = useState('');
  const [removing, setRemoving] = useState<Person[]>();
  const [busy, setBusy] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const table = useRef<HTMLDivElement>(null);
  const department = data.departments?.find((d) => d.id === current);
  const team = data.teams.find(
    (t) =>
      t.id === data.teamId ||
      t.id === department?.teamId ||
      current === 'team:' + t.id ||
      current === 'unassigned:' + t.id,
  );
  const scope = team ? teamRoster(data, team.id) : data;
  const { members, departments = [] } = scope;
  const node = department || current in systemNodes || team ? current : 'root';
  const filterNode = node.startsWith('team:') ? 'root' : node.startsWith('unassigned:') ? 'unassigned' : node;
  const label = department?.name ?? systemNodes[filterNode as keyof typeof systemNodes] ?? team?.name ?? orgName;
  const roles = [...new Set(members.flatMap((m) => m.roles.map((r) => r.roleCode)))];
  const rows = members.filter(
    (m) =>
      inNode(m, filterNode, departments) &&
      (!role || m.roles.some((r) => r.roleCode === role)) &&
      (filter === 'assigned'
        ? inNode(m, 'assigned', departments)
        : !filter || (m.suspended ? 'deactivated' : m.status) === filter || m.source === filter) &&
      (memberName(m) + ' ' + m.email + ' ' + (m.employeeNumber ?? ''))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(rows.length / pageSize)),
    number = Math.min(page, pages),
    start = (number - 1) * pageSize;
  const visible = rows.slice(start, start + pageSize);
  const protectedRow = (m: Person) =>
    !data.canAdmin &&
    (m.protectedMember || m.roles.some((r) => r.roleCode === 'org_admin' || r.roleCode === 'team_lead'));
  const available = team
    ? visible.filter((m) => !protectedRow(m) && !m.suspended && m.status === 'active' && m.membershipId && m.version)
    : [];
  const selected = available.filter((m) => ids.includes(m.id));
  function reset(next = 1) {
    select([]);
    go(next);
    if (table.current) table.current.scrollTop = 0;
  }
  async function removeMembers() {
    if (!api || !data.teamId || !removing || busy) return;
    setBusy(true);
    setRemoveError('');
    const failed: Person[] = [];
    for (const person of removing) {
      try {
        await api.write(
          'teams/' + encodeURIComponent(data.teamId) + '/members/' + encodeURIComponent(person.id),
          {},
          'DELETE',
        );
      } catch {
        failed.push(person);
      }
    }
    setBusy(false);
    select(failed.map((m) => m.id));
    setRemoving(failed.length ? failed : undefined);
    if (!failed.length) setDetailId(undefined);
    if (failed.length) setRemoveError(failed.length + ' 位成员未能移出，请检查权限或刷新后重试。');
    if (failed.length < removing.length) api.refresh();
    if (removing.some((m) => m.id === api.actorId && !failed.includes(m))) await api.refreshScopes?.();
  }
  const actions = (
    <div className="tm-tools">
      {orgTools}
      {onManage && (
        <Button variant="primary" className="tm-primary" onClick={() => onManage('邀请成员', team?.id)}>
          <Plus size={14} />
          邀请成员
        </Button>
      )}
    </div>
  );
  return (
    <>
      {detail ? (
        <TeamMemberDetail
          key={detail.membershipId ?? detail.id}
          member={detail}
          data={data}
          api={api}
          back={() => setDetailId(undefined)}
          permissions={() => show({ kind: 'manage', personId: detail.id })}
          remove={
            api &&
            !protectedRow(detail) &&
            !detail.suspended &&
            detail.status === 'active' &&
            detail.membershipId &&
            detail.version
              ? () => {
                  setRemoveError('');
                  setRemoving([detail]);
                }
              : undefined
          }
        />
      ) : (
        <div className="tm-layout">
          <TeamMemberTree
            orgName={orgName}
            data={data}
            node={node}
            closed={treeClosed}
            onCollapse={() => setTreeClosed(true)}
            choose={(id) => {
              choose(id);
              reset();
            }}
            onCreate={
              api
                ? (parent, id) => {
                    if (id || parent) {
                      choose(parent ?? 'team:' + id);
                      reset();
                    }
                    show({ kind: 'create', parent });
                  }
                : undefined
            }
            onEdit={
              api
                ? (edit) => {
                    choose(edit);
                    reset();
                    show({ kind: 'create', edit });
                  }
                : undefined
            }
            onAddMembers={(id) => {
              setAddTo(id);
              failAdd('');
            }}
            onDelete={(id) => show({ kind: 'create', edit: id, deleting: true })}
            onInvitations={onInvitations}
          />
          <section className="tm-main" data-compact={compact}>
            <header>
              <div className="tm-heading">
                {treeClosed && (
                  <Button
                    variant="rimless"
                    embedded
                    type="button"
                    aria-expanded={false}
                    aria-label="展开组织架构"
                    title="展开组织架构"
                    onClick={() => setTreeClosed(false)}
                  >
                    <PanelLeft size={15} />
                  </Button>
                )}
                <h2>{label}的成员列表</h2>
              </div>
              {!data.teamId && actions}
            </header>
            <div className="tm-bar">
              {compact ? (
                <>
                  <div className="tm-member-actions">
                    <Button
                      variant="rimless"
                      embedded
                      type="button"
                      disabled={!selected.length}
                      onClick={() => show({ kind: 'assign', people: selected })}
                    >
                      加入部门
                    </Button>
                    <Button
                      variant="rimless"
                      embedded
                      type="button"
                      className="tm-remove"
                      disabled={!selected.length}
                      onClick={() => {
                        setRemoveError('');
                        setRemoving(selected);
                      }}
                    >
                      删除成员
                    </Button>
                  </div>
                  <Select
                    aria-label="快捷筛选"
                    value={role ? 'role:' + role : filter}
                    onValueChange={(next) => {
                      filterRole(next.startsWith('role:') ? next.slice(5) : '');
                      filterBy(next.startsWith('role:') ? '' : next);
                      reset();
                    }}
                  >
                    <option value="">快捷筛选</option>
                    <option value="assigned">已分配部门</option>
                    <option value="active">活跃成员</option>
                    <option value="deactivated">已停用成员</option>
                    {roles.map((code) => (
                      <option key={code} value={'role:' + code}>
                        {roleLabelZh(code)}
                      </option>
                    ))}
                    {Object.entries(sources).map(([key, text]) => (
                      <option key={key} value={key}>
                        {text}
                      </option>
                    ))}
                  </Select>
                </>
              ) : (
                <strong>
                  成员 <span>{rows.length}</span>
                </strong>
              )}
              <label>
                <Search size={15} />
                <Input
                  variant="decorated"
                  type="search"
                  aria-label="搜索成员"
                  placeholder={compact ? '输入用户名、邮箱、工号查找成员' : '搜索成员（姓名、邮箱）'}
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    reset();
                  }}
                />
              </label>
              {!compact && (
                <>
                  <Select
                    aria-label="筛选角色"
                    value={role}
                    onValueChange={(next) => {
                      filterRole(next);
                      reset();
                    }}
                  >
                    <option value="">全部角色</option>
                    {roles.map((r) => (
                      <option value={r} key={r}>
                        {roleLabelZh(r)}
                      </option>
                    ))}
                  </Select>
                  <Select
                    aria-label="筛选来源或状态"
                    value={filter}
                    onValueChange={(next) => {
                      filterBy(next);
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
                  </Select>
                </>
              )}
            </div>
            {!!selected.length && (
              <div className="tm-batch">
                已选 {selected.length} 人
                {!compact && (
                  <Button
                    variant="primary"
                    className="tm-primary"
                    onClick={() => show({ kind: 'assign', people: selected })}
                  >
                    分配部门
                  </Button>
                )}
                <Button variant="rimless" embedded onClick={() => show({ kind: 'batch', people: selected })}>
                  批量叠加授角色
                </Button>
                <Button variant="rimless" embedded onClick={() => select([])}>
                  取消选择
                </Button>
              </div>
            )}
            {api && !team && <small>请选择团队或部门后，再批量分配部门或授予角色。</small>}
            <div className="tm-scroll" ref={table}>
              <DataTable aria-label="团队成员">
                <thead>
                  <tr>
                    {api && team && (
                      <th>
                        <Checkbox
                          labelled

                          aria-label="选择本页成员"
                          checked={!!available.length && selected.length === available.length}
                          disabled={!available.length}
                          onChange={(e) => select(e.target.checked ? available.map((m) => m.id) : [])}
                        />
                      </th>
                    )}
                    {compact ? (
                      <>
                        <th>用户名 ({rows.length})</th>
                        <th>邮箱</th>
                        <th>部门</th>
                        <th>用户组</th>
                      </>
                    ) : (
                      <>
                        <th>成员</th>
                        <th>部门与角色</th>
                        <th>来源</th>
                        <th>状态</th>
                        <th>最近活跃</th>
                        <th>操作</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((m) => {
                    const primary = m.primaryDepartmentId ?? m.departmentId;
                    const label = memberName(m);
                    const avatar = compact ? Array.from(label).at(/^\p{Script=Han}+$/u.test(label) ? -1 : 0) : label;
                    const summary = memberSummary(m, label);
                    const lead = m.roles.some(
                      (r) => r.roleCode === 'team_lead' && (!r.scopeRefId || r.scopeRefId === data.teamId),
                    );
                    const groupNames = m.groupNames ?? [
                      ...new Set(m.roles.flatMap((r) => (r.groupName ? [r.groupName] : []))),
                    ];
                    const checked = selected.includes(m),
                      active = m.status === 'active' && !m.suspended;
                    return (
                      <tr
                        key={m.id}
                        data-testid={'c4-member-row-' + m.id}
                        aria-selected={checked}
                        tabIndex={compact ? 0 : undefined}
                        onKeyDown={(e) => {
                          if (compact && e.key === 'Enter' && e.target === e.currentTarget) setDetailId(m.id);
                        }}
                        onClick={() => (compact ? setDetailId(m.id) : show({ kind: 'manage', personId: m.id }))}
                      >
                        {api && team && (
                          <td onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              labelled
                              aria-label={'选择 ' + label}

                              disabled={!available.includes(m)}
                              checked={checked}
                              onChange={(e) =>
                                select(e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id))
                              }
                            />
                          </td>
                        )}
                        <td>
                          <div className="tm-person">
                            <Avatar.Member
                              decorative
                              size={compact ? 'compact' : 'member'}
                              name={avatar ?? label}
                              memberId={m.id}
                            />
                            <div>
                              <div className="tm-person-name">
                                {compact ? (
                                  <>
                                    <Button
                                      variant="rimless"
                                      embedded
                                      type="button"
                                      className="tm-open-person"
                                      title={label}
                                      aria-label={'管理 ' + label}
                                    >
                                      {label}
                                    </Button>
                                    {active ? (
                                      lead && <small>团队负责人</small>
                                    ) : (
                                      <small>{m.suspended ? '已禁用' : '已离职'}</small>
                                    )}
                                  </>
                                ) : (
                                  <strong title={label}>{label}</strong>
                                )}
                                {api && team && data.canAdmin && active && m.membershipId && m.memberVersion && (
                                  <Button
                                    variant="rimless"
                                    embedded
                                    type="button"
                                    className="tm-rename"
                                    title="编辑姓名"
                                    aria-label={'编辑姓名 ' + label}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      show({ kind: 'rename', personId: m.id });
                                    }}
                                  >
                                    <PenLine size={15} />
                                  </Button>
                                )}
                              </div>
                              {!compact && <small title={summary}>{summary}</small>}
                            </div>
                          </div>
                        </td>
                        {compact ? (
                          <>
                            <td title={m.email}>{m.email}</td>
                            <td>
                              {active
                                ? [primary, ...(m.secondaryDepartmentIds ?? [])]
                                    .flatMap((id) => (id ? [departmentPath(scope, id)] : []))
                                    .join('、') || '未分配部门'
                                : m.suspended
                                  ? '已禁用'
                                  : '已离职'}
                            </td>
                            <td title={groupNames.join('、')}>{groupNames.join('、') || '－'}</td>
                          </>
                        ) : (
                          <>
                            <td>
                              <div className="tm-badges">
                                {!team &&
                                  m.teams.map((t) => (
                                    <span key={t.id}>
                                      <span>{t.name}</span>
                                      <span>
                                        {[
                                          t.primaryDepartmentId
                                            ? '主 · ' + departmentPath(data, t.primaryDepartmentId)
                                            : '未分配部门',
                                          ...(t.secondaryDepartmentIds ?? []).map(
                                            (id) => '兼 · ' + departmentPath(data, id),
                                          ),
                                        ].join('、')}
                                      </span>
                                    </span>
                                  ))}
                                {team && primary && <span>主 · {departmentPath(data, primary)}</span>}
                                {team &&
                                  m.secondaryDepartmentIds?.map((d) => (
                                    <span key={d}>兼 · {departmentPath(data, d)}</span>
                                  ))}
                              </div>
                              <Badges person={m} />
                            </td>
                            <td data-source={m.source}>
                              {sources[m.source ?? ''] ?? '—'}
                              {m.githubOAuth && <small>GitHub 已授权</small>}
                            </td>
                            <td className={active ? 'tm-active' : ''}>
                              {active ? '活跃' : m.suspended ? '已禁用' : '已离职'}
                            </td>
                            <td>{m.lastActiveAt ? new Date(m.lastActiveAt).toLocaleString() : '暂无记录'}</td>
                            <td>
                              {props.rowActions && (
                                <details onClick={(e) => e.stopPropagation()}>
                                  <summary>更多</summary>
                                  {props.rowActions(m.id)}
                                </details>
                              )}
                              <Action.Group>
                                <Action stopPropagation={false} aria-label={'管理 ' + label}>
                                  {data.canAdmin && api ? '管理' : '查看'}
                                </Action>
                              </Action.Group>
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </DataTable>
              {!rows.length && (
                <div className="tm-empty">
                  没有符合条件的成员
                  <Button
                    variant="rimless"
                    embedded
                    onClick={() => {
                      choose('root');
                      search('');
                      filterRole('');
                      filterBy('');
                      reset();
                    }}
                  >
                    重置筛选条件
                  </Button>
                </div>
              )}
            </div>
            {(!compact || pages > 1) && (
              <footer>
                <span>
                  第 {rows.length ? start + 1 : 0}–{start + visible.length} 位，共 {rows.length} 位 ·{' '}
                  {Object.entries(sources)
                    .map(([key, text]) => text + ' ' + rows.filter((m) => m.source === key).length)
                    .join(' · ')}
                </span>
                <div>
                  <Button variant="rimless" embedded disabled={number === 1} onClick={() => reset(number - 1)}>
                    上一页
                  </Button>
                  {Array.from({ length: pages }, (_, i) => i + 1)
                    .filter((n) => Math.abs(n - number) <= 2)
                    .map((n) => (
                      <Button
                        variant="rimless"
                        embedded
                        key={n}
                        aria-current={n === number ? 'page' : undefined}
                        onClick={() => reset(n)}
                      >
                        {n}
                      </Button>
                    ))}
                  <Button variant="rimless" embedded disabled={number === pages} onClick={() => reset(number + 1)}>
                    下一页
                  </Button>
                </div>
              </footer>
            )}
          </section>
        </div>
      )}
      {api && destination && (
        <TeamMemberPicker
          teamName={team?.name ?? orgName}
          departments={departments}
          people={members.filter(
            (m) =>
              m.status === 'active' &&
              !protectedRow(m) &&
              m.membershipId &&
              m.version &&
              m.primaryDepartmentId !== destination.id &&
              m.departmentId !== destination.id &&
              !m.secondaryDepartmentIds?.includes(destination.id),
          )}
          groups={
            scope.userGroups ??
            [...new Set(members.flatMap((m) => m.groupNames ?? []))].map((name) => ({
              id: name,
              name,
              memberIds: members.filter((m) => m.groupNames?.includes(name)).map((m) => m.id),
            }))
          }
          busy={busy}
          message={addError && <FormError as="p">{addError}</FormError>}
          hint={'加入「' + destination.name + '」后，已有主部门保持不变。'}
          onClose={() => setAddTo(undefined)}
          onAdd={(ids) => {
            const selection = members
              .filter((m) => ids.includes(m.id))
              .map(({ membershipId, version }) => ({ membershipId, version }));
            setBusy(true);
            failAdd('');
            void api
              .write('teams/' + data.teamId + '/departments/assign', {
                departmentId: destination.id,
                selection,
                append: true,
              })
              .then(
                () => {
                  api.refresh();
                  setAddTo(undefined);
                  choose(destination.id);
                  reset();
                  search('');
                  filterRole('');
                  filterBy('');
                },
                (e: unknown) => failAdd(e instanceof Error ? e.message : '添加失败，请重试'),
              )
              .finally(() => setBusy(false));
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="删除成员"
          danger
          confirmLabel="确认移出团队"
          closeDisabled={busy}
          onClose={() => setRemoving(undefined)}
          onConfirm={() => void removeMembers()}
        >
          <p>
            确认将{removing.map((m) => memberName(m)).join('、')}移出「{team?.name}
            」？团队权限会被移除，组织账号和其他团队的成员身份会保留。
          </p>
          {removeError && <FormError as="p">{removeError}</FormError>}
        </ConfirmDialog>
      )}
      {panel && (
        <Editor
          {...props}
          data={panel.kind === 'manage' ? { ...data, teamId: team?.id ?? null } : scope}
          panel={panel}
          close={() => {
            show(undefined);
            select([]);
          }}
        />
      )}
    </>
  );
}
