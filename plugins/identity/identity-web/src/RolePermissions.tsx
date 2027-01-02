import { PageHeader, DataTable, Tag, Checkbox, Switch, Alert, Button, ConfirmDialog, ConfigSkeleton } from '@fasrun/ui';
import { useState, useEffect, type ReactNode } from 'react';
import { APPROVAL_PERMISSIONS, roleLabelZh } from '@fasrun/plugin-identity-common';
export interface PermissionRule {
  ruleKey: string;
  permission: string;
  enabled: boolean;
  grantedRoles: string[];
  allowedRoles: string[];
  requiredRoles: string[];
  locked: boolean;
  lockReason?: string | null;
  isCustomized: boolean;
}
export interface PermissionRulesApi {
  listPermissionRules(signal?: AbortSignal): Promise<{ canAdmin: boolean; items: PermissionRule[] }>;
  updatePermissionRule(key: string, body: Pick<PermissionRule, 'enabled' | 'grantedRoles'>): Promise<unknown>;
  resetPermissionRule(key: string): Promise<unknown>;
}
const groups = ['工作与编排', '规格与知识', '审批与合入', '预算与洞察', '集成与管理'];
function group(key: string) {
  if (/^(work|schedule|automation|machine)\./.test(key)) return 0;
  if (/^(spec|knowledge|repo)\./.test(key)) return 1;
  if (/^(pr|ci|merge)\./.test(key)) return 2;
  return /^(cost|budget|insight|observe)\./.test(key) ? 3 : 4;
}
function RuleRow({
  onSaved,
  item,
  editable,
  api,
  name,
}: {
  item: PermissionRule;
  onSaved: (latest: PermissionRule) => void;
  editable: boolean;
  api: PermissionRulesApi;
  name: string;
}) {
  const [rule, set] = useState(item),
    [busy, mark] = useState(false),
    [confirm, ask] = useState(false),
    [message, notice] = useState('');
  const locked = !editable || rule.locked || busy;
  const allowed = rule.allowedRoles.filter((role) => role !== 'viewer' || !APPROVAL_PERMISSIONS.has(rule.permission));
  async function save(reset: boolean) {
    if (locked) return;
    mark(true);
    notice('');
    try {
      if (reset) await api.resetPermissionRule(rule.ruleKey);
      else
        await api.updatePermissionRule(rule.ruleKey, {
          enabled: rule.enabled || !!rule.requiredRoles.length,
          grantedRoles: [
            ...new Set([...rule.requiredRoles, ...rule.grantedRoles.filter((role) => allowed.includes(role))]),
          ],
        });
      const latest = (await api.listPermissionRules()).items.find((row) => row.ruleKey === rule.ruleKey);
      if (!latest) throw Error();
      set(latest);
      onSaved(latest);
      notice(reset ? '已恢复默认' : '已保存');
    } catch {
      notice('操作失败，请刷新核对权限。');
    } finally {
      ask(false);
      mark(false);
    }
  }
  return (
    <tr>
      <th scope="row">
        {name}
        <small>{rule.permission}</small>
        {rule.locked && (
          <span title={rule.lockReason ?? ''}>已锁定{rule.lockReason ? ' · ' + rule.lockReason : ''}</span>
        )}
        {rule.isCustomized && <Tag color="blue">已自定义</Tag>}
      </th>
      <td>
        <Switch
          aria-label={'启用 ' + rule.permission}
          disabled={locked || !!rule.requiredRoles.length}
          checked={rule.enabled}
          onCheckedChange={(enabled) => set({ ...rule, enabled })}
        />
      </td>
      <td>
        <div className="permission-grants">
          {allowed.map((role) => {
            const required = rule.requiredRoles.includes(role);
            return (
              <Checkbox
                key={role}
                title={required ? '治理底线不可移除' : undefined}
                checked={required || rule.grantedRoles.includes(role)}
                disabled={locked || required || !rule.enabled}
                onChange={(e) =>
                  set({
                    ...rule,
                    grantedRoles: e.target.checked
                      ? [...rule.grantedRoles, role]
                      : rule.grantedRoles.filter((x) => x !== role),
                  })
                }
              >
                {roleLabelZh(role)}
              </Checkbox>
            );
          })}
        </div>
      </td>
      {editable && (
        <td>
          <Button disabled={locked} onClick={() => void save(false)}>
            保存规则
          </Button>
          <Button disabled={locked || !rule.isCustomized} onClick={() => ask(true)}>
            恢复默认
          </Button>
          <small role="status">{message}</small>
          {confirm && (
            <ConfirmDialog
              title={'恢复默认规则 · ' + name}
              confirmLabel="确认恢复"
              closeDisabled={busy}
              onClose={() => ask(false)}
              onConfirm={() => void save(true)}
            >
              将撤销此项自定义授权，并重新计算相关审批人。
            </ConfirmDialog>
          )}
        </td>
      )}
    </tr>
  );
}
export function RolePermissions({
  api,
  describe,
  assignments,
}: {
  api: PermissionRulesApi;
  describe: (key: string) => string;
  assignments?: ReactNode;
}) {
  const [data, set] = useState<Awaited<ReturnType<PermissionRulesApi['listPermissionRules']>>>(),
    [failed, fail] = useState(false),
    [members, toggle] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void api
      .listPermissionRules(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) set(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [api]);
  if (failed) return <Alert tone="danger">无法加载权限矩阵，请刷新重试。</Alert>;
  if (!data) return <ConfigSkeleton />;
  return (
    <section className="org-settings fr-panel-stack">
      <PageHeader
        level={2}
        density="compact"
        title={<>组织权限 · {data.items.length} 项权限矩阵</>}
        actions={
          <>
            {data.canAdmin && assignments && (
              <Button onClick={() => toggle(!members)}>{members ? '返回权限矩阵' : '分配组织角色'}</Button>
            )}
          </>
        }
      />
      {data.canAdmin && members ? (
        assignments
      ) : (
        <>
          <Alert tone="info">
            {data.canAdmin ? '按行保存授权，锁定项和治理底线不可移除。' : '当前为只读模式。'} 审批仍需满足职责分离要求。
          </Alert>
          {groups.map((label, index) => (
            <section key={label}>
              <h3>{label}</h3>
              <DataTable className="permission-matrix">
                <thead>
                  <tr>
                    <th>权限与权限码</th>
                    <th>启用</th>
                    <th>授权角色</th>
                    {data.canAdmin && <th>操作</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.items
                    .filter((r) => group(r.permission) === index)
                    .map((item) => (
                      <RuleRow
                        key={item.ruleKey}
                        name={describe(item.permission)}
                        item={item}
                        onSaved={(latest) =>
                          set(
                            (previous) =>
                              previous && {
                                ...previous,
                                items: previous.items.map((row) => (row.ruleKey === latest.ruleKey ? latest : row)),
                              },
                          )
                        }
                        editable={data.canAdmin}
                        api={api}
                      />
                    ))}
                </tbody>
              </DataTable>
            </section>
          ))}
        </>
      )}
    </section>
  );
}
