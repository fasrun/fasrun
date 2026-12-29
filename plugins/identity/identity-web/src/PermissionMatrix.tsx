import { useEffect, useState } from 'react';
import { Button } from '@fasrun/ui';
import { BUILT_IN_ROLE_CODES, roleLabelZh, type BuiltInRoleCode } from '@fasrun/plugin-identity-common';
import type { OrganizationInfoProps } from './ScopeInfoPage.js';

const matrixRoles = BUILT_IN_ROLE_CODES.filter((code) => !code.startsWith('platform_') && code !== 'machine_owner');

type Rule = {
  ruleKey: string;
  permission: string;
  enabled: boolean;
  grantedRoles: BuiltInRoleCode[];
  dynamicDomains: string[];
  locked: boolean;
  lockReason: string | null;
  isCustomized: boolean;
  requiredRoles: BuiltInRoleCode[];
  allowedRoles: BuiltInRoleCode[];
};
type Matrix = { canAdmin: boolean; items: Rule[] };
const modules = ['工作与规格', '评审与合并', '团队与成员', '治理与安全'];
function section(permission: string) {
  if (/^(work|knowledge|repo|automation)\./.test(permission)) return 0;
  if (/^(pr|ci|merge|spec)\./.test(permission)) return 1;
  if (/^(machine|member|service_account|schedule)\./.test(permission)) return 2;
  return 3;
}
export function PermissionMatrix({ api }: { api: OrganizationInfoProps['api'] }) {
  const [matrix, load] = useState<Matrix>();
  const [revision, reload] = useState(0);
  const [busy, save] = useState(false);
  const [error, fail] = useState('');
  const read = api?.read;
  useEffect(() => {
    if (!read) return;
    const ctrl = new AbortController();
    void read<Matrix>('permission-rules', ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) load(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('权限矩阵读取失败');
      });
    return () => ctrl.abort();
  }, [read, revision]);
  if (!read) return <p>连接组织后可查看权限矩阵。</p>;
  async function update(rule: Rule, reset: boolean) {
    if (!api || !matrix?.canAdmin || rule.locked || busy) return;
    save(true);
    fail('');
    const path = 'permission-rules/' + encodeURIComponent(rule.ruleKey);
    try {
      if (reset) await api.write(path + '/reset', {});
      else
        await api.write(
          path,
          { enabled: rule.enabled, grantedRoles: rule.grantedRoles.filter((r) => rule.allowedRoles.includes(r)) },
          'PUT',
        );
      load(undefined);
      reload((n) => n + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message : '权限更新失败');
    } finally {
      save(false);
    }
  }
  return (
    <section className="permission-matrix">
      {error && (
        <p role="alert">
          {error}{' '}
          <Button
            onClick={() => {
              fail('');
              reload((n) => n + 1);
            }}
          >
            重试
          </Button>
        </p>
      )}
      {!matrix && !error && <p role="status">正在读取权限矩阵…</p>}
      {matrix && (
        <>
          <p>
            {matrix.canAdmin ? '逐行保存变更，恢复默认会清除该权限的组织配置。' : '只读 · 仅组织管理员可修改权限。'}{' '}
            对象范围和职责分离始终生效。
          </p>
          {modules.map((title, index) => {
            const rows = matrix.items.filter((r) => section(r.permission) === index);
            return (
              rows.length > 0 && (
                <section key={title}>
                  <h3>{title}</h3>
                  <div style={{ overflowX: 'auto' }}>
                    <table>
                      <thead>
                        <tr>
                          <th>权限点</th>
                          <th>启用</th>
                          {matrixRoles.map((code) => (
                            <th key={code}>{roleLabelZh(code)}</th>
                          ))}
                          {matrix.canAdmin && <th>操作</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((rule) => (
                          <RuleRow key={rule.ruleKey} rule={rule} admin={matrix.canAdmin} busy={busy} update={update} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )
            );
          })}
        </>
      )}
    </section>
  );
}
function RuleRow({
  rule,
  admin,
  busy,
  update,
}: {
  rule: Rule;
  admin: boolean;
  busy: boolean;
  update: (rule: Rule, reset: boolean) => Promise<void>;
}) {
  const [draft, edit] = useState(rule);
  const disabled = !admin || rule.locked || busy;
  const dirty =
    draft.enabled !== rule.enabled ||
    matrixRoles.some((r) => rule.grantedRoles.includes(r) !== draft.grantedRoles.includes(r));
  return (
    <tr>
      <th scope="row">
        {rule.locked && (
          <span title={rule.lockReason ?? ''} aria-label="系统锁定">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="4" y="10" width="16" height="11" rx="2" />
              <path d="M7 10V7a5 5 0 1 1 10 0v3" />
            </svg>
          </span>
        )}{' '}
        {rule.permission}
        {rule.isCustomized && <small> · 已定制</small>}
        {rule.dynamicDomains.length > 0 && <small>对象范围 · {rule.dynamicDomains.join('、')}</small>}
      </th>
      <td>
        <input
          aria-label={rule.permission + ' 启用'}
          type="checkbox"
          checked={draft.enabled}
          disabled={disabled || !!rule.requiredRoles.length}
          onChange={(e) => edit({ ...draft, enabled: e.target.checked })}
        />
      </td>
      {matrixRoles.map((code) => (
        <td key={code}>
          <input
            aria-label={rule.permission + ' ' + roleLabelZh(code)}
            type="checkbox"
            checked={draft.grantedRoles.includes(code)}
            disabled={disabled || rule.requiredRoles.includes(code) || !rule.allowedRoles.includes(code)}
            onChange={(e) =>
              edit({
                ...draft,
                grantedRoles: e.target.checked
                  ? [...draft.grantedRoles, code]
                  : draft.grantedRoles.filter((r) => r !== code),
              })
            }
          />
        </td>
      ))}
      {admin && (
        <td>
          {!rule.locked && (
            <>
              <Button size="xs" disabled={busy || !dirty} onClick={() => void update(draft, false)}>
                保存
              </Button>
              <Button size="xs" disabled={busy || !rule.isCustomized} onClick={() => void update(rule, true)}>
                恢复默认
              </Button>
            </>
          )}
        </td>
      )}
    </tr>
  );
}
