import { FormError, Checkbox, Button, ChevronRight, ConfirmDialog, Input, Select, Avatar } from '@fasrun/ui';
import { useState } from 'react';
import { personName } from '@fasrun/plugin-identity-common';
import type { DirectoryData, MemberApi, Person } from './MemberManagement.js';
import { departmentPath } from './MemberGovernance.js';
import { memberName } from './role-labels.js';

interface Props {
  data: DirectoryData;
  member: Person;
  api: MemberApi | undefined;
  back: () => void;
  permissions: () => void;
  remove: (() => void) | undefined;
}

function profile(member: Person) {
  const primary = member.primaryDepartmentId ?? member.departmentId ?? '';
  return {
    name: member.name,
    title: member.title ?? '',
    company: member.companyName ?? '',
    number: member.employeeNumber ?? '',
    primary,
    departments: [...new Set([primary, ...(member.secondaryDepartmentIds ?? [])].filter(Boolean))],
    version: member.version,
    memberVersion: member.memberVersion,
  };
}

export function TeamMemberDetail({ data, member, api, back, permissions, remove }: Props) {
  const [saved, setSaved] = useState(() => profile(member));
  const [draft, setDraft] = useState(saved);
  const [busy, working] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const [confirmReset, ask] = useState(false);
  const active = member.status === 'active' && !member.suspended;
  const editable = !!api && !!remove && !!saved.version && !!member.membershipId && active;
  const editIdentity = editable && data.canAdmin && !!saved.memberVersion;
  const manager = data.members.find((m) => m.id === member.managerMemberId);
  const team = data.teams.find((t) => t.id === data.teamId)!;
  const path = 'teams/' + encodeURIComponent(team.id) + '/members/' + encodeURIComponent(member.id);
  const identityChanged = draft.name.trim() !== saved.name || draft.title.trim() !== saved.title;
  const invalid = identityChanged && (!personName(draft.name) || /\p{Cc}/u.test(draft.name));
  const departmentChanged =
    draft.primary !== saved.primary ||
    draft.departments.length !== saved.departments.length ||
    draft.departments.some((id) => !saved.departments.includes(id));
  const changed =
    identityChanged ||
    departmentChanged ||
    draft.company.trim() !== saved.company ||
    draft.number.trim() !== saved.number;
  function change(patch: Partial<typeof draft>) {
    setDraft({ ...draft, ...patch });
    fail('');
    notify('');
  }
  function toggleDepartment(id: string) {
    const departments = draft.departments.includes(id)
      ? draft.departments.filter((v) => v !== id)
      : [...draft.departments, id];
    change({ departments, primary: departments.includes(draft.primary) ? draft.primary : (departments[0] ?? '') });
  }
  async function save() {
    if (!api || busy || !editable || !changed || invalid || (identityChanged && !editIdentity)) return;
    working(true);
    fail('');
    notify('');
    try {
      const next = {
        ...draft,
        company: draft.company.trim(),
        number: draft.number.trim(),
        title: draft.title.trim(),
        name: draft.name.trim(),
      };
      const result = await api.write(
        path + '/profile',
        {
          membershipId: member.membershipId,
          version: saved.version,
          companyName: next.company || null,
          employeeNumber: next.number || null,
          ...(identityChanged
            ? { identity: { memberVersion: saved.memberVersion, name: next.name, title: next.title || null } }
            : {}),
          ...(departmentChanged
            ? {
                departments: {
                  primary: next.primary || null,
                  secondary: next.departments.filter((id) => id !== next.primary),
                },
              }
            : {}),
        },
        'PATCH',
      );
      const updated = { ...next, version: result.version, memberVersion: result.member?.version ?? next.memberVersion };
      setSaved(updated);
      setDraft(updated);
      notify('成员信息已更新');
      api.refresh();
      if (identityChanged && api.actorId === member.id) await api.refreshScopes?.();
    } catch (e) {
      fail(e instanceof Error ? e.message : '更新失败，请刷新后重试');
    } finally {
      working(false);
    }
  }
  async function reset() {
    if (!api || busy || !member.canResetPassword || !data.canAdmin || !active) return;
    working(true);
    fail('');
    notify('');
    try {
      await api.write(path + '/password-reset', {});
      notify('密码重置邮件已发送，请提醒成员查收。');
    } catch (e) {
      fail(e instanceof Error ? e.message : '邮件发送失败，请检查登录服务配置。');
    } finally {
      working(false);
      ask(false);
    }
  }
  return (
    <div className="om-page om-detail tm-detail">
      <nav aria-label="团队成员详情导航">
        <Button variant="rimless" embedded type="button" disabled={busy} onClick={back}>
          {team.name}的成员列表
        </Button>
        <ChevronRight size={16} />
        <h2>成员详情</h2>
        {api && (
          <Button size="sm" variant="ghost" disabled={busy || changed} onClick={permissions}>
            权限与交接
          </Button>
        )}
      </nav>
      <section className="om-profile" aria-label="成员信息">
        <Avatar.Member size="detail" decorative name={memberName(saved)} memberId={member.id} />
        <h3>{memberName(saved)}</h3>
        <p>{member.email}</p>
        <div className="om-attributes">
          <label htmlFor="tm-name">用户名</label>
          <div>
            <Input
              id="tm-name"
              disabled={!editIdentity || busy}
              maxLength={200}
              value={draft.name}
              onChange={(e) => change({ name: e.target.value })}
            />
            {invalid && <FormError as="p">请输入成员姓名，不能使用角色名称</FormError>}
          </div>
          <label htmlFor="tm-company">公司名称</label>
          <Input
            id="tm-company"
            disabled={!editable || busy}
            value={draft.company}
            maxLength={120}
            placeholder="请输入公司名称"
            onChange={(e) => change({ company: e.target.value })}
          />
          <label htmlFor="tm-title">职位</label>
          <Input
            id="tm-title"
            disabled={!editIdentity || busy}
            value={draft.title}
            maxLength={120}
            placeholder="请输入职位"
            onChange={(e) => change({ title: e.target.value })}
          />
          <label htmlFor="tm-manager">直属上级</label>
          <Select id="tm-manager" aria-label="直属上级" disabled value={manager?.id ?? ''} onValueChange={() => {}}>
            <option value="">未设置</option>
            {manager && <option value={manager.id}>{memberName(manager)}</option>}
          </Select>
          <strong>部门</strong>
          <div>
            {editable && data.departments?.length ? (
              <details className="tm-department-picker">
                <summary aria-label="选择部门">
                  {draft.departments.map((id) => departmentPath(data, id)).join('、') || '无'}
                </summary>
                {data.departments.map((d) => (
                  <label key={d.id}>
                    <Checkbox
                      labelled

                      disabled={busy}
                      checked={draft.departments.includes(d.id)}
                      onChange={() => toggleDepartment(d.id)}
                    />
                    {departmentPath(data, d.id)}
                  </label>
                ))}
              </details>
            ) : (
              <Input
                aria-label="部门"
                readOnly
                value={draft.departments.map((id) => departmentPath(data, id)).join('、')}
                placeholder="无"
              />
            )}
          </div>
          <label htmlFor="tm-primary">主部门</label>
          <Select
            id="tm-primary"
            aria-label="主部门"
            disabled={busy || !editable || !draft.departments.length}
            value={draft.primary}
            onValueChange={(primary) => change({ primary })}
          >
            {!draft.primary && <option value="">请先选择部门</option>}
            {draft.departments.map((id) => (
              <option key={id} value={id}>
                {departmentPath(data, id)}
              </option>
            ))}
          </Select>
          <label htmlFor="tm-number">工号</label>
          <Input
            id="tm-number"
            disabled={!editable || busy}
            value={draft.number}
            maxLength={64}
            placeholder="请输入工号"
            onChange={(e) => change({ number: e.target.value })}
          />
          <strong>状态</strong>
          <span>{active ? '正常' : member.suspended ? '已禁用' : '已离职'}</span>
          {identityChanged && <small className="om-update">用户名和职位会同步更新到该成员在本组织的其他团队。</small>}
          {editable && (
            <div className="om-update">
              <Button variant="primary" size="sm" disabled={busy || !changed || invalid} onClick={() => void save()}>
                更新信息
              </Button>
            </div>
          )}
        </div>
        {notice && <p role="status">{notice}</p>}
        {error && <FormError as="p">{error}</FormError>}
      </section>
      {api && (
        <div className="om-manage">
          {remove && (
            <Button variant="danger" disabled={busy} onClick={remove}>
              删除
            </Button>
          )}
          {active && data.canAdmin && (
            <Button
              disabled={busy || !member.canResetPassword}
              title={member.canResetPassword ? undefined : '此账号未关联可重置密码的系统登录服务'}
              onClick={() => ask(true)}
            >
              重置系统登录密码
            </Button>
          )}
        </div>
      )}
      {confirmReset && (
        <ConfirmDialog
          title="重置系统登录密码"
          confirmLabel="发送重置邮件"
          closeDisabled={busy}
          onClose={() => ask(false)}
          onConfirm={() => void reset()}
        >
          将向「{memberName(saved)}」的已验证邮箱发送重置链接，由成员本人设置新密码。发送邮件不会直接修改密码。
        </ConfirmDialog>
      )}
    </div>
  );
}
