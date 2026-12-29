import { useState } from 'react';
import { Button, ChevronRight, MemberSelect, UserAvatar, X } from '@fasrun/ui';
import { roleLabelZh } from './role-labels.js';
import type { OrganizationMember } from './OrganizationMembers.js';

export function OrganizationMemberDetail({
  member,
  members,
  teams,
  back,
  viewTeam,
  manage,
  canEdit,
  saveManager,
}: {
  member: OrganizationMember;
  members: OrganizationMember[];
  teams: { id: string; name: string; memberCount?: number }[];
  back: () => void;
  viewTeam: (id: string) => void;
  manage: (() => void) | undefined;
  canEdit: boolean;
  saveManager: (manager: string | null) => Promise<void>;
}) {
  const [saved, setSaved] = useState(member.managerMemberId ?? '');
  const [manager, choose] = useState(saved);
  const [busy, working] = useState(false);
  const [error, fail] = useState('');
  const [message, notify] = useState('');
  const editable = canEdit && member.status === 'active';
  const candidates = members.filter((m) => m.status === 'active' && m.id !== member.id);
  const selected = candidates.find((m) => m.id === manager);
  function select(id: string) {
    choose(id);
    fail('');
    notify('');
  }
  async function save() {
    if (!editable || busy || manager === saved) return;
    working(true);
    fail('');
    try {
      await saveManager(manager || null);
      setSaved(manager);
      notify('直属上级已更新');
    } catch (e) {
      fail(e instanceof Error ? e.message : '更新失败，请检查成员状态和上下级关系。');
    } finally {
      working(false);
    }
  }
  const roles = [
    ...new Set(member.roles.map((role) => [role.scopeName, roleLabelZh(role.roleCode)].filter(Boolean).join(' · '))),
  ];
  return (
    <div className="om-page om-detail">
      <nav aria-label="成员详情导航">
        <button type="button" disabled={busy} onClick={back}>
          组织成员
        </button>
        <ChevronRight size={16} />
        <h2>成员详情</h2>
      </nav>
      <section className="om-profile" aria-label="成员信息">
        <UserAvatar size="detail" decorative name={member.name || member.email} memberId={member.id} />
        <h3>{member.name || member.email}</h3>
        <p>{member.email}</p>
        <h4>所属团队</h4>
        <div className="om-joined">
          {member.teams.length === 0 && <p>暂未加入团队</p>}
          {member.teams.map((t) => {
            const team = teams.find((v) => v.id === t.id);
            const count =
              team?.memberCount ??
              members.filter((m) => m.status === 'active' && m.teams.some((v) => v.id === t.id)).length;
            return (
              <button
                key={t.id}
                type="button"
                disabled={busy || !team}
                onClick={() => viewTeam(t.id)}
                title={'查看' + t.name + '的组织成员'}
              >
                <span>{t.name}</span>
                <small>{count}</small>
                {team && <ChevronRight size={16} />}
              </button>
            );
          })}
        </div>
        <div className="om-attributes">
          <label htmlFor="om-manager">直属上级</label>
          {editable ? (
            <div className="om-manager">
              {selected && <UserAvatar size="option" name={selected.name} memberId={selected.id} decorative />}
              <MemberSelect
                id="om-manager"
                aria-label="直属上级"
                value={manager}
                disabled={busy}
                placeholder={manager ? '上级已停用' : '搜索成员'}
                members={candidates}
                onValueChange={select}
              />
              {manager && (
                <Button
                  size="xs"
                  variant="ghost"
                  iconOnly
                  aria-label="清除直属上级"
                  disabled={busy}
                  onClick={() => select('')}
                >
                  <X size={14} />
                </Button>
              )}
            </div>
          ) : (
            <span>{selected?.name ?? '未设置'}</span>
          )}
          <strong>状态</strong>
          <span>{member.status === 'active' ? '正常' : '已停用'}</span>
          <strong>成员角色</strong>
          <div className="om-member-roles">
            {roles.length ? roles.map((role) => <span key={role}>{role}</span>) : '暂无角色'}
          </div>
          {editable && (
            <div className="om-update">
              <Button variant="primary" size="sm" disabled={busy || saved === manager} onClick={() => void save()}>
                更新信息
              </Button>
              {error && <p role="alert">{error}</p>}
              {message && <span role="status">{message}</span>}
            </div>
          )}
        </div>
      </section>
      {manage && (
        <Button className="om-manage" disabled={busy} onClick={manage}>
          管理成员权限与账号
        </Button>
      )}
    </div>
  );
}
