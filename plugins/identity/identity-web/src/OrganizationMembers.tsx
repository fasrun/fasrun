import { useState } from 'react';
import { Button, Dialog, MemberSelect, Search, Select, UserAvatar, CircleHelp } from '@fasrun/ui';
import type { MemberApi } from './MemberManagement.js';
type Team = { id: string; name: string };
type Person = {
  id: string;
  name: string;
  email: string;
  status: string;
  teams: Team[];
  roles: { roleCode: string; systemDefault?: boolean }[];
  managerMemberId?: string | null;
};
type Props = {
  api?: MemberApi;
  members: Person[];
  teams: Team[];
  invite?: () => void;
  create: () => void;
  detail?: (id: string) => void;
  more: (records: boolean) => void;
};
export function OrganizationMembers({ members, teams, api, invite, create, detail, more }: Props) {
  const [q, search] = useState(''),
    [filter, choose] = useState(''),
    [selected, select] = useState<string[]>([]);
  const [dialog, open] = useState(''),
    [target, setTarget] = useState(''),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [receipt, notify] = useState('');
  const [demo, update] = useState<Person[]>();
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
      if (dialog === '邀请成员') {
        notify('预览模式，未发送邀请');
      } else if (adding) {
        const team = available.find((t) => t.id === target);
        if (!team) return;
        const join = (m: Person) => ids.includes(m.id) && !m.teams.some((t) => t.id === target);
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
  const person = people.find((m) => m.id === target);
  return (
    <div className="om-page">
      <header>
        <h2>组织成员</h2>
        <span>
          已激活/激活上限 {active.length}/-{' '}
          <i title="当前未提供组织激活上限">
            <CircleHelp size={14} />
          </i>
        </span>
        <Button size="sm" onClick={() => more(true)}>
          邀请记录
        </Button>
        <Button size="sm" variant="primary" onClick={invite ?? (() => start('邀请成员'))}>
          邀请成员
        </Button>
      </header>
      <div className="om-actions">
        <Button
          size="sm"
          disabled={!ids.length || !available.length}
          onClick={() => start('添加到团队', available[0]?.id)}
        >
          添加到团队
        </Button>
        <Button size="sm" disabled={!ids.length || ids.length > 200} onClick={() => start('设置上级')}>
          设置上级
        </Button>
        <Button variant="ghost" size="sm" data-testid="om-advanced" onClick={() => more(false)}>
          更多管理
        </Button>
        {receipt && <span role="status">{receipt}</span>}
        <label className="field-frame">
          <Search size={16} />
          <input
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
                      <button className="om-member" onClick={() => (detail ? detail(m.id) : start('成员详情', m.id))}>
                        <UserAvatar decorative memberId={m.id} name={m.name} />
                        <span>
                          <span>
                            {m.name || m.email}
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
                    <td>{m.status === 'active' ? '正常' : '已停用'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <p>没有符合条件的成员</p>}
        </div>
      </div>
      {dialog && (
        <Dialog
          title={dialog}
          closeDisabled={busy}
          onClose={() => open('')}
          footer={
            dialog === '成员详情' ? undefined : (
              <Button variant="primary" form="om-submit" type="submit" disabled={busy}>
                {dialog === '设置上级' && !target ? '清除上级' : '确定'}
              </Button>
            )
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
            ) : dialog === '设置上级' ? (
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
            ) : dialog === '成员详情' ? (
              <p>
                {person?.name} · {person?.email}
              </p>
            ) : (
              <label>
                成员邮箱 <input type="email" required />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
          </form>
        </Dialog>
      )}
    </div>
  );
}
