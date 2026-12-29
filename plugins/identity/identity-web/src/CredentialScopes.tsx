import { Fragment, useState } from 'react';
import { ChevronRight, Input, Search } from '@fasrun/ui';
import { APPROVAL_PERMISSIONS, PLATFORM_ONLY_PERMISSIONS, PERMISSION_POINTS } from '@fasrun/plugin-identity-common';
import { permissionNames } from './MemberGovernance.js';

const names: Readonly<Record<string, string>> = { ...permissionNames, 'directory.sync': '同步目录' };
const allowed = [
  ...PERMISSION_POINTS.filter((p) => !APPROVAL_PERMISSIONS.has(p) && !PLATFORM_ONLY_PERMISSIONS.has(p)),
  'directory.sync',
];
const groups = [
  ['工作与研发', /^(work|knowledge|repo|merge)\./],
  ['自动化与运行', /^(automation|schedule|observe|machine|env_template)\./],
  ['组织与接入', /^(member|directory|service_account|integration|plugin)\./],
  ['治理与安全', /^(insight|policy|audit|cost|budget)\./],
  ['其他', /.*/],
] as const;

export function CredentialScopes({
  value,
  onChange,
}: {
  value: readonly string[];
  onChange?: (next: string[]) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [search, filter] = useState('');
  const term = search.trim().toLowerCase();
  const visible = (onChange ? allowed : value).filter((s) => (s + ' ' + (names[s] ?? '')).toLowerCase().includes(term));
  function checkbox(items: string[], label: string) {
    if (!onChange) return null;
    const checked = items.filter((s) => value.includes(s)).length;
    return (
      <input
        type="checkbox"
        aria-label={label}
        disabled={!items.length}
        checked={checked > 0 && checked === items.length}
        ref={(el) => {
          if (el) el.indeterminate = checked > 0 && checked < items.length;
        }}
        onChange={(e) =>
          onChange(
            e.currentTarget.checked ? [...new Set([...value, ...items])] : value.filter((s) => !items.includes(s)),
          )
        }
      />
    );
  }
  return (
    <div className="credential-scopes">
      {onChange && (
        <div className="credential-search">
          <div className="fr-input field-frame">
            <Search size={16} />
            <Input
              variant="embedded"
              type="search"
              value={search}
              aria-label="搜索范围名称、描述"
              placeholder="搜索范围名称、描述"
              onChange={(e) => {
                filter(e.target.value);
                setExpanded({});
              }}
            />
          </div>
          <span>已选 {value.length} 个</span>
        </div>
      )}
      <div className="credential-scope-list">
        <table aria-label="权限范围">
          <thead>
            <tr>
              <th>
                <div>{checkbox(visible, '全选当前范围')}范围名称</div>
              </th>
              <th>描述</th>
            </tr>
          </thead>
          <tbody>
            {!visible.length && (
              <tr>
                <td colSpan={2}>{onChange ? '暂无匹配的权限范围' : '暂无权限范围'}</td>
              </tr>
            )}
            {groups.map(([title]) => {
              const items = visible.filter((s) => groups.find(([, pattern]) => pattern.test(s))?.[0] === title);
              if (!items.length) return null;
              const open = expanded[title] ?? !!term;
              return (
                <Fragment key={title}>
                  <tr>
                    <td colSpan={2}>
                      <div>
                        {checkbox(items, '选择' + title)}
                        <button
                          type="button"
                          aria-expanded={open}
                          aria-label={title}
                          onClick={() => setExpanded({ ...expanded, [title]: !open })}
                        >
                          <ChevronRight size={14} strokeWidth={3} />
                          {title}
                          <span>({items.length})</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                  {open &&
                    items.map((scope) => (
                      <tr key={scope}>
                        <td>
                          <div className="credential-scope">
                            {checkbox([scope], names[scope] ?? scope)}
                            {names[scope] ?? scope}
                          </div>
                        </td>
                        <td>
                          <code>{scope}</code>
                        </td>
                      </tr>
                    ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
