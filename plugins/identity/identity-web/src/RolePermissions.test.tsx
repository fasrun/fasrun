// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, vi, expect } from 'vitest';
import { RolePermissions, type PermissionRule } from './RolePermissions.js';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it.each([true, false])(
  'respects locked, mandatory and read-only roles and confirms reset (admin %s)',
  async (canAdmin) => {
    const item: PermissionRule = {
      permission: 'audit.view',
      ruleKey: 'audit',
      requiredRoles: ['org_admin'],
      grantedRoles: ['org_admin'],
      allowedRoles: ['org_admin', 'member'],
      locked: false,
      enabled: true,
      isCustomized: true,
    };
    let current = item;
    const api = {
      listPermissionRules: vi.fn(() =>
        Promise.resolve({
          canAdmin,
          items: [current, { ...item, ruleKey: 'locked', permission: 'platform.upgrade', locked: true }],
        }),
      ),
      updatePermissionRule: vi.fn((_key: string, body: Pick<PermissionRule, 'enabled' | 'grantedRoles'>) => {
        current = { ...current, ...body };
        return Promise.resolve();
      }),
      resetPermissionRule: vi.fn(() => {
        current = { ...item, isCustomized: false };
        return Promise.resolve();
      }),
    };
    const el = document.createElement('div');
    document.body.append(el);
    const root = createRoot(el);
    await act(() => {
      root.render(<RolePermissions assignments={<div>成员</div>} api={api} describe={(key) => key} />);
      return Promise.resolve();
    });
    const [required, grant, locked] = el.querySelectorAll<HTMLInputElement>('.permission-grants input');
    expect(required?.disabled).toBe(true);
    expect(required?.checked).toBe(true);
    expect(locked?.disabled).toBe(true);
    expect(grant?.disabled).toBe(!canAdmin);
    const button = (name: string) =>
      Array.from(document.querySelectorAll('button')).find((x) => x.textContent?.trim() === name);
    expect(el.textContent).not.toContain('已锁定 ·');
    async function roundTrip() {
      for (const name of ['分配组织角色', '返回权限矩阵'])
        await act(() => {
          button(name)!.click();
          return Promise.resolve();
        });
      return el.querySelectorAll<HTMLInputElement>('.permission-grants input')[1]?.checked;
    }
    if (canAdmin) {
      await act(() => {
        grant!.click();
        return Promise.resolve();
      });
      await act(() => {
        button('保存规则')!.click();
        return Promise.resolve();
      });
      expect(api.updatePermissionRule).toHaveBeenCalledWith('audit', {
        enabled: true,
        grantedRoles: ['org_admin', 'member'],
      });
      expect(await roundTrip()).toBe(true);
      await act(() => {
        button('恢复默认')!.click();
        return Promise.resolve();
      });
      expect(api.resetPermissionRule).not.toHaveBeenCalled();
      await act(() => {
        button('确认恢复')!.click();
        return Promise.resolve();
      });
      expect(api.resetPermissionRule).toHaveBeenCalledWith('audit');
      expect(await roundTrip()).toBe(false);
    } else expect(button('保存规则')).toBeUndefined();
    act(() => root.unmount());
    el.remove();
  },
);
