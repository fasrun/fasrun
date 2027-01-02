import { useState, useEffect } from 'react';
import { PageHeader, FormError, ConfigSkeleton, Button, ConfirmDialog, MemberSelect, X } from '@fasrun/ui';
import { ROLE_LABELS_ZH } from './role-labels.js';
import type { Person } from './MemberManagement.js';
import { XINGHE_ORG_MEMBERS } from './AdminMembersRolesPage.js';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';

const sections = [
  { code: 'org_admin', title: '组织管理员', description: '邀请成员、管理成员和团队，并维护组织配置。' },
  {
    code: 'org_auditor',
    title: '「系统日志」审计员',
    description: '查看和导出本组织的审计日志。',
  },
  {
    code: 'security_admin',
    title: '安全管理员',
    description: '管理组织安全策略并查看审计日志，不能审批自己的提案。',
  },
  {
    code: 'budget_admin',
    title: '预算管理员',
    description: '管理组织及团队预算和成本，不授予团队工作访问权。',
  },
  {
    code: 'env_template_admin',
    title: '环境模板管理员',
    description: '管理本组织的执行环境模板，不授予节点所有权或团队工作访问权。',
  },
  {
    code: 'operator',
    title: '运维人员',
    description: '管理组织任务调度，查看执行状态和运行监控。',
  },
] as const;
type Code = (typeof sections)[number]['code'];
const specialRoles: Partial<Record<Code, readonly Code[]>> = {
  org_auditor: ['org_admin', 'security_admin'],
  operator: ['org_admin'],
};
type Member = Pick<Person, 'id' | 'name' | 'email'> & { defaultAdmin: boolean; assignments: Map<string, string> };
type Change = { member: Member; role: Code; assignment?: string };

export function OrganizationPermissions({ api, orgId, actorId }: OrganizationInfoProps) {
  const [members, setMembers] = useState<Member[] | undefined>(() =>
    api
      ? undefined
      : XINGHE_ORG_MEMBERS.filter((m) => m.active && m.orgId === orgId).map((m) => ({
          ...m,
          defaultAdmin: m.roles.includes('org_admin'),
          assignments: new Map(m.roles.map((r) => [r, m.id + r])),
        })),
  );
  const [pending, setPending] = useState<Required<Change>>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Code>();
  const [error, fail] = useState('');
  const [revision, reload] = useState(0);
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    void read<{ items: Person[]; canAdmin: boolean }>('members', controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (!result.canAdmin) throw Error();
        setMembers(
          result.items
            .filter((m) => m.status === 'active')
            .map((m) => ({
              id: m.id,
              name: m.name || m.email,
              email: m.email,
              defaultAdmin: m.roles.some(
                (r) => r.scopeRefId === orgId && r.roleCode === 'org_admin' && r.systemDefault,
              ),
              assignments: new Map(
                m.roles
                  .filter((r) => r.scopeType === 'organization' && r.scopeRefId === orgId)
                  .map((r) => [r.roleCode, r.assignmentId]),
              ),
            })),
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('无法读取组织权限，请刷新重试');
      });
    return () => controller.abort();
  }, [read, orgId, revision]);
  function open(change?: Required<Change>) {
    fail('');
    setNotice(undefined);
    setPending(change);
  }
  async function save({ member, role, assignment }: Change) {
    if (busy || !members) return;
    setNotice(undefined);
    setBusy(true);
    fail('');
    try {
      const assignments = new Map(member.assignments);
      if (assignment) {
        await api?.write('roles/' + encodeURIComponent(assignment) + '/revoke', {});
        assignments.delete(role);
      } else if (api) {
        const result = await api.write('roles/assign-batch', {
          memberIds: [member.id],
          roleCodes: [role],
          scopeType: 'organization',
          scopeRefId: orgId,
        });
        const grant = result.roles?.find(
          (r) =>
            r.memberId === member.id && r.scopeType === 'organization' && r.scopeRefId === orgId && r.roleCode === role,
        );
        if (grant) assignments.set(role, grant.id);
        else reload((v) => v + 1);
      } else {
        assignments.set(role, member.id + role);
      }
      setMembers((current) => current?.map((m) => (m.id === member.id ? { ...m, assignments } : m)));
      setPending(undefined);
      setNotice(role);
      if (member.id === actorId) await api?.refreshScopes?.();
    } catch (e) {
      fail(e instanceof Error ? e.message : '权限更新失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  const retainedRoles = pending
    ? (specialRoles[pending.role]?.filter((role) => pending.member.assignments.has(role)) ?? [])
    : [];
  return (
    <div className="org-settings">
      <PageHeader level={2} title="组织权限" />
      {error && !pending && (
        <FormError as="p">
          {error}{' '}
          <Button
            size="xs"
            onClick={() => {
              fail('');
              reload((v) => v + 1);
            }}
          >
            重试
          </Button>
        </FormError>
      )}
      {!members && !error && <ConfigSkeleton heading={false} />}
      {members &&
        sections.map(({ code, title, description }) => {
          const label = ROLE_LABELS_ZH[code];
          const holders = members.filter((m) => m.assignments.has(code));
          const inherited = specialRoles[code] ?? [];
          const available = members.filter(
            (m) => !m.assignments.has(code) && !inherited.some((r) => m.assignments.has(r)),
          );
          const last = code === 'org_admin' && holders.length === 1;
          return (
            <section className="org-grant" key={code} aria-label={title}>
              <h3>{title}</h3>
              <p>{description}</p>
              <div className="org-grant-list">
                <strong>
                  以下成员拥有此操作权限
                  {notice === code && (
                    <span role="status">{api ? '组织权限已更新' : '预览模式，仅在当前页面生效'}</span>
                  )}
                </strong>
                {inherited.map((r) => (
                  <div key={r}>
                    {ROLE_LABELS_ZH[r]}
                    <small>特殊角色</small>
                  </div>
                ))}
                {holders.map((m) => (
                  <div key={m.id}>
                    <span title={m.name}>{m.name}</span>
                    <span title={m.email}>（{m.email}）</span>
                    <small>{m.assignments.has('org_admin') && code === 'org_admin' ? label : '成员'}</small>
                    {code === 'org_admin' && m.defaultAdmin ? (
                      <em>系统默认</em>
                    ) : last ? (
                      <em>至少保留一名组织管理员</em>
                    ) : (
                      <Button
                        iconOnly
                        size="xs"
                        variant="danger-outline"
                        aria-label={'撤销' + m.name + '的' + label + '权限'}
                        title={'撤销' + label}
                        disabled={busy}
                        onClick={() => open({ member: m, role: code, assignment: m.assignments.get(code)! })}
                      >
                        <X size={17} />
                      </Button>
                    )}
                  </div>
                ))}
                <footer>
                  <MemberSelect
                    members={available}
                    value=""
                    placeholder={available.length ? '搜索成员' : '暂无可添加的成员'}
                    disabled={busy}
                    aria-label={'添加' + label}
                    onValueChange={(id) => {
                      const member = available.find((m) => m.id === id);
                      if (member) void save({ member, role: code });
                    }}
                  />
                </footer>
              </div>
            </section>
          );
        })}
      {pending && (
        <ConfirmDialog
          danger
          title={'撤销' + ROLE_LABELS_ZH[pending.role]}
          confirmLabel="确认撤销"
          closeDisabled={busy}
          onClose={() => open()}
          onConfirm={() => void save(pending)}
        >
          <p>
            {pending.member.name}（{pending.member.email}）
          </p>
          撤销后将保留该成员的其他角色和团队关系。
          {retainedRoles.length > 0 && (
            <p>
              此成员仍通过{retainedRoles.map((role) => ROLE_LABELS_ZH[role]).join('、')}拥有
              {pending.role === 'operator' ? '运维' : '日志'}权限。
            </p>
          )}
          {error && <FormError as="p">{error}</FormError>}
        </ConfirmDialog>
      )}
    </div>
  );
}
