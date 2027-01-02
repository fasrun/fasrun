import {
  PageHeader,
  FormError,
  DataTable,
  ConfigSkeleton,
  Input,
  Drawer,
  ConfirmDialog,
  Button,
  Plus,
  TabBar,
  Alert,
  Select,
} from '@fasrun/ui';
import { useEffect, useState, type FormEvent } from 'react';
import {
  PLATFORM_ROLES,
  conflictsWithPlatformRole,
  ProvisionOrganizationInputSchema,
  type PlatformRole,
  type PlatformOrganizationSummary,
  type ProvisionOrganizationPayload,
} from '@fasrun/plugin-identity-common';
import { SecretCopy } from './SecretCopy.js';
import { XINGHE_PLATFORM_ORGANIZATIONS } from './xinghe-platform-data.js';

const labels: Record<PlatformRole, string> = {
  platform_admin: '平台管理员',
  platform_auditor: '平台审计员',
  operator: '平台运维',
};
const statuses = { active: '活跃', deactivated: '已停用', archived: '已归档' };
type PendingInvite = { id: string; email: string; roleCode: PlatformRole; status: string; expiresAt: string };
type PlatformRoles = {
  members: { id: string; name: string; email: string }[];
  items: { id: string; memberId: string; roleCode: PlatformRole }[];
  invitations?: PendingInvite[];
};
export interface PlatformOrganizationsPageProps {
  readonly inviteMember?: (body: {
    name: string;
    email: string;
    roleCode: PlatformRole;
  }) => Promise<{ acceptUrl?: string }>;
  readonly resendAdmin?: (id: string) => Promise<{ email: string; invitations: { items: { acceptUrl?: string }[] } }>;
  readonly readRoles?: () => Promise<PlatformRoles>;
  readonly writeRole?: (path: string, body: object) => Promise<unknown>;
  readonly updateOrg?: (
    id: string,
    body: object,
    restore: boolean,
  ) => Promise<{ organization: PlatformOrganizationSummary }>;
  readonly organizations?: readonly PlatformOrganizationSummary[];
  readonly onProvisionOrganization?: (
    body: ProvisionOrganizationPayload,
  ) => Promise<{ organization: PlatformOrganizationSummary; invitations?: { items: { acceptUrl?: string }[] } }>;
  readonly onDeactivateOrganization?: (id: string) => Promise<{ organization: PlatformOrganizationSummary }>;
  readonly onArchiveOrganization?: (id: string) => Promise<{ organization: PlatformOrganizationSummary }>;
  readonly loadOrganizations?: () => Promise<PlatformOrganizationSummary[]>;
}

export function PlatformOrganizationsPage({
  organizations: initialOrgs,
  onProvisionOrganization,
  onDeactivateOrganization,
  onArchiveOrganization,
  loadOrganizations,
  inviteMember,
  resendAdmin,
  readRoles,
  writeRole,
  updateOrg,
}: PlatformOrganizationsPageProps) {
  const [initialLoad, setInitialLoad] = useState(!!loadOrganizations && !initialOrgs?.length);
  const [localOrgs, setLocalOrgs] = useState<readonly PlatformOrganizationSummary[]>(
    initialOrgs ?? (loadOrganizations ? [] : XINGHE_PLATFORM_ORGANIZATIONS),
  );
  const [editError, setEditError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<PlatformRoles['items'][number]>();
  const [editing, edit] = useState<PlatformOrganizationSummary>();
  const [rolesTab, toggle] = useState(false),
    [roles, setRoles] = useState<PlatformRoles>(),
    [q, search] = useState(''),
    [status, filter] = useState(''),
    [drawer, open] = useState<'organization' | 'invite'>(),
    [roleCode, selectRole] = useState<PlatformRole>('operator');
  const orgs = localOrgs.filter(
    (o) =>
      (!status || status === o.status) && [o.name, o.slug, o.orgId].join(' ').toLowerCase().includes(q.toLowerCase()),
  );
  const admins = new Set(
    roles?.items
      .filter((a) => a.roleCode === 'platform_admin' && roles.members.some((m) => m.id === a.memberId))
      .map((a) => a.memberId),
  );
  useEffect(() => {
    if (!rolesTab || !readRoles) return;
    let active = true;
    void readRoles().then(
      (r) => {
        if (active) setRoles(r);
      },
      () => {
        if (active) setError('无法加载平台角色');
      },
    );
    return () => {
      active = false;
    };
  }, [rolesTab, readRoles]);
  async function change(path: string, body: object) {
    if (busy || !readRoles || !writeRole) return;
    setNotice(null);
    working(true);
    setError(null);
    try {
      await writeRole(path, body);
      setRoles(await readRoles());
      setNotice(path === 'assign' ? '已授予平台角色' : '已撤销平台角色');
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
    } finally {
      working(false);
    }
  }
  async function save(orgId: string, body: object, restore = false) {
    if (busy || !updateOrg) return;
    setNotice(null);
    setEditError(null);
    working(true);
    setError(null);
    try {
      const { organization } = await updateOrg(orgId, body, restore);
      setLocalOrgs((rows) => rows.map((r) => (r.orgId === orgId ? { ...r, ...organization } : r)));
      edit(undefined);
      setNotice(restore ? '已重新启用组织' : '已保存组织配额');
    } catch (e) {
      (restore ? setError : setEditError)(e instanceof Error ? e.message : '保存失败');
    } finally {
      working(false);
    }
  }
  const [decision, confirm] = useState<{ org: PlatformOrganizationSummary; archive: boolean }>();
  const [busy, working] = useState(false),
    [invite, setInvite] = useState('');
  useEffect(() => {
    if (!loadOrganizations) return;
    let active = true;
    void loadOrganizations().then(
      (rows) => {
        if (active) {
          setLocalOrgs(rows);
          setInitialLoad(false);
        }
      },
      (err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : '组织清单加载失败');
          setInitialLoad(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [loadOrganizations]);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [budgetUsd, setBudgetUsd] = useState('1000');
  const [maxPatDays, setMaxPatDays] = useState('90');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleProvision = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedSlug = slug.trim();
    const trimmedEmail = adminEmail.trim();
    const parsedPat = Number(maxPatDays);
    const parsedBudget = Number(budgetUsd);

    if (!trimmedName || !ProvisionOrganizationInputSchema.shape.slug.safeParse(trimmedSlug).success) {
      setError('请填写组织名称。组织标识限 100 个字符，可用大小写英文字母、数字和短横线，开头须为字母或数字。');
      return;
    }
    if (!adminName.trim() || !ProvisionOrganizationInputSchema.shape.firstAdminEmail.safeParse(trimmedEmail).success) {
      setError('开通组织必须同时指定首位组织管理员姓名与有效邮箱。');
      return;
    }
    if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) {
      setError('初始月度预算必须为正数');
      return;
    }
    if (!Number.isInteger(parsedPat) || parsedPat < 1 || parsedPat > 90) {
      setError('组织 PAT 有效期上限必须为 1–90 天。');
      return;
    }
    if (localOrgs.some((o) => o.slug.toLowerCase() === trimmedSlug.toLowerCase())) {
      setError(`组织标识「${trimmedSlug}」已存在。`);
      return;
    }
    setError(null);
    if (onProvisionOrganization) {
      working(true);
      setInvite('');
      setNotice(null);
      try {
        const result = await onProvisionOrganization({
          name: trimmedName,
          slug: trimmedSlug,
          firstAdminName: adminName.trim(),
          firstAdminEmail: trimmedEmail,
          initialMonthlyBudgetUsd: parsedBudget,
          maxPatDays: parsedPat,
        });
        setLocalOrgs((rows) => [result.organization, ...rows]);
        open(undefined);
        if (loadOrganizations)
          void loadOrganizations().then(setLocalOrgs, () => setError('组织已创建，刷新规模数据失败'));
        const path = result.invitations?.items[0]?.acceptUrl;
        if (path) setInvite(new URL(path, location.origin).href);
        setNotice(path ? '已开通组织，请复制备用邀请链接并安全转交首位管理员。' : '已开通组织并邀请首位管理员。');
        setName('');
        setSlug('');
        setAdminName('');
        setAdminEmail('');
      } catch (err) {
        setError(err instanceof Error ? err.message : '开通失败，请核对组织标识、管理员邮箱与权限。');
      } finally {
        working(false);
      }
      return;
    }
    const now = new Date().toISOString();
    const created: PlatformOrganizationSummary = {
      orgId: `org_01J0NEW${Date.now().toString(36).toUpperCase().padEnd(19, '0').slice(0, 19)}`,
      name: trimmedName,
      slug: trimmedSlug,
      status: 'active',
      firstAdminMemberId: `mbr_first_${Date.now().toString(36)}`,
      firstAdminEmail: trimmedEmail,
      initialMonthlyBudgetUsd: Number.isFinite(parsedBudget) && parsedBudget >= 0 ? parsedBudget : 500,
      maxPatDays: parsedPat,
      deactivatedAt: null,
      archivedAt: null,
      retentionCleanupAfter: null,
      createdAt: now,
      updatedAt: now,
    };
    setLocalOrgs((prev) => [created, ...prev]);

    open(undefined);
    setName('');
    setSlug('');
    setAdminName('');
    setAdminEmail('');
    setNotice(
      `已开通新组织「${created.name}」（${created.slug}），已创建首位组织管理员 ${trimmedEmail} 并写入平台级审计链（平台管理员仍不可访问该组织工作内容）。`,
    );
  };

  const handleDeactivate = async (orgId: string, archive = false) => {
    const action = archive ? onArchiveOrganization : onDeactivateOrganization;
    if (action) {
      working(true);
      setNotice(null);
      setError(null);
      setInvite('');
      try {
        const { organization } = await action(orgId);
        setLocalOrgs((rows) => rows.map((r) => (r.orgId === orgId ? { ...r, ...organization } : r)));
        setNotice(archive ? '已归档组织' : '已停用组织');
      } catch (err) {
        setError(err instanceof Error ? err.message : '操作失败，请核对组织状态与权限。');
      } finally {
        working(false);
      }
      return;
    }

    setLocalOrgs((prev) =>
      prev.map((o) =>
        o.orgId === orgId
          ? { ...o, status: archive ? 'archived' : 'deactivated', deactivatedAt: new Date().toISOString() }
          : o,
      ),
    );
    setNotice(archive ? '已归档组织' : '已停用组织');
  };

  async function sendInvite(form: HTMLFormElement) {
    if (!inviteMember || busy) return;
    const fields = new FormData(form);
    working(true);
    setError(null);
    setInvite('');
    try {
      const result = await inviteMember({
        name: (fields.get('name') as string).trim(),
        email: (fields.get('email') as string).trim(),
        roleCode,
      });
      if (result.acceptUrl) setInvite(new URL(result.acceptUrl, location.origin).href);
      setNotice('已签发平台成员邀请。请将链接安全转交给受邀人。');
      open(undefined);
      if (readRoles) setRoles(await readRoles());
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法邀请平台成员');
    } finally {
      working(false);
    }
  }
  async function resend(orgId: string) {
    if (!resendAdmin || busy) return;
    working(true);
    setError(null);
    setNotice(null);
    setInvite('');
    try {
      const { email, invitations } = await resendAdmin(orgId);
      const url = invitations.items[0]?.acceptUrl;
      if (url) setInvite(new URL(url, location.origin).href);
      setNotice('已为 ' + email + ' 重新签发首管邀请，原邀请链接已失效。');
    } catch (e) {
      setError(e instanceof Error ? e.message : '重发失败');
    } finally {
      working(false);
    }
  }
  const active = localOrgs.filter((o) => o.status === 'active').length;
  const total = (key: 'activeMemberCount' | 'onlineNodeCount') =>
    localOrgs.every((o) => o.metrics) ? localOrgs.reduce((n, o) => n + (o.metrics?.[key] ?? 0), 0) : '—';
  const errorBox = error && (
    <div data-testid="c14-error">
      <Alert tone="danger">{error}</Alert>
    </div>
  );
  if (initialLoad) return <ConfigSkeleton />;
  return (
    <div data-testid="page-platform-orgs" className="pa-page">
      <PageHeader
        level={1}
        title="组织与租户管理"
        subtitle="管理组织生命周期、配额和平台人员权限。租户规模仅展示汇总数量。"
        actions={
          <>
            <Button
              data-testid="c14-open"
              variant="primary"
              startIcon={<Plus />}
              disabled={busy || (rolesTab && !inviteMember)}
              onClick={() => {
                setError(null);
                setNotice(null);
                setInvite('');
                selectRole('operator');
                open(rolesTab ? 'invite' : 'organization');
              }}
            >
              {rolesTab ? '邀请平台成员' : '开通新组织'}
            </Button>
          </>
        }
      />
      <TabBar
        label="平台治理"
        tabs={[
          { key: 'organizations', label: '组织租户台账' },
          { key: 'roles', label: '平台成员与角色' },
        ]}
        activeKey={rolesTab ? 'roles' : 'organizations'}
        onSelect={(key) => {
          if (busy) return;
          toggle(key === 'roles');
          setInvite('');
          setNotice(null);
          setError(null);
        }}
      />
      {!drawer && errorBox}
      {notice && (
        <div role="status" data-testid="c14-notice">
          {notice}
        </div>
      )}
      {invite && (
        <SecretCopy
          label={rolesTab ? '平台成员邀请链接，仅显示一次' : '首位管理员邀请链接，仅显示一次'}
          value={invite}
          hide={() => setInvite('')}
        />
      )}
      {rolesTab ? (
        <>
          <Alert className="ep-note">
            平台管理员与平台审计员互斥。专职平台审计员可登录查看平台审计日志。须保留至少一位活跃平台管理员。
          </Alert>
          {revoking && (
            <ConfirmDialog
              title="撤销平台角色"
              danger
              confirmLabel="确认撤销"
              onClose={() => setRevoking(undefined)}
              onConfirm={() => {
                setRevoking(undefined);
                void change(revoking.id + '/revoke', {});
              }}
            >
              确认撤销{roles?.members.find((m) => m.id === revoking.memberId)?.name ?? revoking.memberId}的
              {labels[revoking.roleCode]}角色？
            </ConfirmDialog>
          )}

          {drawer === 'invite' && (
            <Drawer
              mask
              size="md"
              footer={null}
              title="邀请平台成员"
              onClose={() => {
                if (!busy) {
                  open(undefined);
                  setError(null);
                }
              }}
            >
              <form
                className="pa-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendInvite(e.currentTarget);
                }}
              >
                <label>
                  姓名
                  <Input name="name" maxLength={200} required />
                </label>
                <label>
                  邮箱
                  <Input name="email" type="email" required />
                </label>
                <label>
                  初始角色
                  <Select aria-label="初始角色" value={roleCode} onValueChange={(v) => selectRole(v as PlatformRole)}>
                    {PLATFORM_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {labels[role]}
                      </option>
                    ))}
                  </Select>
                </label>
                {errorBox}
                <Button type="submit" disabled={busy} variant="primary">
                  签发邀请
                </Button>
              </form>
            </Drawer>
          )}
          {roles ? (
            <>
              <section className="pa-panel">
                <h2>平台成员</h2>
                <div className="pa-scroll">
                  <DataTable>
                    <thead>
                      <tr>
                        <th>姓名与邮箱</th>
                        {PLATFORM_ROLES.map((r) => (
                          <th key={r}>{labels[r]}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {roles.members.map((m) => {
                        const assignments = roles.items.filter((a) => a.memberId === m.id);
                        return (
                          <tr key={m.id}>
                            <th scope="row">
                              {m.name}
                              <small>{m.email}</small>
                            </th>
                            {PLATFORM_ROLES.map((role) => {
                              const current = assignments.find((a) => a.roleCode === role);
                              const blocked = assignments.some((a) => conflictsWithPlatformRole(a.roleCode, role));
                              const last = role === 'platform_admin' && !!current && admins.size <= 1;
                              return (
                                <td key={role}>
                                  <Button
                                    variant={current ? 'danger-outline' : 'default'}
                                    aria-label={(current ? '撤销' : '授予') + m.name + '的' + labels[role]}
                                    title={
                                      blocked
                                        ? '平台管理员与平台审计员互斥'
                                        : last
                                          ? '至少保留一位活跃平台管理员'
                                          : undefined
                                    }
                                    disabled={busy || !writeRole || last || blocked}
                                    onClick={() =>
                                      current
                                        ? setRevoking(current)
                                        : void change('assign', { memberId: m.id, roleCode: role })
                                    }
                                  >
                                    {current ? '撤销' : blocked ? '互斥' : '授予'}
                                  </Button>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </DataTable>
                </div>
              </section>
              <section className="pa-panel">
                <h2>待接受邀请</h2>
                {roles.invitations?.length ? (
                  <div className="pa-scroll">
                    <DataTable>
                      <thead>
                        <tr>
                          <th>邮箱</th>
                          <th>初始角色</th>
                          <th>到期时间</th>
                        </tr>
                      </thead>
                      <tbody>
                        {roles.invitations.map((i) => (
                          <tr key={i.id}>
                            <td>{i.email}</td>
                            <td>{labels[i.roleCode]}</td>
                            <td>{new Date(i.expiresAt).toLocaleString('zh-CN')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </DataTable>
                  </div>
                ) : (
                  <p>暂无待接受邀请</p>
                )}
              </section>
            </>
          ) : readRoles && !error ? (
            <ConfigSkeleton />
          ) : null}
        </>
      ) : (
        <>
          {editing && (
            <Drawer
              mask
              size="md"
              footer={null}
              title="编辑组织配额"
              onClose={() => {
                if (!busy) {
                  edit(undefined);
                  setEditError(null);
                }
              }}
            >
              <form
                className="pa-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void save(editing.orgId, {
                    name: f.get('name'),
                    initialMonthlyBudgetUsd: Number(f.get('budget')),
                    maxPatDays: Number(f.get('pat')),
                  });
                }}
              >
                <label>
                  组织名称
                  <Input name="name" required defaultValue={editing.name} />
                </label>
                <label>
                  月度预算（USD）
                  <Input
                    name="budget"
                    type="number"
                    step="0.01"
                    min="0"

                    required
                    defaultValue={editing.initialMonthlyBudgetUsd ?? 0}
                  />
                </label>
                <label>
                  PAT 上限（天）
                  <Input
                    name="pat"
                    type="number"
                    min="1"
                    max="90"
                    required

                    defaultValue={editing.maxPatDays}
                  />
                </label>
                {editError && <FormError as="p">{editError}</FormError>}
                <Button disabled={busy} type="submit">
                  保存
                </Button>
              </form>
            </Drawer>
          )}
          {decision && (
            <ConfirmDialog
              title={decision.archive ? '归档组织' : '停用组织'}
              danger
              confirmLabel={decision.archive ? '确认归档' : '确认停用'}
              onClose={() => confirm(undefined)}
              onConfirm={() => {
                confirm(undefined);
                void handleDeactivate(decision.org.orgId, decision.archive);
              }}
            >
              确认{decision.archive ? '归档' : '停用'}「{decision.org.name}」？该组织的所有成员将无法使用此工作空间。
            </ConfirmDialog>
          )}

          {drawer === 'organization' && (
            <Drawer
              mask
              size="md"
              footer={null}
              title="开通新组织"
              onClose={() => {
                if (!busy) {
                  open(undefined);
                  setError(null);
                }
              }}
            >
              <form className="pa-form" noValidate onSubmit={(e) => void handleProvision(e)}>
                <label>
                  组织名称
                  <Input
                    required
                    data-testid="c14-org-name-input"
                    aria-label="新组织名称"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  组织标识
                  <Input
                    required
                    data-testid="c14-org-slug-input"
                    aria-label="新组织标识"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                  />
                </label>
                <label>
                  首位组织管理员姓名
                  <Input
                    required
                    data-testid="c14-admin-name-input"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                  />
                </label>
                <label>
                  首位组织管理员邮箱
                  <Input
                    required
                    type="email"
                    data-testid="c14-admin-email-input"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                  />
                </label>
                <label>
                  初始月度预算（USD）
                  <Input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={budgetUsd}
                    onChange={(e) => setBudgetUsd(e.target.value)}
                  />
                </label>
                <label>
                  PAT 最长有效期（天）
                  <Input
                    type="number"
                    required
                    min="1"
                    max="90"
                    value={maxPatDays}
                    onChange={(e) => setMaxPatDays(e.target.value)}
                  />
                </label>
                {errorBox}
                <Button type="submit" disabled={busy} variant="primary" data-testid="c14-provision-btn">
                  开通组织
                </Button>
              </form>
            </Drawer>
          )}
          <section className="pa-overview" aria-label="租户概览">
            <div>
              活跃组织<strong>{active}</strong>
            </div>
            <div>
              已停用或归档<strong>{localOrgs.length - active}</strong>
            </div>
            <div>
              覆盖成员与节点总量
              <strong>
                {total('activeMemberCount')} 成员 · {total('onlineNodeCount')} 在线节点
              </strong>
            </div>
          </section>
          <section className="pa-panel">
            <div className="pa-controls">
              <Input
                aria-label="搜索组织"
                placeholder="搜索组织名称或标识"
                value={q}
                onChange={(e) => search(e.target.value)}
              />
              <Select aria-label="组织状态" value={status} onValueChange={filter}>
                <option value="">全部状态</option>
                {Object.entries(statuses).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="pa-scroll">
              <DataTable>
                <thead>
                  <tr>
                    <th>组织</th>
                    <th>状态</th>
                    <th>组织规模</th>
                    <th>月度预算 / PAT 上限</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {orgs.map((org) => (
                    <tr key={org.orgId} data-testid={'c14-org-row-' + org.slug}>
                      <th scope="row">
                        {org.name}
                        <small>{org.slug}</small>
                      </th>
                      <td>
                        <span data-status={org.status}>{statuses[org.status]}</span>
                      </td>
                      <td>
                        {org.metrics
                          ? `${org.metrics.teamCount} 团队 · ${org.metrics.activeMemberCount} 成员 · ${org.metrics.onlineNodeCount} 在线节点`
                          : '—'}
                      </td>
                      <td>
                        {org.initialMonthlyBudgetUsd === null ? '—' : '$' + org.initialMonthlyBudgetUsd} /{' '}
                        {org.maxPatDays} 天
                      </td>
                      <td>
                        {org.status === 'archived' ? (
                          '—'
                        ) : (
                          <div className="pa-actions">
                            {resendAdmin && (
                              <Button variant="link" disabled={busy} onClick={() => void resend(org.orgId)}>
                                重发首管邀请
                              </Button>
                            )}
                            {updateOrg && (
                              <Button variant="link" disabled={busy} onClick={() => edit(org)}>
                                编辑配额
                              </Button>
                            )}
                            {org.status === 'active' ? (
                              <Button
                                variant="danger-outline"
                                data-testid={'c14-deactivate-' + org.slug}
                                disabled={busy}
                                onClick={() => confirm({ org, archive: false })}
                              >
                                停用组织
                              </Button>
                            ) : (
                              <>
                                {updateOrg && (
                                  <Button variant="link" disabled={busy} onClick={() => void save(org.orgId, {}, true)}>
                                    重新启用
                                  </Button>
                                )}
                                <Button
                                  variant="danger-outline"
                                  disabled={busy}
                                  onClick={() => confirm({ org, archive: true })}
                                >
                                  归档组织
                                </Button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
            {!orgs.length && <p>暂无符合条件的组织</p>}
          </section>
        </>
      )}
    </div>
  );
}
