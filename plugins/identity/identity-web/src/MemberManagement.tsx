import { TeamEditDialog } from './TeamEditDialog.js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ServiceAccounts } from './ServiceAccounts.js';
import { SecretCopy } from './SecretCopy.js';
import {
  organizationOnlyRoles,
  teamOnlyRoles,
  type MemberOffboardingResult,
  type ServiceAccountToken,
} from '@fasrun/plugin-identity-common';
import type { DirectoryCandidate, InvitationSummary } from '@fasrun/plugin-identity-common';
import { BASE_ROLES, APPROVAL_ROLES, GOVERNANCE_ROLES, RESOURCE_ROLES, roleLabelZh } from './role-labels.js';
import { RoleOptions } from './RoleOptions.js';
import { Assets, MemberDetails, RoleChecks, departmentPath, useMemberInfo, type Preview } from './MemberGovernance.js';
import { Input, Select, Button, OverlayPortal, PenLine, SlideOverDrawer } from '@fasrun/ui';
import { InvitationActions, InvitationRecords } from './InvitationRecords.js';
import { MemberHeader, OrganizationMembers } from './OrganizationMembers.js';
import { TeamPermissions } from './TeamPermissions.js';
import { MemberDirectory, type DirectoryView } from './MemberDirectory.js';
import { TeamMemberTable } from './TeamMemberTable.js';
import { memberStyles } from './member-styles.js';
export interface Person {
  managerMemberId?: string | null;
  protectedMember?: boolean;
  title?: string | null;
  primaryDepartmentId?: string | null;
  secondaryDepartmentIds?: string[];
  lastActiveAt?: string | null;
  githubUsername?: string | null;
  githubOAuth?: boolean;
  linkedProviders?: string[];
  oidcLinked?: boolean;

  source?: string;
  departmentId?: string | null;
  membershipId?: string;
  memberVersion?: number;
  version?: number;
  id: string;
  name: string;
  email: string;
  status: string;
  teams: {
    id: string;
    name: string;
    membershipId?: string;
    version?: number;
    memberVersion?: number;
    primaryDepartmentId?: string | null;
    secondaryDepartmentIds?: string[];
  }[];
  roles: {
    systemDefault?: boolean;
    assignmentId: string;
    source?: 'group' | 'direct';
    groupName?: string;
    groupId?: string;
    scopeName: string;
    scopeRefId?: string;
    scopeType?: string;
    roleCode: string;
  }[];
}
interface Team {
  leadMemberId?: string;
  leadName?: string;
  departmentCount?: number;
  canManage?: boolean;
  id: string;
  name: string;
  slug: string;
  memberCount: number;
  nodeCount: number;
  repoCount: number;
}
export interface DirectoryData {
  unavailable?: ('sync' | 'service-accounts')[];
  orgId?: string;
  teamId?: string | null;
  departments?: {
    id: string;
    name: string;
    parentId?: string | null;
    leadMemberId?: string | null;
    sortOrder?: number;
    teamId?: string;
  }[];
  canAdmin: boolean;
  members: Person[];
  teams: Team[];
  invitations: (InvitationSummary & { canManage: boolean })[];
  runs: { id: string; provider: string; status: string; addedCount: number; createdAt: string }[];
  links: { id: string; externalUserId: string; provider: string }[];
  accounts: { id: string; name: string; scopeType?: string; scopeRefId?: string }[];
}
export interface MemberApi {
  managedTeamIds?: readonly string[];
  navigate?: (url: string) => void;
  read?: <T>(path: string, signal: AbortSignal) => Promise<T>;
  data: DirectoryData;
  actorId?: string;
  orgId: string;
  candidates: (provider: string) => Promise<DirectoryCandidate[]>;
  write: (
    path: string,
    payload: object,
    method?: 'PUT' | 'PATCH' | 'DELETE',
  ) => Promise<{
    id?: string;
    version?: number;
    team?: { version: number };
    items?: { email?: string; code?: string; acceptUrl?: string; delivery?: string }[];
    acceptUrl?: string;
    offboarding?: MemberOffboardingResult;
    plaintextToken?: string;
    verificationRequired?: boolean;
  }>;
  listTokens?: (id: string) => Promise<readonly ServiceAccountToken[]>;
  refreshScopes?: () => Promise<void>;
  refresh: () => void;
}
const labels: Record<string, string> = {
  pending: '待接受',
  revoked: '已撤销',
  accepted: '已接受',
  expired: '已过期',
  link: '受控链接',
  directory: '通讯录',
  email: '邮箱',
  completed: '已完成',
  partial: '部分完成',
  failed: '失败',
};
const split = (s: string) => [
  ...new Set(
    s
      .trim()
      .toLowerCase()
      .split(/[\s,;，；]+/)
      .filter(Boolean),
  ),
];
type Panel =
  | '成员详情'
  | '邀请成员'
  | '新建团队'
  | '编辑团队'
  | '增删成员'
  | '授角色'
  | '重新激活'
  | '5 步离职'
  | '停用团队'
  | '撤销角色'
  | '撤销邀请';
function canRemove(v: Person, team: string) {
  const local = v.roles.filter((r) => r.scopeType === 'team' && r.scopeRefId === team);
  return local.length > 0 && local.every((r) => ['member', 'viewer', ...APPROVAL_ROLES].includes(r.roleCode));
}
function offboardSummary(r: MemberOffboardingResult) {
  const { step1AccountAndCredentials: a, step2Nodes: b, step3Works: c, step4Todos: d, step5Preservation: e } = r;
  return `5 步离职已完成 · ① 已停用账号，撤销 ${a.revokedSessionCount} 个会话、${a.revokedPatCount} 个 PAT · ② 吊销 ${b.revokedNodeIds.length} 个节点 · ③ 暂停 ${c.pausedWorkIds.length} 项工作 · ④ 转派 ${d.reassignedTodoIds.length} 条待办，升级 ${d.escalatedTodoIds.length} 条 · ⑤ ${e.historyPreserved ? '历史记录已保留' : '请核对历史记录'}`;
}
export function MemberManagement(props: Parameters<typeof MemberWorkspace>[0]) {
  return (
    <OverlayPortal>
      <MemberWorkspace {...props} />
    </OverlayPortal>
  );
}
function MemberWorkspace({
  organizationDirectory,
  initialView,
  api,
  orgName = '全部成员',
  canManageServiceAccounts = false,
}: {
  api: MemberApi;
  organizationDirectory?: boolean;
  initialView?: DirectoryView | undefined;
  orgName?: string | undefined;
  canManageServiceAccounts?: boolean;
}) {
  const params = new URLSearchParams(window.location.search);
  const [tab, setTab] = useState<DirectoryView>(
    initialView ?? (params.get('tab') === 'teams' ? 'teams' : params.get('tab') === 'groups' ? 'groups' : 'members'),
  );
  const [initialNode, focusTeam] = useState('root');
  useEffect(() => {
    if (tab === 'members' && initialNode !== 'root') focusTeam('root');
  }, [tab, initialNode]);
  const directory = api.data;
  const scoped = !!directory.teamId;
  const teamMembers = scoped && tab === 'members';
  const [recordsOpen, setRecordsOpen] = useState(false);
  const canAccounts =
    !organizationDirectory &&
    scoped &&
    (canManageServiceAccounts ||
      directory.canAdmin ||
      directory.teams.some((t) => t.id === directory.teamId && t.canManage !== false));
  const teams = directory.teams.filter((t) => t.canManage !== false);
  const { members, canAdmin: admin, invitations, runs, links, accounts } = directory;
  const [panel, open] = useState<Panel | null>(null);
  const [target, setTarget] = useState(''),
    [source, mode] = useState('email');
  const [roles, setRole] = useState('member'),
    [emails, paste] = useState(''),
    [provider, choose] = useState('feishu');
  const [contacts, setContacts] = useState<DirectoryCandidate[]>([]),
    [busy, working] = useState(false);
  const [error, fail] = useState(''),
    [receipt, notice] = useState(''),
    [secrets, setSecrets] = useState<string[]>([]);
  const [reactivate, setReactivate] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const dedicated = initialView === 'teams' || initialView === 'sync';
  function manageInvite(id: string, action: 'resend' | 'revoke') {
    if (action === 'resend') void send('invitations/' + encodeURIComponent(id) + '/resend');
    else show('撤销邀请', id);
  }
  useEffect(() => {
    if (!admin) return;
    const create = () => {
      setTab('teams');
      setTarget('');
      open('新建团队');
      setSecrets([]);
      fail('');
      notice('');
      const url = new URL(window.location.href);
      if (url.searchParams.has('action')) {
        url.searchParams.delete('action');
        history.replaceState(history.state, '', url);
      }
    };
    const query = new URLSearchParams(location.search);
    if (query.get('tab') === 'teams' && query.get('action') === 'create') create();
    window.addEventListener('fasrun:create-team', create);
    return () => window.removeEventListener('fasrun:create-team', create);
  }, [admin]);
  const dialog = useRef<HTMLFormElement>(null);
  const preview = useMemberInfo<Preview>(api, panel === '5 步离职' ? 'members/' + target + '/offboarding-preview' : '');
  const joined = (t: Team) =>
    !!api.actorId && members.some((m) => m.id === api.actorId && m.teams.some((mt) => mt.id === t.id));
  async function enter(t: Team, href: string) {
    if (busy) return;
    working(true);
    fail('');
    try {
      if (admin && api.actorId && !joined(t)) {
        await api.write('teams/' + encodeURIComponent(t.id) + '/members', { memberId: api.actorId });
        await api.refreshScopes?.();
        api.refresh();
      }
      if (api.navigate) api.navigate(href);
      else location.assign(href);
    } catch (e) {
      fail(e instanceof Error ? e.message : '进入团队失败，请刷新后重试');
    } finally {
      working(false);
    }
  }
  const selected = teams.find((t) => t.id === target),
    person = members.find((v) => v.id === target);
  const show = (p: Panel, id = '') => {
    fail('');
    setReactivate('');
    notice('');
    setSecrets([]);
    setTarget(id);
    setRole('member');
    mode('email');
    paste('');
    open(p);
  };
  useEffect(() => {
    if (panel !== '邀请成员' || source !== 'directory') return;
    let active = true;
    setContacts([]);
    fail('');
    void api.candidates(provider).then(
      (list) => {
        if (active) setContacts(list);
      },
      () => {
        if (active) fail('无法拉取通讯录，请检查应用授权与邮箱读取范围。');
      },
    );
    return () => {
      active = false;
    };
  }, [panel, source, provider, api.candidates]);
  const serviceList = useMemberInfo<{ items: DirectoryData['accounts'] }>(
    api,
    (tab === 'service-accounts' || tab === 'invitations') && canAccounts && directory.teamId
      ? 'service-accounts?scopeType=team&scopeRefId=' + encodeURIComponent(directory.teamId)
      : '',
    directory,
  );
  const pending = invitations.filter((i) => i.status === 'pending').length;
  const teamOptions = teams.map((t) => (
    <option key={t.id} value={t.id}>
      {t.name}
    </option>
  ));
  const people = members.filter((v) => v.status === 'active');
  const memberOptions = people.map((v) => (
    <option key={v.id} value={v.id}>
      {v.name} · {v.email}
    </option>
  ));
  const providerField = (
    <Select aria-label="目录来源" value={provider} onValueChange={choose}>
      <option value="feishu">飞书</option>
      <option value="slack">Slack</option>
    </Select>
  );
  const [deactivateMissing, setDeactivateMissing] = useState(false);
  async function send(path: string, body: object = {}, method?: 'PUT' | 'PATCH' | 'DELETE', stay = false) {
    if (busy) return;
    working(true);
    fail('');
    setReactivate('');
    notice('');
    setSecrets([]);
    try {
      const result = await api.write(path, body, method);
      const items = result.items ?? [result];
      setSecrets(items.flatMap((r) => (r.acceptUrl ? [new URL(r.acceptUrl, location.origin).href] : [])));
      const info = result.items
        ?.map(
          (r) =>
            (r.email ?? '受控链接') +
            ' · ' +
            (r.code === 'identity.member_exists'
              ? '已在组织内'
              : r.code
                ? '已离职，请重新激活'
                : r.delivery === 'failed'
                  ? '发送失败，请复制链接'
                  : r.delivery === 'sent'
                    ? '已发邮件'
                    : '已生成'),
        )
        .join('，');
      notice(
        info ??
          (result.acceptUrl
            ? '邮件未送达，请复制链接'
            : result.offboarding
              ? offboardSummary(result.offboarding)
              : '已更新'),
      );
      if (!stay) open(null);
      if (path === 'invitations' && !scoped && (!organizationDirectory || advanced)) setTab('invitations');
      if (stay && method !== 'DELETE') dialog.current?.reset();
      api.refresh();
      if (
        path === 'teams' ||
        method === 'PATCH' ||
        (path.startsWith('teams/') && (path.endsWith('/deactivate') || path.includes('/members')))
      )
        await api.refreshScopes?.();
    } catch (e) {
      if (admin && e instanceof Error && 'memberId' in e && typeof e.memberId === 'string') setReactivate(e.memberId);
      fail(e instanceof Error ? e.message : '操作未完成，请重试');
    } finally {
      working(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const value = (key: string) => ((data.get(key) as string | null) ?? '').trim();
    const teamIds = directory.teamId ? [directory.teamId] : data.getAll('teams').map(String);
    const roleCodes = data.getAll('roleCodes').map(String);
    if (['邀请成员', '重新激活'].includes(panel ?? '') && !roleCodes.length) return fail('请至少选择一个角色');
    const department = directory.departments?.find((d) => d.id === value('departmentId'));
    if (department && (teamIds.length !== 1 || (department.teamId && teamIds[0] !== department.teamId)))
      return fail('预选主部门时请只勾选该部门所属的团队');
    const grant = {
      teamIds,
      roleCode: roleCodes[0],
      roleCodes,
      ...(value('departmentId') ? { departmentId: value('departmentId') } : {}),
    };
    switch (panel) {
      case '邀请成员': {
        if ((!admin || source === 'link' || roleCodes.includes('team_lead')) && !teamIds.length)
          return fail('请选择目标团队');
        const entries = contacts.filter((c) => data.getAll('contacts').includes(c.externalUserId));
        if (source === 'directory' && !entries.length) return fail('请勾选通讯录成员');
        return send('invitations', {
          ...grant,
          source,
          ...(source === 'email'
            ? { emails: split(emails) }
            : source === 'directory'
              ? { directoryEntries: entries }
              : {
                  maxUses: Number(value('limit')),
                  expiresInHours: Number(value('hours')),
                  allowedDomains: split(value('domains')),
                }),
        });
      }
      case '新建团队':
        return send('teams', {
          name: value('name'),
          slug: value('slug'),
          ...(value('lead') ? { leadMemberId: value('lead') } : {}),
        });
      case '增删成员':
        return send('teams/' + target + '/members', { memberId: value('member') }, undefined, true);
      case '授角色':
        if (teamOnlyRoles.has(roles) && !value('scope')) return fail('请先新建团队');
        return send('roles/assign', {
          memberId: target || value('member'),
          roleCode: roles,
          scopeType: value('scope') ? 'team' : 'organization',
          scopeRefId: value('scope') || api.orgId,
        });
      case '重新激活':
        if (roleCodes.includes('team_lead') && !teamIds.length) return fail('请选择目标团队');
        return send('members/' + target + '/reactivate', grant);
      case '5 步离职':
        return send('members/' + target + '/deactivate', {
          reason: value('reason'),
          ...(value('handover') ? { handoverMemberId: value('handover') } : {}),
        });
      case '停用团队':
        return send('teams/' + target + '/deactivate');
      case '撤销角色':
        return send('roles/' + target + '/revoke');
      case '撤销邀请':
        return send('invitations/' + target + '/revoke');
    }
  }
  const messages = (
    <>
      {error && <p role="alert">{error}</p>}
      {receipt && <p role="status">{receipt}</p>}
      {reactivate && admin && (
        <Button type="button" onClick={() => show('重新激活', reactivate)}>
          重新激活该成员
        </Button>
      )}
      {secrets.map((link) => (
        <SecretCopy value={link} key={link} label="仅展示一次的邀请链接" />
      ))}
      {secrets.length > 0 && (
        <small>
          仅本次显示，请妥善保管。<button onClick={() => setSecrets([])}>隐藏链接</button>
        </small>
      )}
    </>
  );
  const syncPanel =
    admin &&
    (directory.unavailable?.includes('sync') ? (
      <p role="alert">
        目录暂时无法加载。<Button onClick={api.refresh}>重试</Button>
      </p>
    ) : (
      <>
        <div className="mi-row">
          {providerField}
          <label>
            <input
              type="checkbox"
              checked={deactivateMissing}
              onChange={(e) => setDeactivateMissing(e.target.checked)}
            />
            对该目录中缺失的已关联成员执行离职
          </label>
          <Button
            disabled={busy}
            onClick={() => void send('directory-sync', { provider, fromConnector: true, deactivateMissing })}
          >
            立即同步通讯录
          </Button>
        </div>
        {links.map((l) => (
          <form
            className="mi-row"
            key={l.id}
            onSubmit={(e) => {
              e.preventDefault();
              void send('external-links/' + l.id + '/confirm', {
                memberId: new FormData(e.currentTarget).get('member'),
              });
            }}
          >
            {l.provider} · {l.externalUserId}
            <Select placeholder="选择成员" searchable groupLabel="成员" required name="member" aria-label="关联成员">
              {memberOptions}
            </Select>
            <Button type="submit">确认关联</Button>
            <Button type="button" disabled={busy} onClick={() => void send('external-links/' + l.id, {}, 'DELETE')}>
              忽略
            </Button>
          </form>
        ))}
        {runs.map((r) => (
          <div key={r.id} className="mi-row">
            {r.provider} · {new Date(r.createdAt).toLocaleString()} · {labels[r.status]} · 新增 {r.addedCount} 人
          </div>
        ))}
      </>
    ));
  const toolUnavailable = (tab === 'sync' || tab === 'service-accounts') && directory.unavailable?.includes(tab);
  const toolPanels = toolUnavailable ? (
    <p role="alert">
      {tab === 'sync' ? '目录同步与关联' : '服务账号'}暂时无法加载。<Button onClick={api.refresh}>重试</Button>
    </p>
  ) : (
    <>
      {tab === 'invitations' && (
        <>
          {!invitations.length && <p>暂无邀请记录</p>}
          {invitations.map((v) => (
            <div key={v.id} className="mi-row">
              <div className="mi-grow">
                <strong>{v.email ?? '团队邀请链接'}</strong> <em>{labels[v.source]}</em>
                <small>
                  {(v.roleCodes ?? [v.roleCode]).map(roleLabelZh).join('、')} ·{' '}
                  {v.teamIds
                    .map((id) => teams.find((t) => t.id === id)?.name)
                    .filter(Boolean)
                    .join('、')}{' '}
                  {(v.teamCount ?? 0) > v.teamIds.length && '等 ' + v.teamCount + ' 个团队 '}· {v.usedCount}/{v.maxUses}{' '}
                  次
                </small>
              </div>
              <div>
                {labels[v.status]}
                <small>有效至 {new Date(v.expiresAt).toLocaleString()}</small>
              </div>
              <InvitationActions record={v} busy={busy} onManage={manageInvite} />
            </div>
          ))}
        </>
      )}
      {tab === 'service-accounts' &&
        canAccounts &&
        (serviceList?.error ? (
          <p role="alert">{serviceList.error}</p>
        ) : (
          <ServiceAccounts
            api={{
              ...api,
              data: {
                ...directory,
                accounts: (serviceList?.data?.items ?? accounts).filter(
                  (a) => a.scopeType === 'team' && a.scopeRefId === directory.teamId,
                ),
              },
            }}
          />
        ))}
      {tab === 'sync' && syncPanel}
    </>
  );
  const showOrganizationMembers = organizationDirectory && !advanced && tab === 'members';
  return (
    <section
      className={showOrganizationMembers ? 'fr-list-page member-directory' : 'mi fr-list-page member-directory'}
      data-testid="page-admin-members"
    >
      <style>{memberStyles}</style>
      {teamMembers ? (
        <>
          <MemberHeader
            title="团队成员"
            count={people.length}
            more={() => setTab('groups')}
            records={() => setRecordsOpen(true)}
            invite={() => show('邀请成员', directory.teamId!)}
          />
          {recordsOpen && (
            <InvitationRecords
              teamOnly
              teamId={directory.teamId!}
              teams={directory.teams}
              members={members}
              records={invitations}
              busy={busy}
              onClose={() => setRecordsOpen(false)}
              onDetail={(id) => {
                setRecordsOpen(false);
                show('成员详情', id);
              }}
              onManage={(id, action) => {
                setRecordsOpen(false);
                manageInvite(id, action);
              }}
            />
          )}
        </>
      ) : organizationDirectory || scoped ? (
        advanced || tab !== 'members' ? (
          <div>
            <Button
              size="sm"
              onClick={() => {
                setAdvanced(false);
                setTab('members');
              }}
            >
              {scoped ? '返回团队成员' : '返回组织成员'}
            </Button>
          </div>
        ) : null
      ) : (
        !dedicated && <div className="mi-breadcrumb">{orgName} / 全部团队</div>
      )}
      {showOrganizationMembers ? (
        <>
          {!panel && messages}
          <OrganizationMembers
            syncPanel={
              <div className="mi">
                {syncPanel}
                {error && <p role="alert">{error}</p>}
                {receipt && <p role="status">{receipt}</p>}
              </div>
            }
            members={members}
            teams={directory.teams}
            api={api}
            detail={(id) => show('成员详情', id)}
            invite={() => show('邀请成员')}
            create={() => show('新建团队')}
            manageInvite={manageInvite}
            busyInviting={busy}
            more={() => setAdvanced(true)}
          />
        </>
      ) : (
        <MemberDirectory
          dedicated={dedicated || teamMembers}
          joinFirst={(t) => admin && !!api.actorId && !joined(t)}
          enter={(t, href) => void enter(t, href)}
          teamPermissions={(team, back) => (
            <TeamPermissions
              manage={() => show('增删成员', team.id)}
              team={team}
              back={back}
              members={members}
              api={api}
            />
          )}
          teamHref={(team) => '/admin/team/info?' + new URLSearchParams({ team: team.id, org: api.orgId }).toString()}
          view={tab}
          onViewTeam={(id) => {
            focusTeam(scoped ? 'root' : 'team:' + id);
            setTab('members');
          }}
          teamPanel={
            <TeamMemberTable
              orgName={orgName}
              initialNode={initialNode}
              data={directory}
              api={api}
              onManage={(action, id) => show(action, id)}
              onInvitations={() => (teamMembers ? setRecordsOpen(true) : setTab('invitations'))}
              orgTools={null}
            />
          }
          orgName={orgName}
          renderRole={(r) => (
            <>
              {' '}
              {r.source === 'group' && <small title="请前往用户组调整"> · 组：{r.groupName}</small>}
              {admin &&
                r.source !== 'group' &&
                !r.systemDefault &&
                !RESOURCE_ROLES.some((code) => code === r.roleCode) && (
                  <button
                    aria-label={'撤销角色 ' + roleLabelZh(r.roleCode)}
                    onClick={() => show('撤销角色', r.assignmentId)}
                  >
                    ×
                  </button>
                )}
            </>
          )}
          addGroupMember={
            admin || scoped
              ? (code) =>
                  [...BASE_ROLES, ...APPROVAL_ROLES, ...GOVERNANCE_ROLES].some((role) => role === code) &&
                  (admin || (!organizationOnlyRoles.has(code) && code !== 'team_lead')) && (
                    <Button
                      size="xs"
                      variant="primary"
                      onClick={() => {
                        show('授角色');
                        setRole(code);
                      }}
                    >
                      添加成员
                    </Button>
                  )
              : undefined
          }
          renderActions={
            admin
              ? (v) =>
                  v.status === 'active' ? (
                    <>
                      <Button size="xs" onClick={() => show('成员详情', v.id)}>
                        成员详情
                      </Button>
                      <Button size="xs" onClick={() => show('授角色', v.id)}>
                        ＋ 授角色
                      </Button>
                      <button className="mi-risk" onClick={() => show('5 步离职', v.id)}>
                        5 步离职
                      </button>
                    </>
                  ) : (
                    <Button size="xs" onClick={() => show('重新激活', v.id)}>
                      重新激活
                    </Button>
                  )
              : undefined
          }
          editTeam={(t) =>
            t.canManage !== false && (
              <button className="mi-edit" aria-label={'编辑团队 ' + t.name} onClick={() => show('编辑团队', t.id)}>
                <PenLine size={15} />
              </button>
            )
          }
          teamActions={(t) =>
            dedicated ? (
              admin && (
                <>
                  <Button size="xs" onClick={() => show('增删成员', t.id)}>
                    增删成员
                  </Button>
                  <button type="button" className="mi-risk" onClick={() => show('停用团队', t.id)}>
                    停用团队
                  </button>
                </>
              )
            ) : (
              <>
                {' '}
                {!scoped && (!api.managedTeamIds || api.managedTeamIds.includes(t.id)) && (
                  <a
                    className="mi-link"
                    href={
                      '/admin/team/members?team=' + encodeURIComponent(t.id) + '&org=' + encodeURIComponent(api.orgId)
                    }
                    onClick={(e) => {
                      if (!api.navigate || e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
                      e.preventDefault();
                      api.navigate(e.currentTarget.pathname + e.currentTarget.search);
                    }}
                  >
                    进入团队配置
                  </a>
                )}
                {t.canManage === false ? (
                  <small>只读</small>
                ) : (
                  <>
                    <Button size="xs" onClick={() => show('增删成员', t.id)}>
                      增删成员
                    </Button>
                    <Button size="xs" variant="primary" onClick={() => show('邀请成员', t.id)}>
                      ＋ 邀请入组
                    </Button>
                    {admin && (
                      <button className="mi-risk" onClick={() => show('停用团队', t.id)}>
                        停用
                      </button>
                    )}
                  </>
                )}
              </>
            )
          }
          members={members}
          teams={directory.teams}
          onSelect={(next) => {
            setTab(next);
            fail('');
            setSecrets([]);
            notice('');
          }}
          tools={{
            invitations: { label: '待接受邀请', count: pending },
            ...(admin && {
              sync: { label: '目录同步与关联', count: directory.unavailable?.includes('sync') ? '—' : links.length },
            }),
            ...(canAccounts && {
              'service-accounts': {
                label: '服务账号',
                count: directory.unavailable?.includes('service-accounts')
                  ? '—'
                  : (serviceList?.data?.items.length ?? accounts.length),
              },
            }),
          }}
          create={
            (tab === 'members' || tab === 'invitations') && (admin || teams.length > 0)
              ? { label: '邀请成员', onClick: () => show('邀请成员') }
              : tab === 'teams' && admin
                ? { label: '新建团队', onClick: () => show('新建团队') }
                : undefined
          }
          message={!panel && messages}
        >
          {toolPanels}
        </MemberDirectory>
      )}
      {panel === '成员详情' && person && (
        <SlideOverDrawer title={panel} onClose={() => open(null)}>
          <div className="mi mi-panel">
            <MemberDetails
              person={person}
              api={api}
              data={directory}
              act={show}
              badges={<p>{person.roles.map((r) => roleLabelZh(r.roleCode) + ' · ' + r.scopeName).join('、')}</p>}
            />
          </div>
        </SlideOverDrawer>
      )}
      {panel === '编辑团队' && selected && (
        <TeamEditDialog
          team={selected}
          members={people}
          viaGroup={people.some(
            (m) =>
              m.id === selected.leadMemberId &&
              m.roles.some((r) => r.roleCode === 'team_lead' && r.scopeRefId === selected.id && r.source === 'group'),
          )}
          admin={admin}
          busy={busy}
          error={error}
          onClose={() => open(null)}
          onSave={(changes) => void send('teams/' + target, changes, 'PATCH')}
        />
      )}
      {panel && panel !== '编辑团队' && panel !== '成员详情' && (
        <SlideOverDrawer
          title={panel}
          onClose={() => {
            if (!busy) open(null);
          }}
        >
          <div className="mi mi-panel">
            <form key={panel + ':' + target} ref={dialog} onSubmit={(e) => void submit(e)}>
              {person && (
                <strong>
                  {person.name} · {person.email}
                </strong>
              )}
              {messages}
              {panel === '邀请成员' && (
                <>
                  <nav>
                    {['email', 'directory', 'link'].map((t) => (
                      <button
                        type="button"
                        key={t}
                        aria-pressed={source === t}
                        onClick={() => {
                          mode(t);
                          setRole('member');
                          fail('');
                        }}
                      >
                        {labels[t]}
                      </button>
                    ))}
                  </nav>
                  {source === 'email' ? (
                    <>
                      <label>
                        邀请邮箱 · 最多 100 人
                        <textarea
                          required
                          rows={5}
                          placeholder="粘贴多个邮箱，以逗号或换行分隔"
                          value={emails}
                          onChange={(e) => paste(e.target.value)}
                        />
                      </label>
                      {members
                        .filter((m) => split(emails).includes(m.email.toLowerCase()))
                        .map((v) => (
                          <small key={v.id}>
                            {v.email} {v.status === 'active' ? '已加入组织' : '已离职，请联系组织管理员重新激活'}
                          </small>
                        ))}
                    </>
                  ) : source === 'directory' ? (
                    <>
                      {providerField}
                      {contacts.map((c) => (
                        <label key={c.externalUserId}>
                          <input name="contacts" type="checkbox" value={c.externalUserId} /> {c.name} · {c.email}
                        </label>
                      ))}
                    </>
                  ) : (
                    <>
                      <label>
                        最大使用人数
                        <Input name="limit" type="number" min={1} max={1000} defaultValue={10} required />
                      </label>
                      <label>
                        有效小时数
                        <Input name="hours" type="number" min={1} max={720} defaultValue={168} required />
                      </label>
                      <label>
                        限定邮箱域名
                        <Input name="domains" placeholder="example.com" />
                      </label>
                    </>
                  )}
                </>
              )}
              {['邀请成员', '授角色', '重新激活'].includes(panel) && (
                <>
                  {panel === '授角色' && !target && (
                    <label>
                      选择成员
                      <Select searchable groupLabel="成员" required name="member" defaultValue="">
                        <option value="" disabled>
                          请选择在职成员
                        </option>
                        {memberOptions}
                      </Select>
                    </label>
                  )}
                  {panel === '授角色' ? (
                    <label>
                      追加角色
                      <select aria-label="追加角色" value={roles} onChange={(e) => setRole(e.target.value)}>
                        <RoleOptions canAdmin={admin} />
                      </select>
                    </label>
                  ) : (
                    <>
                      <RoleChecks admin={admin} initial={['member']} />
                      {!!directory.departments?.length && (
                        <label>
                          预选主部门
                          <select name="departmentId">
                            <option value="">未分配部门</option>
                            {directory.departments.map((d) => (
                              <option value={d.id} key={d.id}>
                                {!directory.teamId &&
                                  directory.teams.find((t) => t.id === d.teamId)?.name &&
                                  directory.teams.find((t) => t.id === d.teamId)?.name + ' / '}
                                {departmentPath(directory, d.id)}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </>
                  )}
                  {panel === '授角色' ? (
                    <label>
                      授权范围
                      <select
                        defaultValue={directory.teamId && !organizationOnlyRoles.has(roles) ? directory.teamId : ''}
                        key={roles}
                        name="scope"
                        disabled={organizationOnlyRoles.has(roles)}
                        required={teamOnlyRoles.has(roles)}
                      >
                        {admin && !teamOnlyRoles.has(roles) && <option value="">全组织</option>}
                        {!organizationOnlyRoles.has(roles) && teamOptions}
                      </select>
                      {teamOnlyRoles.has(roles) && !teams.length && <small>暂无活跃团队，请先新建团队。</small>}
                    </label>
                  ) : (
                    <fieldset>
                      <legend>加入团队</legend>
                      {teams.map((t) => (
                        <label key={t.id}>
                          <input
                            type="checkbox"
                            value={t.id}
                            name="teams"
                            disabled={!!directory.teamId}
                            defaultChecked={target === t.id || teams.length === 1 || directory.teamId === t.id}
                          />
                          {t.name}
                        </label>
                      ))}
                    </fieldset>
                  )}
                </>
              )}
              {panel === '新建团队' && (
                <>
                  <label>
                    团队名称
                    <Input name="name" required defaultValue={selected?.name} />
                  </label>
                  <label>
                    团队标识
                    <Input name="slug" required defaultValue={selected?.slug} />
                  </label>
                  {admin && (
                    <label>
                      负责人
                      <Select
                        searchable
                        groupLabel="成员"
                        aria-label="负责人"
                        name="lead"
                        defaultValue={selected?.leadMemberId ?? ''}
                      >
                        <option value="">稍后指定</option>
                        {memberOptions}
                      </Select>
                    </label>
                  )}
                </>
              )}
              {panel === '增删成员' && (
                <>
                  {people
                    .filter((v) => v.teams.some((t) => t.id === target))
                    .map((v) => (
                      <div className="mi-row" key={v.id}>
                        <span className="mi-grow">{v.name}</span>
                        {(admin || canRemove(v, target)) && (
                          <button
                            disabled={busy}
                            type="button"
                            className="mi-risk"
                            onClick={() => void send('teams/' + target + '/members/' + v.id, {}, 'DELETE', true)}
                          >
                            移出团队
                          </button>
                        )}
                      </div>
                    ))}
                  <label>
                    添加已有组织成员
                    {admin ? (
                      <Select placeholder="选择成员" searchable groupLabel="成员" name="member" required>
                        <option value="">选择成员</option>
                        {people
                          .filter((v) => !v.teams.some((t) => t.id === target))
                          .map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                      </Select>
                    ) : (
                      <Input name="member" placeholder="输入组织成员邮箱或编号" required />
                    )}
                  </label>
                </>
              )}
              {panel === '5 步离职' && (
                <>
                  <ol>
                    {['停用账号并撤销会话与凭据', '吊销节点', '暂停并交接在途工作', '转派待办', '保留历史记录'].map(
                      (v) => (
                        <li key={v}>{v}</li>
                      ),
                    )}
                  </ol>
                  {preview?.data ? (
                    <>
                      <Assets preview={preview.data} />
                      <label>
                        交接人
                        <Select searchable groupLabel="成员" name="handover">
                          <option value="">按工作所属团队自动交接</option>
                          {preview.data.suggestedHandoverMembers.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} · {p.email}
                            </option>
                          ))}
                        </Select>
                      </label>
                    </>
                  ) : (
                    api.read && (preview?.error ?? '正在预检…')
                  )}
                  <label>
                    离职原因
                    <Input name="reason" required />
                  </label>
                </>
              )}
              {panel === '停用团队' && (
                <p>确认停用团队「{selected?.name}」？将暂停在途工作，交接未完成的待办并解除执行节点绑定。</p>
              )}
              {['撤销角色', '撤销邀请'].includes(panel) && <p>操作将立即生效，相关权限或访问入口将失效。确认继续？</p>}
              <footer>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    busy ||
                    (!!api.read && panel === '5 步离职' && !preview?.data?.canOffboard) ||
                    (panel === '授角色' && teamOnlyRoles.has(roles) && !teams.length)
                  }
                >
                  {busy
                    ? '提交中…'
                    : panel === '邀请成员'
                      ? source === 'link'
                        ? '生成一次性展示链接'
                        : '发送邀请'
                      : panel === '增删成员'
                        ? '添加成员'
                        : '确认' + panel}
                </Button>
              </footer>
            </form>
          </div>
        </SlideOverDrawer>
      )}
    </section>
  );
}
