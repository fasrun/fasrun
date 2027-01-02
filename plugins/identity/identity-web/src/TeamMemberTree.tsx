import sheet from './TeamMemberTree.module.css';
import { Button, Ban, ChevronDown, ChevronRight, PanelLeft, Plus, Shield, Users } from '@fasrun/ui';
import { DirectoryMenu } from './DirectoryMenu.js';
import { useState } from 'react';
import type { DirectoryData, Person } from './MemberManagement.js';

export const systemNodes = {
  assigned: '部门',
  unassigned: '未分配部门',
  noteam: '未分配团队',
  organization: '全组织角色',
  disabled: '已停用成员',
};
export function inNode(person: Person, node: string, departments: DirectoryData['departments'] = []) {
  switch (node) {
    case 'root':
      return true;
    case 'noteam':
      return person.status === 'active' && !person.teams.length;
    case 'disabled':
      return person.status === 'deactivated';
    case 'organization':
      return person.roles.some((r) => r.scopeType === 'organization');
    case 'assigned':
    case 'unassigned': {
      const assigned = Boolean(
        person.primaryDepartmentId || person.departmentId || person.secondaryDepartmentIds?.length,
      );
      return person.status === 'active' && assigned === (node === 'assigned');
    }
    default:
      return (
        person.status === 'active' &&
        [person.primaryDepartmentId ?? person.departmentId, ...(person.secondaryDepartmentIds ?? [])].some((id) => {
          for (let n = 0; id && n < 6; n++) {
            if (id === node) return true;
            id = departments.find((d) => d.id === id)?.parentId;
          }
          return false;
        })
      );
  }
}
function FolderIcon() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
    >
      <path d="M2 5Q2 3 4 3h4l2 2h6q2 0 2 2v8q0 2-2 2H4q-2 0-2-2Z" fill="currentColor" fillOpacity=".15" />
    </svg>
  );
}
export function TeamFolderIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
      <path d="M0 2a1 1 0 0 1 1-1h5l2 4h7a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1Z" />
    </svg>
  );
}
export function teamRoster(data: DirectoryData, teamId: string): DirectoryData {
  if (data.teamId === teamId) return data;
  return {
    ...data,
    teamId,
    teams: data.teams.filter((t) => t.id === teamId),
    departments: (data.departments ?? []).filter((d) => d.teamId === teamId),
    members: data.members.flatMap((m) => {
      const membership = m.teams.find((t) => t.id === teamId);
      if (!membership) return [];
      return [
        {
          ...m,
          ...(membership.membershipId ? { membershipId: membership.membershipId } : {}),
          ...(membership.version ? { version: membership.version } : {}),
          ...(membership.memberVersion ? { memberVersion: membership.memberVersion } : {}),
          primaryDepartmentId: membership.primaryDepartmentId ?? null,
          departmentId: membership.primaryDepartmentId ?? null,
          secondaryDepartmentIds: membership.secondaryDepartmentIds ?? [],
        },
      ];
    }),
  };
}
export function TeamMemberTree({
  orgName,
  data,
  node,
  choose,
  closed,
  onCollapse,
  onCreate,
  onEdit,
  onInvitations,
  onAddMembers,
  onDelete,
}: {
  data: DirectoryData;
  orgName: string;
  node: string;
  closed: boolean;
  onCollapse: () => void;
  choose: (node: string) => void;
  onAddMembers: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit?: ((id: string) => void) | undefined;
  onCreate?: ((id?: string, team?: string) => void) | undefined;
  onInvitations?: (() => void) | undefined;
}) {
  const [folded, fold] = useState<string[]>([]);
  const [open, expand] = useState(true);

  if (closed) return null;
  const { members, teams } = data;
  const teamId = data.teamId;
  const folder = teamId ? <TeamFolderIcon /> : <FolderIcon />;
  const invited = data.invitations.filter(
    (v) => v.status === 'pending' && (!teamId || (v.teamIds.includes(teamId) && v.source !== 'link')),
  );
  const invitations = onInvitations && (
    <Button variant="rimless" embedded className="tm-node" onClick={onInvitations}>
      {data.teamId ? folder : <Plus size={15} />}
      <span>{data.teamId ? '未激活成员' : '待接受邀请'}</span>
      <span>({invited.length})</span>
    </Button>
  );

  const row = (key: string, label: string, icon = folder, source = data, filter = key) => (
    <Button
      variant="rimless"
      embedded
      key={key}
      className="tm-node"
      aria-pressed={node === key}
      onClick={() => choose(key)}
    >
      {icon}
      <span title={label}>{label}</span>
      <span>({source.members.filter((m) => inNode(m, filter, source.departments)).length})</span>
    </Button>
  );
  function branches(source: DirectoryData, parent: string | null, depth = 0): React.ReactNode {
    const { departments = [], members } = source;
    if (depth >= 6) return null;
    return departments
      .filter((d) => (d.parentId ?? null) === parent)
      .map((d) => {
        const lead = members.find((m) => m.id === d.leadMemberId);
        const closed = folded.includes(d.id);
        return (
          <div key={d.id} className={[sheet['content'], depth && sheet['selected']].filter(Boolean).join(' ')}>
            <div className="tm-root tm-branch">
              {departments.some((c) => c.parentId === d.id) && (
                <Button
                  variant="rimless"
                  embedded
                  aria-label={(closed ? '展开' : '收起') + d.name}
                  aria-expanded={!closed}
                  onClick={() => fold(closed ? folded.filter((k) => k !== d.id) : [...folded, d.id])}
                >
                  {closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                </Button>
              )}
              {row(d.id, d.name, folder, source)}
              {lead && <small title={'部门负责人 · ' + lead.name}>{lead.name}</small>}
              {teamId && onCreate && onEdit ? (
                <DirectoryMenu
                  label={'部门操作 ' + d.name}
                  actions={[
                    { label: '添加同级部门', run: () => onCreate(d.parentId ?? undefined) },
                    ...(depth < 5 ? [{ label: '添加子部门', run: () => onCreate(d.id) }] : []),
                    { label: '添加成员', run: () => onAddMembers(d.id) },
                    { label: '设置部门信息', run: () => onEdit(d.id) },
                    { label: '删除', run: () => onDelete(d.id) },
                  ]}
                />
              ) : (
                <>
                  {' '}
                  {depth < 5 && onCreate && (
                    <Button
                      variant="rimless"
                      embedded
                      aria-label={'添加子部门 ' + d.name}
                      onClick={() => onCreate(d.id)}
                    >
                      ＋
                    </Button>
                  )}
                  {onEdit && (
                    <Button
                      variant="rimless"
                      embedded
                      title="重命名、移动或归档"
                      aria-label={'编辑部门 ' + d.name}
                      onClick={() => onEdit(d.id)}
                    >
                      ···
                    </Button>
                  )}
                </>
              )}
            </div>
            {!closed && branches(source, d.id, depth + 1)}
          </div>
        );
      });
  }
  return (
    <aside className="tm-tree" aria-label="团队组织架构">
      <header>
        <div>
          <h2>组织架构</h2>
          <p>
            在职成员 {members.filter((m) => m.status === 'active').length} / {members.length}
          </p>
        </div>
        <Button
          variant="rimless"
          embedded
          type="button"
          aria-expanded={true}
          aria-label="收起组织架构"
          title="收起组织架构"
          onClick={onCollapse}
        >
          <PanelLeft size={15} />
        </Button>
      </header>
      <div className={data.teamId ? 'tm-nodes tm-team-tree' : 'tm-nodes'}>
        <div className={data.teamId ? 'tm-root tm-branch' : 'tm-root'} data-active={node === 'root'}>
          <Button
            variant="rimless"
            embedded
            aria-label={(open ? '收起' : '展开') + (data.teamId ? '团队' : '部门')}
            aria-expanded={open}
            onClick={() => expand(!open)}
          >
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </Button>
          {row(
            'root',
            data.teamId ? (teams.find((t) => t.id === data.teamId)?.name ?? '当前团队') : orgName,
            data.teamId ? folder : <Users size={15} />,
          )}
          {data.teamId && onCreate && (
            <DirectoryMenu label="团队操作" actions={[{ label: '添加子部门', run: () => onCreate() }]} />
          )}
        </div>
        {open && (
          <div className="tm-branches">
            {data.teamId ? (
              <>
                {branches(data, null)}
                {row('unassigned', systemNodes.unassigned)}
                {row('disabled', '已禁用')}
                {invitations}
              </>
            ) : (
              teams.map((team) => {
                const source = teamRoster(data, team.id),
                  key = 'team:' + team.id,
                  collapsed = folded.includes(key);
                return (
                  <div key={key}>
                    <div className="tm-root tm-branch">
                      <Button
                        variant="rimless"
                        embedded
                        aria-label={(collapsed ? '展开' : '收起') + team.name}
                        aria-expanded={!collapsed}
                        onClick={() => fold(collapsed ? folded.filter((k) => k !== key) : [...folded, key])}
                      >
                        {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                      </Button>
                      {row(key, team.name, <Users size={15} />, source, 'root')}
                      {onCreate && (
                        <Button
                          variant="rimless"
                          embedded
                          aria-label={'添加一级部门 ' + team.name}
                          onClick={() => onCreate(undefined, team.id)}
                        >
                          ＋
                        </Button>
                      )}
                    </div>
                    {!collapsed && (
                      <div className="tm-branches">
                        {branches(source, null)}
                        {row('unassigned:' + team.id, systemNodes.unassigned, folder, source, 'unassigned')}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
        {!data.teamId && (
          <>
            <hr />
            {row('noteam', systemNodes.noteam, <Users size={15} />)}
            {data.canAdmin && row('organization', systemNodes.organization, <Shield size={15} />)}
            {row('disabled', systemNodes.disabled, <Ban size={15} />)}
            {invitations}
          </>
        )}
      </div>
    </aside>
  );
}
