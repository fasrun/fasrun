import { useEffect, useState, type ReactNode } from 'react';
import { PageHeader, FormError, Button, ChevronRight, ConfirmDialog, Select, X } from '@fasrun/ui';
import type { MemberApi, Person } from './MemberManagement.js';

type Member = Pick<
  Person,
  | 'id'
  | 'name'
  | 'email'
  | 'status'
  | 'teams'
  | 'protectedMember'
  | 'suspended'
  | 'primaryDepartmentId'
  | 'secondaryDepartmentIds'
> & {
  roles: (Partial<Person['roles'][number]> & { roleCode: string })[];
};
type Group = { id: string; name: string; roleCodes: string[]; memberIds: string[] };
type GroupList = { teamId: string; orgId: string; items: Group[] };
type Change =
  | { kind: 'group'; group: Group; grant: boolean }
  | { kind: 'grant'; name: string; ids: string[]; department?: boolean }
  | { kind: 'revoke'; name: string; id: string; assignment: string };
const definitions = [
  ['team_lead', '团队负责人', '管理本团队信息、成员、部门、用户组与团队配置。', ['org_admin']],
  ['requirement_reviewer', '需求评审人', '评审本团队的需求规格，遵循职责分离，不可自批。', []],
  ['design_reviewer', '设计评审人', '评审本团队的设计规格，遵循职责分离，不可自批。', []],
  ['merge_approver', '合并审批人', '审批本团队的合并请求，工作触发人及代码作者不可自批。', []],
  ['member', '普通成员', '在本团队创建、处理并查看工作。', ['org_admin', 'team_lead']],
  ['viewer', '只读成员', '查看本团队的工作与进度。', ['org_admin', 'team_lead', 'member']],
] as const;
type Definition = (typeof definitions)[number];
const specialNames = { org_admin: '组织管理员', team_lead: '团队负责人', member: '普通成员' };
type Props = {
  manage?: () => void;
  team: { id: string; name: string };
  back?: () => void;
  members: Member[];
  api?: MemberApi;
  onPreview?: ((id: string, grant: boolean, role: Definition[0]) => void) | undefined;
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

export function TeamPermissions(props: Props) {
  const { team, back, api, manage } = props;
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupError, setGroupError] = useState(false);
  const [revision, reload] = useState(0);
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

  return (
    <div className="org-settings team-permissions" data-standalone={!back}>
      <PageHeader
        level={2}
        title={
          <>
            {back ? (
              <>
                <Button type="button" onClick={back}>
                  团队管理
                </Button>
                <ChevronRight size={16} />
                {team.name} 团队权限配置
              </>
            ) : (
              '团队权限'
            )}
          </>
        }
        actions={
          <>
            {' '}
            {manage && (
              <Button size="sm" onClick={manage}>
                管理团队成员
              </Button>
            )}
          </>
        }
      />
      {groupError && (
        <FormError as="p">
          用户组加载失败。
          <Button size="xs" onClick={() => reload((v) => v + 1)}>
            重试
          </Button>
        </FormError>
      )}
      {definitions.map((definition) => (
        <TeamGrant
          key={team.id + definition[0]}
          {...props}
          groups={groups}
          path={path}
          definition={definition}
          reload={() => reload((n) => n + 1)}
        />
      ))}
    </div>
  );
}
function TeamGrant({
  team,
  members,
  api,
  onPreview,
  definition,
  groups,
  path,
  reload,
}: Props & { groups: Group[]; path: string; definition: Definition; reload: () => void }) {
  const [role, title, description, special] = definition;
  const [change, ask] = useState<Change>();
  const [busy, working] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const read = api?.read;
  const orgId = api?.orgId;
  const teamMembers = members.filter(
    (m) => m.status === 'active' && !m.suspended && m.teams.some((t) => t.id === team.id),
  );
  const matches = (m: Member, code: string) =>
    m.roles.filter(
      (r) =>
        r.roleCode === code &&
        (!api ||
          (code === 'org_admin'
            ? r.scopeType === 'organization' && r.scopeRefId === orgId
            : r.scopeType === 'team' && r.scopeRefId === team.id)),
    );
  const holders = teamMembers.flatMap((m) => {
    const roles = matches(m, role);
    return roles.length
      ? [{ member: m, direct: roles.find((r) => r.source !== 'group'), via: roles.filter((r) => r.source === 'group') }]
      : [];
  });
  const delegated = api && !api.data.canAdmin && api.data.teamId === team.id;
  const protectedMember = (m: Member) =>
    delegated && (m.protectedMember || matches(m, 'team_lead').length > 0 || m.id === api?.actorId);
  const editableGroup = (group: Group) =>
    !delegated ||
    (!group.roleCodes.includes('team_lead') &&
      group.memberIds.every((id) => teamMembers.some((m) => m.id === id && !protectedMember(m))));
  const eligible = teamMembers.filter(
    (m) =>
      !protectedMember(m) &&
      ![role, ...special].some(
        (code) =>
          matches(m, code).length || groups.some((g) => g.roleCodes.includes(code) && g.memberIds.includes(m.id)),
      ),
  );
  const options = new Map<string, { label: string; action: Change }>();
  for (const group of groups)
    if (editableGroup(group) && !group.roleCodes.includes(role)) {
      options.set('group:' + group.id, {
        label: '用户组 · ' + group.name,
        action: { kind: 'group', group, grant: true },
      });
    }
  const byDepartment = new Map<string, string[]>();
  for (const member of eligible) {
    const membership = api?.data.teamId === team.id ? member : member.teams.find((t) => t.id === team.id)!;
    const departments = new Set([membership.primaryDepartmentId, ...(membership.secondaryDepartmentIds ?? [])]);
    for (const id of departments) {
      if (!id) continue;
      const ids = byDepartment.get(id) ?? [];
      ids.push(member.id);
      byDepartment.set(id, ids);
    }
  }
  for (const dept of api?.data.departments ?? []) {
    if ((dept.teamId ?? api?.data.teamId) !== team.id) continue;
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
  const canEdit = api ? api.data.canAdmin || (delegated && role !== 'team_lead') : !!onPreview;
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
          group.roleCodes.includes(role) === change.grant ||
          group.memberIds.length !== change.group.memberIds.length ||
          group.memberIds.some((id) => !expectedMembers.has(id))
        )
          throw Error('用户组已变更，请刷新后重试。');
        const roles = group.roleCodes.filter((code) => code !== role);
        if (change.grant) roles.push(role);
        await api.write(path + '/' + encodeURIComponent(group.id), { roles }, 'PATCH');
        reload();
      } else if (change.kind === 'grant') {
        if (change.ids.length > 200) throw Error('每次最多授权 200 人，请分批选择成员。');
        if (api)
          await api.write('roles/assign-batch', {
            memberIds: change.ids,
            scopeType: 'team',
            scopeRefId: team.id,
            roleCodes: [role],
          });
        else for (const id of change.ids) onPreview?.(id, true, role);
      } else if (api) {
        await api.write('roles/' + encodeURIComponent(change.assignment) + '/revoke', {});
      } else onPreview?.(change.id, false, role);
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
        variant="danger-outline"
        disabled={busy}
        aria-label={'撤销' + label + '的' + title + '权限'}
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
  const managedGroups = groups.filter((g) => g.roleCodes.includes(role));
  const rows = [
    ...special.map((code) => (
      <div key={code}>
        {specialNames[code]}
        <small>特殊角色</small>
      </div>
    )),
    ...managedGroups.map((group) => (
      <div key={group.id}>
        <span>
          {group.name}（{group.memberIds.length} 人）
        </span>
        <small>用户组</small>
        {editableGroup(group) && remove(group.name, { kind: 'group', group, grant: false })}
      </div>
    )),
    ...holders.map(({ member, direct, via }) =>
      person(
        member,
        [...(direct ? ['成员'] : []), ...via.map((r) => '用户组 · ' + (r.groupName ?? r.groupId))],
        direct &&
          !protectedMember(member) &&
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
  const revoking = change?.kind === 'revoke' || (change?.kind === 'group' && !change.grant);
  return (
    <>
      <PermissionSection
        title={title}
        description={description}
        rows={rows}
        footer={
          <>
            {canEdit ? (
              <Select
                searchable
                groupLabel="成员"
                openOnFocus={false}
                disabled={busy || !canEdit}
                value=""
                aria-label={'添加' + title}
                placeholder="搜索用户组、部门、成员"
                onValueChange={(id) => open(options.get(id)?.action)}
              >
                {[...options].map(([key, v]) => (
                  <option key={key} value={key}>
                    {v.label}
                  </option>
                ))}
              </Select>
            ) : (
              <span>{api ? '仅组织管理员可调整团队负责人' : '预览模式'}</span>
            )}
            {notice && <p role="status">{notice}</p>}
          </>
        }
      />
      {change && (
        <ConfirmDialog
          danger={revoking}
          title={(revoking ? '撤销' : '授予') + title}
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
            <p>
              将授予「{change.name}」{title}角色。
            </p>
          )}
          {error && <FormError as="p">{error}</FormError>}
        </ConfirmDialog>
      )}
    </>
  );
}
