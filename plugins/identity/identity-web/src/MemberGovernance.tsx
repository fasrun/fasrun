import { useState, useEffect, type ReactNode } from 'react';
import { Button } from '@fasrun/ui';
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
}: {
  admin: boolean;
  scope?: 'organization' | 'team';
  initial?: string[];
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
                  <input name="roleCodes" type="checkbox" value={role} defaultChecked={initial.includes(role)} />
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
      {p.blockedReason && <p role="alert">{p.blockedReason}</p>}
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
  const [tab, select] = useState(0),
    [scope, setScope] = useState(data.teamId || api?.orgId || ''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const team = scope !== api?.orgId;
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
      setNotice('已保存');
      api.refresh();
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
      <nav>
        {tabs.map((t, i) => (
          <button type="button" key={t} onClick={() => select(i)} aria-pressed={tab === i}>
            {t}
          </button>
        ))}
      </nav>
      {tab === 0 && (
        <>
          <p>
            {p.title || '未设置职位'} · {p.teams.map((t) => t.name).join('、')}
          </p>
          {badges}
          {active && canManage && api && (
            <>
              {team && membership && api.data.teamId && api.data.teamId !== scope && (
                <Button type="button" onClick={() => api.selectTeam?.(scope)}>
                  切换至{membership.name}管理部门
                </Button>
              )}
              {team && membership && (!api.data.teamId || api.data.teamId === scope) && (
                <form
                  key={'dept' + scope}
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
                    <select value={primary} onChange={(e) => setChoice({ scope, value: e.target.value })}>
                      <option value="">未分配部门</option>
                      {departments?.map((d) => (
                        <option key={d.id} value={d.id}>
                          {departmentPath(data, d.id)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <fieldset>
                    <legend>兼职部门</legend>
                    {departments
                      ?.filter((d) => d.id !== primary)
                      .map((d) => (
                        <label key={d.id}>
                          <input
                            type="checkbox"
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
                key={scope}
                onSubmit={(e) => {
                  e.preventDefault();
                  void write(
                    'members/' + p.id + '/roles',
                    { scopeType, scopeRefId: scope, roleCodes: new FormData(e.currentTarget).getAll('roleCodes') },
                    'PUT',
                  );
                }}
              >
                <label>
                  授权范围
                  <select value={scope} onChange={(e) => setScope(e.target.value)}>
                    {data.canAdmin && <option value={api.orgId}>全组织</option>}
                    {p.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <RoleChecks
                  admin={data.canAdmin}
                  scope={scopeType}
                  initial={p.roles.filter((r) => r.scopeRefId === scope).map((r) => r.roleCode)}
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
                {r.permission}
                <span>
                  {r.allowed ? '允许' : '未授权'} · {r.matchedRule ?? '无匹配规则'}
                </span>
              </div>
            ))}
          </>
        ) : (
          (perms?.error ?? '正在读取权限…')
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
            {preview?.data ? <Assets preview={preview.data} /> : (preview?.error ?? '正在预检…')}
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
            const yes = rules.some((r) => r.grantedRoles.includes(code as BuiltInRoleCode));
            return (
              <div key={permission}>
                {permission}
                <span>{yes ? '已授予' : rules.some((r) => r.dynamicDomains.length) ? '按资源判定' : '未授予'}</span>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
