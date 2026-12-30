import { memberName } from './role-labels.js';
import { InviteMembersDialog } from './InviteMembersDialog.js';
import { OrganizationMemberDetail } from './OrganizationMemberDetail.js';
import { OrgDirectorySyncDialog } from './OrgDirectorySyncDialog.js';
import { useState, type ReactNode } from 'react';
import { InvitationRecords } from './InvitationRecords.js';
import {
  Input,
  EllipsisVertical,
  Button,
  Dialog,
  MemberSelect,
  Search,
  Select,
  UserAvatar,
  CircleHelp,
} from '@fasrun/ui';
import type { MemberApi } from './MemberManagement.js';
const actionStyle = {
  height: 30,
  padding: '0 15px',
  fontSize: 14,
  fontWeight: 400,
  color: 'var(--fasrun-color-text-secondary)',
  borderColor: 'var(--fasrun-border-strong)',
};
export function MemberHeader({
  title,
  count,
  more,
  sync,
  records,
  invite,
}: {
  title: '组织成员' | '团队成员';
  count: number;
  more?: () => void;
  sync?: () => void;
  records: () => void;
  invite: () => void;
}) {
  return (
    <header className="member-page-header">
      <h2>{title}</h2>
      {more && (
        <Button variant="ghost" iconOnly size="sm" aria-label="更多管理" title="更多管理" onClick={more}>
          <EllipsisVertical size={16} />
        </Button>
      )}
      <span>
        已激活/激活上限 {count}/-{' '}
        <i title="当前未提供激活上限">
          <CircleHelp size={14} />
        </i>
      </span>
      {title === '组织成员' && sync && (
        <Button size="sm" style={actionStyle} onClick={sync}>
          组织架构数据同步
        </Button>
      )}
      <Button size="sm" style={actionStyle} onClick={records}>
        邀请记录
      </Button>
      <Button
        size="sm"
        style={{ height: 30, padding: '0 15px', fontSize: 14, fontWeight: 500 }}
        variant="primary"
        onClick={invite}
      >
        邀请成员
      </Button>
    </header>
  );
}
const disabledStyle = {
  ...actionStyle,
  background: 'var(--fasrun-bg-subtle)',
  borderColor: 'var(--fasrun-border-default)',
  color: 'var(--fasrun-color-text-muted)',
};
type Team = { id: string; name: string; memberCount?: number };
export type OrganizationMember = {
  id: string;
  name: string;
  memberVersion?: number;
  title?: string | null;
  email: string;
  status: string;
  suspended?: boolean;
  teams: Team[];
  roles: { roleCode: string; systemDefault?: boolean; scopeName?: string }[];
  managerMemberId?: string | null;
};
type Props = {
  syncPanel?: ReactNode;
  api?: MemberApi;
  members: OrganizationMember[];
  teams: Team[];
  invite?: (teamId: string) => void;
  create: () => void;
  offboard?: (id: string) => void;
  revokeInvite?: (id: string) => void;
  busyInviting?: boolean;
};
export function OrganizationMembers({
  syncPanel,
  members,
  teams,
  api,
  invite,
  create,
  offboard,
  revokeInvite,
  busyInviting,
}: Props) {
  const [syncOpen, sync] = useState(() => new URLSearchParams(location.search).get('sync') === 'scim');
  const [q, search] = useState(''),
    [filter, choose] = useState(''),
    [selected, select] = useState<string[]>([]);
  const [dialog, open] = useState(''),
    [target, setTarget] = useState(''),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [receipt, notify] = useState('');
  const [demo, update] = useState<OrganizationMember[]>();
  const people = demo ?? members;
  const active = people.filter((m) => m.status === 'active');
  const rows = people.filter(
    (m) =>
      (!filter || m.teams.some((t) => t.id === filter)) &&
      [m.name, m.email, m.id].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  );
  const eligible = rows.filter((m) => m.status === 'active').map((m) => m.id);
  const ids = selected.filter((id) => eligible.includes(id));
  const all = ids.length > 0 && ids.length === eligible.length;
  const adding = dialog === '添加到团队';
  function start(action: string, id = '') {
    open(action);
    setTarget(id);
    fail('');
    notify('');
  }
  const available = teams.filter((t) => people.some((m) => ids.includes(m.id) && !m.teams.some((g) => g.id === t.id)));
  async function submit() {
    if (busy) return;
    setBusy(true);
    fail('');
    try {
      if (adding) {
        const team = available.find((t) => t.id === target);
        if (!team) return;
        const join = (m: OrganizationMember) => ids.includes(m.id) && !m.teams.some((t) => t.id === target);
        if (api) {
          for (const member of people.filter(join))
            await api.write('teams/' + encodeURIComponent(target) + '/members', { memberId: member.id });
          await api.refreshScopes?.();
        } else update(people.map((m) => (join(m) ? { ...m, teams: [...m.teams, team] } : m)));
        notify('已添加到' + team.name);
      } else {
        if (api) await api.write('members/manager', { memberIds: ids, managerMemberId: target || null }, 'PUT');
        else update(people.map((m) => (ids.includes(m.id) ? { ...m, managerMemberId: target || null } : m)));
        notify(target ? '已更新上级' : '已清除上级');
      }
      open('');
      select([]);
    } catch {
      fail(adding ? '部分成员可能未添加，请刷新后核对团队成员。' : '无法更新，请检查成员状态和上下级关系。');
    } finally {
      api?.refresh();
      setBusy(false);
    }
  }
  const canAdd = ids.length > 0 && available.length > 0;
  const canAssign = ids.length > 0 && ids.length <= 200;
  const person = dialog === '成员详情' && people.find((m) => m.id === target);
  if (person)
    return (
      <OrganizationMemberDetail
        key={person.id + ':' + person.status + ':' + !!person.suspended}
        member={person}
        members={people}
        teams={teams}
        canEdit={!api || api.data.canAdmin}
        back={() => open('')}
        offboard={offboard && (() => offboard(person.id))}
        api={api}
        viewTeam={(id) => {
          search('');
          select([]);
          choose(id);
          open('');
        }}
        rename={
          api && person.memberVersion
            ? async (name, title, memberVersion) => {
                const { member } = await api.write(
                  'members/' + encodeURIComponent(person.id) + '/name',
                  { name, title, memberVersion },
                  'PATCH',
                );
                api.refresh();
                if (person.id === api.actorId) await api.refreshScopes?.();
                return member;
              }
            : undefined
        }
        saveManager={async (managerMemberId) => {
          if (api) {
            await api.write('members/manager', { memberIds: [person.id], managerMemberId }, 'PUT');
            api.refresh();
          } else {
            update(people.map((m) => (m.id === person.id ? { ...m, managerMemberId } : m)));
          }
        }}
      />
    );
  return (
    <div className="om-page">
      <MemberHeader
        title="组织成员"
        sync={() => sync(true)}
        count={active.length}
        records={() => start('邀请记录')}
        invite={() => (invite ? invite(filter) : start('邀请成员'))}
      />
      {syncOpen && (
        <OrgDirectorySyncDialog api={api} close={() => sync(false)}>
          {syncPanel}
        </OrgDirectorySyncDialog>
      )}
      <div className="om-actions">
        <Button
          size="sm"
          disabled={!canAdd}
          style={canAdd ? actionStyle : disabledStyle}
          onClick={() => start('添加到团队', available[0]?.id)}
        >
          添加到团队
        </Button>
        <Button
          size="sm"
          disabled={!canAssign}
          style={canAssign ? actionStyle : disabledStyle}
          onClick={() => start('设置上级')}
        >
          设置上级
        </Button>
        {receipt && <span role="status">{receipt}</span>}
        <label className="field-frame">
          <Search size={16} />
          <Input
            variant="embedded"
            type="search"
            placeholder="输入用户名、邮箱、成员 ID 查找成员"
            aria-label="查找组织成员"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              select([]);
            }}
          />
        </label>
      </div>
      <div className="om-body">
        <aside>
          <div>
            {[{ id: '', name: '所有成员' }, ...teams].map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={filter === t.id}
                onClick={() => {
                  choose(t.id);
                  select([]);
                }}
              >
                <span title={t.name}>{t.name}</span>（
                {t.id ? active.filter((m) => m.teams.some((g) => g.id === t.id)).length : people.length}）
              </button>
            ))}
          </div>
          <footer>
            <Button size="sm" variant="primary" onClick={create}>
              新建团队
            </Button>
          </footer>
        </aside>
        <div className="om-list">
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    aria-label="全选当前成员"
                    type="checkbox"
                    checked={all}
                    disabled={!eligible.length}
                    ref={(el) => {
                      if (el) el.indeterminate = !!ids.length && !all;
                    }}
                    onChange={() => select(all ? [] : eligible)}
                  />
                </th>
                <th>组织成员（{rows.length}）</th>
                <th>所属团队</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const joined = m.teams.map((t) => t.name).join('；') || '—';
                const manager = people.find((p) => p.id === m.managerMemberId);
                return (
                  <tr key={m.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={'选择' + m.name}
                        disabled={m.status !== 'active'}
                        checked={ids.includes(m.id)}
                        onChange={(e) => select(e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id))}
                      />
                    </td>
                    <td>
                      <button className="om-member" onClick={() => start('成员详情', m.id)}>
                        <UserAvatar decorative memberId={m.id} name={memberName(m)} />
                        <span>
                          <span>
                            {memberName(m)}
                            {m.roles.some((r) => r.systemDefault && r.roleCode === 'org_admin') && <em>组织负责人</em>}
                          </span>
                          <small>
                            {m.email}
                            {manager && ' · 上级 ' + manager.name}
                          </small>
                        </span>
                      </button>
                    </td>
                    <td title={joined}>{joined}</td>
                    <td>{m.status === 'active' ? '正常' : m.suspended ? '已禁用' : '已离职'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <p>没有符合条件的成员</p>}
        </div>
      </div>
      {dialog === '邀请成员' ? (
        <InviteMembersDialog teams={teams} initialTeamId={filter} onClose={() => open('')} />
      ) : dialog === '邀请记录' ? (
        <InvitationRecords
          teams={teams}
          teamId={filter}
          members={people}
          records={api?.data.invitations ?? []}
          busy={!!busyInviting}
          onClose={() => open('')}
          onDetail={(id) => start('成员详情', id)}
          api={api}
          onRevoke={(id) => {
            open('');
            revokeInvite?.(id);
          }}
        />
      ) : (
        dialog &&
        dialog !== '成员详情' && (
          <Dialog
            title={dialog}
            closeDisabled={busy}
            onClose={() => open('')}
            footer={
              <Button variant="primary" form="om-submit" type="submit" disabled={busy}>
                {dialog === '设置上级' && !target ? '清除上级' : '确定'}
              </Button>
            }
          >
            <form
              id="om-submit"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {adding ? (
                <Select aria-label="目标团队" value={target} onValueChange={setTarget}>
                  {available.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <>
                  <p>为 {ids.length} 位成员设置直属上级，留空将清除已有上级。</p>
                  <MemberSelect
                    aria-label="直属上级"
                    placeholder="搜索成员"
                    value={target}
                    members={active.filter((p) => !ids.includes(p.id))}
                    onValueChange={setTarget}
                  />
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </form>
          </Dialog>
        )
      )}
    </div>
  );
}
