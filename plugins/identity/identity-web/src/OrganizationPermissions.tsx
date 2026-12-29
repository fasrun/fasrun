import { PermissionMatrix } from './PermissionMatrix.js';
import { useState, useEffect } from 'react';
import { Button, ConfirmDialog, MemberSelect, X } from '@fasrun/ui';
import { ROLE_LABELS_ZH } from './role-labels.js';
import type { Person } from './MemberManagement.js';
import { XINGHE_ORG_MEMBERS } from './AdminMembersRolesPage.js';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';

const sections = [
  { code: 'org_admin', title: '管理成员', description: '组织管理员可邀请成员、管理成员和团队，并修改组织的全部配置。' },
  {
    code: 'org_auditor',
    title: '「系统日志」审计员',
    description: '允许成员查看和导出本组织的审计日志。组织管理员和安全管理员已拥有此权限。',
  },
  {
    code: 'security_admin',
    title: '安全管理员',
    description: '管理本组织安全策略并查看审计日志。安全审批遵循职责分离，不能审批自己的提案。',
  },
  {
    code: 'budget_admin',
    title: '预算管理员',
    description: '管理本组织及团队预算和成本。预算权限不授予团队工作访问权。',
  },
  {
    code: 'env_template_admin',
    title: '环境模板管理员',
    description: '管理本组织的执行环境模板，不授予节点所有权或团队工作访问权。',
  },
  {
    code: 'operator',
    title: '运维人员',
    description: '负责本组织调度与执行运维。平台管理与平台审计须在平台单独授权，二者互斥。',
  },
] as const;
type Code = (typeof sections)[number]['code'];
type Member = Pick<Person, 'id' | 'name' | 'email'> & { defaultAdmin: boolean; assignments: Map<string, string> };
type Change = { member: Member; role: Code; assignment?: string };

export function OrganizationPermissions({ api, orgId, actorId, matrixOnly }: OrganizationInfoProps) {
  const [matrix, toggle] = useState(false);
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
  const [notice, setNotice] = useState('');
  const [error, fail] = useState('');
  const [revision, reload] = useState(0);
  const read = api?.read;
  useEffect(() => {
    if (!read || matrixOnly) return;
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
  }, [read, orgId, revision, matrixOnly]);
  function open(change?: Required<Change>) {
    fail('');
    setNotice('');
    setPending(change);
  }
  async function save({ member, role, assignment }: Change) {
    if (busy || !members) return;
    setNotice('');
    setBusy(true);
    fail('');
    try {
      if (api) {
        if (assignment) await api.write('roles/' + encodeURIComponent(assignment) + '/revoke', {});
        else
          await api.write('roles/assign-batch', {
            memberIds: [member.id],
            roleCodes: [role],
            scopeType: 'organization',
            scopeRefId: orgId,
          });
        setMembers(undefined);
        reload((v) => v + 1);
      } else {
        const assignments = new Map(member.assignments);
        if (assignment) assignments.delete(role);
        else assignments.set(role, member.id + role);
        setMembers(members.map((m) => (m.id === member.id ? { ...m, assignments } : m)));
      }
      setPending(undefined);
      setNotice(api ? '组织权限已更新' : '预览模式，仅在当前页面生效');
      if (member.id === actorId) await api?.refreshScopes?.();
    } catch (e) {
      fail(e instanceof Error ? e.message : '权限更新失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  const heading = (
    <>
      <h2>组织权限</h2>
      {!matrixOnly && (
        <nav aria-label="组织权限">
          <Button aria-pressed={!matrix} onClick={() => toggle(false)}>
            治理角色
          </Button>
          <Button aria-pressed={matrix} onClick={() => toggle(true)}>
            权限矩阵
          </Button>
        </nav>
      )}
    </>
  );
  if (matrixOnly || matrix)
    return (
      <div className="org-settings">
        {heading}
        {matrixOnly && <h3>权限矩阵</h3>}
        <PermissionMatrix key={orgId} api={api} />
      </div>
    );
  return (
    <div className="org-settings">
      {heading}
      {notice && <p role="status">{notice}</p>}
      {error && !pending && (
        <p role="alert">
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
        </p>
      )}
      {!members && !error && <p role="status">正在读取组织权限…</p>}
      {members &&
        sections.map(({ code, title, description }) => {
          const label = ROLE_LABELS_ZH[code];
          const holders = members.filter((m) => m.assignments.has(code));
          const inherited = code === 'org_auditor' ? (['org_admin', 'security_admin'] as const) : ([] as const);
          const available = members.filter(
            (m) => !m.assignments.has(code) && !inherited.some((r) => m.assignments.has(r)),
          );
          const last = code === 'org_admin' && holders.length === 1;
          return (
            <section className="org-grant" key={code} aria-label={title}>
              <h3>{title}</h3>
              <p>{description}</p>
              <div className="org-grant-list">
                <strong>以下成员拥有此操作权限</strong>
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
                        variant="ghost"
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
          {pending.role === 'org_auditor' &&
            ['security_admin', 'org_admin'].some((r) => pending.member.assignments.has(r)) && (
              <p>此成员仍通过其他管理角色拥有日志权限。</p>
            )}
          {error && <p role="alert">{error}</p>}
        </ConfirmDialog>
      )}
    </div>
  );
}
