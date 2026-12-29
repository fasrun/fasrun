import { useEffect, useState } from 'react';
import { Select, Dialog } from '@fasrun/ui';
import type { DirectoryData } from './MemberManagement.js';

type Invitation = DirectoryData['invitations'][number];
type Actions = {
  busy: boolean;
  onManage: (id: string, action: 'resend' | 'revoke') => void;
};
type Props = Actions & {
  records: Invitation[];
  teams: { id: string; name: string }[];
  teamId: string;
  teamOnly?: boolean;
  members: { id: string; name: string; email: string }[];
  onClose: () => void;
  onDetail: (id: string) => void;
};
const labels = { pending: '待加入', accepted: '已加入', expired: '已过期', revoked: '已撤销' };
const time = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
function formatTime(value?: string) {
  return value && Number.isFinite(Date.parse(value)) ? time.format(new Date(value)) : '—';
}

export function InvitationActions({ record, busy, onManage }: Actions & { record: Invitation }) {
  const [now, tick] = useState(Date.now);
  const until = record.lastSentAt ? Date.parse(record.lastSentAt) + 60000 : 0;
  const remaining = Math.max(0, Math.ceil((until - now) / 1000));
  const canManage = record.canManage && (record.status === 'pending' || record.status === 'expired');
  useEffect(() => {
    if (!canManage || !remaining) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [canManage, remaining]);
  if (!canManage) return null;
  return (
    <span className="om-invite-actions">
      {record.email && (
        <button type="button" disabled={busy || remaining > 0} onClick={() => onManage(record.id, 'resend')}>
          {remaining > 0 ? remaining + ' 秒后可重发' : '重发邮件'}
        </button>
      )}
      <button className="mi-risk" type="button" disabled={busy} onClick={() => onManage(record.id, 'revoke')}>
        撤销邀请
      </button>
    </span>
  );
}

export function InvitationRecords({ records, teams, teamId, teamOnly, members, onClose, onDetail, ...actions }: Props) {
  const [team, choose] = useState(
    teamId || (teams.length === 1 && records.every((r) => r.teamIds.includes(teams[0]!.id)) ? teams[0]!.id : ''),
  );
  const [links, showLinks] = useState(false);
  const [status, filter] = useState('');
  const people = new Map(members.map((m) => [m.id, m]));
  const rows = records.filter(
    (r) => (!team || r.teamIds.includes(team)) && (r.source === 'link') === links && (!status || status === r.status),
  );
  const states = links ? { ...labels, pending: '使用中', accepted: '已用完' } : labels;
  return (
    <Dialog title="邀请记录" size="wide" className="om-records" onClose={onClose}>
      <div className="om-records-team">
        <strong>目标团队</strong>
        <Select aria-label="目标团队" value={team} disabled={!!teamOnly} onValueChange={choose}>
          {!teamOnly && <option value="">全部团队</option>}
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </div>
      <div role="tablist" aria-label="邀请方式" className="os-tabs">
        {['邮箱邀请记录', '链接邀请记录'].map((name, i) => (
          <button
            type="button"
            key={name}
            role="tab"
            aria-selected={links === (i === 1)}
            onClick={() => {
              showLinks(i === 1);
              filter('');
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="om-records-tools">
        <strong>
          {links ? '邀请链接' : '邀请成员'} <span>({rows.length})</span>
        </strong>
        状态
        <Select aria-label="状态" value={status} onValueChange={filter}>
          <option value="">全部</option>
          {Object.entries(states).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </Select>
      </div>
      <div className="om-records-table">
        <table>
          <thead>
            <tr>
              <th>{links ? '邀请链接（已使用 / 使用上限）' : '邀请邮箱'}</th>
              <th>状态</th>
              <th>邀请人</th>
              <th>邀请时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const inviter = row.invitedBy && people.get(row.invitedBy);
              const member =
                row.status === 'accepted' &&
                (!links || row.maxUses === 1) &&
                (row.acceptedMemberId
                  ? people.get(row.acceptedMemberId)
                  : members.find((m) => m.email.toLowerCase() === row.email?.toLowerCase()));
              return (
                <tr key={row.id}>
                  <td title={row.email ?? row.id}>
                    {links ? '团队邀请链接（' + row.usedCount + ' / ' + row.maxUses + '）' : row.email}
                  </td>
                  <td>
                    <span data-state={row.status} title={'有效至 ' + formatTime(row.expiresAt)}>
                      {states[row.status]}
                    </span>
                  </td>
                  <td>{inviter ? inviter.name || inviter.email : '—'}</td>
                  <td>{formatTime(row.createdAt)}</td>
                  <td>
                    {member ? (
                      <button type="button" onClick={() => onDetail(member.id)}>
                        查看成员详情
                      </button>
                    ) : row.canManage && (row.status === 'pending' || row.status === 'expired') ? (
                      <InvitationActions record={row} {...actions} />
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p>暂无邀请记录</p>}
      </div>
    </Dialog>
  );
}
