import { useId, useState, type ReactNode } from 'react';
import { Button, ListPageHeader, PageCreateAction, Plus, Search, Select } from '@fasrun/ui';
import { roleLabelZh } from './role-labels.js';
import { directoryStyles } from './member-styles.js';

const tabs = [
  { id: 'members', label: '成员管理', placeholder: '搜索成员姓名、邮箱' },
  { id: 'groups', label: '用户组', placeholder: '搜索用户组或成员' },
  { id: 'teams', label: '团队管理', placeholder: '搜索团队' },
] as const;
type Tab = (typeof tabs)[number]['id'];
type Tool = 'invitations' | 'sync' | 'service-accounts';
export type DirectoryView = Tab | Tool;

interface Team {
  id: string;
  name: string;
  slug?: string;
}
interface Member {
  id: string;
  name: string;
  email: string;
  status: string;
  teams: Team[];
  roles: { roleCode: string; scopeName: string }[];
}

function roleGroups(members: readonly Member[]) {
  const groups = new Map<string, Map<string, { person: Member; scopes: Set<string> }>>();
  for (const person of members) {
    if (person.status !== 'active') continue;
    for (const { roleCode, scopeName } of person.roles) {
      let group = groups.get(roleCode);
      if (!group) {
        group = new Map();
        groups.set(roleCode, group);
      }
      const entry = group.get(person.id) ?? { person, scopes: new Set<string>() };
      entry.scopes.add(scopeName);
      group.set(person.id, entry);
    }
  }
  return Array.from(groups, ([code, group]) => ({ code, name: roleLabelZh(code), entries: [...group.values()] }));
}

interface DirectoryProps<M extends Member, T extends Team> {
  view: DirectoryView;
  onSelect: (view: DirectoryView) => void;
  members: readonly M[];
  teams: readonly T[];
  tools: Partial<Record<Tool, { label: string; count: number }>>;
  create?: { label: string; onClick: () => void } | undefined;
  message?: ReactNode;
  children: (members: M[], teams: T[]) => ReactNode;
}

export function MemberDirectory<M extends Member, T extends Team>({
  view,
  onSelect,
  members,
  teams,
  tools,
  create,
  message,
  children,
}: DirectoryProps<M, T>) {
  const id = useId();
  const [queries, setQueries] = useState({ members: '', groups: '', teams: '' });
  const [team, setTeam] = useState('');
  const [status, setStatus] = useState('');
  const activeCount = members.filter((member) => member.status === 'active').length;
  const selectedTeam = teams.some((t) => t.id === team) ? team : '';
  const current = tabs.find((t) => t.id === view) ?? tabs[0];
  const active = current.id;
  const query = queries[active];
  const needle = query.trim().toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(needle);
  const matchesPerson = (person: Member) => matches(person.name + ' ' + person.email);
  const groups = roleGroups(members);
  const filteredGroups = groups.filter(
    (group) => matches(group.name) || group.entries.some(({ person }) => matchesPerson(person)),
  );
  const filteredMembers = members.filter(
    (person) =>
      (!status || person.status === status) &&
      (!selectedTeam || person.teams.some((t) => t.id === selectedTeam)) &&
      matchesPerson(person),
  );
  const filteredTeams = teams.filter((t) => matches(t.name + ' ' + (t.slug ?? '')));
  const counts = { members: members.length, groups: groups.length, teams: teams.length };
  const total = { members: filteredMembers.length, groups: filteredGroups.length, teams: filteredTeams.length };
  const tool = view === 'invitations' || view === 'sync' || view === 'service-accounts' ? tools[view] : undefined;

  return (
    <>
      <style>{directoryStyles}</style>
      <ListPageHeader
        caption={<h1>成员与角色</h1>}
        tabs={
          <div className="page-tabs-nav" role="tablist" aria-label="成员与角色">
            {tabs.map(({ id: key, label }, i) => (
              <button
                key={key}
                role="tab"
                className={'page-tab-btn' + (active === key ? ' active' : '')}
                id={id + key}
                aria-controls={id + 'panel'}
                aria-selected={active === key}
                tabIndex={active === key ? 0 : -1}
                onClick={() => onSelect(key)}
                onKeyDown={(event) => {
                  const next = (
                    { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>
                  )[event.key];
                  if (next === undefined) return;
                  event.preventDefault();
                  const target = tabs[(next + tabs.length) % tabs.length]!.id;
                  onSelect(target);
                  document.getElementById(id + target)?.focus();
                }}
              >
                {label}
                <span>{counts[key]}</span>
              </button>
            ))}
          </div>
        }
        actions={
          active === 'members' &&
          (Object.keys(tools) as Tool[]).map((key) => {
            const action = tools[key];
            return (
              action && (
                <button
                  key={key}
                  className="btn btn-secondary"
                  aria-pressed={view === key}
                  onClick={() => onSelect(view === key ? 'members' : key)}
                >
                  {action.label} {action.count}
                </button>
              )
            );
          })
        }
        create={
          create && (
            <>
              <PageCreateAction {...create} />
              <Button variant="primary" onClick={create.onClick}>
                <Plus size={15} />
                {create.label}
              </Button>
            </>
          )
        }
        total={
          tool ? (
            <>
              <button className="mi-back" onClick={() => onSelect('members')}>
                返回成员列表
              </button>{' '}
              · {tool.label}
            </>
          ) : (
            <>共 {total[active]} 项</>
          )
        }
      >
        {view === active && (
          <>
            {active === 'members' && (
              <>
                <span className="fr-list-sort">
                  状态
                  <Select aria-label="成员状态" value={status} onValueChange={setStatus}>
                    <option value="">全部状态</option>
                    <option value="active">在职成员 {activeCount}</option>
                    <option value="deactivated">
                      已离职 {members.filter((member) => member.status === 'deactivated').length}
                    </option>
                  </Select>
                </span>
                <span className="fr-list-sort">
                  团队
                  <Select aria-label="团队筛选" value={selectedTeam} onValueChange={setTeam}>
                    <option value="">全部团队</option>
                    {teams.map((t) => (
                      <option value={t.id} key={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </span>
              </>
            )}
            {active === 'groups' && <span className="mi-group-note">按角色分组，仅展示在职成员</span>}
            <div className="field-search">
              <Search size={14} />
              <input
                className="field-input"
                type="search"
                aria-label={active === 'members' ? '搜索成员' : current.placeholder}
                placeholder={current.placeholder}
                value={query}
                onChange={(event) => setQueries({ ...queries, [active]: event.target.value })}
              />
            </div>
          </>
        )}
      </ListPageHeader>
      {message}
      <div className="mi-directory-panel" key={view} id={id + 'panel'} role="tabpanel" aria-labelledby={id + active}>
        {view === 'groups'
          ? filteredGroups.map(({ code, name, entries }) => (
              <details className="mi-group" key={code}>
                <summary>
                  {name}
                  <span>{entries.length} 位成员</span>
                </summary>
                {entries.map(({ person, scopes }) => (
                  <div key={person.id} className="mi-group-person">
                    <strong>{person.name}</strong>
                    <span>{person.email}</span>
                    <span>{[...scopes].join('、')}</span>
                  </div>
                ))}
              </details>
            ))
          : children(filteredMembers, filteredTeams)}
        {view === active && total[active] === 0 && (
          <p className="mi-empty">
            没有符合条件的{active === 'members' ? '成员' : active === 'groups' ? '用户组' : '团队'}
          </p>
        )}
      </div>
    </>
  );
}
