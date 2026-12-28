import { useState } from 'react';
import { Ban, ChevronDown, ChevronRight, PanelLeft, Plus, Shield, Users } from '@fasrun/ui';
import type { DirectoryData, Person } from './MemberManagement.js';

export const systemNodes = {
  unassigned: '未分配部门',
  organization: '全组织角色',
  disabled: '已停用成员',
};
export function inNode(person: Person, node: string) {
  switch (node) {
    case 'root':
      return true;
    case 'disabled':
      return person.status === 'deactivated';
    case 'organization':
      return person.roles.some((r) => r.scopeType === 'organization');
    case 'unassigned':
      return !person.departmentId && person.status === 'active';
    default:
      return person.departmentId === node && person.status === 'active';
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
  onCreate,
  onInvitations,
}: {
  data: DirectoryData;
  node: string;
  choose: (node: string) => void;
  onCreate?: (() => void) | undefined;
  onInvitations?: (() => void) | undefined;
}) {
  const [closed, collapse] = useState(false),
    [open, expand] = useState(true);
  const { members, departments = [], teams } = data;
  const count = (id: string) => members.filter((m) => inNode(m, id)).length;
  const row = (key: string, label: string, icon = <FolderIcon />) => (
    <button key={key} className="tm-node" aria-pressed={node === key} onClick={() => choose(key)}>
      {icon}
      <span title={label}>{label}</span>
      <span>({count(key)})</span>
    </button>
  );
  return (
    <aside className="tm-tree" data-closed={closed} aria-label="团队组织架构">
      <header>
        {!closed && (
          <div>
            <h2>组织架构</h2>
            <p>
              在职成员 {members.filter((m) => m.status === 'active').length} / {members.length}
            </p>
          </div>
        )}
        <button
          aria-expanded={!closed}
          title={closed ? '展开组织架构' : '收起组织架构'}
          onClick={() => collapse(!closed)}
        >
          <PanelLeft size={15} />
        </button>
      </header>
      {!closed && (
        <div className="tm-nodes">
          <div className="tm-root" data-active={node === 'root'}>
            <button aria-label={open ? '收起部门' : '展开部门'} aria-expanded={open} onClick={() => expand(!open)}>
              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {row('root', teams[0]!.name, <Users size={15} />)}
            {onCreate && (
              <button title="添加子部门" aria-label="添加子部门" onClick={onCreate}>
                •••
              </button>
            )}
          </div>
          {open && (
            <div className="tm-branches">
              {departments.map((dep) => row(dep.id, dep.name))}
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
      )}
    </aside>
  );
}
