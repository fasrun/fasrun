import {
  DataTable,
  Input,
  Avatar,
  Button,
  ChevronDown,
  ChevronRight,
  FolderGit2,
  Info,
  PageCreateAction,
  Plus,
  Search,
  Select,
} from '@fasrun/ui';
import { BUILT_IN_ROLE_CODES, HUMAN_ONLY_ROLE_SET, organizationOnlyRoles } from '@fasrun/plugin-identity-common';
import { Matrix } from './MemberGovernance.js';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { roleLabelZh } from './role-labels.js';
import styles from './Members.module.css';

const tabs = [
  { id: 'members', label: '成员与部门' },
  { id: 'teams', label: '团队管理' },
  { id: 'groups', label: '角色与权限' },
  { id: 'invitations', label: '邀请、同步与服务账号' },
] as const;
type Tab = (typeof tabs)[number]['id'];
type Tool = 'invitations' | 'sync' | 'service-accounts';
export type DirectoryView = Tab | Tool;

interface Team {
  id: string;
  name: string;
  slug?: string;
  memberCount?: number;
  departmentCount?: number;
  repoCount?: number;
  nodeCount?: number;
  leadName?: string;
}
interface Member {
  id: string;
  name: string;
  email: string;
  status: string;
  description?: string;
  teams: Team[];
  roles: { roleCode: string; scopeName: string }[];
}

function roleGroups(members: readonly Member[]) {
  const groups = new Map<string, Set<string>>(BUILT_IN_ROLE_CODES.map((code) => [code, new Set<string>()]));
  for (const person of members) {
    if (person.status !== 'active') continue;
    for (const { roleCode } of person.roles) {
      const ids = groups.get(roleCode) ?? new Set<string>();
      ids.add(person.id);
      groups.set(roleCode, ids);
    }
  }
  return Array.from(groups, ([code, ids]) => ({ code, name: roleLabelZh(code), ids }));
}

interface DirectoryProps<M extends Member, T extends Team> {
  view: DirectoryView;
  onSelect: (view: DirectoryView) => void;
  members: readonly M[];
  teams: readonly T[];
  tools: Partial<Record<Tool, { label: string; count: number | '—' }>>;
  create?: { label: string; onClick: () => void } | undefined;
  message?: ReactNode;
  teamPanel?: ReactNode;
  loadingPanel?: ReactNode;
  onViewTeam?: ((id: string) => void) | undefined;
  orgName: string;
  renderActions?: ((person: M) => ReactNode) | undefined;
  addGroupMember?: ((roleCode: string) => ReactNode) | undefined;
  renderRole?: (role: M['roles'][number]) => ReactNode;
  dedicated?: boolean;
  joinFirst?: (team: T) => boolean;
  enter?: (team: T, href: string) => void;
  teamHref?: (team: T) => string;
  teamPermissions?: (team: T, back: () => void) => ReactNode;
  teamActions?: (team: T) => ReactNode;
  editTeam?: (team: T) => ReactNode;
  children?: ReactNode;
}

export function MemberDirectory<M extends Member, T extends Team>({
  view,
  onSelect,
  members,
  teams,
  tools,
  create,
  message,
  teamPanel,
  loadingPanel,
  onViewTeam,
  orgName,
  renderActions,
  addGroupMember,
  renderRole,
  dedicated,
  teamHref,
  joinFirst,
  enter,
  teamPermissions,
  teamActions,
  editTeam,
  children,
}: DirectoryProps<M, T>) {
  const id = useId();

  const readPermission = () =>
    typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('permissions') ?? '');
  const [permissionId, selectPermission] = useState(readPermission);
  useEffect(() => {
    if (!dedicated || view !== 'teams') return;
    const sync = () => selectPermission(readPermission());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [dedicated, view]);
  function configure(id: string) {
    const url = new URL(location.href);
    if (id) url.searchParams.set('permissions', id);
    else url.searchParams.delete('permissions');
    history.pushState(history.state, '', url);
    selectPermission(id);
  }
  const selectedTeam = teams.find((team) => team.id === permissionId);
  const [query, search] = useState('');
  const [groupQuery, searchGroup] = useState('');
  const [groupKey, chooseGroup] = useState('');
  const [unit, chooseUnit] = useState('');
  const [expanded, toggle] = useState(true);
  const [status, filter] = useState('');
  const current = tabs.find((t) => t.id === view) ?? tabs[0];
  const active = view === 'sync' || view === 'service-accounts' ? 'invitations' : current.id;
  const [roleView, setRoleView] = useState('持有成员列表');
  const groups = roleGroups(members);
  const counts = {
    members: members.length,
    teams: teams.length,
    groups: groups.length,
    invitations: tools.invitations?.count ?? 0,
  };
  const navigation = (
    <div className="page-tabs-nav" data-fasrun-page-tabs="" role="tablist" aria-label="成员与角色">
      {tabs.map(({ id: key, label }, i) => (
        <Button
          variant="rimless"
          embedded
          key={key}
          role="tab"
          className={active === key ? 'works-toolbar-current' : undefined}
          aria-current={active === key ? 'page' : undefined}
          id={id + key}
          aria-controls={id + 'panel'}
          aria-selected={active === key}
          tabIndex={active === key ? 0 : -1}
          onClick={() => {
            search('');
            onSelect(key);
          }}
          onKeyDown={(event) => {
            const next = (
              { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>
            )[event.key];
            if (next === undefined) return;
            event.preventDefault();
            const target = tabs[(next + tabs.length) % tabs.length]!.id;
            search('');
            onSelect(target);
            document.getElementById(id + target)?.focus();
          }}
        >
          {key === 'invitations' && !tools['service-accounts'] ? '邀请与同步' : label}
          <span>{counts[key]}</span>
        </Button>
      ))}
    </div>
  );
  const inGroup = view === 'groups';
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());
  const visibleGroups = groups.filter((g) => g.name.toLowerCase().includes(groupQuery.trim().toLowerCase()));
  const group = visibleGroups.find((g) => g.code === groupKey) ?? visibleGroups[0];
  const activePeople = members.filter((p) => p.status === 'active');
  const units = [
    { id: '', name: orgName, count: members.length },
    ...teams.map((t) => ({
      id: t.id,
      name: t.name,
      count: t.memberCount ?? activePeople.filter((p) => p.teams.some((team) => team.id === t.id)).length,
    })),
    { id: 'unassigned', name: '未分配团队', count: activePeople.filter((p) => !p.teams.length).length },
    { id: 'disabled', name: '已停用', count: members.filter((p) => p.status === 'deactivated').length },
  ];
  const selected = units.find((u) => u.id === unit) ?? units[0]!;
  const rows = members.filter((person) => {
    if (!matches(person.name + ' ' + person.email)) return false;
    if (inGroup) return group?.ids.has(person.id);
    if (status && person.status !== status) return false;
    if (selected.id === 'disabled') return person.status === 'deactivated';
    if (!selected.id) return true;
    return (
      person.status === 'active' &&
      (selected.id === 'unassigned' ? !person.teams.length : person.teams.some((t) => t.id === selected.id))
    );
  });
  const filteredTeams = teams.filter((t) => matches(t.name + ' ' + (t.slug ?? '')));
  const searchInput = (label: string, placeholder: string, value: string, set: (q: string) => void) => (
    <div className="mi-search field-frame">
      <Search size={14} />
      <Input
        variant="embedded"
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  );
  const createButton = create && (
    <>
      <PageCreateAction {...create} />
      <Button size="xs" variant="primary" onClick={create.onClick}>
        <Plus size={14} />
        {create.label}
      </Button>
    </>
  );
  const choose = (key: string) => {
    chooseUnit(key);
    filter('');
    search('');
    if (onViewTeam) onViewTeam(key);
    else onSelect('members');
  };
  const memberTools = (Object.keys(tools) as Tool[]).map((key) => {
    const action = tools[key];
    return (
      action && (
        <Button size="xs" aria-pressed={view === key} key={key} onClick={() => onSelect(key)}>
          {action.label} {action.count}
        </Button>
      )
    );
  });
  const label = inGroup
    ? (group?.name ?? '角色')
    : selected.id || selected.name !== '全部成员'
      ? selected.name + '的成员列表'
      : selected.name;
  const tool = view === 'invitations' || view === 'sync' || view === 'service-accounts' ? tools[view] : undefined;
  return (
    <>
      {!dedicated && navigation}
      {message}
      <div
        className={'mi-directory-panel ' + styles['panel']}
        data-view={active}
        key={view}
        id={id + 'panel'}
        role={dedicated ? 'region' : 'tabpanel'}
        aria-label={
          dedicated ? (view === 'members' ? '团队成员' : view === 'teams' ? '团队管理' : '账号集成') : undefined
        }
        aria-labelledby={dedicated ? undefined : id + active}
      >
        {loadingPanel ? (
          loadingPanel
        ) : view === 'members' && teamPanel ? (
          <>
            {!dedicated && create && <PageCreateAction {...create} />}
            {teamPanel}
          </>
        ) : active === 'invitations' ? (
          <section className="mi-sheet">
            <header>
              {dedicated ? <h2>账号集成</h2> : <nav>{memberTools}</nav>}
              {createButton}
            </header>
            {tool && children}
          </section>
        ) : view === 'teams' && dedicated && selectedTeam && teamPermissions ? (
          teamPermissions(selectedTeam, () => configure(''))
        ) : view === 'teams' ? (
          <section className={dedicated ? 'mi-sheet mi-team-page' : 'mi-sheet'}>
            <header>
              <h2>团队管理</h2>
              {(!dedicated || teams.length > 1) && searchInput('搜索团队', '搜索团队', query, search)}
              {createButton}
            </header>
            <div className="mi-info">
              <Info size={16} />
              团队成员、仓库和执行节点按团队范围管理。
            </div>
            <div className="mi-team-grid">
              {filteredTeams.map((t) => (
                <article key={t.id}>
                  <header>
                    <h3 title={t.name}>{t.name}</h3>
                    {editTeam?.(t)}
                  </header>
                  {dedicated && teamHref ? (
                    <>
                      <p>{t.memberCount ?? 0}位团队成员</p>
                      {joinFirst?.(t) ? (
                        <Button
                          variant="rimless"
                          embedded
                          className="mi-link"
                          type="button"
                          title="点击后将先加入该团队，再进入团队配置"
                          onClick={() => enter?.(t, teamHref(t))}
                        >
                          加入并进入团队
                          <Info size={16} aria-hidden="true" />
                        </Button>
                      ) : (
                        <a
                          className="mi-link"
                          href={teamHref(t)}
                          onClick={(e) => {
                            if (!enter || e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
                            e.preventDefault();
                            enter(t, teamHref(t));
                          }}
                        >
                          进入团队
                          <ChevronRight size={16} />
                        </a>
                      )}
                      {teamPermissions && (
                        <Button
                          variant="rimless"
                          embedded
                          type="button"
                          className="mi-link"
                          onClick={() => configure(t.id)}
                        >
                          团队权限配置
                          <ChevronRight size={16} />
                        </Button>
                      )}
                    </>
                  ) : (
                    <>
                      <p>{t.memberCount ?? units.find((u) => u.id === t.id)?.count} 位团队成员</p>
                      <p>负责人 · {t.leadName ?? '未指定'}</p>
                      <p>
                        {t.departmentCount ?? 0} 个部门 · {t.repoCount ?? 0} 个仓库 · {t.nodeCount ?? 0} 个节点
                      </p>
                      <Button variant="rimless" embedded className="mi-link" onClick={() => choose(t.id)}>
                        查看团队成员
                        <ChevronRight size={15} />
                      </Button>
                      {teamActions?.(t)}
                    </>
                  )}
                </article>
              ))}
            </div>
            {!filteredTeams.length && <p className="mi-empty">暂无匹配团队</p>}
          </section>
        ) : (
          <>
            <aside className="mi-sheet mi-tree">
              {inGroup ? (
                <>
                  <h2>角色</h2>
                  {searchInput('搜索角色', '搜索角色', groupQuery, searchGroup)}
                  {['平台', '组织', '团队与审批', '动态归属'].map((scope) => (
                    <section key={scope}>
                      <strong>{scope}</strong>
                      {visibleGroups
                        .filter(
                          (g) =>
                            (g.code.startsWith('platform_')
                              ? '平台'
                              : g.code === 'machine_owner'
                                ? '动态归属'
                                : organizationOnlyRoles.has(g.code)
                                  ? '组织'
                                  : '团队与审批') === scope,
                        )
                        .map((g) => (
                          <Button
                            variant="rimless"
                            embedded
                            key={g.code}
                            aria-pressed={group?.code === g.code}
                            onClick={() => {
                              chooseGroup(g.code);
                              search('');
                            }}
                          >
                            {g.name}
                            {HUMAN_ONLY_ROLE_SET.has(g.code) && <small title="禁服务账号/Agent">人类专属</small>}
                            <span>{g.ids.size}</span>
                          </Button>
                        ))}
                    </section>
                  ))}
                  {!visibleGroups.length && <p className="mi-empty">没有符合条件的角色</p>}
                </>
              ) : (
                <>
                  <h2>按团队筛选</h2>
                  <p>
                    在职成员 {activePeople.length} / {members.length}
                  </p>
                  <div className="mi-root">
                    <Button aria-label="展开或收起团队" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
                      {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </Button>
                    <Button variant="rimless" embedded aria-pressed={!selected.id} onClick={() => choose('')}>
                      <FolderGit2 size={16} />
                      {orgName} ({members.length})
                    </Button>
                  </div>
                  {expanded &&
                    units.slice(1).map((u) => (
                      <Button
                        variant="rimless"
                        embedded
                        className="mi-unit"
                        key={u.id}
                        aria-pressed={selected.id === u.id}
                        onClick={() => choose(u.id)}
                      >
                        <FolderGit2 size={15} />
                        {u.name} ({u.count})
                      </Button>
                    ))}
                </>
              )}
            </aside>
            <section className="mi-sheet mi-people">
              <header>
                <h2>
                  {label}
                  {inGroup ? ' (' + rows.length + ')' : ''}
                </h2>
                {inGroup ? (
                  <>
                    {roleView === '持有成员列表' && searchInput('搜索组内成员', '搜索用户名、邮箱', query, search)}
                    {roleView === '持有成员列表' && group && addGroupMember?.(group.code)}
                  </>
                ) : (
                  <>
                    {memberTools}
                    {createButton}
                  </>
                )}
              </header>
              {!inGroup && (
                <div className="mi-filters">
                  {selected.id === '' && (
                    <Select aria-label="成员状态" value={status} onValueChange={filter}>
                      <option value="">全部状态</option>
                      <option value="active">在职成员 {activePeople.length}</option>
                      <option value="deactivated">
                        已离职 {members.filter((m) => m.status === 'deactivated').length}
                      </option>
                    </Select>
                  )}
                  {searchInput('搜索成员', '输入用户名、邮箱查找成员', query, search)}
                </div>
              )}
              {!inGroup && children}
              {inGroup && (
                <nav>
                  {['35 项权限矩阵', '持有成员列表', 'SoD 约束说明'].map((t) => (
                    <Button size="xs" key={t} aria-pressed={roleView === t} onClick={() => setRoleView(t)}>
                      {t}
                    </Button>
                  ))}
                </nav>
              )}
              {inGroup && roleView === '35 项权限矩阵' ? (
                <Matrix code={group?.code ?? ''} />
              ) : inGroup && roleView === 'SoD 约束说明' ? (
                <p>
                  平台管理员与平台审计员互斥。组织与平台分别保留至少一位活跃管理员。触发人不可自批，Agent
                  和服务账号不可获得人类专属角色或审批权限。
                </p>
              ) : (
                <div className="mi-table-wrap">
                  <DataTable>
                    <thead>
                      <tr>
                        <th>用户名 ({rows.length})</th>
                        <th>邮箱</th>
                        <th>所属团队</th>
                        <th>{inGroup ? '授权范围' : '角色'}</th>
                        {renderActions && <th>操作</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((person) => (
                        <tr key={person.id} title={person.description} data-testid={'c4-member-row-' + person.id}>
                          <td>
                            <div className="mi-name">
                              <Avatar.Member decorative name={person.name} memberId={person.id} />
                              {person.name}
                              {person.status === 'deactivated' && <small>已离职</small>}
                            </div>
                          </td>
                          <td>{person.email}</td>
                          <td>{person.teams.map((t) => t.name).join('、') || '—'}</td>
                          <td>
                            <div className="mi-roles">
                              {person.roles
                                .filter((r) => !inGroup || r.roleCode === group?.code)
                                .map((r, index) => (
                                  <span key={index} title={r.scopeName}>
                                    {inGroup
                                      ? r.scopeName
                                      : roleLabelZh(r.roleCode) +
                                        (r.scopeName &&
                                        !(person.teams.length === 1 && person.teams[0]?.name === r.scopeName)
                                          ? ' · ' + r.scopeName
                                          : '')}
                                    {renderRole?.(r)}
                                  </span>
                                ))}
                              {!person.roles.length && '—'}
                            </div>
                          </td>
                          {renderActions && (
                            <td>
                              <div className="mi-row-actions">{renderActions(person)}</div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                  {!rows.length && <p className="mi-empty">{inGroup ? '暂无成员' : '没有符合条件的成员'}</p>}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </>
  );
}
