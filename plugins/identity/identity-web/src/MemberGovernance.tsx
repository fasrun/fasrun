import { FormError, TabBar, Input, Checkbox, Select, ConfigSkeleton, Button } from '@fasrun/ui';
import { useState, useEffect, type ReactNode } from 'react';
import {
  BUILT_IN_PERMISSION_MATRIX,
  PERMISSION_POINTS,
  type BuiltInRoleCode,
  type EffectivePermissionsResponse,
} from '@fasrun/plugin-identity-common';
import { BASE_ROLES, APPROVAL_ROLES, GOVERNANCE_ROLES, roleLabelZh } from './role-labels.js';
import type { MemberApi, Person, DirectoryData } from './MemberManagement.js';

export function RoleChecks({
  admin,
  scope,
  initial = [],
  locked = [],
}: {
  admin: boolean;
  scope?: 'organization' | 'team';
  initial?: string[];
  locked?: string[];
}) {
  const sections = [
    ['基础角色', BASE_ROLES.filter((c) => c !== 'team_lead' || (admin && scope !== 'organization'))],
    ['流程审批', APPROVAL_ROLES],
    ['组织治理', admin && scope !== 'team' ? GOVERNANCE_ROLES : []],
  ] as const;
  return (
    <div className="mi-checks">
      {sections.map(
        ([label, roles]) =>
          roles.length > 0 && (
            <fieldset key={label}>
              <legend>{label}</legend>
              {roles.map((role) => (
                <label key={role}>
                  {locked.includes(role) && <Input type="hidden" name="roleCodes" value={role} />}
                  <Checkbox
                    labelled
                    name="roleCodes"
                    disabled={locked.includes(role)}

                    value={role}
                    defaultChecked={initial.includes(role)}
                  />
                  {roleLabelZh(role)}
                </label>
              ))}
            </fieldset>
          ),
      )}
      <small>团队角色仅在所属团队生效，组织治理角色对全组织生效。审批人不能自批。节点归属请在执行节点中管理。</small>
    </div>
  );
}
export type Preview = {
  canOffboard: boolean;
  blockedReason?: string;
  activeRoleCount: number;
  teams: { name: string }[];
  ownedNodes: { id: string; name?: string }[];
  activeWorks: { id: string; title: string }[];
  pendingTodoCount: number;
  suggestedHandoverMembers: { id: string; name: string; email: string }[];
};
export function useMemberInfo<T>(api: MemberApi | undefined, path: string, version?: DirectoryData) {
  const [result, set] = useState<{ path: string; data?: T; error?: string }>();
  const read = api?.read;
  useEffect(() => {
    if (!read || !path) return;
    const c = new AbortController();
    void read<T>(path, c.signal).then(
      (data) => {
        if (!c.signal.aborted) set({ path, data });
      },
      () => {
        if (!c.signal.aborted) set({ path, error: '加载失败，请关闭后重试' });
      },
    );
    return () => c.abort();
  }, [read, path, version]);
  return result?.path === path ? result : undefined;
}
export function Assets({ preview: p }: { preview: Preview }) {
  return (
    <section>
      <p>所属团队 · {p.teams.map((t) => t.name).join('、') || '无'}</p>
      <p>
        生效角色 {p.activeRoleCount} · 待办 {p.pendingTodoCount}
      </p>
      <p>
        执行节点 {p.ownedNodes.length} · {p.ownedNodes.map((n) => n.name || n.id).join('、') || '无'}
      </p>
      <p>
        在途工作 {p.activeWorks.length} · {p.activeWorks.map((w) => w.title).join('、') || '无'}
      </p>
      {p.blockedReason && <FormError as="p">{p.blockedReason}</FormError>}
    </section>
  );
}
export function MemberDetails({
  api,
  data,
  person: p,
  act,
  badges,
}: {
  api: MemberApi | undefined;
  data: DirectoryData;
  person: Person;
  act: (action: '5 步离职' | '重新激活' | '授角色', id: string) => void;
  badges: ReactNode;
}) {
  const tabs = ['资料与部门角色', '生效权限', '外部账号与审批授权', '资产与离职交接'];
  const orgId = api?.orgId ?? data.orgId ?? '';
  const [tab, select] = useState(0),
    [selectedScope, setScope] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const scope =
    selectedScope && ((data.canAdmin && selectedScope === orgId) || p.teams.some((t) => t.id === selectedScope))
      ? selectedScope
      : data.teamId || (data.canAdmin ? orgId : (p.teams[0]?.id ?? ''));
  const team = scope !== orgId;
  const scopeType = team ? 'team' : 'organization';
  const params = new URLSearchParams({ memberId: p.id, scopeType, scopeRefId: scope });
  const perms = useMemberInfo<EffectivePermissionsResponse>(
    api,
    tab === 1 ? 'effective-permissions?' + params.toString() : '',
  );
  const preview = useMemberInfo<Preview>(
    api,
    tab === 3 && data.canAdmin ? 'members/' + p.id + '/offboarding-preview' : '',
  );
  const active = p.status === 'active';
  const canManage =
    data.canAdmin || (!p.protectedMember && !p.roles.some((r) => ['org_admin', 'team_lead'].includes(r.roleCode)));
  const membership = p.teams.find((t) => t.id === scope);
  const [choice, setChoice] = useState<{ scope: string; value: string }>();
  const primary =
    choice?.scope === scope
      ? choice.value
      : (membership?.primaryDepartmentId ??
        (data.teamId === scope ? (p.primaryDepartmentId ?? p.departmentId) : '') ??
        '');
  const departments = data.departments?.filter((d) => (d.teamId ? d.teamId === scope : data.teamId === scope));
  const secondary = membership?.secondaryDepartmentIds ?? (data.teamId === scope ? p.secondaryDepartmentIds : []);
  async function write(path: string, payload: object, method?: 'PUT') {
    if (!api || busy) return;
    setBusy(true);
    setNotice('');
    try {
      await api.write(path, payload, method);
      setChoice(undefined);
      setNotice('已保存');
      api.refresh();
      if (path.endsWith('/roles')) await api.refreshScopes?.();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '保存失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h3>
        {p.name} · {p.email}
      </h3>
      {(tab === 0 || tab === 1) && (
        <label>
          授权范围
          <Select
            native
            value={scope}
            onChange={(e) => {
              setScope(e.target.value);
              setChoice(undefined);
              setNotice('');
            }}
          >
            {data.canAdmin && <option value={orgId}>全组织</option>}
            {p.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </label>
      )}
      <TabBar as="nav" label="成员治理" variant="page" selectionMode="toggle">
        {tabs.map((t, i) => (
          <TabBar.Item key={t} onClick={() => select(i)} selected={tab === i}>
            {t}
          </TabBar.Item>
        ))}
      </TabBar>
      {tab === 0 && (
        <>
          <p>
            {p.title || '未设置职位'} · {p.teams.map((t) => t.name).join('、')}
          </p>
          {badges}
          {active && canManage && api && (
            <>
              {team && membership && (!api.data.teamId || api.data.teamId === scope) && (
                <form
                  key={JSON.stringify([
                    p.id,
                    scope,
                    p.version,
                    membership?.primaryDepartmentId,
                    p.primaryDepartmentId,
                    secondary,
                  ])}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    void write('teams/' + scope + '/departments/assign', {
                      memberId: p.id,
                      primaryDepartmentId: primary || null,
                      secondaryDepartmentIds: f.getAll('secondary'),
                    });
                  }}
                >
                  <label>
                    主部门
                    <Select native value={primary} onChange={(e) => setChoice({ scope, value: e.target.value })}>
                      <option value="">未分配部门</option>
                      {departments?.map((d) => (
                        <option key={d.id} value={d.id}>
                          {departmentPath(data, d.id)}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <fieldset>
                    <legend>兼职部门</legend>
                    {departments
                      ?.filter((d) => d.id !== primary)
                      .map((d) => (
                        <label key={d.id}>
                          <Checkbox
                            labelled

                            name="secondary"
                            value={d.id}
                            defaultChecked={secondary?.includes(d.id)}
                          />
                          {departmentPath(data, d.id)}
                        </label>
                      ))}
                  </fieldset>
                  <Button type="submit" disabled={busy}>
                    保存部门
                  </Button>
                </form>
              )}
              <form
                key={JSON.stringify([p.id, scope, p.memberVersion, p.roles])}
                onSubmit={(e) => {
                  e.preventDefault();
                  void write(
                    'members/' + p.id + '/roles',
                    { scopeType, scopeRefId: scope, roleCodes: new FormData(e.currentTarget).getAll('roleCodes') },
                    'PUT',
                  );
                }}
              >
                <RoleChecks
                  admin={data.canAdmin}
                  scope={scopeType}
                  locked={p.roles.filter((r) => r.scopeRefId === scope && r.systemDefault).map((r) => r.roleCode)}
                  initial={p.roles.filter((r) => r.source !== 'group' && r.scopeRefId === scope).map((r) => r.roleCode)}
                />
                <Button variant="primary" type="submit" disabled={busy}>
                  保存角色
                </Button>
              </form>
            </>
          )}
          {!active && data.canAdmin && <Button onClick={() => act('重新激活', p.id)}>重新激活</Button>}
          {notice && <p role="status">{notice}</p>}
        </>
      )}
      {tab === 1 &&
        (perms?.data ? (
          <>
            <p>生效角色 · {perms.data.roles.map(roleLabelZh).join('、')}</p>
            {perms.data.permissions.map((r) => (
              <div key={r.permission} className="mi-row">
                {permissionNames[r.permission as keyof typeof permissionNames] ?? r.permission}
                <span>
                  {r.allowed ? '允许' : '未授权'} · {r.matchedRule ?? '无匹配规则'}
                </span>
              </div>
            ))}
          </>
        ) : !api?.read ? (
          <p>
            预览模式 · {p.roles.map((r) => roleLabelZh(r.roleCode)).join('、') || '未分配角色'}
            ，实际权限请连接组织后查看。
          </p>
        ) : (
          (perms?.error ?? <ConfigSkeleton variant="line" />)
        ))}
      {tab === 2 && (
        <>
          <p>GitHub · {p.githubUsername || '未关联'}</p>
          <p>GitHub OAuth · {p.githubOAuth ? '已授权' : '未授权'}</p>
          <p>飞书 · {p.linkedProviders?.includes('feishu') ? '已关联' : '未关联'}</p>
          <p>Keycloak / OIDC · {p.oidcLinked ? '已关联' : '未关联'}</p>
        </>
      )}
      {tab === 3 &&
        (data.canAdmin ? (
          <>
            {preview?.data ? (
              <Assets preview={preview.data} />
            ) : !api?.read ? (
              '预览模式，连接组织后可预检交接资产'
            ) : (
              (preview?.error ?? '正在预检…')
            )}
            <Button disabled={!preview?.data?.canOffboard} onClick={() => act('5 步离职', p.id)}>
              5 步离职
            </Button>
          </>
        ) : (
          '请联系组织管理员查看资产与交接'
        ))}
    </>
  );
}
export function departmentPath(data: DirectoryData, id: string) {
  const names: string[] = [];
  let d = data.departments?.find((v) => v.id === id);
  while (d && names.length < 6) {
    names.unshift(d.name);
    const parent = d.parentId;
    d = data.departments?.find((v) => v.id === parent);
  }
  return names.join(' / ');
}
export const permissionNames: Record<(typeof PERMISSION_POINTS)[number], string> = {
  'work.view': '查看工作',
  'work.create': '创建工作',
  'work.answer': '回答提问',
  'work.intervene': '干预工作',
  'work.transfer': '转交工作',
  'spec.approve_requirements': '批准需求',
  'spec.approve_design': '批准设计',
  'pr.review': '评审 PR',
  'pr.merge': '合并 PR',
  'ci.release': '批准发布',
  'budget.release': '释放预算',
  'machine.own': '节点归属',
  'knowledge.edit': '编辑知识',
  'repo.settings': '仓库设置',
  'automation.manage': '管理自动化',
  'merge.auto_rule': '自动合并规则',
  'insight.usage_view': '查看用量',
  'telemetry.manage': '管理遥测',
  'platform.upgrade': '平台升级',
  'platform.backup_view': '查看备份',
  'schedule.dispatch': '调度执行',
  'observe.view': '查看观测数据',
  'member.manage': '管理成员',
  'budget.manage': '管理预算',
  'cost.view': '查看成本',
  'policy.propose': '提出策略',
  'policy.confirm': '确认策略',
  'env_template.manage': '管理环境模板',
  'plugin.request': '申请插件',
  'plugin.security_review': '插件安全评审',
  'plugin.approve': '批准插件',
  'integration.manage': '管理连接器',
  'org.provision': '开通组织',
  'service_account.manage': '管理服务账号',
  'audit.view': '查看审计',
};
const checkNames: Record<string, string> = {
  auditor_not_platform_admin: '审计员与平台管理员互斥',
  autonomy_within_org_cap: '组织自治上限',
  child_not_exceed_parent: '下级不得超出上级',
  content_exclusion: '内容排除',
  data_scope: '数据范围',
  data_agreement_for_level_2: '二级数据协议',
  export_audited: '导出审计',
  not_agent: '仅限人类',
  project_trigger_coholding_policy: '项目触发人兼任策略',
  not_proposer: '不可自提自批',
  not_requester: '不可自请自批',
  not_trigger: '触发人不可自批',
  project_req_reviewer_coholding_policy: '需求评审兼任策略',
  only_machine_owner: '仅限节点所有人',
  scope_bounded_view: '限定查看范围',
  security_review_passed: '已通过安全评审',
  sod_on_assignment: '授权时校验职责分离',
  staging_acceptance_required: '需预发布验收',
  stricter_than_org: '严于组织策略',
  observation_record_required: '需观测记录',
};
const groups = {
  工作执行: ['work', 'schedule'],
  规格与交付: ['spec', 'pr', 'ci', 'merge'],
  资源与知识: ['machine', 'knowledge', 'repo', 'automation', 'env_template'],
  平台与观测: ['platform', 'insight', 'telemetry', 'observe'],
  成员与预算: ['member', 'budget', 'cost', 'org'],
  策略与插件: ['policy', 'plugin'],
  集成与安全: ['integration', 'service_account', 'audit'],
};
export function Matrix({ code }: { code: string }) {
  return (
    <div className="mi-matrix">
      {Object.entries(groups).map(([g, domains]) => (
        <section key={g}>
          <h3>{g}</h3>
          {PERMISSION_POINTS.filter((p) => domains.includes(p.split('.')[0]!)).map((permission) => {
            const rules = BUILT_IN_PERMISSION_MATRIX.filter((r) => r.permission === permission);
            const checks = [...new Set(rules.flatMap((r) => r.pendingObjectChecks ?? []))];
            const yes = rules.some((r) => r.grantedRoles.includes(code as BuiltInRoleCode));
            return (
              <div key={permission}>
                <div title={permission}>
                  {permissionNames[permission]}
                  {checks.length > 0 && <small>需校验 · {checks.map((c) => checkNames[c] ?? c).join('、')}</small>}
                </div>
                <span>{yes ? '已授予' : rules.some((r) => r.dynamicDomains.length) ? '按资源判定' : '未授予'}</span>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
