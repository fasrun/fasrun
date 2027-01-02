import {
  FormError,
  TabBar,
  Checkbox,
  Button,
  ChevronDown,
  ChevronRight,
  Dialog,
  Input,
  Search,
  Avatar,
  X,
} from '@fasrun/ui';
import { useState, type ReactNode } from 'react';
import { TeamFolderIcon } from './TeamMemberTree.js';

export type PickerPerson = {
  id: string;
  name: string;
  email: string;
  departmentId?: string | null;
  secondaryDepartmentIds?: string[];
  suspended?: boolean;
};
export type PickerDepartment = { id: string; name: string; parentId?: string | null };
export type PickerGroup = { id: string; name: string; memberIds: string[] };

export function DirectorySearch({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
}) {
  return (
    <div className="directory-search field-frame">
      <Search size={15} />
      <Input
        type="search"
        variant="embedded"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </div>
  );
}

function PickerMember({ person }: { person: PickerPerson }) {
  const { id, name, email } = person;
  const initial = name.trim().match(/\p{Script=Han}$/u)?.[0] ?? name;
  return (
    <>
      <Avatar.Member size="option" name={initial} memberId={id} decorative />
      <span className="picker-person-name" title={name}>
        {name}
      </span>
      {email && (
        <small className="picker-person-email" title={email}>
          ({email})
        </small>
      )}
    </>
  );
}

type Folder = { id: string; name: string; people: PickerPerson[]; children: Folder[] };
type Props = {
  teamName: string;
  people: PickerPerson[];
  departments: PickerDepartment[];
  groups: PickerGroup[];
  busy: boolean;
  message: ReactNode;
  onClose: () => void;
  onAdd: (ids: string[]) => void;
  hint?: string;
};
export function TeamMemberPicker({
  teamName,
  people,
  departments,
  groups,
  busy,
  message,
  onClose,
  onAdd,
  hint,
}: Props) {
  const [tab, setTab] = useState('部门');
  const [query, search] = useState('');
  const [collapsed, fold] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  const selected = new Set(ids);
  const term = query.trim().toLowerCase();
  const match = (s: string) => s.toLowerCase().includes(term);
  const candidates = people.filter((p) => !p.suspended);
  const matches = (p: PickerPerson) => match(p.name + ' ' + p.email);
  const byDept = new Map<string, PickerPerson[]>();
  for (const person of candidates) {
    const keys = [person.departmentId, ...(person.secondaryDepartmentIds ?? [])].filter((id): id is string => !!id);
    for (const key of new Set(keys.length ? keys : ['unassigned'])) {
      const list = byDept.get(key) ?? [];
      list.push(person);
      byDept.set(key, list);
    }
  }
  function branches(parent: string | null, includeAll = false): Folder[] {
    return departments
      .filter((d) => (d.parentId ?? null) === parent)
      .map((d) => {
        const include = includeAll || match(d.name);
        const members = byDept.get(d.id) ?? [];
        return { ...d, people: include ? members : members.filter(matches), children: branches(d.id, include) };
      });
  }
  const unassigned = byDept.get('unassigned') ?? [];
  const folders: Folder[] =
    tab === '部门'
      ? [
          ...branches(null),
          {
            name: '未分配部门',
            id: 'unassigned',
            people: match('未分配部门') ? unassigned : unassigned.filter(matches),
            children: [],
          },
        ]
      : groups.map((group) => {
          const members = new Set(group.memberIds);
          return {
            ...group,
            people: candidates.filter((p) => members.has(p.id) && (match(group.name) || matches(p))),
            children: [],
          };
        });
  function toggle(values: string[], checked: boolean) {
    const next = new Set(ids);
    for (const id of values)
      if (checked) next.add(id);
      else next.delete(id);
    setIds([...next]);
  }
  function all(f: Folder): string[] {
    return [...f.people.map((p) => p.id), ...f.children.flatMap(all)];
  }
  function folder(f: Folder): ReactNode {
    const values = [...new Set(all(f))];
    if (term && !values.length && !match(f.name)) return null;
    const expandable = !!(values.length || f.children.length);
    const expanded = expandable && (term ? !open.includes(f.id) : open.includes(f.id));
    const toggleFolder = () => setOpen(open.includes(f.id) ? open.filter((v) => v !== f.id) : [...open, f.id]);
    const count = values.filter((id) => selected.has(id)).length;
    return (
      <div className="picker-folder" key={f.id}>
        <div>
          {expandable ? (
            <Button
              variant="rimless"
              embedded
              type="button"
              aria-label={(expanded ? '收起' : '展开') + f.name}
              aria-expanded={expanded}
              onClick={toggleFolder}
            >
              {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </Button>
          ) : (
            <span className="picker-leaf" aria-hidden="true" />
          )}
          <Checkbox
            labelled

            disabled={busy || !values.length}
            aria-label={'选择' + f.name}
            indeterminate={count > 0 && count < values.length}
            checked={values.length > 0 && count === values.length}
            onChange={(e) => toggle(values, e.target.checked)}
          />
          <Button variant="rimless" embedded type="button" disabled={!expandable} onClick={toggleFolder}>
            <TeamFolderIcon />
            {f.name}
          </Button>
        </div>
        {expanded && (
          <section>
            {f.children.map(folder)}
            {f.people.map((p) => (
              <label key={p.id}>
                <Checkbox
                  labelled

                  checked={selected.has(p.id)}
                  disabled={busy}
                  onChange={(e) => toggle([p.id], e.target.checked)}
                />
                <PickerMember person={p} />
              </label>
            ))}
          </section>
        )}
      </div>
    );
  }
  const rows = folders.map(folder).filter(Boolean);
  const chosen = candidates.filter((p) => selected.has(p.id));
  return (
    <Dialog
      title="添加成员"
      size="wide"
      className="team-picker-dialog"
      style={{ width: 1024 }}
      bodyStyle={{ padding: 0 }}
      closeDisabled={busy}
      onClose={onClose}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button
            variant="primary"
            disabled={busy || !chosen.length || chosen.length > 200}
            onClick={() => onAdd(chosen.map((p) => p.id))}
          >
            确定
          </Button>
        </>
      }
    >
      <div className="team-picker">
        <section>
          <TabBar label="成员来源" className="picker-tabs" variant="pill" selectionMode="toggle">
            {['部门', '用户组'].map((t) => (
              <TabBar.Item
                key={t}
                selected={tab === t}
                onClick={() => {
                  setTab(t);
                  search('');
                  fold(false);
                  setOpen([]);
                }}
              >
                {t}
              </TabBar.Item>
            ))}
          </TabBar>
          <DirectorySearch
            label={tab === '部门' ? '搜索用户名、邮箱、部门名称' : '搜索用户名、邮箱、用户组名称'}
            value={query}
            change={(v) => {
              search(v);
              setOpen([]);
              fold(false);
            }}
          />
          <div className="picker-tree">
            {tab === '部门' ? (
              <>
                <Button
                  variant="rimless"
                  embedded
                  type="button"
                  aria-expanded={!collapsed}
                  onClick={() => fold(!collapsed)}
                >
                  {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                  <TeamFolderIcon />
                  {teamName}
                </Button>
                {!collapsed && (
                  <section>
                    {rows}
                    {!candidates.length && !term && <p>暂无可添加的成员</p>}
                  </section>
                )}
              </>
            ) : (
              rows
            )}
            {!rows.length && <p>{term ? '没有匹配结果' : '暂无用户组'}</p>}
          </div>
        </section>
        <section>
          <header>
            已选 <small>（共 {chosen.length} 个成员）</small>
          </header>
          {hint && <p>{hint}</p>}
          {message}
          {chosen.length > 200 && <FormError as="p">一次最多添加 200 位成员，请减少选择后重试。</FormError>}
          <div className="picker-selected">
            {chosen.map((p) => (
              <div key={p.id}>
                <PickerMember person={p} />
                <Button
                  variant="ghost"
                  size="xs"
                  iconOnly
                  disabled={busy}
                  aria-label={'取消选择 ' + p.name}
                  onClick={() => toggle([p.id], false)}
                >
                  <X size={14} />
                </Button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Dialog>
  );
}
