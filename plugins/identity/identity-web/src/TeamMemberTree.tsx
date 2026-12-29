import { useState } from 'react';
import { Ban, ChevronDown, ChevronRight, PanelLeft, Plus, Shield, Users } from '@fasrun/ui';
import type { DirectoryData, Person } from './MemberManagement.js';

export const systemNodes = {
  unassigned: '未分配部门',
  organization: '全组织角色',
  disabled: '已停用成员',
};
export function inNode(person: Person, node: string, departments: DirectoryData['departments'] = []) {
  switch (node) {
    case 'root':
      return true;
    case 'disabled':
      return person.status === 'deactivated';
    case 'organization':
      return person.roles.some((r) => r.scopeType === 'organization');
    case 'unassigned':
      return (
        !(person.primaryDepartmentId ?? person.departmentId) &&
        !person.secondaryDepartmentIds?.length &&
        person.status === 'active'
      );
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
export function TeamMemberTree({
  data,
  node,
  choose,
  closed,
  onCollapse,
  onCreate,
  onEdit,
  onInvitations,
}: {
  data: DirectoryData;
  node: string;
  closed: boolean;
  onCollapse: () => void;
  choose: (node: string) => void;
  onEdit?: ((id: string) => void) | undefined;
  onCreate?: ((id?: string) => void) | undefined;
  onInvitations?: (() => void) | undefined;
}) {
  const [folded, fold] = useState<string[]>([]);
  const [open, expand] = useState(true);
  if (closed) return null;
  const { members, departments = [], teams } = data;
  const count = (id: string) => members.filter((m) => inNode(m, id, departments)).length;
  const row = (key: string, label: string, icon = <FolderIcon />) => (
    <button key={key} className="tm-node" aria-pressed={node === key} onClick={() => choose(key)}>
      {icon}
      <span title={label}>{label}</span>
      <span>({count(key)})</span>
    </button>
  );
  function branches(parent: string | null, depth = 0): React.ReactNode {
    if (depth >= 6) return null;
    return departments
      .filter((d) => (d.parentId ?? null) === parent)
      .map((d) => {
        const lead = members.find((m) => m.id === d.leadMemberId);
        const closed = folded.includes(d.id);
        return (
          <div key={d.id} style={{ paddingInlineStart: depth ? 'var(--fasrun-space-2)' : 0 }}>
            <div className="tm-root tm-branch">
              {departments.some((c) => c.parentId === d.id) && (
                <button
                  aria-label={(closed ? '展开' : '收起') + d.name}
                  aria-expanded={!closed}
                  onClick={() => fold(closed ? folded.filter((k) => k !== d.id) : [...folded, d.id])}
                >
                  {closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                </button>
              )}
              {row(d.id, d.name)}
              {lead && <small title={'部门负责人 · ' + lead.name}>{lead.name}</small>}
              {depth < 5 && onCreate && (
                <button aria-label={'添加子部门 ' + d.name} onClick={() => onCreate(d.id)}>
                  ＋
                </button>
              )}
              {onEdit && (
                <button title="重命名、移动或归档" aria-label={'编辑部门 ' + d.name} onClick={() => onEdit(d.id)}>
                  ···
                </button>
              )}
            </div>
            {!closed && branches(d.id, depth + 1)}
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
        <button type="button" aria-expanded={true} aria-label="收起组织架构" title="收起组织架构" onClick={onCollapse}>
          <PanelLeft size={15} />
        </button>
      </header>
      <div className="tm-nodes">
        <div className="tm-root" data-active={node === 'root'}>
          <button aria-label={open ? '收起部门' : '展开部门'} aria-expanded={open} onClick={() => expand(!open)}>
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          {row('root', teams[0]!.name, <Users size={15} />)}
          {onCreate && (
            <button title="添加子部门" aria-label="添加子部门" onClick={() => onCreate()}>
              •••
            </button>
          )}
        </div>
        {open && (
          <div className="tm-branches">
            {branches(null)}
            {row('unassigned', systemNodes.unassigned)}
          </div>
        )}
        <hr />
        {data.canAdmin && row('organization', systemNodes.organization, <Shield size={15} />)}
        {row('disabled', systemNodes.disabled, <Ban size={15} />)}
        {onInvitations && (
          <button className="tm-node" onClick={onInvitations}>
            <Plus size={15} />
            <span>待接受邀请</span>
            <span>({data.invitations.filter((v) => v.status === 'pending').length})</span>
          </button>
        )}
      </div>
    </aside>
  );
}
