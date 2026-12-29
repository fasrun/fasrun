import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, ChevronRight, ConfirmDialog, Select, X } from '@fasrun/ui';
import type { MemberApi, Person } from './MemberManagement.js';

type Member = Pick<Person, 'id' | 'name' | 'email' | 'status' | 'teams'> & {
  roles: (Partial<Person['roles'][number]> & { roleCode: string })[];
};
type Group = { id: string; name: string; roleCodes: string[]; memberIds: string[] };
type GroupList = { teamId: string; orgId: string; items: Group[] };
type Change =
  | { kind: 'group'; group: Group; grant: boolean }
  | { kind: 'grant'; name: string; ids: string[]; department?: boolean }
  | { kind: 'revoke'; name: string; id: string; assignment: string };
type Props = {
  team: { id: string; name: string };
  back: () => void;
  members: Member[];
  api?: MemberApi;
  onPreview?: ((id: string, grant: boolean) => void) | undefined;
};

function PermissionSection({
  title,
  description,
  rows,
  footer,
}: {
  title: string;
  description: string;
  rows: ReactNode[];
  footer: ReactNode;
}) {
  return (
    <section className="org-grant" aria-label={title}>
      <h3>{title}</h3>
      <p>{description}</p>
      <div className="org-grant-list">
        <strong>以下成员拥有此操作权限</strong>
        {rows.length ? rows : <div className="team-grant-empty">暂未添加成员</div>}
        <footer>{footer}</footer>
      </div>
    </section>
  );
}

export function TeamPermissions({ team, back, members, api, onPreview }: Props) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupError, setGroupError] = useState(false);
  const [revision, reload] = useState(0);
  const [change, ask] = useState<Change>();
  const [busy, working] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const picker = useRef<HTMLDivElement>(null);
  const path = 'teams/' + encodeURIComponent(team.id) + '/user-groups';
  const read = api?.read;
  const orgId = api?.orgId;
  useEffect(() => {
    if (!read) return;
    const ctrl = new AbortController();
    setGroupError(false);
    void read<GroupList>(path, ctrl.signal)
      .then((data) => {
        if (data.teamId !== team.id || data.orgId !== orgId) throw Error();
        if (!ctrl.signal.aborted) setGroups(data.items);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setGroups([]);
          setGroupError(true);
        }
      });
    return () => ctrl.abort();
  }, [path, read, team.id, orgId, revision]);

  const active = members.filter((m) => m.status === 'active');
  const teamMembers = active.filter((m) => m.teams.some((t) => t.id === team.id));
  const admins = active.filter((m) =>
    m.roles.some(
      (r) => r.roleCode === 'org_admin' && (!api || (r.scopeType === 'organization' && r.scopeRefId === api.orgId)),
    ),
  );
  const leads = teamMembers.flatMap((m) => {
    const roles = m.roles.filter(
      (r) => r.roleCode === 'team_lead' && (!api || (r.scopeType === 'team' && r.scopeRefId === team.id)),
    );
    return roles.length
      ? [{ member: m, direct: roles.find((r) => r.source !== 'group'), via: roles.filter((r) => r.source === 'group') }]
      : [];
  });
  const sources = new Map<string, string[]>();
  for (const m of admins) sources.set(m.id, ['组织管理员']);
  for (const { member, direct, via } of leads) {
    const labels = sources.get(member.id) ?? [];
    if (direct) labels.push('团队管理员');
    for (const role of via) labels.push('用户组 · ' + (role.groupName ?? role.groupId));
    sources.set(member.id, labels);
  }
  const eligible = teamMembers.filter((m) => !sources.has(m.id));
  const options = new Map<string, { label: string; action: Change }>();
  for (const group of groups)
    if (!group.roleCodes.includes('team_lead')) {
      options.set('group:' + group.id, {
        label: '用户组 · ' + group.name,
        action: { kind: 'group', group, grant: true },
      });
    }
  const byDepartment = new Map<string, string[]>();
  for (const member of eligible) {
    const membership = member.teams.find((t) => t.id === team.id)!;
    const departments = new Set([membership.primaryDepartmentId, ...(membership.secondaryDepartmentIds ?? [])]);
    for (const id of departments) {
      if (!id) continue;
      const ids = byDepartment.get(id) ?? [];
      ids.push(member.id);
      byDepartment.set(id, ids);
    }
  }
  for (const dept of api?.data.departments ?? []) {
    if (dept.teamId !== team.id) continue;
    const ids = byDepartment.get(dept.id) ?? [];
    if (ids.length)
      options.set('department:' + dept.id, {
        label: '部门 · ' + dept.name + '（' + ids.length + ' 人）',
        action: { kind: 'grant', name: dept.name, ids, department: true },
      });
  }
  for (const m of eligible)
    options.set('member:' + m.id, {
      label: m.name + '（' + m.email + '）',
      action: { kind: 'grant', name: m.name + '（' + m.email + '）', ids: [m.id] },
    });
  const canEdit = api ? api.data.canAdmin : !!onPreview;
  function open(next?: Change) {
    fail('');
    notify('');
    ask(next);
  }
  async function save() {
    if (!change || busy || !canEdit) return;
    working(true);
    fail('');
    try {
      if (change.kind === 'group') {
        if (!api || !read) throw Error();
        const fresh = await read<GroupList>(path, new AbortController().signal);
        const group = fresh.items.find((g) => g.id === change.group.id);
        const expectedMembers = new Set(change.group.memberIds);
        if (
          fresh.teamId !== team.id ||
          fresh.orgId !== orgId ||
          !group ||
          group.name !== change.group.name ||
          group.roleCodes.includes('team_lead') === change.grant ||
          group.memberIds.length !== change.group.memberIds.length ||
          group.memberIds.some((id) => !expectedMembers.has(id))
        )
          throw Error('用户组已变更，请刷新后重试。');
        const roles = group.roleCodes.filter((code) => code !== 'team_lead');
        if (change.grant) roles.push('team_lead');
        await api.write(path + '/' + encodeURIComponent(group.id), { roles }, 'PATCH');
        reload((n) => n + 1);
      } else if (change.kind === 'grant') {
        if (change.ids.length > 200) throw Error('每次最多授权 200 人，请分批选择成员。');
        if (api)
          await api.write('roles/assign-batch', {
            memberIds: change.ids,
            scopeType: 'team',
            scopeRefId: team.id,
            roleCodes: ['team_lead'],
          });
        else for (const id of change.ids) onPreview?.(id, true);
      } else if (api) {
        await api.write('roles/' + encodeURIComponent(change.assignment) + '/revoke', {});
      } else onPreview?.(change.id, false);
      ask(undefined);
      notify(api ? '团队权限已更新' : '预览模式，仅在当前页面生效');
      api?.refresh();
      if (
        api?.actorId &&
        (change.kind === 'group'
          ? change.group.memberIds.includes(api.actorId)
          : change.kind === 'grant'
            ? change.ids.includes(api.actorId)
            : change.id === api.actorId)
      )
        await api.refreshScopes?.();
    } catch (e) {
      fail(e instanceof Error && e.message ? e.message : '权限更新失败，请重试。');
    } finally {
      working(false);
    }
  }
  const remove = (label: string, action: Change) =>
    canEdit && (
      <Button
        size="xs"
        iconOnly
        variant="ghost"
        disabled={busy}
        aria-label={'撤销' + label + '的团队管理员权限'}
        onClick={() => open(action)}
      >
        <X size={17} />
      </Button>
    );
  const person = (m: Member, labels: string[], action?: ReactNode) => (
    <div key={m.id}>
      <span title={m.name}>{m.name}</span>
      <span title={m.email}>（{m.email}）</span>
      {labels.map((label) => (
        <small key={label}>{label}</small>
      ))}
      {action}
    </div>
  );
  const holders = active.filter((m) => sources.has(m.id)).map((m) => person(m, sources.get(m.id)!));
  const managedGroups = groups.filter((g) => g.roleCodes.includes('team_lead'));
  const managerRows = [
    ...managedGroups.map((group) => (
      <div key={group.id}>
        <span>
          {group.name}（{group.memberIds.length} 人）
        </span>
        <small>用户组</small>
        {remove(group.name, { kind: 'group', group, grant: false })}
      </div>
    )),
    ...leads.map(({ member, direct, via }) =>
      person(
        member,
        [...(direct ? ['直接授权'] : []), ...via.map((r) => '用户组 · ' + (r.groupName ?? r.groupId))],
        direct &&
          (!api || direct.assignmentId) &&
          remove(member.name, {
            kind: 'revoke',
            name: member.name + '（' + member.email + '）',
            id: member.id,
            assignment: direct.assignmentId ?? '',
          }),
      ),
    ),
  ];
  const manage = canEdit && (
    <button
      className="mi-link"
      type="button"
      onClick={() => {
        picker.current?.scrollIntoView?.({ block: 'center' });
        picker.current?.querySelector('input')?.focus({ preventScroll: true });
      }}
    >
      在「团队管理员」中配置
      <ChevronRight size={15} />
    </button>
  );
  const revoking = change?.kind === 'revoke' || (change?.kind === 'group' && !change.grant);
  return (
    <div className="org-settings team-permissions">
      <h2>
        <button type="button" onClick={back} disabled={busy}>
          团队管理
        </button>
        <ChevronRight size={16} />
        {team.name} 团队权限配置
      </h2>
      <PermissionSection
        title="超级管理员"
        description="组织管理员可以管理团队信息、权限和团队配置，成员名单由组织权限统一维护。"
        rows={admins.map((m) => person(m, ['组织管理员']))}
        footer={
          <Select searchable value="" disabled placeholder="搜索成员" aria-label="超级管理员由组织权限管理">
            {null}
          </Select>
        }
      />
      <PermissionSection
        title="邀请团队成员"
        description="允许邀请新成员加入团队，由组织管理员和团队管理员自动获得。"
        rows={holders}
        footer={manage}
      />
      <PermissionSection
        title="团队管理员"
        description="团队管理员对应团队负责人，可管理团队信息、邀请成员和管理用户组。"
        rows={managerRows}
        footer={
          <div ref={picker}>
            <Select
              searchable
              openOnFocus={false}
              disabled={busy || !canEdit}
              value=""
              aria-label="添加团队管理员"
              placeholder="搜索用户组、部门、成员"
              onValueChange={(id) => open(options.get(id)?.action)}
            >
              {[...options].map(([key, v]) => (
                <option key={key} value={key}>
                  {v.label}
                </option>
              ))}
            </Select>
            {groupError && (
              <p role="alert">
                用户组加载失败。
                <Button size="xs" onClick={() => reload((n) => n + 1)}>
                  重试
                </Button>
              </p>
            )}
            {notice && <p role="status">{notice}</p>}
            {error && !change && <p role="alert">{error}</p>}
          </div>
        }
      />
      <PermissionSection
        title="管理用户组"
        description="允许新建、删除用户组，添加或移除组内成员，由组织管理员和团队管理员自动获得。"
        rows={holders}
        footer={manage}
      />
      {change && (
        <ConfirmDialog
          title={revoking ? '撤销团队管理员' : '授予团队管理员'}
          confirmLabel={revoking ? '确认撤销' : '确认授权'}
          onConfirm={() => void save()}
          closeDisabled={busy}
          onClose={() => open()}
        >
          <p>团队「{team.name}」</p>
          {change.kind === 'group' ? (
            <p>
              用户组「{change.group.name}」当前有 {change.group.memberIds.length} 名活跃成员。
              {change.grant ? '授权对当前和后续入组成员生效。' : '撤销后仍保留成员的直接授权和其他用户组权限。'}
            </p>
          ) : change.kind === 'revoke' ? (
            <p>只撤销「{change.name}」的直接授权，保留其他角色和用户组权限。</p>
          ) : change.department ? (
            <p>
              将向「{change.name}」当前的 {change.ids.length}{' '}
              名符合条件的成员逐一授权。后续部门成员变化不会自动调整权限。
            </p>
          ) : (
            <p>将授予「{change.name}」团队负责人角色，包含邀请团队成员和管理用户组等权限。</p>
          )}
          {error && <p role="alert">{error}</p>}
        </ConfirmDialog>
      )}
    </div>
  );
}
