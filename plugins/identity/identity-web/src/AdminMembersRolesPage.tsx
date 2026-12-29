import { TeamEditDialog } from './TeamEditDialog.js';
import { Input, Dialog, PenLine } from '@fasrun/ui';
import { OverlayPortal, Select } from '@fasrun/ui';
// C4 Members, Roles, Directory Sync, Service Accounts & 5-Step Offboarding Page (SF-8 T011, D-9, R-identity-007, TC-UI-006).
import { useState, type FormEvent } from 'react';
import {
  HUMAN_ONLY_ROLES,
  isHumanOnlyRole,
  type BuiltInRoleCode,
  type DirectorySyncStatus,
  type MemberOffboardingResult,
  type ServiceAccountScopeType,
} from '@fasrun/plugin-identity-common';
import { AlertTriangle, Ban, Button, Card, CheckCircle2, KeyRound, Plus, ShieldCheck, TabularNumber } from '@fasrun/ui';
import { InvitationRecords } from './InvitationRecords.js';
import { MemberHeader, OrganizationMembers } from './OrganizationMembers.js';
import { TeamPermissions } from './TeamPermissions.js';
import { MemberDirectory, type DirectoryView } from './MemberDirectory.js';
import { TeamMemberTable } from './TeamMemberTable.js';
import { memberStyles } from './member-styles.js';
import { RoleOptions } from './RoleOptions.js';
import { ROLE_LABELS_ZH } from './role-labels.js';

export interface OrgMemberView {
  readonly id: string;
  readonly orgId: string;
  readonly name: string;
  readonly email: string;
  readonly teamName: string;
  readonly source: 'idp' | 'invite' | 'local';
  readonly roles: readonly BuiltInRoleCode[];
  readonly active: boolean;
  readonly deactivatedAt: string | null;
  readonly ownedNodesCount: number | null;
  readonly activeWorksCount: number | null;
  readonly pendingTodosCount: number | null;
}

export interface DirectorySyncRunView {
  readonly id: string;
  readonly provider: string;
  readonly status: DirectorySyncStatus;
  readonly syncedAt: string;
  readonly addedCount: number;
  readonly deactivatedCount: number;
  readonly pendingLinkCount: number;
}

export interface PendingExternalLinkView {
  readonly id: string;
  readonly provider: string;
  readonly externalUserId: string;
  readonly externalDisplay: string;
  readonly reason: string;
  readonly confirmedMemberName: string | null;
}

export interface ServiceAccountView {
  readonly id: string;
  readonly name: string;
  readonly scopeType: ServiceAccountScopeType;
  readonly scopeLabel: string;
  readonly description: string;
  readonly tokenPrefix: string;
  readonly scopes: readonly string[];
  readonly expiresAt: string;
  readonly revoked: boolean;
}

export const XINGHE_ORG_MEMBERS: readonly OrgMemberView[] = [
  {
    id: 'mbr_01J0XINGHE0000000000000001',
    orgId: 'org_01J0XINGHE0000000000000001',
    name: '陈明远',
    email: 'chen.mingyuan@xinghe.tech',
    teamName: '星河科技（组织级）',
    source: 'idp',
    roles: ['org_admin'],
    active: true,
    deactivatedAt: null,
    ownedNodesCount: 0,
    activeWorksCount: 1,
    pendingTodosCount: 2,
  },
  {
    id: 'mbr_01J0XINGHE0000000000000002',
    orgId: 'org_01J0XINGHE0000000000000001',
    name: '周景行',
    email: 'zhou.jingxing@xinghe.tech',
    teamName: '平台研发组',
    source: 'idp',
    roles: ['team_lead', 'merge_approver'],
    active: true,
    deactivatedAt: null,
    ownedNodesCount: 1,
    activeWorksCount: 2,
    pendingTodosCount: 3,
  },
  {
    id: 'mbr_01J0XINGHE0000000000000003',
    orgId: 'org_01J0XINGHE0000000000000001',
    name: '苏晚晴',
    email: 'su.wanqing@xinghe.tech',
    teamName: '平台研发组',
    source: 'idp',
    roles: ['team_lead', 'requirement_reviewer'],
    active: true,
    deactivatedAt: null,
    ownedNodesCount: 1,
    activeWorksCount: 2,
    pendingTodosCount: 1,
  },
  {
    id: 'mbr_01J0XINGHE0000000000000004',
    orgId: 'org_01J0XINGHE0000000000000001',
    name: '顾星辰',
    email: 'gu.xingchen@xinghe.tech',
    teamName: '业务研发组',
    source: 'idp',
    roles: ['member', 'machine_owner'],
    active: true,
    deactivatedAt: null,
    ownedNodesCount: 1,
    activeWorksCount: 2,
    pendingTodosCount: 2,
  },
  {
    id: 'mbr_01J0XINGHE0000000000000005',
    orgId: 'org_01J0XINGHE0000000000000001',
    name: '韩雨桐',
    email: 'han.yutong@xinghe.tech',
    teamName: '基础设施与运维组',
    source: 'idp',
    roles: ['operator'],
    active: true,
    deactivatedAt: null,
    ownedNodesCount: 0,
    activeWorksCount: 1,
    pendingTodosCount: 1,
  },
  {
    id: 'mbr_01J0XINGHE0000000000000006',
    orgId: 'org_01J0XINGHE0000000000000001',
    name: '许知微',
    email: 'xu.zhiwei@xinghe.tech',
    teamName: '质量与安全组',
    source: 'idp',
    roles: ['security_admin'],
    active: true,
    deactivatedAt: null,
    ownedNodesCount: 0,
    activeWorksCount: 1,
    pendingTodosCount: 2,
  },
  {
    id: 'mbr_01J0XINGHE0000000000000007',
    orgId: 'org_01J0XINGHE0000000000000001',
    name: '林嘉言',
    email: 'lin.jiayan@xinghe.tech',
    teamName: '平台研发组',
    source: 'idp',
    roles: ['budget_admin'],
    active: true,
    deactivatedAt: null,
    ownedNodesCount: 0,
    activeWorksCount: 0,
    pendingTodosCount: 1,
  },
  {
    id: 'mbr_01J0XINGHE0000000000000008',
    orgId: 'org_01J0XINGHE0000000000000001',
    name: '吴思远',
    email: 'wu.siyuan@xinghe.tech',
    teamName: '基础设施与运维组',
    source: 'idp',
    roles: ['env_template_admin'],
    active: true,
    deactivatedAt: null,
    ownedNodesCount: 0,
    activeWorksCount: 0,
    pendingTodosCount: 0,
  },
];

export const XINGHE_DIRECTORY_SYNC_RUNS: readonly DirectorySyncRunView[] = [
  {
    id: 'dsr_01J0XINGHE0000000000000001',
    provider: '飞书连接器目录同步',
    status: 'partial',
    syncedAt: '2026-12-15 08:30',
    addedCount: 2,
    deactivatedCount: 0,
    pendingLinkCount: 2,
  },
  {
    id: 'dsr_01J0XINGHE0000000000000002',
    provider: '飞书连接器目录同步',
    status: 'completed',
    syncedAt: '2026-12-14 08:30',
    addedCount: 0,
    deactivatedCount: 1,
    pendingLinkCount: 0,
  },
];

export const XINGHE_PENDING_EXTERNAL_LINKS: readonly PendingExternalLinkView[] = [
  {
    id: 'pel_01J0XINGHE0000000000000001',
    provider: '飞书',
    externalUserId: 'ou_xinghe_ambiguous_09',
    externalDisplay: '顾星辰（业务研发组 · 历史邮箱未一致）',
    reason: '飞书主邮箱与组织目录次级邮箱存在同名歧义，需管理员人工核对关联',
    confirmedMemberName: null,
  },
  {
    id: 'pel_01J0XINGHE0000000000000002',
    provider: 'Jira Cloud',
    externalUserId: '712020:xinghe-jira-0042',
    externalDisplay: 'su.wanqing@xinghe-cloud.example',
    reason: 'Jira Cloud 账号域名与主组织域名不同，待确认归属成员',
    confirmedMemberName: null,
  },
];

export const XINGHE_SERVICE_ACCOUNTS: readonly ServiceAccountView[] = [
  {
    id: 'svc_01J0XINGHE0000000000000001',
    name: 'sa-nightly-drift-audit',
    scopeType: 'team',
    scopeLabel: '团队：平台研发组',
    description: '每周定时执行规格漂移核对与只读状态汇报（非交互，仅团队 API 调用）',
    tokenPrefix: 'fasrun_sa_7c91',
    scopes: ['work.view', 'work.create', 'spec.drift_scan'],
    expiresAt: '2027-03-15',
    revoked: false,
  },
  {
    id: 'svc_01J0XINGHE0000000000000002',
    name: 'sa-release-ci-trigger',
    scopeType: 'organization',
    scopeLabel: '组织：星河科技',
    description: 'CI 流水线触发自动化巡检与安全基线检查（严禁授予任何人工审批角色）',
    tokenPrefix: 'fasrun_sa_4e20',
    scopes: ['work.view', 'work.create'],
    expiresAt: '2027-02-28',
    revoked: false,
  },
];

import { MemberManagement, type MemberApi } from './MemberManagement.js';
export interface AdminMembersRolesPageProps {
  directoryFailed?: boolean;
  retryDirectory?: () => void;
  initialView?: DirectoryView;
  organizationDirectory?: boolean;
  liveDirectory?: MemberApi | null;

  readonly orgName?: string;
  readonly teamName?: string;
  readonly previewTeamId?: string | null;
  readonly readOnly?: boolean;
  readonly members?: readonly OrgMemberView[];
  readonly syncRuns?: readonly DirectorySyncRunView[];
  readonly pendingLinks?: readonly PendingExternalLinkView[];
  readonly serviceAccounts?: readonly ServiceAccountView[];
  readonly canAdmin?: boolean;
  readonly canManageServiceAccounts?: boolean;
  readonly onAssignRole?: (memberId: string, roleCode: BuiltInRoleCode) => void;
  readonly onOffboardMember?: (memberId: string) => MemberOffboardingResult | void;
  readonly onConfirmExternalLink?: (linkId: string, memberName: string) => void;
  readonly onTriggerDirectorySync?: () => void;
  readonly onCreateServiceAccount?: (input: {
    readonly name: string;
    readonly scopeType: ServiceAccountScopeType;
    readonly scopeLabel: string;
    readonly description: string;
  }) => void;
  readonly onRotateServiceAccountToken?: (accountId: string) => void;
  readonly onRevokeServiceAccountToken?: (accountId: string) => void;
}

const SOURCE_LABELS: Readonly<Record<OrgMemberView['source'], string>> = {
  idp: '企业目录同步',
  invite: '管理员邀请',
  local: '本地开通',
};

const SYNC_STATUS_LABELS: Readonly<Record<DirectorySyncStatus, string>> = {
  completed: '已完成',
  partial: '部分待关联',
  failed: '同步失败',
};

export function AdminMembersRolesPage(props: AdminMembersRolesPageProps) {
  if (props.liveDirectory !== undefined)
    return props.liveDirectory ? (
      <MemberManagement
        key={JSON.stringify([
          props.liveDirectory.orgId,
          props.liveDirectory.actorId,
          props.canManageServiceAccounts,
          props.liveDirectory.data.teamId,
          props.liveDirectory.data.canAdmin,
        ])}
        orgName={props.orgName}
        api={props.liveDirectory}
        initialView={props.initialView}
        organizationDirectory={!!props.organizationDirectory}
        canManageServiceAccounts={!!props.canManageServiceAccounts}
      />
    ) : props.directoryFailed ? (
      <div role="alert">
        成员与团队加载失败或无权访问。<Button onClick={props.retryDirectory}>重试</Button>
      </div>
    ) : (
      <p>正在加载成员与团队…</p>
    );
  return (
    <OverlayPortal>
      <PreviewMembers key={JSON.stringify([props.orgName, props.previewTeamId, props.canAdmin])} {...props} />
    </OverlayPortal>
  );
}
function PreviewMembers({
  initialView = 'members',
  organizationDirectory,
  orgName = '星河科技',
  teamName = '平台研发组',
  previewTeamId = null,
  readOnly = false,
  members: initialMembers,
  syncRuns: initialSyncRuns,
  pendingLinks: initialPendingLinks,
  serviceAccounts: initialServiceAccounts,
  canAdmin = true,
  canManageServiceAccounts: canManageAccounts = true,
  onAssignRole,
  onOffboardMember,
  onConfirmExternalLink,
  onTriggerDirectorySync,
  onCreateServiceAccount,
  onRotateServiceAccountToken,
  onRevokeServiceAccountToken,
}: AdminMembersRolesPageProps) {
  const [initialNode, focusTeam] = useState('root');
  const [advanced, setAdvanced] = useState(false);
  const dedicated = initialView === 'teams' || initialView === 'sync';
  const [sampleTeams, updateTeams] =
    useState<{ leadMemberId?: string | undefined; id: string; name: string; memberCount: number }[]>();
  const [editing, edit] = useState<{ leadMemberId?: string | undefined; id: string; name: string }>();
  const [activeTab, setActiveTab] = useState<DirectoryView>(initialView);
  const canManageServiceAccounts = !!previewTeamId && !organizationDirectory && canManageAccounts;
  const teamMembers = !!previewTeamId && activeTab === 'members';
  const [teamDialog, setTeamDialog] = useState<'records' | 'invite' | null>(null);
  const [localMembers, setLocalMembers] = useState<readonly OrgMemberView[]>(initialMembers ?? XINGHE_ORG_MEMBERS);
  const [localSyncRuns, setLocalSyncRuns] = useState<readonly DirectorySyncRunView[]>(
    initialSyncRuns ?? XINGHE_DIRECTORY_SYNC_RUNS,
  );
  const [localPendingLinks, setLocalPendingLinks] = useState<readonly PendingExternalLinkView[]>(
    initialPendingLinks ?? XINGHE_PENDING_EXTERNAL_LINKS,
  );
  const [localServiceAccounts, setLocalServiceAccounts] = useState<readonly ServiceAccountView[]>(
    initialServiceAccounts ?? XINGHE_SERVICE_ACCOUNTS,
  );

  const members = initialMembers ?? localMembers;
  const syncRuns = initialSyncRuns ?? localSyncRuns;
  const pendingLinks = initialPendingLinks ?? localPendingLinks;
  const serviceAccounts = initialServiceAccounts ?? localServiceAccounts;

  const [roleDraftByMember, setRoleDraftByMember] = useState<Readonly<Record<string, BuiltInRoleCode>>>({});
  const [roleFeedback, setRoleFeedback] = useState<{ readonly kind: 'ok' | 'warn'; readonly text: string } | null>(
    null,
  );
  const [offboardingReport, setOffboardingReport] = useState<{
    readonly memberName: string;
    readonly result: MemberOffboardingResult;
  } | null>(null);
  const [linkMemberDraft, setLinkMemberDraft] = useState<Readonly<Record<string, string>>>({});
  const [syncBanner, setSyncBanner] = useState<string | null>(null);

  // Service account form state
  const [saName, setSaName] = useState('');
  const [saScopeType, setSaScopeType] = useState<ServiceAccountScopeType>('team');
  const [saScopeLabel, setSaScopeLabel] = useState('团队：' + teamName);
  const [saDescription, setSaDescription] = useState('');
  const [saRequestedRole, setSaRequestedRole] = useState<string>('member');
  const [saError, setSaError] = useState<string | null>(null);
  const [rotatedTokenBanner, setRotatedTokenBanner] = useState<string | null>(null);

  const directoryMembers = members.map((member) => ({
    ...member,
    description: [
      SOURCE_LABELS[member.source],
      member.active
        ? '节点 ' +
          (member.ownedNodesCount ?? '—') +
          ' · 进行中工作 ' +
          (member.activeWorksCount ?? '—') +
          ' · 待办 ' +
          (member.pendingTodosCount ?? '—')
        : member.deactivatedAt,
    ].join(' · '),
    sourceMember: member,
    status: member.active ? 'active' : 'deactivated',
    teams: member.teamName.endsWith('（组织级）') ? [] : [{ id: member.teamName, name: member.teamName }],
    roles: member.roles.map((roleCode) => ({
      roleCode,
      scopeName: member.teamName,
      systemDefault: roleCode === 'org_admin',
    })),
  }));
  const directoryTeams =
    sampleTeams ??
    [...new Set(directoryMembers.flatMap((member) => member.teams.map((t) => t.name)))].map((name) => ({
      id: name,
      name,
      leadMemberId: members.find((m) => m.active && m.teamName === name && m.roles.includes('team_lead'))?.id,
      memberCount: members.filter((member) => member.active && member.teamName === name).length,
    }));
  // Preview fixtures have a team label only. Live data is always keyed by authenticated IDs.
  const sampleMembers = directoryMembers.filter((m) => m.teamName === teamName);
  const previewTeam = {
    id: previewTeamId ?? '',
    name: teamName,
    slug: 'platform',
    memberCount: sampleMembers.length,
    repoCount: 0,
    nodeCount: 0,
  };
  const unconfirmedLinksCount = pendingLinks.filter((l) => !l.confirmedMemberName).length;
  const activeServiceAccountsCount = serviceAccounts.filter((sa) => !sa.revoked).length;

  const handleAssignRole = (member: OrgMemberView) => {
    const selectedRole = roleDraftByMember[member.id] ?? 'member';
    if (member.roles.includes(selectedRole)) {
      setRoleFeedback({
        kind: 'warn',
        text: `${member.name} 已拥有「${ROLE_LABELS_ZH[selectedRole]}」角色。`,
      });
      return;
    }
    if (
      (selectedRole === 'platform_auditor' && member.roles.includes('org_admin')) ||
      (selectedRole === 'org_admin' && member.roles.includes('platform_auditor'))
    ) {
      setRoleFeedback({
        kind: 'warn',
        text: `职责分离提醒：${member.name} 不建议同时兼任「组织管理员」与「平台审计员」，已记录高敏授权审计提醒。`,
      });
    } else {
      setRoleFeedback({
        kind: 'ok',
        text: `已为 ${member.name} 授予「${ROLE_LABELS_ZH[selectedRole]}」角色，服务端有效权限已即时更新。`,
      });
    }
    if (!initialMembers) {
      setLocalMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, roles: [...m.roles, selectedRole] } : m)),
      );
    }
    onAssignRole?.(member.id, selectedRole);
  };

  const handleOffboard = (member: OrgMemberView) => {
    const customResult = onOffboardMember?.(member.id);
    const result: MemberOffboardingResult = customResult ?? {
      memberId: member.id,
      orgId: member.orgId,
      triggeredBy: 'manual',
      alreadyDeactivated: false,
      step1AccountAndCredentials: {
        memberDeactivated: true,
        deactivatedAt: new Date().toISOString(),
        revokedSessionCount: 2,
        revokedPatCount: 1,
        revokedClientCount: 2,
        revokedAgentTokenCount: 1,
      },
      step2Nodes: {
        revokedNodeIds: (member.ownedNodesCount ?? 0) > 0 ? ['nod_personal_01'] : [],
        disconnectedNodeIds: (member.ownedNodesCount ?? 0) > 0 ? ['nod_personal_01'] : [],
        requeuedRunIds: (member.ownedNodesCount ?? 0) > 0 ? ['exe_requeued_01'] : [],
      },
      step3Works: {
        pausedWorkIds: (member.activeWorksCount ?? 0) > 0 ? ['wrk_paused_01'] : [],
        createdTransferTodoIds: (member.activeWorksCount ?? 0) > 0 ? ['tod_transfer_01'] : [],
      },
      step4Todos: {
        reassignedTodoIds: (member.pendingTodosCount ?? 0) > 0 ? ['tod_reassigned_01'] : [],
        escalatedTodoIds: (member.pendingTodosCount ?? 0) > 1 ? ['tod_escalated_01'] : [],
        unaffectedTodoCount: 0,
      },
      step5Preservation: {
        historyPreserved: true,
        teamApiKeysUntouched: true,
        serviceAccountsUntouched: true,
      },
    };
    if (!initialMembers) {
      setLocalMembers((prev) =>
        prev.map((m) =>
          m.id === member.id ? { ...m, active: false, deactivatedAt: new Date().toISOString().slice(0, 10) } : m,
        ),
      );
    }
    setOffboardingReport({ memberName: member.name, result });
  };

  const handleConfirmLink = (link: PendingExternalLinkView) => {
    const memberName = linkMemberDraft[link.id] ?? members.find((m) => m.active)?.name ?? '顾星辰';
    if (!initialPendingLinks) {
      setLocalPendingLinks((prev) =>
        prev.map((item) => (item.id === link.id ? { ...item, confirmedMemberName: memberName } : item)),
      );
    }
    onConfirmExternalLink?.(link.id, memberName);
  };

  const handleTriggerSync = () => {
    const nextRun: DirectorySyncRunView = {
      id: `dsr_manual_${Date.now().toString(36)}`,
      provider: '飞书连接器目录同步',
      status: 'completed',
      syncedAt: '刚刚',
      addedCount: 0,
      deactivatedCount: 0,
      pendingLinkCount: unconfirmedLinksCount,
    };
    if (!initialSyncRuns) {
      setLocalSyncRuns((prev) => [nextRun, ...prev]);
    }
    setSyncBanner('已触发企业目录增量同步：成员状态一致，无待离职成员。');
    onTriggerDirectorySync?.();
  };

  const handleCreateServiceAccount = (event: FormEvent) => {
    event.preventDefault();
    if (readOnly) return;
    const trimmedName = saName.trim();
    if (!trimmedName) {
      setSaError('请填写服务账号名称（例如 sa-nightly-ci）。');
      return;
    }
    if (isHumanOnlyRole(saRequestedRole)) {
      setSaError(
        `安全约束拦截：服务账号严禁授予人工审批/治理角色「${ROLE_LABELS_ZH[saRequestedRole]}」（${HUMAN_ONLY_ROLES.map((r) => ROLE_LABELS_ZH[r]).join('、')}均仅限人类成员持有）。`,
      );
      return;
    }
    setSaError(null);
    const created: ServiceAccountView = {
      id: `svc_${Date.now().toString(36)}`,
      name: trimmedName,
      scopeType: saScopeType,
      scopeLabel: saScopeLabel,
      description: saDescription.trim() || '非交互自动化定时任务服务账号',
      tokenPrefix: `fasrun_sa_${Math.random().toString(16).slice(2, 6)}`,
      scopes: ['work.view', 'work.create'],
      expiresAt: '2027-03-15',
      revoked: false,
    };
    if (!initialServiceAccounts) {
      setLocalServiceAccounts((prev) => [created, ...prev]);
    }
    onCreateServiceAccount?.({
      name: created.name,
      scopeType: created.scopeType,
      scopeLabel: created.scopeLabel,
      description: created.description,
    });
    setSaName('');
    setSaDescription('');
    setRotatedTokenBanner(
      `服务账号 ${created.name} 已创建（禁止交互登录，令牌仅存哈希，前缀 ${created.tokenPrefix}…）。`,
    );
  };

  const handleRotateToken = (account: ServiceAccountView) => {
    const nextPrefix = `fasrun_sa_${Math.random().toString(16).slice(2, 6)}`;
    if (!initialServiceAccounts) {
      setLocalServiceAccounts((prev) =>
        prev.map((sa) => (sa.id === account.id ? { ...sa, tokenPrefix: nextPrefix, revoked: false } : sa)),
      );
    }
    onRotateServiceAccountToken?.(account.id);
    setRotatedTokenBanner(
      `已轮换 ${account.name} 的非交互令牌，旧令牌已立即吊销，新令牌前缀：${nextPrefix}…（明文仅签发时返回一次）。`,
    );
  };

  const handleRevokeToken = (account: ServiceAccountView) => {
    if (!initialServiceAccounts) {
      setLocalServiceAccounts((prev) => prev.map((sa) => (sa.id === account.id ? { ...sa, revoked: true } : sa)));
    }
    onRevokeServiceAccountToken?.(account.id);
    setRotatedTokenBanner(`已吊销服务账号 ${account.name} 的所有有效令牌，关联定时触发已暂停。`);
  };

  const toolPanels = (
    <>
      {activeTab === 'invitations' && <p>暂无邀请记录</p>}
      {activeTab === 'members' ? (
        <div data-testid="c4-tab-members">
          {roleFeedback ? (
            <div
              role="status"
              data-testid="c4-role-feedback"
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                backgroundColor:
                  roleFeedback.kind === 'warn' ? 'var(--fasrun-color-warning-bg)' : 'var(--fasrun-color-success-bg)',
                color: roleFeedback.kind === 'warn' ? 'var(--fasrun-color-warning)' : 'var(--fasrun-color-success)',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              {roleFeedback.text}
            </div>
          ) : null}

          {offboardingReport ? (
            <Card
              title={`五步离职工作流已执行：${offboardingReport.memberName}`}
              subtitle="全部五步按原子策略落库审计，团队 API 密钥与服务账号零中断"
              testId="c4-offboarding-report"
            >
              <ol
                style={{
                  margin: 0,
                  paddingLeft: '20px',
                  display: 'grid',
                  gap: '6px',
                  fontSize: '13px',
                }}
              >
                <li>
                  <strong>第 1 步（账号与凭据撤销）</strong>：已停用账号，撤销{' '}
                  <TabularNumber value={offboardingReport.result.step1AccountAndCredentials.revokedSessionCount} />{' '}
                  个会话、
                  <TabularNumber value={offboardingReport.result.step1AccountAndCredentials.revokedPatCount} /> 个 PAT、
                  <TabularNumber value={offboardingReport.result.step1AccountAndCredentials.revokedClientCount} />{' '}
                  个客户端授权。
                </li>
                <li>
                  <strong>第 2 步（个人节点吊销与重派）</strong>：已吊销{' '}
                  <TabularNumber value={offboardingReport.result.step2Nodes.revokedNodeIds.length} />{' '}
                  台名下个人节点证书，重派{' '}
                  <TabularNumber value={offboardingReport.result.step2Nodes.requeuedRunIds.length} /> 条进行中执行。
                </li>
                <li>
                  <strong>第 3 步（未结束工作暂停与转交）</strong>：已暂停{' '}
                  <TabularNumber value={offboardingReport.result.step3Works.pausedWorkIds.length} />{' '}
                  项未结束工作，并生成{' '}
                  <TabularNumber value={offboardingReport.result.step3Works.createdTransferTodoIds.length} />{' '}
                  条「离职工作转交」待办。
                </li>
                <li>
                  <strong>第 4 步（个人待办重分配与升级）</strong>：已重分配{' '}
                  <TabularNumber value={offboardingReport.result.step4Todos.reassignedTodoIds.length} /> 条待办，升级{' '}
                  <TabularNumber value={offboardingReport.result.step4Todos.escalatedTodoIds.length} />{' '}
                  条待办至团队负责人。
                </li>
                <li>
                  <strong>第 5 步（历史保留与团队资产保护）</strong>：历史工作与审计链路完整保留，团队 API Key
                  与服务账号均不受影响。
                </li>
              </ol>
            </Card>
          ) : null}
        </div>
      ) : null}

      {activeTab === 'sync' && canAdmin ? (
        <div
          className="mi-tools-panel"
          data-testid="c4-tab-sync"
          style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}
        >
          <Card
            title="飞书 / Slack 连接器目录同步"
            subtitle="目录停用成员将自动联动触发五步离职工作流；歧义外部账号进入待人工关联列表"
            actions={
              <Button
                variant="primary"
                data-testid="c4-trigger-sync-btn"
                disabled={readOnly}
                onClick={handleTriggerSync}
              >
                立即触发目录同步
              </Button>
            }
          >
            <div style={{ display: 'grid', gap: '10px' }}>
              {syncBanner ? (
                <div
                  role="status"
                  data-testid="c4-sync-banner"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    backgroundColor: 'var(--fasrun-color-success-bg)',
                    color: 'var(--fasrun-color-success)',
                    fontSize: '12px',
                    fontWeight: 600,
                  }}
                >
                  {syncBanner}
                </div>
              ) : null}
              {syncRuns.map((run) => (
                <div
                  key={run.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                    padding: '10px 12px',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    border: '1px solid var(--fasrun-color-border)',
                    fontSize: '13px',
                  }}
                >
                  <div>
                    <strong>{run.provider}</strong> · <span style={{ fontSize: '12px' }}>{run.syncedAt}</span>
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                      新增 <TabularNumber value={run.addedCount} /> · 停用{' '}
                      <TabularNumber value={run.deactivatedCount} /> · 待确认关联{' '}
                      <TabularNumber value={run.pendingLinkCount} />
                    </div>
                  </div>
                  <span style={pillStyle}>{SYNC_STATUS_LABELS[run.status]}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card title="待人工确认的外部账号关联" subtitle="确认前不自动合并历史审批与待办归属，杜绝跨账号误绑定">
            <div style={{ display: 'grid', gap: '10px' }}>
              {pendingLinks.map((link) => (
                <div
                  key={link.id}
                  data-testid={`c4-pending-link-${link.id}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                    padding: '10px 12px',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    border: '1px solid var(--fasrun-color-border)',
                  }}
                >
                  <div style={{ display: 'grid', gap: '2px' }}>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>
                      {link.provider} · <code>{link.externalUserId}</code>（{link.externalDisplay}）
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>{link.reason}</div>
                  </div>
                  {link.confirmedMemberName ? (
                    <span
                      data-testid={`c4-pending-link-confirmed-${link.id}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--fasrun-color-success)',
                      }}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>已关联至 {link.confirmedMemberName}</span>
                    </span>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Select
                        aria-label={`选择关联目标成员（${link.externalUserId}）`}
                        value={linkMemberDraft[link.id] ?? members.find((m) => m.active)?.name ?? '顾星辰'}
                        onValueChange={(selectedValue) =>
                          setLinkMemberDraft((prev) => ({ ...prev, [link.id]: selectedValue }))
                        }
                        style={selectStyle}
                      >
                        {members
                          .filter((m) => m.active)
                          .map((m) => (
                            <option key={m.id} value={m.name}>
                              {m.name}（{m.teamName}）
                            </option>
                          ))}
                      </Select>
                      <Button
                        variant="primary"
                        data-testid={`c4-confirm-link-${link.id}`}
                        disabled={readOnly}
                        onClick={() => handleConfirmLink(link)}
                      >
                        确认关联
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}

      {activeTab === 'service-accounts' && canManageServiceAccounts ? (
        <div
          className="mi-tools-panel"
          data-testid="c4-tab-service-accounts"
          style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}
        >
          {rotatedTokenBanner ? (
            <div
              role="status"
              data-testid="c4-sa-banner"
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                backgroundColor: 'var(--fasrun-color-success-bg)',
                color: 'var(--fasrun-color-success)',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              {rotatedTokenBanner}
            </div>
          ) : null}

          {canManageServiceAccounts ? (
            <Card
              title="新建服务账号"
              subtitle="服务账号仅归属组织或团队（永不归属个人），禁止交互式登录，且严禁授予任何人工审批或安全审计角色"
            >
              <form onSubmit={handleCreateServiceAccount} style={{ display: 'grid', gap: '10px' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: '10px',
                  }}
                >
                  <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                    <span>服务账号名称</span>
                    <Input
                      type="text"
                      aria-label="服务账号名称"
                      data-testid="c4-sa-name-input"
                      placeholder="例如：sa-nightly-spec-check"
                      value={saName}
                      onChange={(e) => setSaName(e.target.value)}
                    />
                  </label>
                  <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                    <span>归属范围（仅组织/团队）</span>
                    <Select
                      aria-label="服务账号归属范围"
                      data-testid="c4-sa-scope-select"
                      value={saScopeType}
                      onValueChange={(selectedValue) => {
                        const next = selectedValue as ServiceAccountScopeType;
                        setSaScopeType(next);
                        setSaScopeLabel(next === 'organization' ? '组织：' + orgName : '团队：' + teamName);
                      }}
                      style={inputStyle}
                    >
                      <option value="team">团队级（{teamName}）</option>
                      <option value="organization">组织级（{orgName}）</option>
                    </Select>
                  </label>
                  <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                    <span>初始授权角色（禁止人工审批角色）</span>
                    <Select
                      aria-label="服务账号初始角色"
                      data-testid="c4-sa-role-select"
                      value={saRequestedRole}
                      onValueChange={(selectedValue) => setSaRequestedRole(selectedValue)}
                      style={inputStyle}
                    >
                      <option value="member">{ROLE_LABELS_ZH.member}（只读/发起工作）</option>
                      <option value="viewer">{ROLE_LABELS_ZH.viewer}（只读）</option>
                      <option value="merge_approver">{ROLE_LABELS_ZH.merge_approver}（人工审批 · 将被拦截）</option>
                      <option value="security_admin">{ROLE_LABELS_ZH.security_admin}（治理角色 · 将被拦截）</option>
                      <option value="platform_auditor">{ROLE_LABELS_ZH.platform_auditor}（治理角色 · 将被拦截）</option>
                    </Select>
                  </label>
                </div>

                <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                  <span>用途说明</span>
                  <Input
                    type="text"
                    aria-label="服务账号用途说明"
                    data-testid="c4-sa-desc-input"
                    placeholder="例如：定时触发每周规格漂移检查"
                    value={saDescription}
                    onChange={(e) => setSaDescription(e.target.value)}
                  />
                </label>

                {saError ? (
                  <div
                    role="alert"
                    data-testid="c4-sa-error"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 10px',
                      borderRadius: 'var(--fasrun-radius, 3px)',
                      backgroundColor: 'var(--fasrun-color-danger-bg)',
                      color: 'var(--fasrun-color-danger)',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  >
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>{saError}</span>
                  </div>
                ) : null}

                <div>
                  <Button disabled={readOnly} type="submit" variant="primary" data-testid="c4-sa-create-btn">
                    <Plus size={14} aria-hidden="true" />
                    <span>创建服务账号</span>
                  </Button>
                </div>
              </form>
            </Card>
          ) : null}

          <Card
            title="已登记服务账号"
            subtitle="令牌仅以 SHA-256 哈希保存，支持零停机轮换与即时吊销；离职人员变动不影响服务账号"
          >
            <div style={{ display: 'grid', gap: '10px' }}>
              {serviceAccounts.map((sa) => (
                <div
                  key={sa.id}
                  data-testid={`c4-sa-row-${sa.name}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                    padding: '12px',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    border: '1px solid var(--fasrun-color-border)',
                  }}
                >
                  <div style={{ display: 'grid', gap: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '14px', fontFamily: 'var(--fasrun-font-mono)' }}>{sa.name}</strong>
                      <span style={pillStyle}>{sa.scopeLabel}</span>
                      <span
                        style={{
                          ...pillStyle,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <ShieldCheck size={12} aria-hidden="true" />
                        <span>禁止交互登录</span>
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                      {sa.description}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                      令牌前缀：<code>{sa.tokenPrefix}…</code> · 范围：{sa.scopes.join(', ')} · 到期：
                      {sa.expiresAt}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {sa.revoked ? (
                      <span style={{ fontSize: '12px', color: 'var(--fasrun-color-danger)', fontWeight: 600 }}>
                        已吊销
                      </span>
                    ) : (
                      <>
                        <Button
                          variant="secondary"
                          data-testid={`c4-sa-rotate-${sa.name}`}
                          disabled={readOnly}
                          onClick={() => handleRotateToken(sa)}
                        >
                          <KeyRound size={13} aria-hidden="true" />
                          <span>轮换令牌</span>
                        </Button>
                        <Button
                          variant="danger"
                          data-testid={`c4-sa-revoke-${sa.name}`}
                          disabled={readOnly}
                          onClick={() => handleRevokeToken(sa)}
                        >
                          吊销令牌
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}
    </>
  );
  const renderActions = ({ sourceMember: member }: (typeof directoryMembers)[number]) => {
    const draftRole = roleDraftByMember[member.id] ?? 'member';
    return (
      <>
        {' '}
        {member.active ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <select
              aria-label={`为 ${member.name} 选择追加角色`}
              data-testid={`c4-role-select-${member.id}`}
              value={draftRole}
              disabled={readOnly}
              onChange={(event) => {
                const selectedRole = event.currentTarget.value as BuiltInRoleCode;
                setRoleDraftByMember((prev) => ({ ...prev, [member.id]: selectedRole }));
              }}
              style={selectStyle}
            >
              <RoleOptions canAdmin={canAdmin} />
            </select>
            <Button
              size="xs"
              variant="secondary"
              data-testid={`c4-assign-role-${member.id}`}
              disabled={readOnly}
              onClick={() => handleAssignRole(member)}
            >
              授予角色
            </Button>
            <Button
              size="xs"
              variant="danger"
              data-testid={`c4-offboard-${member.id}`}
              disabled={readOnly}
              onClick={() => handleOffboard(member)}
            >
              <Ban size={13} aria-hidden="true" />
              <span>停用并执行五步离职</span>
            </Button>
          </div>
        ) : null}
      </>
    );
  };
  return (
    <div data-testid="page-admin-members" className="fr-list-page member-directory">
      <style>{memberStyles}</style>
      {teamMembers ? (
        <>
          <MemberHeader
            title="团队成员"
            count={sampleMembers.filter((m) => m.active).length}
            more={() => setActiveTab('groups')}
            records={() => setTeamDialog('records')}
            invite={() => setTeamDialog('invite')}
          />
          {teamDialog === 'records' && (
            <InvitationRecords
              teamOnly
              teamId={previewTeamId}
              teams={[previewTeam]}
              members={sampleMembers}
              records={[]}
              busy={false}
              onClose={() => setTeamDialog(null)}
              onDetail={() => setTeamDialog(null)}
              onManage={() => setTeamDialog(null)}
            />
          )}
          {teamDialog === 'invite' && (
            <Dialog
              title="邀请成员"
              onClose={() => setTeamDialog(null)}
              footer={
                <Button variant="primary" type="submit" form="preview-team-invite">
                  确定
                </Button>
              }
            >
              <form
                id="preview-team-invite"
                onSubmit={(e) => {
                  e.preventDefault();
                  setTeamDialog(null);
                }}
              >
                <label>
                  邀请邮箱
                  <Input type="email" required />
                </label>
                <p>目标团队为{teamName}。预览模式下不会发送邀请。</p>
              </form>
            </Dialog>
          )}
        </>
      ) : organizationDirectory || (previewTeamId && !dedicated) ? (
        advanced || activeTab !== 'members' ? (
          <div>
            <Button
              size="sm"
              onClick={() => {
                setAdvanced(false);
                setActiveTab('members');
              }}
            >
              {previewTeamId ? '返回团队成员' : '返回组织成员'}
            </Button>
          </div>
        ) : null
      ) : (
        !dedicated && (
          <div className="mi-breadcrumb">
            {orgName} / {!previewTeamId ? '全部团队' : teamName}
          </div>
        )
      )}
      {editing?.id && (
        <TeamEditDialog
          team={editing}
          members={members.filter((m) => m.active)}
          onClose={() => edit(undefined)}
          onSave={(changes) => {
            updateTeams(directoryTeams.map((t) => (t.id === editing.id ? { ...t, ...changes } : t)));
            if (changes.leadMemberId)
              setLocalMembers((rows) =>
                rows.map((m) =>
                  changes.revokePreviousLead && m.id === editing.leadMemberId
                    ? { ...m, roles: m.roles.filter((r) => r !== 'team_lead') }
                    : m.id === changes.leadMemberId && !m.roles.includes('team_lead')
                      ? { ...m, roles: [...m.roles, 'team_lead'] }
                      : m,
                ),
              );
            edit(undefined);
          }}
        />
      )}
      {editing && !editing.id && (
        <Dialog
          title="新建团队"
          onClose={() => edit(undefined)}
          footer={
            <Button form="sample-team" type="submit" variant="primary">
              保存
            </Button>
          }
        >
          <form
            id="sample-team"
            className="org-preferences"
            onSubmit={(e) => {
              e.preventDefault();
              const name = (new FormData(e.currentTarget).get('name') as string).trim();
              if (!name) return;
              updateTeams([...directoryTeams, { id: name, name, memberCount: 0 }]);
              edit(undefined);
            }}
          >
            <fieldset>
              <label>
                团队名称
                <Input name="name" required maxLength={64} defaultValue={editing.name} />
              </label>
              <p>预览模式，仅在当前页面生效。</p>
            </fieldset>
          </form>
        </Dialog>
      )}
      {organizationDirectory && !advanced && activeTab === 'members' ? (
        <>
          <OrganizationMembers
            members={directoryMembers}
            teams={directoryTeams}
            create={() => edit({ id: '', name: '' })}
            more={() => setAdvanced(true)}
          />
        </>
      ) : (
        <MemberDirectory
          dedicated={dedicated || teamMembers}
          teamPermissions={(team, back) => (
            <TeamPermissions
              team={team}
              back={back}
              members={directoryMembers}
              onPreview={
                !canAdmin || initialMembers
                  ? undefined
                  : (id, grant, code) =>
                      setLocalMembers((rows) =>
                        rows.map((m) =>
                          m.id !== id
                            ? m
                            : {
                                ...m,
                                roles: grant ? [...m.roles, code] : m.roles.filter((role) => role !== code),
                              },
                        ),
                      )
              }
            />
          )}
          teamHref={(team) =>
            '/admin/team/info?' + new URLSearchParams({ role: 'org_admin', team: team.id }).toString()
          }
          {...(initialView === 'teams' && canAdmin
            ? {
                create: { label: '新建团队', onClick: () => edit({ id: '', name: '' }) },
                editTeam: (team: { name: string; id: string }) => (
                  <button className="mi-edit" aria-label={'编辑团队 ' + team.name} onClick={() => edit(team)}>
                    <PenLine size={16} />
                  </button>
                ),
              }
            : {})}
          teamPanel={
            <>
              {(roleFeedback || offboardingReport) && toolPanels}
              <TeamMemberTable
                orgName={orgName}
                initialNode={initialNode}
                onInvitations={() => (teamMembers ? setTeamDialog('records') : setActiveTab('invitations'))}
                rowActions={(id) => {
                  const row = directoryMembers.find((m) => m.id === id);
                  return row && renderActions(row);
                }}
                data={{
                  teamId: previewTeamId,
                  canAdmin,
                  teams: previewTeamId
                    ? [previewTeam]
                    : directoryTeams.map((t) => ({ ...t, slug: t.id, nodeCount: 0, repoCount: 0 })),
                  departments: [],
                  members: (previewTeamId ? sampleMembers : directoryMembers).map((m) => ({
                    ...m,
                    teams: previewTeamId ? [previewTeam] : m.teams,
                    roles: m.roles.map((r) => ({ ...r, assignmentId: m.id + r.roleCode })),
                  })),
                  invitations: [],
                  runs: [],
                  accounts: [],
                  links: [],
                }}
                orgTools={
                  <>
                    {canAdmin && <button onClick={() => setActiveTab('sync')}>目录同步与关联</button>}
                    {canManageServiceAccounts && (
                      <button onClick={() => setActiveTab('service-accounts')}>服务账号</button>
                    )}
                  </>
                }
              />
            </>
          }
          onViewTeam={(id) => {
            focusTeam('team:' + id);
            setActiveTab('members');
          }}
          view={activeTab}
          orgName={orgName}
          renderActions={renderActions}
          onSelect={(tab) => {
            setActiveTab(tab);
          }}
          members={directoryMembers}
          teams={directoryTeams}
          tools={{
            invitations: { label: '待接受邀请', count: 0 },
            ...(canAdmin && { sync: { label: '目录同步与关联', count: unconfirmedLinksCount } }),
            ...(canManageServiceAccounts && {
              'service-accounts': { label: '服务账号', count: activeServiceAccountsCount },
            }),
          }}
        >
          {toolPanels}
        </MemberDirectory>
      )}
    </div>
  );
}

const pillStyle: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 'var(--fasrun-radius-full)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface-elevated)',
  fontSize: '11px',
  color: 'var(--fasrun-color-text-secondary)',
};

const selectStyle: React.CSSProperties = {
  padding: '6px 8px',
  borderRadius: 'var(--fasrun-radius, 3px)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '12px',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '7px 10px',
  borderRadius: 'var(--fasrun-radius, 3px)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};
