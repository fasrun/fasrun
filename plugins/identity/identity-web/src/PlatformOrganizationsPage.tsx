import type { ProvisionOrganizationPayload } from '@fasrun/plugin-identity-common';
// C14 Platform Settings — Organization Provisioning & Lifecycle Page (SF-8 T012, D-9, R-identity-009, TC-UI-007).
import { useEffect, useState, type FormEvent } from 'react';
import {
  ProvisionOrganizationInputSchema,
  type PlatformOrganizationStatus,
  type PlatformOrganizationSummary,
} from '@fasrun/plugin-identity-common';
import { SecretCopy } from './SecretCopy.js';
import { ConfirmDialog, AlertTriangle, Ban, Button, Card, CheckCircle2, Layers, Plus, TabularNumber } from '@fasrun/ui';
import { XINGHE_PLATFORM_ORGANIZATIONS } from './xinghe-platform-data.js';

export interface PlatformOrganizationsPageProps {
  readonly organizations?: readonly PlatformOrganizationSummary[];
  readonly onProvisionOrganization?: (
    body: ProvisionOrganizationPayload,
  ) => Promise<{ organization: PlatformOrganizationSummary; invitations?: { items: { acceptUrl?: string }[] } }>;
  readonly onDeactivateOrganization?: (id: string) => Promise<{ organization: PlatformOrganizationSummary }>;
  readonly onArchiveOrganization?: (id: string) => Promise<{ organization: PlatformOrganizationSummary }>;
  readonly loadOrganizations?: () => Promise<PlatformOrganizationSummary[]>;
}

const STATUS_META: Readonly<
  Record<PlatformOrganizationStatus, { readonly label: string; readonly bg: string; readonly color: string }>
> = {
  active: { label: '运行中', bg: 'var(--fasrun-color-success-bg)', color: 'var(--fasrun-color-success)' },
  deactivated: { label: '已停用', bg: 'var(--fasrun-color-warning-bg)', color: 'var(--fasrun-color-warning)' },
  archived: { label: '已归档', bg: 'var(--fasrun-color-surface-elevated)', color: 'var(--fasrun-color-text-muted)' },
};

export function PlatformOrganizationsPage({
  organizations: initialOrgs,
  onProvisionOrganization,
  onDeactivateOrganization,
  onArchiveOrganization,
  loadOrganizations,
}: PlatformOrganizationsPageProps) {
  const [localOrgs, setLocalOrgs] = useState<readonly PlatformOrganizationSummary[]>(
    initialOrgs ?? XINGHE_PLATFORM_ORGANIZATIONS,
  );
  const orgs = localOrgs;
  const [decision, confirm] = useState<{ org: PlatformOrganizationSummary; archive: boolean }>();
  const [busy, working] = useState(false),
    [invite, setInvite] = useState('');
  useEffect(() => {
    if (!loadOrganizations) return;
    let active = true;
    void loadOrganizations().then(
      (rows) => {
        if (active) setLocalOrgs(rows);
      },
      (err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : '组织清单加载失败');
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
    if (!adminName.trim() || !trimmedEmail.includes('@')) {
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
    if (orgs.some((o) => o.slug.toLowerCase() === trimmedSlug.toLowerCase())) {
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
    if (!initialOrgs) {
      setLocalOrgs((prev) => [created, ...prev]);
    }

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
        setLocalOrgs((rows) => rows.map((r) => (r.orgId === orgId ? organization : r)));
        setNotice(archive ? '已归档组织' : '已停用组织');
      } catch (err) {
        setError(err instanceof Error ? err.message : '操作失败，请核对组织状态与权限。');
      } finally {
        working(false);
      }
      return;
    }

    if (!initialOrgs) {
      setLocalOrgs((prev) =>
        prev.map((o) =>
          o.orgId === orgId ? { ...o, status: 'deactivated', deactivatedAt: new Date().toISOString() } : o,
        ),
      );
    }
    setNotice(`已停用组织 ${orgId}，数据按平台归档保留策略进入保护期。`);
  };

  return (
    <div data-testid="page-platform-orgs" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header>
        <h1
          style={{
            margin: 0,
            fontSize: '20px',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <Layers size={20} aria-hidden="true" />
          <span>组织与开通（平台设置）</span>
        </h1>
        <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
          管理平台级租户组织生命周期与首位组织管理员初始化；纯平台管理员默认不可查看任何组织的工作内容与使用洞察
        </p>
      </header>

      {decision && (
        <ConfirmDialog
          title={decision.archive ? '归档组织' : '停用组织'}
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
      {invite && <SecretCopy label="首位管理员邀请链接，仅显示一次" value={invite} hide={() => setInvite('')} />}
      {notice ? (
        <div
          role="status"
          data-testid="c14-notice"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '10px 12px',
            borderRadius: 'var(--fasrun-radius-md)',
            backgroundColor: 'var(--fasrun-color-success-bg)',
            color: 'var(--fasrun-color-success)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      <Card title="开通新组织" subtitle="自动初始化组织隔离上下文、首位组织管理员账号及初始月度预算，并写入平台审计链">
        <form onSubmit={(e) => void handleProvision(e)} style={{ display: 'grid', gap: '10px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '10px',
            }}
          >
            <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
              <span>组织名称</span>
              <input
                type="text"
                aria-label="新组织名称"
                data-testid="c14-org-name-input"
                placeholder="例如：星河智算研究院"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
              <span>组织标识（slug）</span>
              <input
                type="text"
                aria-label="新组织标识"
                data-testid="c14-org-slug-input"
                placeholder="例如：XingHe-AI-Lab"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
              <span>首位组织管理员姓名</span>
              <input
                type="text"
                aria-label="首位组织管理员姓名"
                data-testid="c14-admin-name-input"
                placeholder="例如：陆沉舟"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
              <span>首位组织管理员邮箱</span>
              <input
                type="email"
                aria-label="首位组织管理员邮箱"
                data-testid="c14-admin-email-input"
                placeholder="lu.chenzhou@xinghe.tech"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
              <span>初始月度预算（USD）</span>
              <input
                type="number"
                aria-label="初始月度预算"
                value={budgetUsd}
                onChange={(e) => setBudgetUsd(e.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
              <span>PAT 最长有效期（≤90天）</span>
              <input
                type="number"
                aria-label="PAT 最长有效期"
                value={maxPatDays}
                onChange={(e) => setMaxPatDays(e.target.value)}
                style={inputStyle}
              />
            </label>
          </div>

          {error ? (
            <div
              role="alert"
              data-testid="c14-error"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 10px',
                borderRadius: 'var(--fasrun-radius-sm)',
                backgroundColor: 'var(--fasrun-color-danger-bg)',
                color: 'var(--fasrun-color-danger)',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              <AlertTriangle size={14} aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          <div>
            <Button type="submit" disabled={busy} variant="primary" data-testid="c14-provision-btn">
              <Plus size={14} aria-hidden="true" />
              <span>开通组织并创建首位管理员</span>
            </Button>
          </div>
        </form>
      </Card>

      <Card title={`已开通组织列表（${orgs.length} 个）`} subtitle="仅展示组织元数据与生命周期状态，不暴露组织业务数据">
        <div style={{ display: 'grid', gap: '10px' }}>
          {orgs.map((org) => {
            const st = STATUS_META[org.status];
            return (
              <div
                key={org.orgId}
                data-testid={`c14-org-row-${org.slug}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '12px',
                  padding: '12px',
                  borderRadius: 'var(--fasrun-radius-md)',
                  border: '1px solid var(--fasrun-color-border)',
                }}
              >
                <div style={{ display: 'grid', gap: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '14px' }}>{org.name}</strong>
                    <code style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>{org.slug}</code>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        backgroundColor: st.bg,
                        color: st.color,
                        fontSize: '11px',
                        fontWeight: 600,
                      }}
                    >
                      {st.label}
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                    首位管理员：{org.firstAdminEmail ?? '—'} · 初始预算 $
                    <TabularNumber value={org.initialMonthlyBudgetUsd ?? 0} /> · PAT 上限{' '}
                    <TabularNumber value={org.maxPatDays} /> 天
                    {org.retentionCleanupAfter ? ` · 归档清理最早时间：${org.retentionCleanupAfter.slice(0, 10)}` : ''}
                  </div>
                </div>
                {org.status === 'active' ? (
                  <Button
                    variant="secondary"
                    data-testid={`c14-deactivate-${org.slug}`}
                    disabled={busy}
                    onClick={() => confirm({ org, archive: false })}
                  >
                    <Ban size={13} aria-hidden="true" />
                    <span>停用组织</span>
                  </Button>
                ) : org.status === 'deactivated' && onArchiveOrganization ? (
                  <Button disabled={busy} onClick={() => confirm({ org, archive: true })}>
                    归档组织
                  </Button>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '7px 10px',
  borderRadius: 'var(--fasrun-radius-md)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};
