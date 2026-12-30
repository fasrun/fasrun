import { useState } from 'react';
import { personName } from '@fasrun/plugin-identity-common';
import { Input, Button, ConfirmDialog, Select, ChevronRight, MemberSelect, UserAvatar, X } from '@fasrun/ui';
import { memberName, roleLabelZh } from './role-labels.js';
import type { MemberApi } from './MemberManagement.js';
import type { OrganizationMember } from './OrganizationMembers.js';

export function OrganizationMemberDetail({
  member,
  members,
  teams,
  back,
  viewTeam,
  offboard,
  api,
  canEdit,
  rename,
  saveManager,
}: {
  member: OrganizationMember;
  members: OrganizationMember[];
  teams: { id: string; name: string; memberCount?: number }[];
  back: () => void;
  viewTeam: (id: string) => void;
  offboard: (() => void) | undefined;
  api: MemberApi | undefined;
  canEdit: boolean;
  rename:
    | ((
        name: string,
        title: string | null,
        memberVersion: number,
      ) => Promise<{ name: string; title: string | null; version: number } | undefined>)
    | undefined;
  saveManager: (manager: string | null) => Promise<void>;
}) {
  const [profile, setProfile] = useState({
    name: member.name,
    title: member.title ?? '',
    version: member.memberVersion,
  });
  const [name, setName] = useState(profile.name);
  const [title, setTitle] = useState(profile.title);
  const changed = name.trim() !== profile.name || title.trim() !== profile.title;
  const invalid = changed && (!personName(name) || /\p{Cc}/u.test(name));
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
    if (!editable || busy || invalid || (!changed && manager === saved)) return;
    working(true);
    fail('');
    try {
      if (changed && rename && profile.version) {
        const result = await rename(name.trim(), title.trim() || null, profile.version);
        if (!result) throw Error('成员已更新，请刷新查看最新资料');
        setProfile({ ...result, title: result.title ?? '' });
        setName(result.name);
        setTitle(result.title ?? '');
      }
      if (manager !== saved) {
        await saveManager(manager || null);
        setSaved(manager);
      }
      notify(changed ? '成员信息已更新' : '直属上级已更新');
    } catch (e) {
      fail(e instanceof Error ? e.message : '更新失败，请检查成员状态和上下级关系。');
    } finally {
      working(false);
    }
  }
  const actionStyle = { height: 34, fontWeight: 400 };
  const roles = [...new Set(member.roles.map((role) => roleLabelZh(role.roleCode)))];
  const canManage =
    api?.data.canAdmin &&
    member.id !== api.actorId &&
    !member.roles.some((r) => r.systemDefault && r.roleCode === 'org_admin');
  const [confirm, ask] = useState(false);
  const [teamId, selectTeam] = useState(teams[0]?.id ?? '');
  const action = editable ? '禁用' : '重新激活';
  async function changeAccess() {
    if (!api || !canManage || busy) return;
    working(true);
    fail('');
    notify('');
    const path = editable ? 'disable' : member.suspended ? 'enable' : 'reactivate';
    try {
      await api.write(
        'members/' + encodeURIComponent(member.id) + '/' + path,
        path === 'reactivate' ? { teamIds: teamId ? [teamId] : [], roleCode: 'member', roleCodes: ['member'] } : {},
      );
      api.refresh();
    } catch (e) {
      fail(e instanceof Error ? e.message : action + '失败，请重试');
    } finally {
      ask(false);
      working(false);
    }
  }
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
        <UserAvatar size="detail" decorative name={memberName(profile)} memberId={member.id} />
        <h3>{memberName(profile)}</h3>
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
          {editable && rename && (
            <>
              <label htmlFor="om-name">姓名</label>
              <div>
                <Input
                  id="om-name"
                  required
                  maxLength={200}
                  disabled={busy}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    fail('');
                    notify('');
                  }}
                />
                {invalid && <p role="alert">请输入成员姓名，不能使用角色名称</p>}
              </div>
              <label htmlFor="om-title">职位</label>
              <Input
                id="om-title"
                maxLength={120}
                disabled={busy}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  fail('');
                  notify('');
                }}
              />
            </>
          )}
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
          <span>{member.status === 'active' ? '正常' : member.suspended ? '已禁用' : '已离职'}</span>
          <strong>成员角色</strong>
          <div className="om-member-roles">
            {roles.length ? roles.map((role) => <span key={role}>{role}</span>) : '暂无角色'}
          </div>
          {editable && (
            <div className="om-update">
              <Button
                variant="primary"
                size="sm"
                disabled={busy || invalid || (!changed && saved === manager)}
                onClick={() => void save()}
              >
                更新信息
              </Button>
              {message && <span role="status">{message}</span>}
            </div>
          )}
        </div>
      </section>
      {error && <p role="alert">{error}</p>}
      {canManage && (
        <div className="om-manage">
          {(editable || member.suspended) && offboard && (
            <Button variant="danger" style={actionStyle} disabled={busy} onClick={offboard}>
              离职
            </Button>
          )}
          <Button
            variant={editable ? 'secondary' : 'primary'}
            disabled={busy}
            onClick={() => ask(true)}
            style={
              editable
                ? { ...actionStyle, color: 'var(--fasrun-color-danger)', borderColor: 'var(--fasrun-color-danger)' }
                : actionStyle
            }
          >
            {action}
          </Button>
          {confirm && (
            <ConfirmDialog
              danger={editable}
              title={action + '成员'}
              confirmLabel={'确认' + action}
              closeDisabled={busy}
              onClose={() => ask(false)}
              onConfirm={() => void changeAccess()}
            >
              {editable ? (
                '确认禁用「' + profile.name + '」？该成员将无法访问本组织，团队和角色将保留。'
              ) : member.suspended ? (
                '确认重新激活「' + profile.name + '」并恢复原有团队和角色权限？'
              ) : (
                <>
                  <p>确认重新激活「{profile.name}」？原有团队和角色权限不会恢复。</p>
                  {teams.length > 0 && (
                    <label>
                      以普通成员身份加入团队
                      <Select aria-label="目标团队" value={teamId} onValueChange={selectTeam} disabled={busy}>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </Select>
                    </label>
                  )}
                </>
              )}
            </ConfirmDialog>
          )}
        </div>
      )}
    </div>
  );
}
