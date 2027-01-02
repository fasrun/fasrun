// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import members from './Members.module.css';
import { OrganizationMail } from './OrganizationMail.js';
import { OrganizationSecurity } from './OrganizationSecurity.js';
import { TeamEditDialog } from './TeamEditDialog.js';
import { MemberSearchOnly, FasrunThemeProvider } from '@fasrun/ui';
import { ScopeInfoPage, OrganizationTimezone } from './ScopeInfoPage.js';
import { TeamUserGroups } from './TeamUserGroups.js';
import { TeamInfoPage } from './TeamInfoPage.js';
import { OrganizationPermissions } from './OrganizationPermissions.js';
// Unit, DOM & accessibility tests for @fasrun/plugin-identity-web (SF-7 T008, D-2, D-8, TC-UI-002).
import type { DirectoryData, MemberApi } from './MemberManagement.js';
import { ROLE_LABELS_ZH } from './role-labels.js';
import { OrganizationCredentials } from './OrganizationCredentials.js';
import { DeliveryFailures, OrganizationAccounts } from './OrganizationAccounts.js';
import {
  XINGHE_PLATFORM_BACKUP_REPORT,
  XINGHE_PLATFORM_RELEASES,
  XINGHE_PLATFORM_SETTINGS,
  XINGHE_PLATFORM_ORGANIZATIONS,
} from './xinghe-platform-data.js';
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { AboutFasrunResponse, AccessibleScopesResponse } from '@fasrun/plugin-identity-common';
import { describe, expect, it, vi } from 'vitest';
import {
  AboutFasrunPage,
  InviteAcceptPage,
  AdminMembersRolesPage,
  createIdentityWebPlugin,
  formatRoleListZh,
  PlatformBackupsPage,
  type PlatformBackupsPageProps,
  PlatformOrganizationsPage,
  PlatformReleasesPage,
  PlatformSettingsPage,
  ScopeSwitcher,
  UserMenu,
  XINGHE_ORG_MEMBERS,
} from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderElement(node: ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<FasrunThemeProvider theme="light">{node}</FasrunThemeProvider>);
  });
  return {
    container,
    rerender: (next: ReactElement) =>
      act(() => root.render(<FasrunThemeProvider theme="light">{next}</FasrunThemeProvider>)),
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function checkRoleGroups(select: HTMLSelectElement, admin: boolean) {
  expect(select.value).toBe('member');
  expect(
    [...select.querySelectorAll('optgroup')].map((group) => [
      group.label,
      [...group.querySelectorAll('option')].map((option) => option.textContent),
    ]),
  ).toEqual(
    admin
      ? [
          ['基础角色', ['团队负责人', '普通成员', '只读成员']],
          ['流程审批（可选叠加）', ['需求评审人', '设计评审人', '合并审批人']],
          ['组织治理', ['组织管理员', '安全管理员', '组织审计员', '预算管理员', '环境管理员', '运维人员']],
        ]
      : [['基础角色', ['普通成员', '只读成员']]],
  );
  expect(select.querySelector('option[value="machine_owner"],option[value^="platform_"]')).toBeNull();
}

it('adds an approval duty alongside an existing role and keeps resource ownership read-only', () => {
  const member = XINGHE_ORG_MEMBERS.find((m) => m.roles.includes('machine_owner'))!;
  const onAssignRole = vi.fn();
  const { container, unmount } = renderElement(<AdminMembersRolesPage canAdmin onAssignRole={onAssignRole} />);
  try {
    const row = container.querySelector<HTMLElement>(`[data-testid="c4-member-row-${member.id}"]`)!;
    const select = row.querySelector<HTMLSelectElement>('[data-testid^="c4-role-select"]')!;
    checkRoleGroups(select, true);
    act(() => {
      select.value = 'merge_approver';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    act(() => row.querySelector<HTMLButtonElement>('[data-testid^="c4-assign-role"]')!.click());
    expect(onAssignRole).toHaveBeenCalledWith(member.id, 'merge_approver');
    expect(container.querySelector('[data-testid="c4-role-feedback"]')?.textContent).toContain('合并审批人');
    for (const name of ['普通成员', '节点所有人', '合并审批人'])
      expect([...row.querySelectorAll('span')].some((el) => el.textContent === name)).toBe(true);
  } finally {
    unmount();
  }
});

const SAMPLE_SCOPES: AccessibleScopesResponse = {
  currentOrgId: 'org_xinghe',
  currentTeamId: null,
  workbenchScopes: [
    {
      orgId: 'org_xinghe',
      name: '星河科技',
      slug: 'xinghe-tech',
      memberId: 'mem_zhou',
      timezone: 'Asia/Shanghai',
      memberName: '周景行',
      orgRoles: ['budget_admin'],
      allTeamsOption: true,
      teams: [
        { teamId: 'tem_platform', name: '平台研发组', slug: 'platform-eng', roles: ['team_lead', 'design_reviewer'] },
        { teamId: 'tem_product', name: '业务研发组', slug: 'product-eng', roles: ['member'] },
      ],
    },
    {
      orgId: 'org_branch',
      name: '星河云研（分部）',
      slug: 'xinghe-cloud-lab',
      memberId: 'mem_zhou',
      timezone: 'Asia/Shanghai',
      memberName: '周景行',
      orgRoles: ['org_admin'],
      allTeamsOption: true,
      teams: [{ teamId: 'tem_ai', name: '智能体基础设施组', slug: 'agent-infra', roles: ['team_lead'] }],
    },
  ],
  adminScopes: [
    {
      orgId: 'org_branch',
      name: '星河云研（分部）',
      slug: 'xinghe-cloud-lab',
      memberId: 'mem_zhou',
      timezone: 'Asia/Shanghai',
      memberName: '周景行',
      orgRoles: ['org_admin'],
      allTeamsOption: true,
      teams: [],
    },
  ],
};

const SAMPLE_ABOUT: AboutFasrunResponse = {
  productName: 'Fasrun 帆驭',
  productVersion: '0.1.0-m3',
  license: 'AGPL-3.0-only',
  sourceCodeUrl: 'https://github.com/fasrun/fasrun/tree/v0.1.0-m3',
  docsUrl: 'https://fasrun.dev',
  nodeVersionPolicy: {
    minSupportedVersion: '0.1.0',
    maxSupportedVersion: '0.9.99',
  },
  memberNodes: [
    {
      nodeId: 'mch_01',
      name: 'zhou-mbp.local',
      version: '0.1.0',
      status: 'online',
      compatible: true,
    },
    {
      nodeId: 'mch_02',
      name: 'legacy-linux.local',
      version: '0.0.9',
      status: 'offline',
      compatible: false,
    },
  ],
  thirdPartyLicenses: [
    { name: 'react', version: '19.3.1', license: 'MIT' },
    { name: 'fastify', version: '5.12.8', license: 'MIT' },
  ],
  thirdPartyLicensesGeneratedAt: '2026-12-15T00:00:00.000Z',
};

describe('@fasrun/plugin-identity-web ScopeSwitcher, UserMenu & B20 AboutFasrunPage', () => {
  it('selects the organization-wide view from the permanent sidebar switcher', () => {
    const onSelectScope = vi.fn();
    const { container, unmount } = renderElement(
      <ScopeSwitcher
        scopes={SAMPLE_SCOPES}
        surface="workbench"
        variant="workspace-card"
        currentOrgId="org_xinghe"
        currentTeamId="tem_platform"
        onSelectScope={onSelectScope}
      />,
    );
    try {
      const trigger = container.querySelector<HTMLButtonElement>('[data-testid=sidebar-scope-trigger]')!;
      act(() => trigger.click());
      const all = container.querySelector<HTMLButtonElement>('[data-testid=scope-option-org_xinghe-all]')!;
      expect(all.textContent).toContain('全部团队');
      act(() => all.click());
      expect(onSelectScope).toHaveBeenCalledWith('org_xinghe', null);
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      for (const event of [
        new Event('pointerdown', { bubbles: true }),
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ]) {
        act(() => trigger.click());
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        act(() => {
          document.body.dispatchEvent(event);
        });
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
      }
      expect(onSelectScope).toHaveBeenCalledOnce();
    } finally {
      unmount();
    }
  });

  it('formats built-in role labels in Chinese and switches workbench/admin scopes', () => {
    expect(formatRoleListZh(['team_lead', 'design_reviewer'])).toBe('团队负责人 · 设计评审人');
    const onSelectScope = vi.fn();

    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <ScopeSwitcher
          scopes={SAMPLE_SCOPES}
          surface="workbench"
          currentOrgId="org_xinghe"
          currentTeamId={null}
          onSelectScope={onSelectScope}
        />
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('星河科技 / 全部团队');
      expect(container.textContent).toContain('预算管理员');

      const trigger = container.querySelector('[data-testid="scope-switcher-trigger"]') as HTMLButtonElement;
      act(() => {
        trigger.click();
      });

      expect(container.querySelector('[data-testid="scope-switcher-popover"]')).not.toBeNull();
      expect(container.textContent).toContain('平台研发组');
      expect(container.textContent).toContain('团队负责人 · 设计评审人');

      const teamBtn = container.querySelector(
        '[data-testid="scope-option-org_xinghe-tem_platform"]',
      ) as HTMLButtonElement;
      act(() => {
        teamBtn.click();
      });
      expect(onSelectScope).toHaveBeenCalledWith('org_xinghe', 'tem_platform');
    } finally {
      unmount();
    }
  });

  it('opens identical UserMenu items from topbar and sidebar placements', () => {
    const onToggleTheme = vi.fn();
    const onOpenAbout = vi.fn();
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <div>
          <UserMenu
            placement="topbar"
            memberDisplayName="周景行"
            memberEmail="zhou@xinghe.tech"
            roleSummary="团队负责人"
            theme="light"
            onToggleTheme={onToggleTheme}
            onOpenAbout={onOpenAbout}
          />
          <UserMenu
            placement="sidebar"
            memberDisplayName="周景行"
            memberEmail="zhou@xinghe.tech"
            roleSummary="团队负责人"
            theme="light"
            onToggleTheme={onToggleTheme}
            onOpenAbout={onOpenAbout}
          />
        </div>
      </FasrunThemeProvider>,
    );
    try {
      act(() => {
        (container.querySelector('[data-testid="user-menu-trigger-topbar"]') as HTMLButtonElement).click();
      });
      act(() => {
        (container.querySelector('[data-testid="user-menu-about-topbar"]') as HTMLButtonElement).click();
      });
      expect(onOpenAbout).toHaveBeenCalledTimes(1);

      act(() => {
        (container.querySelector('[data-testid="user-menu-trigger-sidebar"]') as HTMLButtonElement).click();
      });
      act(() => {
        (container.querySelector('[data-testid="user-menu-theme-sidebar"]') as HTMLButtonElement).click();
      });
      expect(onToggleTheme).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
    }
  });

  it('renders B20 AboutFasrunPage with AGPL-3.0 links, node compatibility, searchable licenses, and 0 serious/critical axe violations', async () => {
    const plugin = createIdentityWebPlugin({ getAboutData: () => SAMPLE_ABOUT });
    expect(plugin.id).toBe('fasrun.plugin.identity');
    expect(plugin.isBuiltIn).toBe(true);

    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AboutFasrunPage about={SAMPLE_ABOUT} />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('Fasrun 帆驭 Team');
      expect(container.textContent).toContain('AGPL-3.0-only');
      expect(container.textContent).toContain('https://fasrun.dev');
      expect(container.textContent).toContain('zhou-mbp.local');
      expect(container.textContent).toContain('需升级');
      expect(container.textContent).toContain('fastify');

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);

  it('renders C4 AdminMembersRolesPage with 5-step offboarding, directory sync, isolated service accounts, and 0 axe violations', async () => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminMembersRolesPage />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.querySelector('[role=tablist]')?.getAttribute('aria-label')).toBe('成员与角色');
      expect(container.textContent).toContain('周景行');

      const tabs = [...container.querySelectorAll<HTMLButtonElement>('[role=tab]')];
      expect(tabs.map((tab) => tab.firstChild?.textContent)).toEqual([
        '成员与部门',
        '团队管理',
        '角色与权限',
        '邀请与同步',
      ]);
      act(() => {
        tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      });
      expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');
      act(() => tabs[2]!.click());
      expect(container.querySelectorAll('.mi-tree section button')).toHaveLength(15);
      const search = container.querySelector<HTMLInputElement>('input[type=search]')!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', '不存在的角色与权限', search);
        search.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(container.textContent).toContain('没有符合条件的角色');
      act(() => {
        tabs[1]!.click();
      });
      expect(container.querySelector('.mi-team-grid h3')?.textContent).toContain('平台研发组');
      expect(container.querySelector('[role=tabpanel]')?.textContent).not.toContain('星河科技（组织级）');
      act(() => {
        tabs[0]!.click();
      });
      // Trigger 5-step offboarding on 顾星辰
      const gu = XINGHE_ORG_MEMBERS.find((m) => m.name === '顾星辰')!;
      act(() => {
        (container.querySelector(`[data-testid="c4-offboard-${gu.id}"]`) as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c4-offboarding-report"]')).not.toBeNull();
      expect(container.textContent).toContain('第 1 步');
      expect(container.textContent).toContain('第 5 步');

      expect(container.querySelector('[data-testid="c4-tab-service-accounts"]')).toBeNull();
      expect([...container.querySelectorAll('button')].some((b) => b.textContent?.startsWith('服务账号'))).toBe(false);
      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);

  it('renders C14/C15/C17/C18 platform settings pages with retention floor, staging gate, WAL failure alert, and 0 axe violations', async () => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <PlatformOrganizationsPage />
          <PlatformSettingsPage />
          <PlatformReleasesPage />
          <PlatformBackupsPage />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      // C15 retention floor validation (traces < 3 blocked)
      act(() => container.querySelector<HTMLButtonElement>('#tab-dataRetention')!.click());
      const tracesInput = container.querySelector('[data-testid="c15-retention-traces"]') as HTMLInputElement;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', '1', tracesInput);
        tracesInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
      act(() => {
        (container.querySelector('[data-testid="c15-save-retention-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c15-retention-error"]')?.textContent).toContain('下限');

      // C17 minor release 0.5.0 without staging acceptance -> blocked
      act(() => {
        (container.querySelector('[data-testid="c17-approve-0.5.0"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c17-gate-error"]')?.textContent).toContain('验证环境验收');

      // C17 minor release 0.4.3 WITH staging acceptance -> approved
      act(() => {
        (container.querySelector('[data-testid="c17-approve-0.4.3"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c17-status-0.4.3"]')?.textContent).toContain('已批准放行');

      // C18 WAL archive failure critical alert banner visible by default
      expect(container.querySelector('[data-testid="c18-backup-alert-banner"]')?.textContent).toContain('WAL');

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);
});

it('isolates provider inputs and permits disabling incomplete outgoing mail', async () => {
  const settings = {
    ...XINGHE_PLATFORM_SETTINGS,
    notificationChannels: {
      ...XINGHE_PLATFORM_SETTINGS.notificationChannels,
      emailEnabled: true,
      emailSmtpHost: 'smtp.example.test',
      emailProvider: 'smtp' as const,
      emailHttpEndpointUrl: 'https://gateway.example.test/mail',
    },
  };
  const save = vi.fn().mockResolvedValue(settings);
  const { container, unmount } = renderElement(
    <PlatformSettingsPage api={{ load: () => Promise.resolve(settings), save, test: () => Promise.resolve() }} />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const input = (name: string) => container.querySelector<HTMLInputElement>('input[name="' + name + '"]')!;
    act(() => container.querySelector<HTMLButtonElement>('#tab-notificationChannels')!.click());
    const form = input('enabled').form!;
    const mode = form.querySelector<HTMLElement>('[role=combobox]')!;
    expect(container.textContent).toContain('平台邮件服务');
    expect(container.querySelector('[name=feishuAppId]')).toBeNull();
    input('emailSmtpHost').value = 'local-edits.example.test';
    input('emailSmtpPassword').value = 'not-saved';
    act(() => mode.click());
    act(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
        .find((o) => o.textContent?.includes('HTTP'))!
        .click(),
    );
    expect(input('emailHttpEndpointUrl').value).toBe('https://gateway.example.test/mail');
    expect(input('emailHttpSecret').value).toBe('');
    input('emailHttpEndpointUrl').value = '';
    act(() => input('enabled').click());
    expect(input('emailHttpEndpointUrl').required).toBe(false);
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(save).toHaveBeenCalledWith({ notificationChannels: { emailProvider: 'http_api', emailEnabled: false } });
  } finally {
    unmount();
  }
});

it('reactivates a former member with the selected team and default role after a single-address conflict', async () => {
  const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (
    this: HTMLDialogElement,
  ) {
    if (this.open) throw new DOMException('Already open', 'InvalidStateError');
    this.open = true;
  });
  const write = vi
    .fn()
    .mockRejectedValueOnce(Object.assign(new Error('成员已离职'), { memberId: 'old' }))
    .mockResolvedValue({});
  const api = {
    orgId: 'org',
    write,
    refresh: vi.fn(),
    data: {
      canAdmin: true,
      teams: ['one', 'two'].map((id) => ({ id, name: id, slug: id, memberCount: 0, nodeCount: 0, repoCount: 0 })),
      members: [{ id: 'old', name: 'Old', email: 'old@example.org', status: 'deactivated', teams: [], roles: [] }],
      invitations: [],
      runs: [],
      links: [],
      accounts: [],
    },
  };
  const { container, unmount } = renderElement(<AdminMembersRolesPage liveDirectory={api} />);
  const click = async (text: string) =>
    act(async () => {
      const button = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
      expect(button, text).toBeDefined();
      button!.click();
      await Promise.resolve();
    });
  try {
    await click('邀请成员');
    const dialog = container.querySelector('[role=dialog]')!;
    act(() => {
      dialog.querySelector<HTMLButtonElement>('[aria-label=目标团队]')!.click();
    });
    act(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
        .find((el) => el.textContent?.includes('two'))!
        .click(),
    );
    await click('邮箱邀请');
    expect(dialog.textContent).toContain('邀请成员');
    const email = dialog.querySelector('textarea')!;
    expect(dialog.querySelector('label[for="invite-emails"]')?.textContent).toBe('邮箱');
    expect(email.required).toBe(true);
    expect(document.activeElement).toBe(email);
    expect(email.placeholder).toBe('可以输入多个邮箱，使用空格或回车分隔邮箱');
    expect(dialog.textContent).not.toContain('邀请邮箱 · 最多 100 人');
    act(() => {
      Reflect.set(HTMLTextAreaElement.prototype, 'value', 'old@example.org OLD@example.org\nold@example.org', email);
      email.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(dialog.querySelector('details,[name=roleCodes],[name=departmentId]')).toBeNull();
    await click('发送邀请');
    const grant = { teamIds: ['two'], roleCode: 'member', roleCodes: ['member'] };
    expect(write).toHaveBeenCalledWith('invitations', { source: 'email', emails: ['old@example.org'], ...grant });
    await click('重新激活');
    await click('确认重新激活');
    expect(write).toHaveBeenCalledWith('members/old/reactivate', grant);
    expect(container.querySelector('.om-receipts')?.textContent).toContain('已重新激活');
    expect(showModal).not.toHaveBeenCalled();
  } finally {
    unmount();
    showModal.mockRestore();
  }
});

it.each([false, true])('shows only permitted invitations and writes team/member changes (admin=%s)', async (admin) => {
  const write = vi.fn(() => Promise.resolve({ items: [] }));
  const api = {
    orgId: 'org',
    write,
    refresh: vi.fn(),
    data: {
      canAdmin: admin,
      teams: [{ id: 'tem', name: 'Core', slug: 'core', memberCount: 1, nodeCount: 0, repoCount: 0 }],
      members: [
        {
          id: 'mem',
          name: 'Alice',
          status: 'active',
          email: 'a@test.example',
          teams: [],
          roles: [
            { assignmentId: 'ras', scopeName: 'Core', roleCode: 'member' },
            { assignmentId: 'ras2', scopeName: 'Design', roleCode: 'member' },
            { assignmentId: 'owner', scopeName: 'node-1', roleCode: 'machine_owner' },
          ],
        },
        { id: 'old', name: 'Old', status: 'deactivated', email: 'b@test.example', teams: [], roles: [] },
      ],
      invitations: [
        {
          canManage: true,
          id: 'inv',
          email: 'x@test.example',
          status: 'pending' as const,
          source: 'email' as const,
          roleCode: 'viewer',
          maxUses: 1,
          usedCount: 0,
          teamIds: ['tem'],
          allowedDomains: [],
          expiresAt: '2027-01-01',
        },
      ],
      runs: [],
      accounts: [],
      links: [],
    },
  };
  const { container, unmount } = renderElement(<AdminMembersRolesPage liveDirectory={api} />);
  const click = async (text: string) => {
    const btn = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
    expect(btn, text).toBeDefined();
    await act(async () => {
      btn!.click();
      await Promise.resolve();
    });
  };
  try {
    const tabs = [...container.querySelectorAll<HTMLElement>('[role=tab]')];
    expect(tabs.map((tab) => tab.firstChild?.textContent)).toEqual([
      '成员与部门',
      '团队管理',
      '角色与权限',
      '邀请与同步',
    ]);
    expect(container.querySelector('.tm-tree h2')?.textContent).toBe('组织架构');
    await click('邀请与同步');
    expect(container.textContent?.includes('目录同步与关联')).toBe(admin);
    await click('成员与部门');
    await click('未分配团队');
    expect(container.querySelector('tbody')?.textContent).toContain('Alice');
    expect(container.querySelector('tbody')?.textContent).not.toContain('Old');
    await click('已停用成员');
    expect(container.querySelector('tbody')?.textContent).not.toContain('Alice');
    expect(container.querySelector('tbody')?.textContent).toContain('Old');
    await click('角色与权限');
    await click('普通成员');
    expect(container.querySelector('.mi-tree [aria-pressed=true]')?.textContent).toBe('普通成员1');
    const row = container.querySelector('tbody tr');
    expect(row?.textContent).toContain('Alice');
    expect(row?.textContent).toContain('Core');
    expect(row?.textContent).toContain('Design');
    expect(container.textContent?.includes('添加成员')).toBe(admin);
    if (admin) {
      await click('添加成员');
      expect(container.querySelector<HTMLSelectElement>('select[aria-label="追加角色"]')!.value).toBe('member');
      act(() => container.querySelector<HTMLInputElement>('[role=dialog] input[role=combobox]')!.click());
      act(() =>
        Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
          .find((el) => el.textContent?.includes('Alice'))!
          .click(),
      );
      await click('确认授角色');
      expect(write).toHaveBeenCalledWith(
        'roles/assign',
        expect.objectContaining({ memberId: 'mem', roleCode: 'member' }),
        undefined,
      );
      await click('节点所有人');
      expect(container.textContent).not.toContain('添加成员');
    }
    expect(container.querySelector('[role=tabpanel]')?.textContent).not.toContain('Old');
    await click('团队管理');
    expect(container.querySelector('[role=tabpanel]')?.textContent).toContain('Core');
    expect(container.textContent?.includes('新建团队')).toBe(admin);
    await click('成员与部门');
    await click('邀请成员');
    const checks = container.querySelector('[role=dialog]')!;
    expect(checks.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('链接邀请');
    expect(checks.querySelector('fieldset')).toBeNull();
    expect(checks.textContent).toContain('24 小时');
    expect(checks.textContent).toContain('50 人');
    await click('邮箱邀请');
    expect(checks.textContent).not.toContain('角色与部门设置');
    expect(checks.querySelector('details,[name=roleCodes],[name=departmentId]')).toBeNull();
    expect(container.querySelector('tbody')?.textContent).toContain('node-1节点所有人');
    expect(container.querySelector('[aria-label="撤销角色 节点所有人"]')).toBeNull();
    expect(checks.textContent).not.toContain('通讯录');
    expect(checks.querySelector('[aria-label=目录来源]')).toBeNull();
    await click('链接邀请');
    await click('生成链接');
    expect(write).toHaveBeenCalledWith(
      'invitations',
      expect.objectContaining({
        source: 'link',
        teamIds: ['tem'],
        roleCodes: ['member'],
        maxUses: 50,
        expiresInHours: 24,
      }),
    );
    act(() => checks.querySelector<HTMLButtonElement>('[aria-label=关闭邀请成员]')!.click());
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120000);
    try {
      Object.assign(api.data.invitations[0]!, { lastSentAt: new Date(Date.now()).toISOString() });
      await click('成员与部门');
      await click('待接受邀请');
      expect(container.textContent).toContain('60 秒后可重发');
      clock.mockReturnValue(Date.now() + 61000);
      await click('成员与部门');
      await click('待接受邀请');
    } finally {
      clock.mockRestore();
    }
    await click('重发邮件');
    expect(write).toHaveBeenCalledWith('invitations/inv/resend', {}, undefined);
    await click('撤销邀请');
    expect(container.querySelector('.fr-dialog[role=dialog]')?.textContent).toContain('x@test.example');
    expect(container.querySelector('.fr-drawer')).toBeNull();
    expect(
      container.querySelector('.fr-dialog footer button:last-child')?.getAttribute('data-fasrun-button-variant'),
    ).toBe('danger');
    await click('确认撤销邀请');
    expect(write).toHaveBeenCalledWith('invitations/inv/revoke', {}, undefined);
    if (admin) {
      await click('角色与权限');
      await click('普通成员');
      await click('授角色');
      const grantRole = container.querySelector<HTMLSelectElement>('select[aria-label="追加角色"]')!;
      checkRoleGroups(grantRole, true);
      const changeRole = (value: string) =>
        act(() => {
          grantRole.value = value;
          grantRole.dispatchEvent(new Event('change', { bubbles: true }));
        });
      const scope = () => container.querySelector<HTMLSelectElement>('select[name="scope"]')!;
      changeRole('org_admin');
      expect(scope().disabled).toBe(true);
      expect(scope().options).toHaveLength(1);
      changeRole('team_lead');
      expect(scope().value).toBe('tem');
      expect(scope().options).toHaveLength(1);
      changeRole('viewer');
      expect(scope().options).toHaveLength(2);
      changeRole('merge_approver');
      scope().value = 'tem';
      await click('确认授角色');
      expect(write).toHaveBeenCalledWith(
        'roles/assign',
        { memberId: 'mem', roleCode: 'merge_approver', scopeType: 'team', scopeRefId: 'tem' },
        undefined,
      );
      const previous = location.href;
      try {
        history.replaceState(null, '', '/admin/members?tab=teams&action=create');
        act(() => {
          window.dispatchEvent(new Event('fasrun:create-team'));
        });
        expect(container.querySelector('.fr-dialog > header')?.textContent).toContain('新建团队');
        expect(location.search).toBe('?tab=teams');
        act(() => container.querySelector<HTMLButtonElement>('.fr-dialog-close')!.click());
        await click('成员与部门');
      } finally {
        history.replaceState(null, '', previous);
      }
      await click('已停用成员');
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="管理 Old"]')!.click());
      await click('重新激活');
      await click('确认重新激活');
      await click('角色与权限');
      await click('普通成员');
      expect(write).toHaveBeenCalledWith('members/old/reactivate', expect.any(Object), undefined);
      await click('×');
      await click('确认撤销角色');
      expect(write).toHaveBeenCalledWith('roles/ras/revoke', {}, undefined);
      await click('团队管理');
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="编辑团队 Core"]')!.click());
      const field = document.querySelector<HTMLInputElement>('#edit-team [name=name]')!;
      expect(document.querySelector<HTMLButtonElement>('button[form=edit-team]')?.disabled).toBe(true);
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', 'New Core', field);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await click('确定');
      expect(write).toHaveBeenCalledWith('teams/tem', { name: 'New Core' }, 'PATCH');
      await click('新建团队');
      changeInput('.fr-dialog input[name=name]', '  New team  ');
      changeInput('.fr-dialog input[name=slug]', 'new');
      act(() => container.querySelector<HTMLInputElement>('.fr-dialog [aria-label=负责人]')!.click());
      act(() =>
        [...container.querySelectorAll<HTMLElement>('[role=option]')]
          .find((el) => el.textContent?.includes('Alice'))!
          .click(),
      );
      await click('确定');
      expect(write).toHaveBeenCalledWith('teams', { name: 'New team', slug: 'new', leadMemberId: 'mem' }, undefined);
    }
  } finally {
    unmount();
  }
});
it.each(['pending', 'expired', 'revoked'])('previews and redeems a %s invitation', async (status) => {
  const request = vi.fn((url: string) =>
    Promise.resolve(
      Response.json(
        url.endsWith('accept')
          ? { orgId: 'org' }
          : {
              organizationName: 'Core',
              teamNames: ['Dev'],
              roleCode: 'member',
              status,
              loginMethods: ['SSO'],
              allowedDomains: [],
            },
      ),
    ),
  );
  vi.stubGlobal('fetch', request);
  const { container, unmount } = renderElement(<InviteAcceptPage token="invite" />);
  try {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    if (status === 'pending') {
      expect(container.textContent).toContain(ROLE_LABELS_ZH.member);
      expect(container.textContent).toContain('企业单点登录');
      const name = container.querySelector<HTMLInputElement>('input[name=name]')!;
      expect(name.required).toBe(true);
      expect(name.placeholder).toBe('请输入您的真实姓名');
      name.value = '   ';
      act(() => {
        name.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      expect(container.textContent).toContain('请输入您的真实姓名');
      expect(request).toHaveBeenCalledOnce();
      name.value = ' 张三 ';
      request.mockResolvedValueOnce(Response.json({ detail: '当前浏览器已登录其他账号' }, { status: 403 }));
      await act(async () => {
        container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 5));
      });
      expect(container.textContent).toContain('当前浏览器已登录其他账号');
      expect(container.textContent).toContain('接受邀请');
      await act(async () => {
        container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(container.textContent).toContain('已加入 Core');
    } else expect(container.textContent).toContain(status === 'expired' ? '已过期' : '已撤销');
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});

it('applies organization provisioning, deactivation and archive receipts from the platform API', async () => {
  const organization = {
    orgId: 'org_live',
    slug: 'live',
    status: 'active' as const,
    name: 'Live',
    firstAdminEmail: 'admin@example.org',
    firstAdminMemberId: 'admin',
    initialMonthlyBudgetUsd: 900,
    maxPatDays: 90,
    deactivatedAt: null,
    archivedAt: null,
    retentionCleanupAfter: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  };
  const provision = vi.fn(() =>
    Promise.resolve({ organization, invitations: { items: [{ acceptUrl: '/invite/accept?token=fixture' }] } }),
  );
  const deactivate = vi.fn(() =>
    Promise.resolve({ organization: { ...organization, status: 'deactivated' as const } }),
  );
  const archive = vi.fn(() => Promise.resolve({ organization: { ...organization, status: 'archived' as const } }));
  const { container, unmount } = renderElement(
    <PlatformOrganizationsPage
      organizations={[]}
      onProvisionOrganization={provision}
      onDeactivateOrganization={deactivate}
      onArchiveOrganization={archive}
    />,
  );
  try {
    act(() => container.querySelector<HTMLButtonElement>('[data-testid=c14-open]')!.click());
    for (const [key, value] of Object.entries({
      'org-name': 'Live',
      'org-slug': 'live',
      'admin-name': 'Admin',
      'admin-email': 'admin@example.org',
    })) {
      const input = document.querySelector<HTMLInputElement>('[data-testid=c14-' + key + '-input]')!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', value, input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid=c14-provision-btn]')!.click();
      await Promise.resolve();
    });
    expect(provision).toHaveBeenCalledWith(expect.objectContaining({ slug: 'live', firstAdminName: 'Admin' }));
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid=c14-deactivate-live]')!.click();
      await Promise.resolve();
    });
    const copyRow = container.querySelector<HTMLInputElement>('input[aria-label^="首位管理员邀请链接"]')?.parentElement;
    expect(copyRow?.style.display).toBe('flex');
    expect(copyRow?.style.alignItems).toBe('center');
    expect(deactivate).not.toHaveBeenCalled();
    await act(async () => {
      [...document.querySelectorAll('button')].find((b) => b.textContent === '确认停用')!.click();
      await Promise.resolve();
    });
    expect(deactivate).toHaveBeenCalledWith('org_live');
    await act(async () => {
      [...container.querySelectorAll('button')].find((b) => b.textContent?.includes('归档组织'))!.click();
      await Promise.resolve();
    });
    expect(archive).not.toHaveBeenCalled();
    await act(async () => {
      [...document.querySelectorAll('button')].find((b) => b.textContent === '确认归档')!.click();
      await Promise.resolve();
    });
    expect(archive).toHaveBeenCalledWith('org_live');
    expect(container.textContent).toContain('已归档');
  } finally {
    unmount();
  }
});

it('manages real service account actions and falls back to manual one-time copying', async () => {
  const write = vi.fn((path: string) =>
    Promise.resolve({
      plaintextToken: path.endsWith('rotate') ? 'fresh-token' : path.endsWith('tokens') ? 'issued-token' : '',
    }),
  );
  const listTokens = vi.fn(() =>
    Promise.resolve([
      {
        id: 'token',
        orgId: 'org',
        serviceAccountId: 'a',
        tokenPrefix: 'tok',
        scopes: ['work.view'],
        expiresAt: '2027-01-01',
        revokedAt: null,
        lastUsedAt: null,
        createdAt: '',
        updatedAt: '',
        createdBy: 'me',
        version: 1,
      },
    ]),
  );
  const api = {
    write,
    orgId: 'org',
    refresh: vi.fn(),
    listTokens,
    data: {
      canAdmin: true,
      members: [],
      teams: [],
      invitations: [],
      runs: [],
      links: [],
      teamId: 't',
      accounts: [{ id: 'a', name: 'ci', scopeType: 'team', scopeRefId: 't' }],
    },
  };
  const { container, unmount } = renderElement(
    <AdminMembersRolesPage liveDirectory={api} initialView="invitations" canManageServiceAccounts />,
  );
  const click = async (text: string) =>
    act(async () => {
      const control = [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text));
      expect(control, text).toBeTruthy();
      control!.click();
      await Promise.resolve();
    });
  try {
    await click('邀请、同步与服务账号');
    await click('服务账号');
    container.querySelector<HTMLInputElement>('input[name="name"]')!.value = 'new';
    await click('创建服务账号');
    expect(write).toHaveBeenCalledWith(
      'service-accounts',
      expect.objectContaining({ name: 'new', scopeType: 'team', scopeRefId: 't' }),
    );
    await click('管理 Token');
    await click('签发 Token');
    expect(write).toHaveBeenCalledWith('service-accounts/a/tokens', expect.objectContaining({ expiresInDays: 90 }));
    await click('轮换 Token');
    await click('确认轮换');
    expect(write).toHaveBeenCalledWith('service-accounts/a/tokens/token/rotate', {});
    const input = container.querySelector<HTMLInputElement>('input[readonly]')!;
    expect(input.value).toBe('fresh-token');
    vi.stubGlobal('navigator', {});
    await click('复制 Token');
    expect(container.textContent).toContain('请手动复制');
    expect(input.selectionEnd).toBe(input.value.length);
    vi.unstubAllGlobals();
    await click('隐藏');
    expect(container.querySelector('input[readonly]')).toBeNull();
    await click('吊销 Token');
    await click('确认吊销');
    expect(write).toHaveBeenCalledWith('service-accounts/a/tokens/token/revoke', {});
    await click('停用服务账号');
    await click('确认停用');
    expect(write).toHaveBeenCalledWith('service-accounts/a/deactivate', {});
  } finally {
    vi.unstubAllGlobals();
    unmount();
  }
});
it('provides a retry action for a failed live directory request', () => {
  const retry = vi.fn();
  const { container, unmount } = renderElement(
    <AdminMembersRolesPage liveDirectory={null} directoryFailed retryDirectory={retry} />,
  );
  try {
    act(() => container.querySelector('button')!.click());
    expect(retry).toHaveBeenCalled();
  } finally {
    unmount();
  }
});

it('scopes the tree, resets checked rows on filtering and submits only versioned team memberships', async () => {
  const team = { id: 'team-a', name: '研发一队', slug: 'one', memberCount: 12, nodeCount: 0, repoCount: 0 };
  const data = {
    orgId: 'org',
    teamId: team.id,
    teams: [team],
    canAdmin: false,
    departments: [{ id: 'd1', name: '产品组' }],
    members: Array.from({ length: 12 }, (_, n) => ({
      id: 'm' + n,
      membershipId: 'link' + n,
      version: 3,
      protectedMember: n === 2,
      departmentId: n === 0 ? 'd1' : null,
      name: '同事' + n,
      groupNames: n === 0 ? ['项目组'] : [],
      email: n + '@test.example',
      status: 'active',
      teams: [team],
      roles: [],
    })),
    invitations: [
      {
        canManage: true,
        id: 'team-inv',
        email: 'invite@example.org',
        status: 'pending' as const,
        source: 'email' as const,
        roleCode: 'member',
        usedCount: 0,
        maxUses: 1,
        allowedDomains: [],
        teamIds: [team.id],
        expiresAt: '2027-01-01',
      },
    ],
    accounts: [],
    links: [],
    runs: [],
  };
  const api = {
    orgId: 'org',
    data,
    write: vi.fn().mockResolvedValue({}),
    refresh: vi.fn(),
  };
  const { container, unmount } = renderElement(<AdminMembersRolesPage liveDirectory={api} />);
  const button = (text: string) =>
    [...container.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text))!;
  try {
    expect(container.querySelector('.member-page-header h2')?.textContent).toBe('团队成员');
    expect([...container.querySelectorAll('.tm-scroll th')].map((n) => n.textContent).filter(Boolean)).toEqual([
      '用户名 (12)',
      '邮箱',
      '部门',
      '用户组',
    ]);
    expect(button('删除成员').disabled).toBe(true);
    expect(container.querySelector('[aria-label="快捷筛选"]')).not.toBeNull();
    expect(container.textContent).not.toContain('组织架构数据同步');
    const tree = container.querySelector('.tm-team-tree')!;
    expect([...tree.querySelectorAll('.tm-node')].map((row) => row.textContent)).toEqual([
      '研发一队(12)',
      '产品组(1)',
      '未分配部门(11)',
      '已禁用(0)',
      '未激活成员(1)',
    ]);
    expect(container.querySelector('[aria-label="更多管理"]')).toBeNull();
    act(() => tree.querySelector<HTMLButtonElement>('[aria-label="部门操作 产品组"]')!.click());
    expect([...tree.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent)).toEqual([
      '添加同级部门',
      '添加子部门',
      '添加成员',
      '设置部门信息',
      '删除',
    ]);
    await pressSync('添加成员');
    expect(document.querySelector('.team-picker')).toBeTruthy();
    await pressSync('取消');
    act(() => button('产品组(').click());
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    act(() => button('研发一队(').click());
    act(() => tree.querySelector<HTMLButtonElement>('[aria-label="收起团队"]')!.click());
    expect(tree.querySelectorAll('.tm-node')).toHaveLength(1);
    act(() => tree.querySelector<HTMLButtonElement>('[aria-label="展开团队"]')!.click());
    expect(container.querySelector('.mi-breadcrumb,.page-tabs-nav')).toBeNull();
    expect(container.textContent).not.toContain('批量操作已排除');
    expect(container.querySelector<HTMLInputElement>('[aria-label="选择 同事2"]')?.disabled).toBe(true);
    expect([...container.querySelectorAll('button')].filter((b) => b.textContent === '邀请成员')).toHaveLength(1);
    act(() => button('邀请记录').click());
    const records = container.querySelector('.om-records')!;
    expect(records.textContent).toContain('invite@example.org');
    expect(records.querySelector<HTMLButtonElement>('[aria-label=目标团队]')?.disabled).toBe(true);
    expect(records.querySelector('[aria-label=目标团队]')?.textContent).toContain(team.name);
    act(() => records.querySelector<HTMLButtonElement>('[aria-label=关闭邀请记录]')!.click());
    act(() => button('邀请成员').click());
    const locked = container.querySelector<HTMLButtonElement>('[role=dialog] [aria-label=目标团队]')!;
    expect(locked.textContent).toContain(team.name);
    expect(locked.disabled).toBe(true);
    act(() => container.querySelector<HTMLButtonElement>('[aria-label=关闭邀请成员]')!.click());
    expect(container.querySelector('.tm-tree h2')?.textContent).toBe('组织架构');
    expect(container.querySelector('.tm-rename')).toBeNull();
    expect(container.textContent).not.toContain('组织成员管理');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(11);
    act(() => button('下一页').click());
    expect(container.querySelector('tbody')?.textContent).toContain('同事11');
    act(() => container.querySelector<HTMLInputElement>('tbody input')!.click());
    expect(button('加入部门').disabled).toBe(false);
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="收起组织架构"]')!.click());
    expect(container.querySelector('.tm-tree')).toBeNull();
    const expand = container.querySelector<HTMLButtonElement>('.tm-main header [aria-label="展开组织架构"]')!;
    expect(expand.nextElementSibling?.textContent).toBe('研发一队的成员列表');
    expect(button('加入部门').disabled).toBe(false);
    act(() => expand.click());
    expect(container.querySelector('.tm-tree h2')?.textContent).toBe('组织架构');
    expect(container.querySelector('.tm-main header [aria-label="展开组织架构"]')).toBeNull();
    expect(container.querySelector('tbody')?.textContent).toContain('同事11');
    act(() => button('产品组').click());
    expect(button('加入部门').disabled).toBe(true);
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    act(() => container.querySelector<HTMLInputElement>('thead input')!.click());
    act(() => button('加入部门').click());
    await act(async () => {
      await Promise.resolve();
      container.querySelector<HTMLSelectElement>('[role=dialog] select')!.value = 'unassigned';
      button('确认分配').click();
    });
    expect(api.write).toHaveBeenCalledWith('teams/team-a/departments/assign', {
      departmentId: null,
      selection: [{ membershipId: 'link0', version: 3 }],
    });
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="团队操作"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[role=menuitem]')!.click());
    await act(async () => {
      await Promise.resolve();
      const field = container.querySelector<HTMLInputElement>('.department-form input[name=name]')!;
      expect(field.maxLength).toBe(255);
      field.value = ' 设计 ';
      button('确定').click();
    });
    expect(api.write).toHaveBeenLastCalledWith('teams/team-a/departments', {
      name: '设计',
      parentId: null,
      leadMemberId: null,
      sortOrder: 0,
    });
    expect(api.refresh).toHaveBeenCalledTimes(2);
    expect(container.querySelector('.tm-scroll tbody')?.textContent).toContain('项目组');
    act(() => container.querySelector<HTMLInputElement>('[aria-label="选择 同事0"]')!.click());
    await pressSync('删除成员');
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('组织账号');
    await pressSync('确认移出团队');
    expect(api.write).toHaveBeenLastCalledWith('teams/team-a/members/m0', {}, 'DELETE');
  } finally {
    unmount();
  }
});
it('drops selections and dialogs when switching team and organization directories', () => {
  const container = document.createElement('div'),
    root = createRoot(container);
  const render = (id: string | null) => {
    const team = { id: id ?? '', name: '同名团队', slug: 'one', memberCount: 1, nodeCount: 0, repoCount: 0 };
    const data = {
      orgId: 'org',
      teamId: id,
      teams: [team],
      canAdmin: true,
      departments: [],
      members: [
        {
          id: 'm',
          membershipId: 'link',
          version: 1,
          name: '成员' + id,
          email: 'a@example.test',
          status: 'active',
          teams: [team],
          roles: [],
        },
      ],
      invitations: [],
      accounts: [],
      links: [],
      runs: [],
    };
    const api = {
      orgId: 'org',
      data,
      write: vi.fn(),
      refresh: vi.fn(),
    };
    act(() => root.render(<AdminMembersRolesPage liveDirectory={api} />));
    return data;
  };
  try {
    render('A');
    expect(container.textContent).not.toContain('组织成员管理');
    render('B');

    expect(container.textContent).not.toContain('成员A');
    expect(container.textContent).toContain('成员B');
    act(() => container.querySelector<HTMLInputElement>('tbody input')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="团队操作"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('[role=menuitem]')!.click());
    expect(document.body.querySelector('[role=dialog]')).toBeTruthy();
    render('A');
    expect(document.body.querySelector('[role=dialog]')).toBeNull();
    expect(container.querySelector('.tm-batch')).toBeNull();
    render(null);
    expect(container.textContent).toContain('未分配团队');
    expect(container.querySelector('.tm-tree')).not.toBeNull();
  } finally {
    act(() => root.unmount());
  }
});

it('shows bootstrap identities until a real name is saved from the pencil', async () => {
  const team = { id: 'a', name: '研发', slug: 'a', memberCount: 7, nodeCount: 0, repoCount: 0 };
  const data: DirectoryData = {
    orgId: 'org',
    teamId: team.id,
    teams: [team],
    canAdmin: true,
    departments: [],
    invitations: [],
    accounts: [],
    links: [],
    runs: [],
    members: [
      ['研发负责人', 'team_lead'],
      ['普通成员', '***'],
      ['林夏', 'lin'],
      ['研发成员', 'member'],
      ['只读成员', 'viewer'],
      ['组织管理员', 'org_admin'],
      ['', 'platform_admin'],
    ].map(([name, email], i) => ({
      id: 'user' + i,
      name: name!,
      email: email + '@test.example',
      membershipId: 'link' + i,
      suspended: i === 6,
      memberVersion: 7,
      version: 2,
      status: 'active',
      teams: [team],
      roles:
        i === 5
          ? []
          : [
              {
                assignmentId: 'r' + i,
                roleCode: i === 0 ? 'team_lead' : i === 4 ? 'viewer' : 'member',
                scopeName: team.name,
              },
            ],
    })),
  };
  const api = {
    actorId: 'user0',
    refreshScopes: vi.fn(),
    orgId: 'org',
    data,
    write: vi.fn().mockResolvedValue({}),
    refresh: vi.fn(),
  };
  const { container, unmount } = renderElement(<AdminMembersRolesPage liveDirectory={api} />);
  try {
    expect([...container.querySelectorAll('.tm-person .tm-open-person')].map((e) => e.textContent)).toEqual([
      '研发负责人',
      '普通成员',
      '林夏',
      '研发成员',
      '只读成员',
      '组织管理员',
      '待完善姓名',
    ]);
    const avatars = container.querySelectorAll('.tm-person [data-user-avatar=compact]');
    expect(avatars[0]?.textContent).toBe('人');
    expect(avatars[1]?.textContent).toBe('员');
    expect(avatars[2]?.textContent).toBe('夏');
    expect(container.querySelector('.tm-person small')?.textContent).toBe('团队负责人');
    const disabled = container.querySelector('tbody tr:last-child')!;
    expect(disabled.querySelector('small')?.textContent).toBe('已禁用');
    expect(disabled.querySelector<HTMLInputElement>('input[type=checkbox]')?.disabled).toBe(true);
    act(() => container.querySelector<HTMLButtonElement>('.tm-rename')!.click());
    expect(container.querySelector('[role=dialog]')?.textContent).toContain('编辑姓名');
    const field = container.querySelector<HTMLInputElement>('[role=dialog] input[name=name]')!;
    expect(field.value).toBe('');
    expect(field.placeholder).toBe('研发负责人');
    const submit = async (name: string) => {
      await act(async () => {
        field.value = name;
        container.querySelector<HTMLButtonElement>('[role=dialog] [type=submit]')!.click();
        await Promise.resolve();
      });
    };
    await submit('团队负责人');
    expect(api.write).not.toHaveBeenCalled();
    expect(container.querySelector('[role=alert]')?.textContent).toContain('姓名');
    await submit(' 赵宁 ');
    expect(api.write).toHaveBeenCalledWith(
      'teams/a/members/user0/name',
      { name: '赵宁', membershipId: 'link0', memberVersion: 7 },
      'PATCH',
    );
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(api.refreshScopes).toHaveBeenCalledOnce();
    expect(container.querySelectorAll('.tm-scroll tbody td:nth-child(3)')[1]?.textContent).toContain(
      '***@test.example',
    );
    expect(container.querySelector('[role=dialog]')).toBeNull();
  } finally {
    unmount();
  }
});

it('runs department actions against the selected branch and preserves existing primary assignments', async () => {
  const team = { id: 't', name: '研发团队', slug: 'dev', memberCount: 1, nodeCount: 0, repoCount: 0 };
  const data = {
    orgId: 'o',
    teamId: 't',
    teams: [team],
    canAdmin: true,
    departments: [
      { id: 'a', name: '技术部' },
      { id: 'b', name: '测试组', parentId: 'a' },
    ],
    members: [
      {
        id: 'm',
        name: '林夏',
        email: 'lin@example.org',
        membershipId: 'link',
        version: 2,
        status: 'active',
        teams: [team],
        roles: [],
        departmentId: 'a',
      },
    ],
    invitations: [],
    runs: [],
    accounts: [],
    links: [],
  };
  const api = { orgId: 'o', data, write: vi.fn().mockResolvedValue({}), refresh: vi.fn() };
  const { container, unmount } = renderElement(<AdminMembersRolesPage liveDirectory={api} />);
  async function menu(label: string) {
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="部门操作 测试组"]')!.click());
    await pressSync(label);
  }
  const base = 'teams/t/departments';
  try {
    for (const [label, parentId] of [
      ['添加同级部门', 'a'],
      ['添加子部门', 'b'],
    ] as const) {
      await menu(label);
      changeInput('.department-form input[name=name]', '新部门');
      await pressSync('确定');
      expect(api.write).toHaveBeenLastCalledWith(base, { parentId, name: '新部门', leadMemberId: null, sortOrder: 0 });
    }
    await menu('设置部门信息');
    changeInput('.department-form input[name=name]', '质量组');
    await pressSync('确定');
    expect(api.write).toHaveBeenLastCalledWith(
      base + '/b',
      { parentId: 'a', name: '质量组', leadMemberId: null, sortOrder: 0 },
      'PATCH',
    );
    await menu('添加成员');
    act(() => container.querySelector<HTMLInputElement>('[aria-label="选择技术部"]')!.click());
    await pressSync('确定');
    expect(api.write).toHaveBeenLastCalledWith(base + '/assign', {
      departmentId: 'b',
      append: true,
      selection: [{ membershipId: 'link', version: 2 }],
    });
    await menu('删除');
    expect(api.write).toHaveBeenCalledTimes(4);
    await pressSync('确认删除');
    expect(api.write).toHaveBeenLastCalledWith(base + '/b', {}, 'DELETE');
  } finally {
    unmount();
  }
});
it('adds unique members across department and group tabs and targets the correct sidebar group', async () => {
  const data = {
    teamId: 't',
    items: [
      { id: 'g', name: '外包', memberIds: ['c'] },
      { id: 'h', name: '评审', memberIds: ['a', 'b'] },
    ],
    departments: [
      { id: 'parent', name: '技术部' },
      { id: 'd', parentId: 'parent', name: '前端' },
    ],
    people: [
      { id: 'a', name: '林夏', departmentId: 'd', email: 'lin@test.org' },
      { id: 'b', name: '小李', email: 'li@test.org' },
      { id: 'c', name: '小陈', email: 'chen@test.org' },
    ],
  };
  const api = { read: vi.fn().mockResolvedValue(data), write: vi.fn().mockResolvedValue({}) };
  const { container, unmount } = renderElement(<TeamUserGroups teamName="研发" teamId="t" api={api} />);
  const click = (label: string) =>
    act(() => container.querySelector<HTMLElement>('[aria-label="' + label + '"]')!.click());
  try {
    await act(async () => {
      await Promise.resolve();
    });
    await pressSync('添加成员');
    changeInput('.team-picker input[type=search]', 'lin@test');
    expect(container.querySelector('.picker-person-name')?.textContent).toBe('林夏');
    expect(container.querySelector('.picker-tree [data-user-avatar=option]')?.textContent).toBe('夏');
    expect(container.querySelector('.picker-person-email')?.textContent).toBe('(lin@test.org)');
    click('选择技术部');
    await pressSync('用户组');
    expect(container.querySelector('.picker-tree')?.textContent).not.toContain('研发');
    expect(container.querySelector('.picker-tree > .picker-folder')?.textContent).toContain('外包');
    expect(container.querySelector<HTMLInputElement>('[aria-label="选择外包"]')?.disabled).toBe(true);
    expect(container.querySelector('[aria-label="展开外包"]')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('[aria-label="选择评审"]')?.indeterminate).toBe(true);
    click('选择评审');
    expect(container.querySelectorAll('.picker-selected>div')).toHaveLength(2);
    expect(container.querySelector('.picker-selected')?.textContent).not.toContain('小陈');
    await pressSync('确定');
    expect(api.write).toHaveBeenLastCalledWith('teams/t/user-groups/g', { add: ['a', 'b'] }, 'PATCH');
    click('用户组操作 评审');
    await pressSync('重命名');
    changeInput('[role=dialog] input', '终审');
    await pressSync('确定');
    expect(api.write).toHaveBeenLastCalledWith('teams/t/user-groups/h', { name: '终审' }, 'PATCH');
    changeInput('[aria-label="搜索用户组"]', '外包');
    expect(container.querySelectorAll('.team-group-row')).toHaveLength(1);
    click('用户组操作 外包');
    await pressSync('删除');
    expect(container.querySelector('[role=dialog]')?.textContent).toContain('外包');
    await pressSync('删除');
    expect(api.write).toHaveBeenLastCalledWith('teams/t/user-groups/g', {}, 'DELETE');
  } finally {
    unmount();
  }
});
it('keeps filters while editing team profiles and confirms resets and removal', async () => {
  const team = { id: 't', name: '技术团队', slug: 'dev', memberCount: 1, repoCount: 0, nodeCount: 0 };
  const member = {
    id: 'm',
    name: '林夏',
    email: 'lin@example.org',
    version: 3,
    memberVersion: 1,
    membershipId: 'link',
    employeeNumber: 'EMP-42',
    canResetPassword: true,
    teams: [team],
    roles: [],
    status: 'active',
  };
  const data = {
    orgId: 'o',
    teamId: 't',
    canAdmin: true,
    members: [member],
    teams: [team],
    departments: [{ id: 'd', name: '研发' }],
    invitations: [],
    accounts: [],
    links: [],
    runs: [],
  };
  const api = { data, orgId: 'o', write: vi.fn().mockResolvedValue({ version: 4 }), refresh: vi.fn() };
  const { container, unmount } = renderElement(<AdminMembersRolesPage liveDirectory={api} />);
  try {
    changeInput('[aria-label="搜索成员"]', 'EMP-42');
    act(() => container.querySelector<HTMLTableRowElement>('tbody tr')!.click());
    expect(container.querySelector('.tm-detail h3')?.textContent).toBe('林夏');
    changeInput('#tm-company', '研发公司');
    act(() => container.querySelector<HTMLInputElement>('.tm-department-picker input')!.click());
    await pressSync('更新信息');
    expect(api.write).toHaveBeenCalledWith(
      'teams/t/members/m/profile',
      {
        version: 3,
        membershipId: 'link',
        companyName: '研发公司',
        employeeNumber: 'EMP-42',
        departments: { primary: 'd', secondary: [] },
      },
      'PATCH',
    );
    await pressSync('重置系统登录密码');
    expect(api.write).toHaveBeenCalledTimes(1);
    await pressSync('发送重置邮件');
    expect(api.write).toHaveBeenLastCalledWith('teams/t/members/m/password-reset', {});
    await pressSync('删除');
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('组织账号');
    await pressSync('取消');
    await pressSync('技术团队的成员列表');
    expect(container.querySelector<HTMLInputElement>('[aria-label="搜索成员"]')?.value).toBe('EMP-42');
  } finally {
    unmount();
  }
});
it('filters nested departments and saves the combined team roles from the member drawer', async () => {
  const team = { id: 'tt', name: '研发团队', slug: 'dev', memberCount: 1, repoCount: 0, nodeCount: 0 };
  const data = {
    orgId: 'o',
    teamId: team.id,
    teams: [team],
    canAdmin: true,
    departments: [
      { id: 'a', name: '研发' },
      { id: 'b', parentId: 'a', name: '前端' },
    ],
    members: [
      {
        id: 'm',
        name: '林夏',
        email: 'lin@test.example',
        membershipId: 'link',
        version: 1,
        departmentId: 'b',
        primaryDepartmentId: 'b',
        status: 'active',
        teams: [team],
        roles: [
          { assignmentId: 'r', scopeType: 'team', scopeRefId: 'tt', scopeName: team.name, roleCode: 'member' },
          {
            source: 'group' as const,
            groupName: '架构评审组',
            assignmentId: 'g',
            scopeType: 'team',
            scopeRefId: 'tt',
            scopeName: team.name,
            roleCode: 'member',
          },
        ],
      },
    ],
    invitations: [],
    runs: [],
    accounts: [],
    links: [],
  };
  const api = {
    orgId: 'o',
    write: vi.fn().mockResolvedValue({}),
    refresh: vi.fn(),
    data,
  };
  const { container, unmount, rerender } = renderElement(<AdminMembersRolesPage liveDirectory={api} />);
  try {
    const btn = (label: string) => container.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')!;
    expect(container.querySelector('tbody tr td:last-child')?.textContent).toBe('架构评审组');
    act(() => btn('收起研发').click());
    expect(container.querySelector('.tm-tree')?.textContent).not.toContain('前端');
    act(() => btn('展开研发').click());
    act(() =>
      [...container.querySelectorAll<HTMLButtonElement>('.tm-tree button')]
        .find((b) => b.textContent?.includes('前端'))!
        .click(),
    );
    expect(container.querySelector('tbody')?.textContent).toContain('林夏');
    act(() => container.querySelector<HTMLTableRowElement>('tbody tr')!.click());
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(container.querySelector('.tm-detail nav')?.textContent).toContain('研发团队的成员列表');
    await pressSync('权限与交接');
    const dialog = document.querySelector('[role=dialog]')!;
    expect(dialog.closest('.member-directory')).toBeNull();
    expect(dialog.querySelector('[title*="前往用户组"]')?.textContent).toContain('组：架构评审组');
    expect(dialog.closest('[data-fasrun-theme-root]')).toBeTruthy();
    act(() => dialog.querySelector<HTMLInputElement>('input[name=roleCodes][value=merge_approver]')!.click());
    await act(async () => {
      [...dialog.querySelectorAll('button')].find((b) => b.textContent === '保存角色')!.click();
      await Promise.resolve();
    });
    expect(api.write).toHaveBeenCalledWith(
      'members/m/roles',
      { scopeType: 'team', scopeRefId: team.id, roleCodes: ['member', 'merge_approver'] },
      'PUT',
    );
    const person = data.members[0]!;
    // Server refresh brings in an additional grant. Saving again must preserve it.
    const refreshed = {
      ...person,
      version: 2,
      roles: [
        ...person.roles,
        ...['merge_approver', 'design_reviewer'].map((roleCode) => ({
          ...person.roles[0]!,
          roleCode,
          assignmentId: roleCode,
        })),
      ],
    };
    rerender(<AdminMembersRolesPage liveDirectory={{ ...api, data: { ...data, members: [refreshed] } }} />);
    const updated = document.querySelector('[role=dialog]')!;
    expect(updated.querySelector<HTMLInputElement>('input[value=design_reviewer]')!.checked).toBe(true);
    act(() => updated.querySelector<HTMLInputElement>('input[value=merge_approver]')!.click());
    await act(async () => {
      [...updated.querySelectorAll('button')].find((b) => b.textContent === '保存角色')!.click();
      await Promise.resolve();
    });
    expect(api.write).toHaveBeenLastCalledWith(
      'members/m/roles',
      { scopeType: 'team', scopeRefId: team.id, roleCodes: ['member', 'design_reviewer'] },
      'PUT',
    );
  } finally {
    unmount();
  }
});
it('shows platform roles on the second tab and protects the last administrator', async () => {
  const readRoles = vi.fn().mockResolvedValue({
    members: [{ id: 'a', name: '林夏', email: 'lin@test.example' }],
    items: [{ id: 'r', memberId: 'a', roleCode: 'platform_admin' }],
  });
  const { container, unmount } = renderElement(<PlatformOrganizationsPage readRoles={readRoles} />);
  try {
    await act(async () => {
      container.querySelectorAll<HTMLButtonElement>('[role=tab]')[1]!.click();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('平台管理员与平台审计员互斥');
    expect(container.textContent).toContain('林夏');
    expect([...container.querySelectorAll('button')].find((b) => b.textContent?.includes('撤销'))?.disabled).toBe(true);
  } finally {
    unmount();
  }
});

it('keeps two team branches independent and sends department edits to the selected team', async () => {
  const teams = ['A', 'B'].map((id) => ({
    id,
    name: '团队' + id,
    slug: id,
    memberCount: 1,
    repoCount: 0,
    nodeCount: 0,
  }));
  const data: DirectoryData = {
    teamId: null,
    canAdmin: true,
    teams,
    departments: teams.flatMap((t) => [
      { teamId: t.id, id: 'parent' + t.id, name: '部门' + t.id },
      { teamId: t.id, id: 'child' + t.id, name: '小组' + t.id, parentId: 'parent' + t.id },
    ]),
    members: [
      {
        id: 'u',
        email: 'member@example.org',
        name: '测试成员',
        status: 'active',
        teams: teams.map((t) => ({
          ...t,
          membershipId: 'm' + t.id,
          version: 1,
          memberVersion: 1,
          primaryDepartmentId: 'child' + t.id,
        })),
        roles: [{ roleCode: 'member', scopeName: '团队B', scopeType: 'team', scopeRefId: 'B', assignmentId: 'r' }],
      },
    ],
    accounts: [],
    runs: [],
    links: [],
    invitations: [],
  };
  const write = vi.fn().mockResolvedValue({});
  const { container, unmount } = renderElement(
    <AdminMembersRolesPage orgName="示例组织" liveDirectory={{ orgId: 'org', data, write, refresh: vi.fn() }} />,
  );
  try {
    const tree = container.querySelector('.tm-tree')!;
    expect(tree.textContent).toContain('部门A(1)');
    expect(tree.textContent).toContain('小组B(1)');
    act(() => tree.querySelector<HTMLButtonElement>('[aria-label="收起团队A"]')!.click());
    expect(tree.textContent).not.toContain('小组A');
    expect(tree.textContent).toContain('小组B');
    act(() => tree.querySelector<HTMLButtonElement>('[aria-label="添加子部门 部门B"]')!.click());
    const form = container.querySelector<HTMLFormElement>('form.department-form')!;
    form.querySelector<HTMLInputElement>('input[name=name]')!.value = '新组';
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
    expect(write.mock.calls[0]?.[0]).toBe('teams/B/departments');
    expect(write.mock.calls[0]?.[1]).toMatchObject({ parentId: 'parentB' });
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="管理 测试成员"]')!.click());
    expect(container.querySelector('.mi.tm-editor .tm-badges')?.textContent).toContain('普通成员');
    expect(container.querySelector('.mi.tm-editor')?.classList.contains(members['editor']!)).toBe(true);
    const css = readFileSync(import.meta.dirname + '/Members.module.css', 'utf8');
    expect(css).toMatch(/:is\(\.directory,\s*\.editor\)\s+:global\(\.tm-badges\)\s*\{[^}]*flex-wrap:\s*wrap/);
  } finally {
    unmount();
  }
});

it.each(['org_admin', 'org_auditor', 'security_admin', 'budget_admin', 'env_template_admin', 'operator'] as const)(
  'adds %s immediately on selection and protects the system administrator',
  async (role) => {
    const write = vi.fn().mockResolvedValue({});
    const entry = {
      orgId: 'org_a',
      actorId: 'me',
      orgName: '星河',
      api: {
        read: async <T,>() =>
          Promise.resolve({
            canAdmin: true,
            items: [
              {
                id: 'me',
                name: '小林',
                email: 'me@org.test',
                status: 'active',
                roles: [
                  {
                    systemDefault: true,
                    scopeType: 'organization',
                    scopeRefId: 'org_a',
                    roleCode: 'org_admin',
                    assignmentId: 'ra1',
                  },
                ],
              },
              { id: 'other', name: '王明', email: 'wm@org.test', status: 'active', roles: [] },
              { id: 'left', name: '已停用', email: 'left@org.test', status: 'deactivated', roles: [] },
            ],
          } as T),
        write,
      },
    };
    const { container, unmount } = renderElement(<OrganizationPermissions {...entry} />);
    try {
      await act(async () => {
        await Promise.resolve();
      });
      expect(container.textContent).toContain('系统默认');
      expect(container.querySelector('[aria-label="撤销小林的组织管理员权限"]')).toBeNull();
      const input = container.querySelector<HTMLInputElement>(
        '[role=combobox][aria-label="添加' + ROLE_LABELS_ZH[role] + '"]',
      )!;
      act(() => input.click());
      const options = container.querySelectorAll<HTMLElement>('[role=option]');
      const names = [...options].map((o) => o.querySelector('.fr-member-name')?.textContent);
      const excludesAdmin = ['org_admin', 'org_auditor', 'operator'].includes(role);
      expect(names).toEqual(excludesAdmin ? ['王明'] : ['小林', '王明']);
      expect(container.querySelector('.fr-select-heading')?.textContent).toBe('成员');
      const other = options[names.indexOf('王明')]!;
      expect(other.querySelector('[data-user-avatar=option]')?.textContent).toBe('王');
      expect(other.querySelector('.fr-member-email')?.textContent).toBe('(wm@org.test)');
      await act(async () => {
        other.click();
        await Promise.resolve();
      });
      expect(document.querySelector('[role=dialog]')).toBeNull();
      expect(write).toHaveBeenCalledTimes(1);
      expect(write).toHaveBeenCalledWith('roles/assign-batch', {
        memberIds: ['other'],
        scopeType: 'organization',
        scopeRefId: 'org_a',
        roleCodes: [role],
      });
    } finally {
      unmount();
    }
  },
);

it('filters organization invitation records in a dialog and opens the accepted member by ID', () => {
  const base = {
    canManage: true,
    teamIds: ['core'],
    invitedBy: 'lead',
    source: 'email' as const,
    status: 'pending' as const,
    roleCode: 'member',
    usedCount: 0,
    maxUses: 1,
    allowedDomains: [],
    createdAt: '2026-06-10T09:00:00Z',
    expiresAt: '2026-06-17T09:00:00Z',
  };
  const data: DirectoryData = {
    canAdmin: true,
    links: [],
    accounts: [],
    runs: [],
    teams: ['core', 'dev'].map((id) => ({ id, slug: id, name: id, memberCount: 0, nodeCount: 0, repoCount: 0 })),
    members: ['lead', 'joined'].map((id) => ({
      id,
      name: id,
      email: id + '@example.org',
      status: 'active',
      teams: [],
      roles: [],
    })),
    invitations: [
      { ...base, id: '1', email: 'former@example.org', status: 'accepted', acceptedMemberId: 'joined' },
      { ...base, id: '2', email: 'pending@example.org' },
      { ...base, id: '3', email: 'elsewhere@example.org', teamIds: ['dev'] },
      { ...base, id: '4', email: null, source: 'link', maxUses: 10, usedCount: 2 },
    ],
  };
  const api = { data, orgId: 'org', refresh: vi.fn(), write: vi.fn() };
  const { container, unmount } = renderElement(<AdminMembersRolesPage organizationDirectory liveDirectory={api} />);
  const click = (s: string, name?: string) =>
    act(() => {
      const el = [...container.querySelectorAll<HTMLElement>(s)].find((e) => !name || e.textContent === name);
      expect(el, name ?? s).toBeDefined();
      el!.click();
    });
  try {
    click('button', '邀请记录');
    const modal = container.querySelector('.om-records')!;
    expect(modal.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(modal.querySelector('tbody')?.textContent).toContain('lead');
    click('.om-records button[aria-label=目标团队]');
    click('[role=option]', 'core');
    expect(modal.querySelectorAll('tbody tr')).toHaveLength(2);
    click('.om-records button', '撤销邀请');
    expect(container.querySelectorAll('.fr-dialog[role=dialog]')).toHaveLength(2);
    expect(container.querySelector('.fr-dialog:not(.om-records)')?.textContent).toContain('pending@example.org');
    click('.fr-dialog:not(.om-records) button', '取消');
    expect(api.write).not.toHaveBeenCalled();
    expect(container.querySelector('.om-records')).toBe(modal);
    expect(modal.querySelectorAll('tbody tr')).toHaveLength(2);
    click('.om-records button[aria-label=状态]');
    click('[role=option]', '已加入');
    expect(modal.querySelectorAll('tbody tr')).toHaveLength(1);
    click('[role=tab]', '链接邀请记录');
    expect(modal.querySelector('tbody')?.textContent).toContain('2 / 10');
    click('[role=tab]', '邮箱邀请记录');
    click('button', '查看成员详情');
    expect(container.querySelector('.om-records')).toBeNull();
    expect(container.querySelector('.om-profile')?.textContent).toContain('joined@example.org');
    expect(container.querySelector('.om-detail nav')?.textContent).toContain('成员详情');
    click('.om-detail nav button');
    expect(container.querySelector('.om-list')).toBeTruthy();
  } finally {
    unmount();
  }
});

it('loads failed deliveries only in Feishu details and retries only the selected delivery', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce({ accountProviders: { feishu: true } })
    .mockResolvedValueOnce({
      items: [
        {
          id: 'mail/1',
          channel: 'feishu',
          recipientMemberId: 'mem_123',
          recipientName: '远洋',
          updatedAt: '2026-01-01',
          attempts: 4,
          lastError: 'HTTP 503',
        },
      ],
    })
    .mockResolvedValue({ items: [] });
  const write = vi.fn().mockRejectedValueOnce(Error()).mockResolvedValue({});
  const { container, unmount } = renderElement(
    <OrganizationAccounts orgId="org" orgName="组织" actorId="admin" api={{ read, write, refreshScopes: vi.fn() }} />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.textContent).not.toMatch(/SCIM|目录同步与关联/);
    expect(container.querySelector('.oa-failures')).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    await pressSync('查看详情');
    expect(container.querySelector('.oa-detail .oa-failures')?.textContent).toContain('飞书投递失败记录');
    const retry = container.querySelector<HTMLButtonElement>('.oa-failure button')!;
    expect(container.querySelector('.oa-failure')?.textContent).toContain('HTTP 503');
    expect(container.querySelector('.oa-failure small')?.textContent).toContain('远洋');
    expect(container.querySelector('.oa-failure')?.textContent).not.toContain('mem_123');
    await act(async () => {
      await Promise.resolve();
      retry.click();
    });
    expect(container.textContent).toContain('重新投递失败');
    await act(async () => {
      await Promise.resolve();
      retry.click();
    });
    expect(write).toHaveBeenCalledWith('notification-outbox/mail%2F1/retry', {});
    expect(container.querySelector('.oa-failure')).toBeNull();
    expect(container.textContent).toContain('暂无失败');
    await pressSync('返回账号集成列表');
    expect(container.querySelector('.oa-failures')).toBeNull();
  } finally {
    unmount();
  }
});

it('shows six organization groups directly and excludes default special roles from their pickers', async () => {
  const person = (name: string, ...roles: string[]) => ({
    id: name,
    name,
    email: name + '@example.test',
    status: 'active',
    roles: roles.map((roleCode) => ({
      scopeType: 'organization',
      scopeRefId: 'org',
      roleCode,
      assignmentId: name + '-' + roleCode,
    })),
  });
  const read = vi.fn().mockResolvedValue({
    canAdmin: true,
    items: [
      person('林', 'org_admin'),
      person('陈', 'security_admin'),
      person('张', 'operator', 'org_admin'),
      person('王', 'org_auditor', 'security_admin'),
      person('周'),
    ],
  });
  const write = vi.fn().mockResolvedValue({});
  const { container, unmount } = renderElement(
    <OrganizationPermissions orgId="org" actorId="me" orgName="组织" api={{ read, write }} />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith('members', expect.any(AbortSignal));
    expect(container.textContent).not.toMatch(/权限矩阵|治理角色/);
    expect(container.querySelector('nav, [role=tablist], table')).toBeNull();
    const groups = [...container.querySelectorAll('.org-grant')];
    expect(groups.map((g) => g.querySelector('h3')?.textContent)).toEqual([
      '组织管理员',
      '「系统日志」审计员',
      '安全管理员',
      '预算管理员',
      '环境模板管理员',
      '运维人员',
    ]);
    expect(
      groups.map((g) =>
        [...g.querySelectorAll('small')]
          .filter((b) => b.textContent === '特殊角色')
          .map((b) => b.parentElement?.textContent),
      ),
    ).toEqual([[], ['组织管理员特殊角色', '安全管理员特殊角色'], [], [], [], ['组织管理员特殊角色']]);
    for (const [group, expected] of [
      [groups[1], ['周']],
      [groups[5], ['陈', '王', '周']],
    ] as const) {
      const input = group!.querySelector<HTMLInputElement>('[role=combobox]')!;
      act(() => input.click());
      expect([...container.querySelectorAll('.fr-member-name')].map((el) => el.textContent)).toEqual(expected);
      act(() => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
    }
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="撤销张的运维人员权限"]')!.click());
    const dialog = document.querySelector('[role=dialog]')!;
    expect(dialog.textContent).toContain('仍通过组织管理员拥有运维权限');
    expect(write).not.toHaveBeenCalled();
    await act(async () => {
      [...dialog.querySelectorAll('button')].find((b) => b.textContent === '确认撤销')!.click();
      await Promise.resolve();
    });
    expect(write).toHaveBeenCalledWith('roles/' + encodeURIComponent('张-operator') + '/revoke', {});
    expect(groups[5]?.querySelector('[title="张"]')).toBeNull();
    const picker = groups[5]!.querySelector<HTMLInputElement>('[role=combobox]')!;
    write.mockResolvedValueOnce({
      roles: [
        { id: 'other', memberId: '周', roleCode: 'org_auditor', scopeType: 'organization', scopeRefId: 'org' },
        { id: 'grant/2', memberId: '周', roleCode: 'operator', scopeType: 'organization', scopeRefId: 'org' },
      ],
    });
    act(() => picker.click());
    await act(async () => {
      Array.from(container.querySelectorAll<HTMLElement>('.fr-member-name'))
        .find((el) => el.textContent === '周')!
        .click();
      await Promise.resolve();
    });
    expect(write).toHaveBeenLastCalledWith('roles/assign-batch', {
      memberIds: ['周'],
      roleCodes: ['operator'],
      scopeType: 'organization',
      scopeRefId: 'org',
    });
    expect(groups[5]?.querySelector('[title="周"]')).not.toBeNull();
    expect(container.querySelectorAll('.org-grant')[5]?.querySelector('[role=combobox]')).toBe(picker);
    act(() => picker.click());
    expect([...container.querySelectorAll('.fr-member-name')].map((el) => el.textContent)).not.toContain('周');
    act(() => {
      picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="撤销周的运维人员权限"]')!.click());
    await pressSync('确认撤销');
    expect(write).toHaveBeenLastCalledWith('roles/grant%2F2/revoke', {});
    expect(groups[5]?.querySelector('[title="周"]')).toBeNull();

    // An organization admin can still be assigned unrelated roles after receiving budget access.
    write.mockResolvedValueOnce({
      roles: [
        { id: '林-org_admin', memberId: '林', roleCode: 'org_admin', scopeType: 'organization', scopeRefId: 'org' },
        {
          id: '林-budget_admin',
          memberId: '林',
          roleCode: 'budget_admin',
          scopeType: 'organization',
          scopeRefId: 'org',
        },
      ],
    });
    act(() => groups[3]!.querySelector<HTMLInputElement>('[role=combobox]')!.click());
    await act(async () => {
      groups[3]!.querySelector<HTMLElement>('.fr-member-name[title="林"]')!.click();
      await Promise.resolve();
    });
    expect(groups[3]?.querySelector('[title="林"]')).not.toBeNull();
    for (const group of [groups[2], groups[4]]) {
      const input = group!.querySelector<HTMLInputElement>('[role=combobox]')!;
      act(() => input.click());
      expect(group!.querySelector('.fr-member-name[title="林"]')).not.toBeNull();
      act(() => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
    }
    expect(read).toHaveBeenCalledTimes(1);
  } finally {
    unmount();
  }
});

it('shows compact organization credentials, opens detail and only manages non-SCIM accounts', async () => {
  const base = {
    orgId: 'o',
    scopeType: 'organization',
    scopeRefId: 'o',
    createdBy: 'mem_123',
    creatorName: '林舟',
    createdAt: '2026-01-01',
  };
  const token = {
    id: 't',
    tokenPrefix: 'prefix',
    scopes: ['work.view'],
    expiresAt: '2100-01-01',
    createdAt: '2026-01-01',
    createdBy: 'mem_456',
    creatorName: '远洋',
  };
  const write = vi.fn().mockResolvedValue({ plaintextToken: 'secret-1' });
  const read = vi.fn().mockImplementation((path: string) =>
    Promise.resolve({
      items: path.startsWith('service-accounts?')
        ? [
            { ...base, id: 's', name: 'Build' },
            { ...base, id: 'scim', name: 'Managed', createdBy: 'system:scim' },
            { ...base, id: 'pending', name: 'Pending' },
            { ...base, id: 'other', name: 'Other', scopeRefId: 'other' },
            { ...base, id: 'old', name: 'Old', creatorName: null, deactivatedAt: '2026-01-02' },
          ]
        : path === 'service-accounts/s/tokens'
          ? [token]
          : [],
    }),
  );
  const { container, unmount } = renderElement(
    <OrganizationCredentials orgName="Org" orgId="o" actorId="a" api={{ read, write }} />,
  );
  const secret = () => document.querySelector<HTMLInputElement>('input[aria-label="访问 Token"]');
  try {
    await act(async () => {});
    expect(container.querySelector('.org-hint')?.textContent).toBe(
      '管理外部系统或 CI/CD 调用 Fasrun Open API 的组织服务账号与访问令牌。',
    );
    expect(container.textContent).not.toMatch(/Other|prefix|权限范围|mem_123/);
    expect(container.textContent).toContain('SCIM 2.0 托管 · 只读');
    expect(container.querySelectorAll('.api-account')[1]?.querySelector('td:last-child button')).toBeNull();
    expect(container.querySelector('.api-creator')?.textContent).toContain('林舟');
    expect(container.querySelector('.api-actions')?.textContent).toBe('轮换吊销停用');
    await pressSync('Build');
    expect(container.querySelector('.api-detail')?.textContent).toContain('凭据详情');
    expect(container.textContent).toContain('林舟');
    expect(container.textContent).toContain('远洋');
    expect(container.textContent).not.toMatch(/mem_123|mem_456/);
    act(() => container.querySelector<HTMLButtonElement>('.credential-scopes [aria-expanded]')!.click());
    expect(container.textContent).toContain('work.view');
    await pressSync('API 凭据');
    await pressSync('签发');
    expect(document.querySelector<HTMLInputElement>('#api-credential input[name=name]')?.value).toBe('Pending');
    changeInput('#api-credential input[type=search]', 'work.view');
    act(() => document.querySelector<HTMLInputElement>('input[aria-label=查看工作]')!.click());
    await pressSync('确认签发');
    expect(write).toHaveBeenCalledWith('service-accounts/pending/tokens', { scopes: ['work.view'], expiresInDays: 90 });
    expect(secret()?.value).toBe('secret-1');
    await pressSync('关闭');
    expect(secret()).toBeNull();
    for (const [title, path] of [
      ['轮换', 'tokens/t/rotate'],
      ['吊销', 'tokens/t/revoke'],
      ['停用', 'deactivate'],
    ] as const) {
      await pressSync(title);
      await pressSync('确认' + title);
      expect(write).toHaveBeenCalledWith('service-accounts/s/' + path, {});
      if (title === '轮换') {
        expect(secret()?.value).toBe('secret-1');
        await pressSync('关闭');
      }
    }
    expect(read.mock.calls.map((c) => String(c[0])).join()).not.toMatch(/me\/tokens|scim\/tokens/);
  } finally {
    unmount();
  }
});
it('creates and issues together and retries a failed issue without duplicating the account', async () => {
  const read = vi.fn().mockResolvedValue({ items: [] });
  const write = vi
    .fn()
    .mockResolvedValueOnce({ serviceAccount: { id: 'new' } })
    .mockRejectedValueOnce(Error('范围不允许'))
    .mockResolvedValueOnce({ plaintextToken: 'once' });
  const { unmount } = renderElement(
    <OrganizationCredentials orgName="Org" orgId="o" actorId="a" api={{ read, write }} />,
  );
  try {
    await act(async () => {});
    await pressSync('新建服务账号');
    changeInput('#api-credential input[name=name]', 'CI');
    const form = document.querySelector<HTMLFormElement>('#api-credential')!;
    expect(form.querySelector('input[name=days]')?.getAttribute('max')).toBe('365');
    expect(document.querySelector<HTMLButtonElement>('button[form=api-credential]')?.disabled).toBe(true);
    for (const b of form.querySelectorAll<HTMLButtonElement>('[aria-expanded=false]')) act(() => b.click());
    expect(form.textContent).not.toMatch(/pr.merge|platform.upgrade|budget.release/);
    changeInput('#api-credential input[type=search]', 'work.');
    for (const name of ['查看工作', '创建工作'])
      act(() => form.querySelector<HTMLInputElement>('input[aria-label="' + name + '"]')!.click());
    expect(form.textContent).toContain('已选 2 个');
    await pressSync('创建并签发');
    expect(write).toHaveBeenNthCalledWith(1, 'service-accounts', {
      name: 'CI',
      scopeType: 'organization',
      scopeRefId: 'o',
    });
    expect(document.querySelector('[role=alert]')?.textContent).toContain('范围不允许');
    await pressSync('确认签发');
    expect(write).toHaveBeenCalledTimes(3);
    for (const n of [2, 3])
      expect(write).toHaveBeenNthCalledWith(n, 'service-accounts/new/tokens', {
        scopes: ['work.view', 'work.create'],
        expiresInDays: 90,
      });
    expect(document.querySelector<HTMLInputElement>('input[aria-label="访问 Token"]')?.value).toBe('once');
    await pressSync('关闭');
    expect(document.querySelector('input[aria-label="访问 Token"]')).toBeNull();
  } finally {
    unmount();
  }
});

function changeInput(selector: string, value: string) {
  const field = document.querySelector<HTMLInputElement>(selector)!;
  act(() => {
    Reflect.set(HTMLInputElement.prototype, 'value', value, field);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('keeps team information independent and reloads version conflicts before updating the logo', async () => {
  const info = {
    id: 'tem_1',
    createdAt: '2026-01-01T00:00:00Z',
    name: 'Core',
    slug: 'core-team',
    version: 4,
    logoPng: 'logo',
    syncSource: 'scim',
    lead: null,
    leads: [
      { id: 'a', name: 'Lee', email: '***@example.org', primary: false },
      { id: 'b', name: 'Lin', email: '***@example.org', primary: false },
    ],
    stats: { memberCount: 5, departmentCount: 2, repoCount: 3, nodeCount: 4 },
  };
  const api = {
    read: vi.fn().mockResolvedValue(info),
    write: vi
      .fn()
      .mockRejectedValueOnce(Object.assign(Error('组织配置'), { status: 409 }))
      .mockResolvedValue({ team: { version: 5 } }),
    refreshScopes: vi.fn(),
  };
  const markDirty = vi.fn();
  const { container, unmount } = renderElement(
    <TeamInfoPage teamId="tem_1" teamName="Core" api={api} markDirty={markDirty} />,
  );
  try {
    await act(async () => {});
    expect(container.querySelector('#team-id, #team-slug')).toBeNull();
    expect(container.textContent).not.toMatch(/团队档案|团队负责人|资源概览|活跃成员|关联代码仓|执行节点|前往组织配置/);
    expect(container.textContent).toContain('SCIM 2.0 同步托管');
    changeInput('#team-name', 'New');
    expect(markDirty).toHaveBeenCalledWith(true);
    await pressSync('重置');
    await pressSync('恢复默认');
    await pressSync('更新信息');
    expect(api.write).toHaveBeenCalledWith('teams/tem_1', { expectedVersion: 4, logoPng: null }, 'PATCH');
    const alert = container.querySelector('[role=alert]')?.textContent;
    expect(alert).toContain('团队信息已被');
    expect(alert).not.toContain('组织配置');
    await pressSync('重新加载');
    await pressSync('恢复默认');
    await pressSync('更新信息');
    expect(api.refreshScopes).toHaveBeenCalledOnce();
    changeInput('#team-name', 'Updated');
    await pressSync('更新信息');
    expect(api.write).toHaveBeenCalledWith('teams/tem_1', { name: 'Updated', expectedVersion: 5 }, 'PATCH');
  } finally {
    unmount();
  }
});

it('keeps a legacy team name and a local draft after an invalid PNG', async () => {
  const name = '旧'.repeat(70);
  const api = {
    read: vi
      .fn()
      .mockRejectedValueOnce(Error())
      .mockResolvedValue({ name, slug: 'legacy', logoPng: 'logo', version: 5, leads: [], syncSource: 'idp' }),
    write: vi.fn().mockResolvedValue({ team: { version: 6 } }),
  };
  const { container, unmount } = renderElement(<TeamInfoPage teamId="t" teamName={name} api={api} />);
  try {
    await act(async () => {});
    await pressSync('重新加载');
    expect(container.textContent).not.toMatch(/联系组织管理员|身份源同步|未指定/);
    expect(container.querySelector('a[href^="/admin/teams"]')).toBeNull();
    const preview = container.querySelector('.team-info-logo')!;
    expect(preview.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,logo');
    expect(preview.textContent).not.toContain('Fasrun');
    await pressSync('恢复默认');
    expect(preview.querySelector('svg')).not.toBeNull();
    expect(preview.textContent).toBe('Fasrun');
    expect(container.querySelector<HTMLInputElement>('#team-name')?.value).toBe(name);
    await pressSync('更新信息');
    expect(api.write).toHaveBeenCalledWith('teams/t', { expectedVersion: 5, logoPng: null }, 'PATCH');
    changeInput('#team-name', '草稿');
    expect(preview.textContent).toBe('Fasrun');
    const picker = container.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(picker, 'files', { value: [new File(['x'], 'wrong.jpg', { type: 'image/jpeg' })] });
    await act(async () => {
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      await Promise.resolve();
    });
    expect(container.querySelector('[role=alert]')?.textContent).toContain('PNG');
    expect(container.textContent).not.toContain('重新加载');
    expect(container.querySelector<HTMLInputElement>('#team-name')?.value).toBe('草稿');
  } finally {
    unmount();
  }
});

async function pressSync(label: string) {
  const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
  expect(btn, label).toBeDefined();
  await act(async () => {
    await Promise.resolve();
    btn!.click();
  });
}
it('manages SCIM exclusively in organization members, copying URLs, rotating and hiding secrets and switching logs', async () => {
  const empty = { configured: false, enabled: false, defaultTtlDays: 90, tokens: [] };
  const active = {
    ...empty,
    configured: true,
    enabled: true,
    serviceAccountId: 'svc1',
    tokens: [
      { id: 'token1', tokenPrefix: 'fas_sat_1', status: 'active', createdAt: '2026-01-01', expiresAt: '2027-01-01' },
    ],
  };
  const read = vi.fn().mockImplementation((path: string) =>
    Promise.resolve(
      path === 'organization/scim'
        ? empty
        : {
            items: [
              {
                id: 'evt',
                source: 'scim',
                action: 'identity.scim_user_created',
                summary: { id: 'user1' },
                createdAt: '2026-01-01',
                status: 'completed',
              },
            ],
            total: 1,
          },
    ),
  );
  const write = vi
    .fn()
    .mockResolvedValueOnce({ ...active, plaintextToken: 'first' })
    .mockResolvedValueOnce({ ...active, plaintextToken: 'second' })
    .mockResolvedValueOnce({ ...active, enabled: false })
    .mockResolvedValueOnce(empty);
  const api = {
    orgId: 'org',
    data: { canAdmin: true, teams: [], members: [], invitations: [], links: [], accounts: [], runs: [] },
    refresh: vi.fn(),
    write,
    read,
  };
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  const { unmount } = renderElement(<AdminMembersRolesPage organizationDirectory liveDirectory={api} />);
  const token = () => document.querySelector<HTMLInputElement>('[aria-label="SCIM Token"]')?.value;
  try {
    await pressSync('组织架构数据同步');
    await pressSync('复制 URL');
    expect(copy).toHaveBeenCalledWith(location.origin + '/scim/v2');
    await pressSync('立即启用 SCIM 2.0');
    expect(token()).toBe('first');
    expect(document.querySelector('.ods-secret')?.textContent).toContain('关闭弹窗后将无法再次查看完整明文');
    await pressSync('复制令牌');
    expect(copy).toHaveBeenLastCalledWith('first');
    await pressSync('我已妥善保存');
    expect(token()).toBeUndefined();
    await pressSync('刷新令牌');
    await pressSync('确认');
    expect(write.mock.calls[1]?.[0]).toBe('organization/scim/tokens/refresh');
    expect(token()).toBe('second');
    copy.mockRejectedValueOnce(new Error('blocked'));
    await pressSync('复制令牌');
    expect(document.querySelector('.ods-secret')?.textContent).toContain('已选中，请手动复制');
    await pressSync('我已妥善保存');
    expect(token()).toBeUndefined();
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[role=tab][aria-label=同步日志]')!.click();
      await Promise.resolve();
    });
    expect(document.body.textContent).toContain('user1');
    await pressSync('新增成员');
    expect(document.querySelector('.ods-log-detail')?.textContent).toContain('evt');
    changeInput('[aria-label="搜索同步日志"]', '新增');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(read.mock.calls.at(-1)?.[0]).toContain('q=' + encodeURIComponent('新增'));
    await pressSync('同步配置详情');
    await pressSync('停用 SCIM');
    expect(write).toHaveBeenCalledTimes(2);
    await pressSync('确认');
    expect(write).toHaveBeenCalledWith('organization/scim', { enabled: false }, 'PATCH');
    expect(document.body.textContent).toContain('已关闭');
    await pressSync('编辑');
    await pressSync('删除配置');
    await pressSync('确认');
    expect(write).toHaveBeenCalledWith('organization/scim', {}, 'DELETE');
    expect(document.body.textContent).toContain('未配置');
  } finally {
    unmount();
    copy.mockRestore();
  }
});
it('confirms offboarding on manual directory sync and resets it when switching sources', async () => {
  const write = vi.fn().mockResolvedValue({});
  const api = {
    orgId: 'org',
    data: { canAdmin: true, teams: [], members: [], invitations: [], links: [], accounts: [], runs: [] },
    refresh: vi.fn(),
    write,
  };
  const { unmount } = renderElement(<AdminMembersRolesPage organizationDirectory liveDirectory={api} />);
  try {
    await pressSync('组织架构数据同步');
    const check = () => document.querySelector<HTMLInputElement>('.ods-offboard input')!;
    act(() => check().click());
    await pressSync('立即同步飞书通讯录');
    expect(write).not.toHaveBeenCalled();
    await pressSync('取消');
    await pressSync('Slack 目录');
    expect(check().checked).toBe(false);
    act(() => check().click());
    await pressSync('立即同步Slack通讯录');
    expect(write).not.toHaveBeenCalled();
    await pressSync('确认同步并处理离职');
    expect(write).toHaveBeenCalledWith(
      'directory-sync',
      { provider: 'slack', fromConnector: true, deactivateMissing: true },
      undefined,
    );
    expect(check().checked).toBe(false);
  } finally {
    unmount();
  }
});
it('keeps the full-screen Slack form open until dirty changes are discarded', async () => {
  const read = vi.fn().mockResolvedValueOnce({ accountProviders: {} }).mockResolvedValue({ items: [] });
  const write = vi.fn();
  const { container, unmount } = renderElement(
    <OrganizationAccounts orgId="org" orgName="组织" actorId="admin" api={{ read, write, refreshScopes: vi.fn() }} />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.textContent).not.toContain('添加账号集成');
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="添加Slack"]')!.click());
    const overlay = container.querySelector('.fr-dialog[data-fullscreen][aria-label="添加Slack"]')!;
    expect(overlay.querySelector('input[name=accessToken]')).toBeTruthy();
    changeInput('input[name=workspaceId]', 'T123');
    await pressSync('取消');
    expect(overlay.isConnected).toBe(true);
    await pressSync('放弃修改');
    expect(overlay.isConnected).toBe(false);
    expect(write).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});
const feishuPath = 'organization/account-integrations/feishu';
const feishuConnection = {
  integrationId: 'int_123',
  appId: 'cli_test',
  hasAppSecret: true,
  bound: true,
  healthStatus: 'healthy',
  scope: ['oc_test'],
  webhookUrl: '/webhooks/feishu/org_123/int_123',
};
it('opens Feishu setup directly from an empty account list without hiding the Slack option', async () => {
  const read = vi.fn().mockResolvedValue({ accountProviders: {} });
  const write = vi.fn();
  const { container, unmount } = renderElement(
    <OrganizationAccounts orgId="org" orgName="组织" actorId="admin" api={{ read, write }} />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('.oa-empty h3')?.textContent).toBe('暂未接入企业服务平台');
    expect(container.querySelector('.oa-discover')?.textContent).toContain('Slack');
    await pressSync('立即添加飞书集成');
    expect(
      container.querySelector('.fr-dialog[data-fullscreen][aria-label="添加飞书"] input[name=appId]'),
    ).toBeTruthy();
    expect(container.querySelectorAll('[role=dialog]')).toHaveLength(1);
    await pressSync('取消');
    expect(container.querySelector('.fr-dialog')).toBeNull();
    expect(container.querySelector('.oa-empty')).toBeTruthy();
    expect(write).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});

it('lists Feishu routes and warns before stopping the connection, switching to read-only or removing it', async () => {
  const feishu = {
    ...feishuConnection,
    connectionMode: 'websocket',
    proactiveGroups: [{ chatId: 'oc_team', chatName: '研发群', teamId: 'team_a', repo: 'acme/api' }],
  };
  const read = vi
    .fn()
    .mockResolvedValueOnce({ accountProviders: { feishu: true }, accountIntegrations: { feishu } })
    .mockResolvedValue({ items: [] });
  const write = vi.fn().mockResolvedValue(feishu);
  const { container, unmount } = renderElement(
    <OrganizationAccounts orgId="org" orgName="组织" actorId="admin" api={{ read, write }} />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const card = container.querySelector('.oa-capabilities')!;
    expect(card.textContent).toContain('群线索监听');
    expect(card.textContent).toContain('已绑定 1 个群');
    await pressSync('查看详情');
    for (const value of ['研发群', 'oc_team', 'acme/api', '团队配置 → 主动工作'])
      expect(container.textContent).toContain(value);
    const warning = '当前有 1 个团队飞书监听群正在使用此连接接收主动工作线索';
    act(() => container.querySelector<HTMLButtonElement>('.oa-detail [role=switch]')!.click());
    expect(container.textContent).toContain(warning);
    await pressSync('取消');
    await pressSync('移除集成');
    expect(container.textContent).toContain(warning);
    await pressSync('取消');
    await pressSync('编辑配置');
    act(() => container.querySelector<HTMLButtonElement>('[role=switch][aria-label="只读模式"]')!.click());
    await pressSync('保存并测试连接');
    expect(container.textContent).toContain(warning);
    expect(write).not.toHaveBeenCalled();
    await pressSync('确认暂停');
    expect(write).toHaveBeenCalledWith(feishuPath, expect.objectContaining({ readOnly: true }), 'PUT');
  } finally {
    unmount();
  }
});
it('offers quick setup only for missing providers and keeps integration cards separate from delivery records', async () => {
  const read = vi
    .fn()
    .mockResolvedValue({ accountProviders: { feishu: true }, accountIntegrations: { feishu: feishuConnection } });
  const write = vi.fn();
  const { container, unmount } = renderElement(
    <OrganizationAccounts orgId="org" orgName="组织" actorId="admin" api={{ read, write }} />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.textContent).not.toContain('添加账号集成');
    expect(container.querySelector('.oa-empty')).toBeNull();
    const cards = container.querySelectorAll('.oa-integration');
    expect(cards).toHaveLength(1);
    expect(cards[0]?.textContent).toContain('cli_test');
    expect(cards[0]?.textContent).toContain('连接正常');
    expect(cards[0]?.textContent).toContain('卡片回调');
    const platforms = container.querySelectorAll<HTMLButtonElement>('.oa-platform');
    expect(platforms).toHaveLength(1);
    expect(platforms[0]?.textContent).toContain('Slack');
    act(() => platforms[0]!.click());
    expect(container.querySelector('.fr-dialog[data-fullscreen] input[name=accessToken]')).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});
it('hides discovery when all integrations are installed and shows incomplete callback credentials without exposing secrets', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce({
      accountProviders: { feishu: true, slack: false },
      accountIntegrations: {
        feishu: { ...feishuConnection, hasVerificationToken: true, appSecret: 'hidden-value' },
        slack: { workspaceId: 'T123', healthStatus: 'degraded', integrationId: 'slack' },
      },
    })
    .mockResolvedValue({ items: [] });
  const { container, unmount } = renderElement(
    <OrganizationAccounts orgId="org" orgName="组织" actorId="admin" api={{ read, write: vi.fn() }} />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelectorAll('.oa-integration')).toHaveLength(2);
    expect(container.textContent).not.toContain('添加账号集成');
    expect(container.querySelector('.oa-discover')).toBeNull();
    expect(container.textContent).toContain('T123');
    expect(container.textContent).not.toContain('hidden-value');
    await pressSync('查看详情');
    expect(container.querySelector('.oa-overview')?.textContent).toContain('飞书（自建应用）');
    expect(container.querySelector('.oa-properties')?.textContent).toContain('App Secret已配置');
    expect(container.querySelector('.oa-feature + .oa-feature')?.textContent).toContain('配置不完整');
    expect(container.querySelector<HTMLInputElement>('.oa-callback input')?.value).toBe(
      window.location.origin + feishuConnection.webhookUrl,
    );
    expect(container.textContent).not.toContain('hidden-value');
    expect(container.querySelectorAll('.oa-detail [role=switch]')).toHaveLength(1);
    await pressSync('编辑回调配置');
    expect(container.querySelector('.fr-dialog[data-fullscreen] input[name=verificationToken]')).toBeTruthy();
  } finally {
    unmount();
  }
});

async function feishuEditor(write: MemberApi['write'], existing?: object) {
  const profile = existing
    ? { accountProviders: { feishu: false }, accountIntegrations: { feishu: existing } }
    : { accountProviders: {} };
  const read = vi
    .fn()
    .mockResolvedValueOnce(profile)
    .mockImplementation((path: string) =>
      Promise.resolve(path.endsWith('connection-status') ? { state: 'connected' } : { items: [] }),
    );
  const view = renderElement(
    <OrganizationAccounts orgId="org" orgName="组织" actorId="admin" api={{ read, write, refreshScopes: vi.fn() }} />,
  );
  await act(async () => {
    await Promise.resolve();
  });
  if (existing) {
    await pressSync('查看详情');
    await pressSync('编辑配置');
  } else {
    act(() => view.container.querySelector<HTMLButtonElement>('[aria-label="添加飞书"]')!.click());
    changeInput('input[name=appId]', 'cli_test');
    changeInput('input[name=appSecret]', 'test-secret');
  }
  const overlay = view.container.querySelector<HTMLElement>('.fr-dialog[data-fullscreen]')!;
  const input = (name: string) => overlay.querySelector<HTMLInputElement>('input[name=' + name + ']')!;
  return { ...view, overlay, input };
}

it('defaults Feishu notifications on, submits only from the top bar and keeps the saved editor open', async () => {
  const write = vi.fn().mockResolvedValue({ ...feishuConnection, connectionMode: 'websocket' });
  const { container, overlay, input, unmount } = await feishuEditor(write);
  try {
    expect(overlay.getAttribute('aria-label')).toBe('添加飞书');
    expect(overlay.querySelector('form')?.getAttribute('data-fasrun-form')).toBe('settings');
    expect(overlay.querySelectorAll('button[type=submit]')).toHaveLength(1);
    expect(overlay.querySelector('.oa-title button[type=submit]')?.textContent).toBe('添加并测试连接');
    expect(overlay.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true');
    expect(overlay.textContent).toContain('Keycloak');
    expect(overlay.textContent).toContain('公网可访问的 HTTPS 地址');
    act(() => overlay.querySelector<HTMLButtonElement>('[aria-label="显示App Secret"]')!.click());
    expect(input('appSecret').type).toBe('text');
    await pressSync('添加并测试连接');
    expect(write).toHaveBeenCalledWith(
      feishuPath,
      expect.objectContaining({ notifications: true, appSecret: 'test-secret', connectionMode: 'websocket' }),
      'PUT',
    );
    expect(write).toHaveBeenLastCalledWith(feishuPath + '/verify', {});
    expect(overlay.isConnected).toBe(true);
    expect(overlay.querySelector('[role=status]')?.textContent).toContain('飞书集成已保存并连接正常');
    expect(overlay.querySelector('[role=status]')?.textContent).toContain('长连接状态');
    expect(overlay.querySelector('input[name=verificationToken]')).toBeNull();
    expect(overlay.textContent).toContain('已连接');
    expect(write.mock.calls[0]![1]).not.toHaveProperty('encryptKey');
    expect(input('appSecret').type).toBe('password');
    expect(input('appSecret').value).toBe('');
    expect(input('appSecret').required).toBe(false);
    expect(input('version').disabled).toBe(true);
    expect(
      Array.from(overlay.querySelectorAll<HTMLInputElement>('input[readonly]')).some((field) =>
        field.value.endsWith(feishuConnection.webhookUrl),
      ),
    ).toBe(false);
    await pressSync('关闭');
    expect(overlay.isConnected).toBe(false);
    expect(container.textContent).toContain('查看详情');
    expect(write).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
  }
});

it.each(['verificationToken', 'encryptKey'])(
  'blocks a single %s and invalid App ID before any request',
  async (name) => {
    const write = vi.fn().mockResolvedValue(feishuConnection);
    const { overlay, unmount } = await feishuEditor(write);
    try {
      changeInput('input[name=appId]', 'cli bad');
      await pressSync('添加并测试连接');
      expect(overlay.querySelector('[role=alert]')?.textContent).toContain('App ID');
      changeInput('input[name=appId]', 'cli_ok');
      act(() => overlay.querySelector<HTMLInputElement>('input[value=webhook]')!.click());
      changeInput('input[name=' + name + ']', 'secret');
      await pressSync('添加并测试连接');
      expect(overlay.querySelector('[role=alert]')?.textContent).toContain(
        '同时填写 Verification Token 与 Encrypt Key',
      );
      expect(write).not.toHaveBeenCalled();
      changeInput(
        name === 'verificationToken' ? 'input[name=encryptKey]' : 'input[name=verificationToken]',
        'paired-secret',
      );
      await pressSync('添加并测试连接');
      expect(write).toHaveBeenCalledTimes(2);
    } finally {
      unmount();
    }
  },
);

it('keeps the existing notification setting, clears only the callback pair and refreshes saved fields', async () => {
  const write = vi.fn().mockResolvedValue(feishuConnection);
  const { overlay, input, unmount } = await feishuEditor(write, {
    ...feishuConnection,
    hasVerificationToken: true,
    hasEncryptKey: true,
  });
  try {
    expect(overlay.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('false');
    changeInput('input[name=appId]', 'cli_new');
    changeInput('input[name=scope]', 'oc_test,oc_test');
    act(() => overlay.querySelector<HTMLInputElement>('input[value=websocket]')!.click());
    act(() => overlay.querySelector<HTMLInputElement>('.oa-clear input')!.click());
    expect(input('encryptKey')).toBeNull();
    await pressSync('保存并测试连接');
    expect(write).toHaveBeenCalledWith(
      feishuPath,
      expect.objectContaining({ appId: 'cli_new', notifications: false, clearCallbackSecrets: true }),
      'PUT',
    );
    expect(write.mock.calls[0]![1]).not.toHaveProperty('encryptKey');
    expect(input('scope').value).toBe('oc_test');
    expect(input('appId').value).toBe('cli_test');
    expect(overlay.querySelector('.oa-clear')).toBeNull();
  } finally {
    unmount();
  }
});

it('shows safe save and verification diagnostics, retaining secrets only until save and retrying only the probe', async () => {
  const write = vi
    .fn()
    .mockRejectedValueOnce({ detail: '请配置连接器主密钥' })
    .mockResolvedValueOnce(feishuConnection)
    .mockResolvedValueOnce({ ...feishuConnection, healthStatus: 'degraded', verifyError: '接入网关不可达' })
    .mockRejectedValueOnce(new Error('应用凭据无效'))
    .mockResolvedValue(feishuConnection);
  const { overlay, input, unmount } = await feishuEditor(write);
  try {
    await pressSync('添加并测试连接');
    expect(overlay.querySelector('[role=alert]')?.textContent).toContain('请配置连接器主密钥');
    expect(input('appSecret').value).toBe('test-secret');
    await pressSync('添加并测试连接');
    expect(overlay.querySelector('[role=alert]')?.textContent).toContain('接入网关不可达');
    expect(input('appSecret').value).toBe('');
    await pressSync('保存并测试连接');
    expect(overlay.querySelector('[role=alert]')?.textContent).toContain('应用凭据无效');
    await pressSync('保存并测试连接');
    expect(write).toHaveBeenCalledTimes(5);
    expect(write).toHaveBeenLastCalledWith(feishuPath + '/verify', {});
    expect(overlay.isConnected).toBe(true);
    expect(overlay.querySelector('[role=alert]')).toBeNull();
  } finally {
    unmount();
  }
});

it('shows a separate Feishu detail page, toggles notifications and sends a test only to the current account', async () => {
  const write = vi.fn().mockResolvedValue({});
  const { container, unmount } = await feishuEditor(write, feishuConnection);
  try {
    await pressSync('关闭');
    const detail = container.querySelector('.oa-detail')!;
    expect(detail.textContent).toContain('基础信息');
    expect(detail.textContent).toContain('已绑定');
    expect(detail.textContent).toContain('未开启');
    expect(detail.textContent).not.toContain('发送测试消息');
    expect(container.querySelector('form')).toBeNull();
    await act(async () => {
      detail.querySelector<HTMLButtonElement>('[role=switch]')!.click();
      await Promise.resolve();
    });
    expect(write).toHaveBeenCalledWith('organization', { accountProviders: { feishu: true } }, 'PATCH');
    write.mockRejectedValueOnce({ message: '当前账号尚未关联飞书，请先同步飞书通讯录或通过飞书登录关联' });
    await pressSync('发送测试消息');
    expect(detail.querySelector('[role=alert]')?.textContent).toContain('当前账号尚未关联飞书');
    await pressSync('发送测试消息');
    expect(write).toHaveBeenLastCalledWith(feishuPath + '/test-message', {});
    expect(detail.querySelector('[role=status]')?.textContent).toContain('测试消息已发送');
    await pressSync('移除集成');
    await pressSync('移除');
    expect(write).toHaveBeenLastCalledWith(feishuPath, {}, 'DELETE');
    expect(container.querySelector('.oa-empty button')?.textContent).toContain('立即添加飞书集成');
  } finally {
    unmount();
  }
});

it.each([
  ['startup', false, false, true],
  ['startup', true, false, false],
  ['startup', false, true, false],
  ['manual', false, false, false],
] as const)(
  'guides callback setup for %s Feishu with token=%s and encryption=%s',
  async (source, hasVerificationToken, hasEncryptKey, show) => {
    const read = vi.fn().mockResolvedValue({
      items: [],
      accountProviders: { feishu: true },
      accountIntegrations: {
        feishu: {
          source,
          hasVerificationToken,
          hasEncryptKey,
          integrationId: 'int_setup',
          hasAppSecret: true,
          appId: 'cli_startup',
          webhookUrl: '/webhooks/feishu/org/int_setup',
        },
      },
    });
    const { container, unmount } = renderElement(
      <OrganizationAccounts
        orgId="org"
        orgName="组织"
        actorId="admin"
        api={{ read, write: vi.fn(), refreshScopes: vi.fn() }}
      />,
    );
    try {
      await act(async () => {
        await Promise.resolve();
      });
      await pressSync('查看详情');
      await pressSync('编辑配置');
      const callback = Array.from(container.querySelectorAll('section')).find(
        (s) => s.querySelector('h3')?.textContent === '消息通知与卡片回调',
      )!;
      expect(callback.textContent?.includes('已自动带入初始化应用凭据')).toBe(show);
      if (show) expect(callback.textContent).toContain('补填 Verification Token / Encrypt Key');
    } finally {
      unmount();
    }
  },
);

it('shows active holders for the selected team and manages direct, department and group grants across six team roles', async () => {
  const role = (assignmentId: string, scopeRefId = 'core') => ({
    assignmentId,
    scopeRefId,
    scopeType: scopeRefId === 'org' ? 'organization' : 'team',
    scopeName: scopeRefId,
    roleCode: scopeRefId === 'org' ? 'org_admin' : 'team_lead',
  });
  const person = (id: string, roles: DirectoryData['members'][number]['roles'] = []) => ({
    id,
    name: id,
    email: id + '@example.org',
    status: 'active',
    roles,
    teams: [{ id: 'core', name: '研发', primaryDepartmentId: 'dep' }],
  });
  const data: DirectoryData = {
    canAdmin: true,
    teamId: null,
    teams: ['core', 'other'].map((id) => ({ id, name: id, slug: id, memberCount: 4, nodeCount: 0, repoCount: 0 })),
    departments: [
      { teamId: 'core', id: 'dep', name: '研发部' },
      { teamId: 'other', id: 'ops', name: '其他部门' },
    ],
    members: [
      { ...person('组织负责人', [role('admin', 'org')]), teams: [] },
      person('直接授权人', [role('direct/1')]),
      person('组内成员', [{ ...role('via'), source: 'group', groupId: 'g', groupName: '评审组' }]),
      { ...person('已停用', [role('inactive')]), status: 'deactivated' },
      { ...person('其他负责人', [role('otherLead', 'other')]), teams: [{ id: 'other', name: 'other' }] },
      person('候选甲'),
      { ...person('候选乙'), teams: [{ id: 'core', name: '研发', secondaryDepartmentIds: ['dep'] }] },
    ],
    accounts: [],
    runs: [],
    links: [],
    invitations: [],
  };
  const read = vi.fn().mockResolvedValue({
    orgId: 'org',
    teamId: 'core',
    items: [
      { id: 'g', name: '评审组', roleCodes: ['team_lead', 'design_reviewer'], memberIds: ['组内成员'] },
      { id: 'g2', name: '运维组', roleCodes: ['member'], memberIds: ['候选甲'] },
    ],
  });
  const write = vi.fn().mockResolvedValue({});
  const api = { orgId: 'org', data, read, write, refresh: vi.fn() };
  const { container, unmount } = renderElement(
    <AdminMembersRolesPage liveDirectory={api} initialView="teams" canAdmin />,
  );
  try {
    await pressSync('团队权限配置');
    const page = container.querySelector('.team-permissions')!;
    expect(page.textContent).not.toMatch(/其他负责人|已停用/);
    const sections = Array.from(page.querySelectorAll('.org-grant'));
    expect(sections.map((s) => s.querySelector('h3')?.textContent)).toEqual([
      '团队负责人',
      '需求评审人',
      '设计评审人',
      '合并审批人',
      '普通成员',
      '只读成员',
    ]);
    expect(
      sections.map((s) => Array.from(s.querySelectorAll('small')).filter((t) => t.textContent === '特殊角色').length),
    ).toEqual([1, 0, 0, 0, 2, 3]);
    expect(location.search).toContain('permissions=core');
    const managers = sections[0]!;
    expect(managers.textContent).toContain('组织管理员');
    expect(managers.textContent).toContain('用户组 · 评审组');
    expect(managers.querySelector('[aria-label^="撤销组内成员"]')).toBeNull();
    const select = async (text: string) => {
      act(() => managers.querySelector('input')!.click());
      const choices = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
      expect(choices.map((o) => o.textContent).join()).not.toMatch(
        /组织负责人|直接授权人|组内成员|已停用|其他负责人|其他部门/,
      );
      act(() => choices.find((o) => o.textContent?.includes(text))!.click());
      await pressSync('确认授权');
    };
    act(() => sections[3]!.querySelector('input')!.click());
    act(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
        .find((x) => x.textContent?.includes('候选乙'))!
        .click(),
    );
    await pressSync('确认授权');
    expect(write).toHaveBeenLastCalledWith('roles/assign-batch', {
      memberIds: ['候选乙'],
      scopeType: 'team',
      scopeRefId: 'core',
      roleCodes: ['merge_approver'],
    });
    await select('候选甲');
    expect(write).toHaveBeenLastCalledWith('roles/assign-batch', {
      memberIds: ['候选甲'],
      scopeType: 'team',
      scopeRefId: 'core',
      roleCodes: ['team_lead'],
    });
    await select('研发部（2 人）');
    expect(write).toHaveBeenLastCalledWith('roles/assign-batch', {
      memberIds: ['候选甲', '候选乙'],
      scopeType: 'team',
      scopeRefId: 'core',
      roleCodes: ['team_lead'],
    });
    await select('运维组');
    expect(write).toHaveBeenLastCalledWith('teams/core/user-groups/g2', { roles: ['member', 'team_lead'] }, 'PATCH');
    const revoke = async (name: string) => {
      act(() => managers.querySelector<HTMLButtonElement>('[aria-label="撤销' + name + '的团队负责人权限"]')!.click());
      await pressSync('确认撤销');
    };
    await revoke('评审组');
    expect(write).toHaveBeenLastCalledWith('teams/core/user-groups/g', { roles: ['design_reviewer'] }, 'PATCH');
    await revoke('直接授权人');
    expect(write).toHaveBeenLastCalledWith('roles/direct%2F1/revoke', {});
    read.mockResolvedValueOnce({
      orgId: 'org',
      teamId: 'core',
      items: [{ id: 'g2', name: '运维组', roleCodes: ['member'], memberIds: ['候选乙'] }],
    });
    write.mockClear();
    await select('运维组');
    expect(write).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('用户组已变更');
    await pressSync('取消');
    await pressSync('团队管理');
    expect(container.querySelector('.mi-team-grid')).not.toBeNull();
  } finally {
    unmount();
  }
});

const orgProps = { orgId: 'o', orgName: 'Core', actorId: 'alice' };
it('hides the organization slug and overview, resets changes and refreshes scopes when only the logo changes', async () => {
  const api = {
    read: vi.fn().mockResolvedValue({
      version: 2,
      name: 'Core',
      slug: 'core',
      logoPng: 'foo',
      stats: { teamCount: 3, memberCount: 4 },
      timezone: 'UTC',
    }),
    write: vi.fn().mockResolvedValue({ version: 3 }),
    refreshScopes: vi.fn(),
  };
  const { container, unmount } = renderElement(<ScopeInfoPage {...orgProps} api={api} />);
  try {
    await act(async () => {});
    expect(container.querySelector<HTMLInputElement>('#org-id')?.value).toBe(orgProps.orgId);
    expect(container.querySelector('#org-slug')).toBeNull();
    expect(container.textContent).not.toMatch(/组织标识|用于 CLI|组织概览|活跃团队|默认时区/);
    changeInput('#org-name', 'Changed');
    await pressSync('重置');
    expect(container.querySelector<HTMLInputElement>('#org-name')?.value).toBe('Core');
    await pressSync('恢复默认');
    await pressSync('更新信息');
    expect(api.write).toHaveBeenCalledWith('organization', { expectedVersion: 2, logoPng: null }, 'PATCH');
    expect(api.refreshScopes).toHaveBeenCalledOnce();
  } finally {
    unmount();
  }
});

it('prevents overwriting a concurrent organization timezone update', async () => {
  const api = {
    read: vi.fn().mockResolvedValue({ timezone: 'UTC', version: 3 }),
    write: vi.fn().mockRejectedValue(Object.assign(Error('stale'), { status: 409 })),
  };
  const { container, unmount } = renderElement(<OrganizationTimezone {...orgProps} api={api} />);
  try {
    await act(async () => {});
    act(() => container.querySelector<HTMLInputElement>('#org-timezone')!.focus());
    changeInput('#org-timezone', '东京');
    act(() => document.querySelector<HTMLElement>('[role=option]')!.click());
    await pressSync('更新信息');
    expect(api.write).toHaveBeenCalledWith('organization', { timezone: 'Asia/Tokyo', expectedVersion: 3 }, 'PATCH');
    expect(container.textContent).toContain('组织配置已被其他管理员更新');
    await pressSync('重新加载');
    expect(api.read).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
  }
});

it('limits member security to three effective tabs, rejects invalid timeouts and resets the units', async () => {
  const url = location.href;
  const api = {
    read: vi.fn().mockResolvedValue({
      version: 6,
      maxPatDays: 90,
      memberPatDays: 14,
      memberSecurity: { idleMinutes: 3 },
      oidcConfigured: true,
    }),
    write: vi.fn().mockResolvedValue({ version: 7 }),
  };
  const { container, unmount } = renderElement(<OrganizationSecurity {...orgProps} api={api} page="member-security" />);
  try {
    await act(async () => {});
    expect(Array.from(container.querySelectorAll('[role=tab]'), (el) => el.textContent)).toEqual([
      '登录与认证',
      '会话设置',
      '信息安全',
    ]);
    expect(container.textContent).toContain('MFA');
    expect(container.querySelector('[role=switch]')).toBeNull();
    await pressSync('会话设置');
    const selector = 'input[aria-label="空闲超时时间数值"]';
    act(() => container.querySelector<HTMLElement>('[aria-label="空闲超时时间单位"]')!.click());
    const options = [...container.querySelectorAll<HTMLElement>('.os-duration [role=listbox] [role=option]')];
    expect(options.map((el) => el.textContent)).toEqual(['分钟', '小时', '天']);
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');
    act(() => options[1]!.click());
    expect(container.querySelector<HTMLInputElement>(selector)?.value).toBe('1');
    await pressSync('重置');
    expect(container.querySelector<HTMLInputElement>(selector)?.value).toBe('3');
    for (const v of ['0', '', '525601']) {
      changeInput(selector, v);
      expect(container.querySelector<HTMLButtonElement>('[type=submit]')?.disabled).toBe(true);
      expect(container.querySelector('[role=alert]')?.textContent).toContain('整数');
    }
    changeInput(selector, '15');
    await pressSync('更新');
    expect(api.write).toHaveBeenCalledWith('organization', expect.objectContaining({ expectedVersion: 6 }), 'PATCH');
    await pressSync('信息安全');
    expect(location.search).toContain('tab=info');
    expect(container.textContent).not.toContain('工作项成员属性');
    expect(container.textContent).not.toMatch(/平台硬上限|当前生效上限|个人 PAT 请/);
    expect(container.querySelector('a[href="/admin/credentials"]')).toBeNull();
    const pat = container.querySelector<HTMLInputElement>('input[aria-label="个人访问令牌最长有效期数值"]');
    expect(pat?.value).toBe('14');
    expect(pat?.max).toBe('90');
  } finally {
    unmount();
    history.replaceState(null, '', url);
  }
});

it('keeps organization mail drafts, saves credentials once and lists only failed email deliveries', async () => {
  const api = {
    read: vi.fn().mockImplementation((path: string) =>
      Promise.resolve(
        path === 'organization/info'
          ? { name: 'Core', version: 1, mailService: { encryptionConfigured: true, portalUrlConfigured: true } }
          : {
              items: [
                {
                  channel: 'email',
                  id: 'e',
                  lastError: '邮件失败',
                  recipientMemberId: 'mem_456',
                  recipientName: '陈建辉',
                  attempts: 3,
                  updatedAt: '2026-12-01T00:00:00Z',
                },
                { channel: 'feishu', id: 'f', lastError: '飞书失败' },
              ],
            },
      ),
    ),
    write: vi
      .fn()
      .mockResolvedValueOnce({ version: 2, mailSmtpPasswordConfigured: true })
      .mockResolvedValueOnce({ version: 3 })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ lastTestStatus: 'ok', lastTestDurationMs: 42, lastTestAt: '2026-02-03' }),
  };
  const { container, unmount } = renderElement(<OrganizationMail {...orgProps} api={api} />);
  try {
    await act(async () => {});
    expect(container.querySelector('.org-mail > .org-hint')?.textContent).toBe(
      '开启邮件通知服务后，可通过邮件发送工作项、页面动态等通知。',
    );
    expect(container.textContent).not.toContain('未配置发信服务');
    expect(container.querySelector('.os-mail-preview')?.getAttribute('tabindex')).toBe('0');
    expect(container.textContent).not.toContain('邮件投递失败记录');
    expect(api.read).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[name=smtpHost]')).toBeNull();
    expect(container.querySelector('.os-mail-preview')?.textContent).toContain('编写测试计划');
    const actions = container.querySelectorAll<HTMLButtonElement>('.os-mail form .org-mail-actions button');
    expect(Array.from(actions, (button) => [button.textContent, button.type])).toEqual([
      ['保存设置', 'submit'],
      ['发信服务配置', 'button'],
    ]);
    changeInput('[aria-label=主题]', '开发通知');
    await pressSync('发信服务配置');
    expect(api.write).not.toHaveBeenCalled();
    expect(document.querySelector('.oa-failures')).not.toBeNull();
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('未配置发信服务');
    expect(document.querySelector<HTMLInputElement>('[aria-label=测试收件箱]')?.disabled).toBe(true);
    expect(document.querySelector<HTMLButtonElement>('[form=org-mail-form]')?.disabled).toBe(true);
    changeInput('input[type=password]', 'discard');
    await pressSync('取消');
    await pressSync('发信服务配置');
    expect(document.querySelector<HTMLInputElement>('input[type=password]')?.value).toBe('');
    changeInput('[name=smtpHost]', 'smtp.example.org');
    changeInput('[name=fromAddress]', 'sender@example.org');
    changeInput('[name=smtpUser]', 'sender@example.org');
    changeInput('input[type=password]', 'my-password');
    await pressSync('保存配置');
    expect(container.querySelector('.os-mail-preview')?.textContent).toContain('sender@example.org');
    expect(container.querySelector('.os-mail-preview')?.textContent).toContain('[开发通知]');
    expect(api.write.mock.calls[0]?.[1]).not.toHaveProperty('mailSubject');
    expect(api.write).toHaveBeenCalledWith(
      'organization/mail-service',
      expect.objectContaining({ expectedVersion: 1, smtpPassword: 'my-password' }),
      'PUT',
    );
    expect(document.querySelector<HTMLInputElement>('input[type=password]')?.value).toBe('');
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('发信服务已配置');
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('请先保存邮件模板设置');
    await pressSync('取消');
    await pressSync('保存设置');
    expect(api.write).toHaveBeenCalledWith(
      'organization',
      expect.objectContaining({ expectedVersion: 2, mailSubject: '开发通知' }),
      'PATCH',
    );
    await pressSync('发信服务配置');
    expect(document.querySelector('.org-mail-dialog .fr-dialog-close')?.getAttribute('aria-label')).toBe('关闭弹窗');
    const panels = document.querySelectorAll('.omail-body > section');
    expect(panels).toHaveLength(2);
    expect(panels[0]?.querySelector('#org-mail-form')).not.toBeNull();
    expect(panels[1]?.querySelector('.omail-send')).not.toBeNull();
    const failures = panels[1]?.querySelector('.oa-failures');
    expect(failures?.textContent).toContain('邮件投递失败记录');
    expect(failures?.textContent).toContain('邮件失败');
    expect(failures?.textContent).not.toContain('飞书失败');
    expect(failures?.querySelector('button[aria-expanded=false]')?.textContent).toBe('邮件失败');
    await pressSync('邮件失败');
    expect(failures?.textContent).toContain('收件人 陈建辉 · 已尝试 3 次');
    expect(failures?.textContent).not.toMatch(/mem_456|记录 ID/);
    changeInput('[aria-label=测试收件箱]', 'to@example.org');
    const reads = api.read.mock.calls.length;
    await pressSync('刷新');
    expect(api.read).toHaveBeenCalledTimes(reads + 1);
    expect(api.read).toHaveBeenLastCalledWith(
      'notification-outbox?status=failed&limit=50&channel=email',
      expect.anything(),
    );
    await pressSync('重试');
    expect(api.write).toHaveBeenLastCalledWith('notification-outbox/e/retry', {});
    expect(document.querySelector<HTMLInputElement>('[aria-label=测试收件箱]')?.value).toBe('to@example.org');
    await pressSync('发送测试邮件');
    expect(api.write).toHaveBeenLastCalledWith('organization/mail-service/test', { recipient: 'to@example.org' });
    expect(document.querySelector('.omail-feedback')?.textContent).toContain('测试成功');
    await pressSync('取消');
    expect(document.querySelector('[aria-label=测试收件箱]')).toBeNull();
    expect(document.querySelector('.oa-failures')).toBeNull();
    expect(container.textContent).not.toContain('测试成功');
    expect(container.textContent).not.toContain('42 ms');
    await pressSync('发信服务配置');
    expect(document.querySelector('.omail-feedback')?.textContent).toContain('42 ms');
  } finally {
    unmount();
  }
});

it('keeps mail tests independent of the notification switch and requires saved parameters', async () => {
  const api = {
    read: vi.fn().mockImplementation((path: string) =>
      Promise.resolve(
        path === 'organization/info'
          ? {
              version: 8,
              notificationMailEnabled: false,
              mailService: { encryptionConfigured: true, portalUrlConfigured: true },
              mailConfig: {
                provider: 'smtp',
                smtpHost: 'mx.example.org',
                smtpPort: 587,
                smtpSecurity: 'starttls',
                fromAddress: 'from@example.org',
              },
            }
          : { items: [] },
      ),
    ),
    write: vi.fn().mockResolvedValueOnce({ version: 9 }).mockResolvedValueOnce({
      lastTestStatus: 'failed',
      lastTestRecipient: 't***@example.org',
      lastTestAt: '2026-01-06',
      lastTestError: 'SMTP 认证失败',
      lastTestDurationMs: 27,
    }),
  };
  const { unmount } = renderElement(<OrganizationMail {...orgProps} api={api} />);
  try {
    await act(async () => {});
    await pressSync('发信服务配置');
    const send = () => document.querySelector<HTMLButtonElement>('.omail-send button')!;
    changeInput('[aria-label=测试收件箱]', 'bad');
    expect(send().disabled).toBe(true);
    changeInput('[aria-label=测试收件箱]', 'to@example.org');
    expect(send().disabled).toBe(false);
    changeInput('[name=smtpHost]', 'mx2.example.org');
    expect(send().disabled).toBe(true);
    await pressSync('保存配置');
    expect(api.write).toHaveBeenCalledWith(
      'organization/mail-service',
      expect.objectContaining({ expectedVersion: 8 }),
      'PUT',
    );
    expect(send().disabled).toBe(false);
    await pressSync('发送测试邮件');
    expect(api.write).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.omail-feedback')?.textContent).toContain('SMTP 认证失败');
    expect(document.querySelector<HTMLInputElement>('[aria-label=测试收件箱]')?.value).toBe('to@example.org');
    expect(document.querySelector('.oa-failures')?.textContent).toContain('暂无失败的投递记录');
  } finally {
    unmount();
  }
});

const smtpConfig = {
  provider: 'smtp',
  smtpHost: 'mx.example.org',
  smtpSecurity: 'starttls',
  smtpPort: 587,
  fromAddress: 'from@example.org',
  lastTestAt: '2026-12-01T00:00:00Z',
  lastTestStatus: 'ok',
};
async function openMailSettings(overrides: object = {}, actorEmail = 'admin@example.org') {
  const api = {
    read: vi.fn().mockImplementation((path: string) =>
      Promise.resolve(
        path === 'organization/info'
          ? {
              version: 1,
              mailSubject: '   ',
              mailSenderName: '',
              mailService: { encryptionConfigured: true, portalUrlConfigured: true },
              mailConfig: smtpConfig,
              ...overrides,
            }
          : { items: [] },
      ),
    ),
    write: vi.fn().mockResolvedValue({ version: 2, mailSmtpPasswordConfigured: false }),
  };
  const view = renderElement(<OrganizationMail {...orgProps} actorEmail={actorEmail} api={api} />);
  await act(async () => {});
  await pressSync('发信服务配置');
  const field = (selector: string) => document.querySelector<HTMLInputElement>(selector)!;
  const select = (label: string, value: string) => {
    act(() => document.querySelector<HTMLElement>('[aria-label="' + label + '"]')!.click());
    act(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
        .find((el) => el.textContent?.trim() === value)!
        .click(),
    );
  };
  return { ...view, api, field, select, save: document.querySelector<HTMLButtonElement>('[form=org-mail-form]')! };
}

it('defaults blank templates, prefills a valid test mailbox and ignores empty optional fields and test receipts', async () => {
  const { unmount, container, field, save } = await openMailSettings();
  try {
    expect(field('[aria-label=主题]').value).toBe('Fasrun通知');
    expect(field('.org-mail-template-fields label:last-child input').value).toBe('Fasrun');
    expect(container.querySelector('.os-mail-preview')?.textContent).toContain('[Fasrun通知]');
    expect(field('[aria-label=测试收件箱]').value).toBe('admin@example.org');
    const send = document.querySelector<HTMLButtonElement>('.omail-send button')!;
    for (const selector of ['[name=replyTo]', '[name=smtpUser]']) {
      changeInput(selector, 'user@example.org');
      expect(send.disabled).toBe(true);
      changeInput(selector, '');
      expect(save.disabled).toBe(true);
      expect(send.disabled).toBe(false);
    }
  } finally {
    unmount();
  }
});

it('switches standard SMTP ports, preserves custom ports, warns on mismatch and strips anonymous credentials', async () => {
  const { unmount, api, field, select, save } = await openMailSettings(
    { mailConfig: { ...smtpConfig, smtpUser: 'user' }, mailSmtpPasswordConfigured: true },
    'demo@example.invalid',
  );
  try {
    expect(field('[aria-label=测试收件箱]').value).toBe('');
    const security = (value: string) => select('安全模式', value);
    const port = field('[name=smtpPort]');
    security('TLS');
    expect(port.value).toBe('465');
    expect(save.disabled).toBe(true);
    expect(document.body.textContent).toContain('填写用户名后需同时配置 SMTP 密码');
    changeInput('#org-mail-secret', 'new-password');
    changeInput('[name=smtpPort]', '587');
    expect(document.querySelector('.omail-port-warning')?.textContent).toContain('TLS 通常使用 465');
    expect(save.disabled).toBe(false);
    security('无加密（仅匿名中继）');
    expect(port.value).toBe('25');
    expect(document.body.textContent).toContain('匿名中继不使用账号密码认证');
    expect(document.body.textContent).not.toContain('清除凭据');
    for (const selector of ['[name=smtpUser]', '#org-mail-secret']) {
      expect(field(selector).disabled).toBe(true);
      expect(field(selector).value).toBe('');
    }
    expect(field('[aria-label=显示密码]').disabled).toBe(true);
    security('STARTTLS');
    expect(port.value).toBe('587');
    changeInput('[name=smtpPort]', '2525');
    security('TLS');
    expect(port.value).toBe('2525');
    changeInput('[name=smtpPort]', '');
    security('无加密（仅匿名中继）');
    expect(port.value).toBe('25');
    await pressSync('保存配置');
    const payload: unknown = api.write.mock.calls[0]?.[1];
    expect(payload).toMatchObject({ clearSecret: true, mailConfig: { smtpSecurity: 'none', smtpPort: 25 } });
    expect(payload).not.toHaveProperty('smtpPassword');
    expect(payload).not.toHaveProperty('mailConfig.smtpUser');
    expect(payload).not.toHaveProperty('mailConfig.lastTestAt');
  } finally {
    unmount();
  }
});

it('checks both halves of SMTP authentication for retained, invalidated, cleared and new passwords', async () => {
  const { unmount, save, api } = await openMailSettings({
    mailConfig: { ...smtpConfig, smtpUser: 'user' },
    mailSmtpPasswordConfigured: true,
  });
  try {
    changeInput('[name=smtpUser]', '  ');
    expect(save.disabled).toBe(true);
    expect(document.body.textContent).toContain('使用密码认证时必须填写用户名');
    changeInput('[name=smtpUser]', 'user');
    act(() => document.querySelector<HTMLInputElement>('#org-mail-form input[type=checkbox]')!.click());
    expect(save.disabled).toBe(true);
    expect(document.body.textContent).toContain('填写用户名后需同时配置 SMTP 密码');
    act(() => document.querySelector<HTMLInputElement>('#org-mail-form input[type=checkbox]')!.click());
    changeInput('[name=smtpHost]', 'other.example.org');
    expect(save.disabled).toBe(true);
    changeInput('#org-mail-secret', 'password');
    changeInput('[name=smtpUser]', '');
    expect(save.disabled).toBe(true);
    await pressSync('保存配置');
    expect(api.write).not.toHaveBeenCalled();
    changeInput('[name=smtpUser]', ' sender ');
    expect(save.disabled).toBe(false);
    await pressSync('保存配置');
    expect(api.write.mock.calls[0]?.[1]).toMatchObject({ mailConfig: { smtpUser: 'sender' } });
  } finally {
    unmount();
  }
});

it('validates the HTTPS endpoint, authentication header and API key before saving a gateway', async () => {
  const { unmount, save, select, field } = await openMailSettings();
  try {
    select('发信方式', 'HTTP 邮件网关');
    expect(field('#org-mail-secret').required).toBe(true);
    expect(document.body.textContent).toContain('请填写 API 密钥');
    expect(save.disabled).toBe(true);
    changeInput('#org-mail-secret', 'test-key');
    for (const url of [
      'http://example.org',
      'https://u:p@example.org',
      'https://example.org/?q=1',
      'https://example.org/#id',
    ]) {
      changeInput('[name=endpointUrl]', url);
      expect(save.disabled).toBe(true);
      expect(document.body.textContent).toContain('请输入有效的 HTTPS 端点');
    }
    changeInput('[name=endpointUrl]', 'https://example.org/mail');
    changeInput('[name=httpAuthHeader]', 'Cookie');
    expect(save.disabled).toBe(true);
    expect(document.body.textContent).toContain('认证头须为 Authorization');
    changeInput('[name=httpAuthHeader]', 'X-Mail-Key');
    expect(save.disabled).toBe(false);
  } finally {
    unmount();
  }
});

it('requires a fresh API key after changing a saved gateway URL or clearing its credentials', async () => {
  const { unmount, save } = await openMailSettings({
    mailConfig: {
      provider: 'http_api',
      endpointUrl: 'https://example.org/mail',
      httpPreset: 'generic_webhook',
      fromAddress: 'from@example.org',
    },
    mailHttpSecretConfigured: true,
  });
  try {
    changeInput('[name=replyTo]', 'me@example.org');
    expect(save.disabled).toBe(false);
    changeInput('[name=endpointUrl]', 'https://example.org/new');
    expect(save.disabled).toBe(true);
    changeInput('[name=endpointUrl]', 'https://example.org/mail');
    act(() => document.querySelector<HTMLInputElement>('#org-mail-form input[type=checkbox]')!.click());
    expect(save.disabled).toBe(true);
    expect(document.body.textContent).toContain('请填写 API 密钥');
  } finally {
    unmount();
  }
});

it('allows creating the first team and joining before SPA navigation', async () => {
  const data: DirectoryData = {
    canAdmin: true,
    teamId: null,
    teams: [],
    members: [],
    invitations: [],
    runs: [],
    links: [],
    accounts: [],
  };
  const api = {
    actorId: 'alice',
    orgId: 'o',
    data,
    write: vi.fn().mockResolvedValue({}),
    refresh: vi.fn(),
    navigate: vi.fn(),
    refreshScopes: vi.fn(),
  };
  const first = renderElement(<AdminMembersRolesPage initialView="teams" liveDirectory={api} canAdmin />);
  try {
    await pressSync('新建团队');
    changeInput('input[name=name]', 'Core');
    changeInput('input[name=slug]', 'core');
    await pressSync('确定');
    expect(api.write).toHaveBeenCalledWith('teams', { name: 'Core', slug: 'core' }, undefined);
    expect(api.refreshScopes).toHaveBeenCalledOnce();
    expect(first.container.querySelector('[role=dialog]')).toBeNull();
  } finally {
    first.unmount();
  }
  data.teams.push({ id: 't', name: 'Core', slug: 'core', memberCount: 0, nodeCount: 0, repoCount: 0 });
  const second = renderElement(<AdminMembersRolesPage initialView="teams" liveDirectory={api} canAdmin />);
  try {
    const card = second.container.querySelector('.mi-team-grid article')!;
    expect(card.textContent).toContain('0位团队成员');
    expect(card.textContent).not.toMatch(/负责人|core|部门|仓库|节点|增删成员|停用团队/);
    expect(card.querySelector('.mi-link .lucide-info')).not.toBeNull();
    act(() => card.querySelector<HTMLButtonElement>('[aria-label="编辑团队 Core"]')!.click());
    expect(document.querySelector('#edit-team')?.textContent).toContain('增删成员');
    await pressSync('停用团队');
    expect(document.body.textContent).toContain('确认停用团队「Core」');
    act(() => document.querySelector<HTMLButtonElement>('.fr-drawer-close')!.click());
    await pressSync('加入并进入团队');
    expect(api.write).toHaveBeenCalledWith('teams/t/members', { memberId: 'alice' });
    expect(api.refreshScopes).toHaveBeenCalled();
    expect(api.navigate).toHaveBeenCalledWith('/admin/team/info?team=t&org=o');
  } finally {
    second.unmount();
  }

  data.members.push({
    id: 'alice',
    name: 'Alice',
    email: 'alice@example.com',
    status: 'active',
    roles: [],
    teams: [{ id: 't', name: 'Core' }],
  });
  api.write.mockClear();
  api.navigate.mockClear();
  const joined = renderElement(<AdminMembersRolesPage initialView="teams" liveDirectory={api} canAdmin />);
  try {
    const link = joined.container.querySelector<HTMLAnchorElement>('.mi-team-grid a.mi-link')!;
    expect(link.textContent).toBe('进入团队');
    expect(link.querySelector('.lucide-chevron-right')).not.toBeNull();
    act(() => link.click());
    expect(api.write).not.toHaveBeenCalled();
    expect(api.navigate).toHaveBeenCalledWith('/admin/team/info?team=t&org=o');
  } finally {
    joined.unmount();
  }
});

it('restricts team lead selection to searches and optionally revokes the previous lead', async () => {
  const save = vi.fn();
  const { unmount } = renderElement(
    <MemberSearchOnly.Provider value>
      <TeamEditDialog
        team={{ name: 'Core', leadMemberId: 'old' }}
        members={[{ id: 'outside', name: '候选人', email: 'candidate@example.com' }]}
        onClose={vi.fn()}
        onSave={save}
      />
    </MemberSearchOnly.Provider>,
  );
  try {
    const selector = 'input[aria-label=团队负责人]';
    act(() => document.querySelector<HTMLInputElement>(selector)!.click());
    expect(document.querySelector('[role=option]')?.textContent).toBe('输入姓名或邮箱搜索成员');
    changeInput(selector, '候选');
    act(() => document.querySelector<HTMLElement>('[role=option]')!.click());
    act(() => document.querySelector<HTMLInputElement>('#edit-team input[type=checkbox]')!.click());
    await pressSync('确定');
    expect(save).toHaveBeenCalledWith({ leadMemberId: 'outside', revokePreviousLead: true });
  } finally {
    unmount();
  }
});

it('restores team permission deep links and navigates existing members without a second join', async () => {
  const previous = location.href;
  history.replaceState(null, '', '/admin/teams?permissions=t');
  const data: DirectoryData = {
    canAdmin: true,
    teamId: null,
    teams: [{ id: 't', name: 'Core', slug: 'core', memberCount: 1, nodeCount: 0, repoCount: 0 }],
    members: [
      {
        id: 'a',
        name: 'Alice',
        email: 'a@example.org',
        roles: [],
        status: 'active',
        teams: [{ id: 't', name: 'Core' }],
      },
    ],
    accounts: [],
    links: [],
    runs: [],
    invitations: [],
  };
  const api = {
    data,
    actorId: 'a',
    orgId: 'o',
    navigate: vi.fn(),
    refresh: vi.fn(),
    write: vi.fn(),
  };
  const { container, unmount } = renderElement(
    <AdminMembersRolesPage liveDirectory={api} initialView="teams" canAdmin />,
  );
  try {
    expect(container.querySelectorAll('.team-permissions .org-grant')).toHaveLength(6);
    await pressSync('团队管理');
    expect(location.search).not.toContain('permissions');
    const link = container.querySelector<HTMLAnchorElement>('a[href*="/admin/team/info"]')!;
    const click = new MouseEvent('click', { cancelable: true, bubbles: true, button: 0 });
    await act(async () => {
      link.dispatchEvent(click);
      await Promise.resolve();
    });
    expect(click.defaultPrevented).toBe(true);
    expect(api.navigate).toHaveBeenCalledWith('/admin/team/info?team=t&org=o');
    expect(api.write).not.toHaveBeenCalled();
  } finally {
    unmount();
    history.replaceState(null, '', previous);
  }
});

it('shows a full organization member page, updates the manager and opens the team filter', async () => {
  const team = { id: 'core', name: 'Core', slug: 'core', memberCount: 7, nodeCount: 0, repoCount: 0 };
  const data: DirectoryData = {
    canAdmin: true,
    teams: [team],
    members: ['alice', 'bob', 'old'].map((id) => ({
      id,
      name: id,
      email: id + '@example.org',
      status: id === 'old' ? 'deactivated' : 'active',
      teams: id === 'alice' ? [team] : [],
      roles: ['Core', 'Tools'].map((scopeName) => ({ assignmentId: scopeName, scopeName, roleCode: 'member' })),
    })),
    links: [],
    accounts: [],
    runs: [],
    invitations: [],
  };
  const api = { data, orgId: 'org', refresh: vi.fn(), write: vi.fn().mockResolvedValue({}) };
  const { container, unmount } = renderElement(<AdminMembersRolesPage organizationDirectory liveDirectory={api} />);
  try {
    act(() => container.querySelector<HTMLButtonElement>('.om-member')!.click());
    expect(container.querySelector('.om-profile h3')?.textContent).toBe('alice');
    expect(container.querySelector('.om-joined small')?.textContent).toBe('7');
    act(() => container.querySelector<HTMLInputElement>('#om-manager')!.click());
    expect(document.querySelectorAll('[role=option]')).toHaveLength(1);
    act(() => document.querySelector<HTMLElement>('[role=option]')!.click());
    await pressSync('更新信息');
    expect(api.write).toHaveBeenCalledWith('members/manager', { memberIds: ['alice'], managerMemberId: 'bob' }, 'PUT');
    expect(api.refresh).toHaveBeenCalledOnce();
    act(() => container.querySelector<HTMLButtonElement>('[aria-label=清除直属上级]')!.click());
    await pressSync('更新信息');
    expect(api.write).toHaveBeenLastCalledWith(
      'members/manager',
      { memberIds: ['alice'], managerMemberId: null },
      'PUT',
    );
    expect(container.querySelector('.om-member-roles')?.textContent).toBe('普通成员');
    expect(container.textContent).not.toContain('管理成员权限与账号');
    await pressSync('禁用');
    expect(api.write).toHaveBeenCalledTimes(2);
    expect(
      document.querySelector('.fr-dialog footer button:last-child')?.getAttribute('data-fasrun-button-variant'),
    ).toBe('danger');
    await pressSync('确认禁用');
    expect(api.write).toHaveBeenLastCalledWith('members/alice/disable', {});
    await pressSync('离职');
    expect(document.querySelector('[role=dialog]')?.textContent).toContain('离职原因');
    act(() => document.querySelector<HTMLButtonElement>('.fr-drawer-close')!.click());
    act(() => container.querySelector<HTMLButtonElement>('.om-joined button')!.click());
    expect(container.querySelectorAll('.om-member')).toHaveLength(1);
  } finally {
    unmount();
  }
});

it.each([true, false])('restores access according to suspension status %s', async (suspended) => {
  const data: DirectoryData = {
    canAdmin: true,
    teams: [{ id: 'core', name: 'Core', slug: 'core', memberCount: 1, nodeCount: 0, repoCount: 0 }],
    members: [
      {
        id: 'other',
        name: 'Alice',
        email: 'alice@example.org',
        status: 'deactivated',
        suspended,
        teams: [],
        roles: [],
      },
    ],
    links: [],
    accounts: [],
    runs: [],
    invitations: [],
  };
  const api = { data, orgId: 'org', refresh: vi.fn(), write: vi.fn().mockResolvedValue({}) };
  const { container, unmount } = renderElement(<AdminMembersRolesPage organizationDirectory liveDirectory={api} />);
  try {
    act(() => container.querySelector<HTMLButtonElement>('.om-member')!.click());
    expect(container.querySelector('.om-manage')?.textContent).toBe(suspended ? '离职重新激活' : '重新激活');
    await pressSync('重新激活');
    await pressSync('确认重新激活');
    expect(api.write).toHaveBeenCalledWith(
      'members/other/' + (suspended ? 'enable' : 'reactivate'),
      suspended ? {} : { roleCode: 'member', roleCodes: ['member'], teamIds: ['core'] },
    );
    expect(api.refresh).toHaveBeenCalledOnce();
  } finally {
    unmount();
  }
});

it('renames the signed-in organization member without a team and refreshes the session', async () => {
  const data: DirectoryData = {
    canAdmin: true,
    teams: [],
    members: [
      {
        id: 'me',
        memberVersion: 3,
        name: '组织管理员',
        email: 'me@example.org',
        teams: [],
        roles: [{ assignmentId: 'r', roleCode: 'org_admin', scopeName: '全组织', systemDefault: true }],
        status: 'active',
      },
    ],
    invitations: [],
    links: [],
    accounts: [],
    runs: [],
  };
  const api = {
    data,
    orgId: 'o',
    actorId: 'me',
    write: vi.fn().mockResolvedValue({ member: { name: '远洋', title: '工程师', version: 4 } }),
    refresh: vi.fn(),
    refreshScopes: vi.fn(),
  };
  const { container, unmount } = renderElement(<AdminMembersRolesPage organizationDirectory liveDirectory={api} />);
  try {
    expect(container.querySelector('[aria-label=更多管理]')).toBeNull();
    act(() => container.querySelector<HTMLButtonElement>('.om-member')!.click());
    changeInput('#om-name', '团队负责人');
    await pressSync('更新信息');
    expect(api.write).not.toHaveBeenCalled();
    changeInput('#om-name', '远洋');
    changeInput('#om-title', '工程师');
    await pressSync('更新信息');
    expect(api.write).toHaveBeenCalledWith(
      'members/me/name',
      { name: '远洋', memberVersion: 3, title: '工程师' },
      'PATCH',
    );
    expect(api.refreshScopes).toHaveBeenCalledOnce();
    expect(container.querySelector('.om-profile h3')?.textContent).toBe('远洋');
    expect(container.querySelector('.om-member-roles')?.textContent).toContain('组织管理员');
  } finally {
    unmount();
  }
});
it('creates teams in a centered dialog from organization members and keeps the form on conflicts', async () => {
  const api = {
    data: { canAdmin: true, teams: [], members: [], invitations: [], links: [], accounts: [], runs: [] },
    orgId: 'o',
    write: vi.fn().mockRejectedValueOnce(new Error('团队标识已存在')),
    refresh: vi.fn(),
  };
  const { container, unmount } = renderElement(<AdminMembersRolesPage organizationDirectory liveDirectory={api} />);
  try {
    await pressSync('新建团队');
    const dialog = container.querySelector('.fr-dialog[role=dialog]')!;
    expect(container.querySelector('.fr-drawer')).toBeNull();
    expect(dialog.querySelector('input[name=name]')?.getAttribute('maxlength')).toBe('64');
    expect(dialog.querySelector('input[name=slug]')?.getAttribute('maxlength')).toBe('64');
    const submit = dialog.querySelector<HTMLButtonElement>('footer button[type=submit]')!;
    expect(submit.disabled).toBe(true);
    changeInput('.fr-dialog input[name=name]', 'Core');
    changeInput('.fr-dialog input[name=slug]', '   ');
    expect(submit.disabled).toBe(true);
    changeInput('.fr-dialog input[name=slug]', 'Team/Core');
    expect(submit.disabled).toBe(true);
    expect(dialog.querySelector('[role=alert]')?.textContent).toContain('小写字母');
    changeInput('.fr-dialog input[name=slug]', 'core');
    await pressSync('确定');
    expect(dialog.querySelector('[role=alert]')?.textContent).toBe('团队标识已存在');
    expect(dialog.querySelector<HTMLInputElement>('input[name=name]')?.value).toBe('Core');
    await pressSync('取消');
    expect(container.querySelector('[role=dialog]')).toBeNull();
    expect(container.textContent).not.toContain('团队标识已存在');
    expect(api.write).toHaveBeenCalledOnce();
  } finally {
    unmount();
  }
});

it('shows a dismissible authorization dialog instead of a team creation form without permission', async () => {
  const api = {
    data: { canAdmin: false, teams: [], members: [], invitations: [], links: [], accounts: [], runs: [] },
    orgId: 'o',
    write: vi.fn(),
    refresh: vi.fn(),
  };
  const { container, unmount } = renderElement(<AdminMembersRolesPage organizationDirectory liveDirectory={api} />);
  try {
    await pressSync('新建团队');
    expect(container.querySelector('[role=dialog]')?.textContent).toContain('解锁更多高级功能');
    expect(api.write).not.toHaveBeenCalled();
    act(() => container.querySelector<HTMLButtonElement>('[aria-label=关闭授权提示]')!.click());
    expect(container.querySelector('[role=dialog]')).toBeNull();
  } finally {
    unmount();
  }
});

it('manages a team link in the invitation dialog and keeps secrets scoped to the chosen team', async () => {
  const data: DirectoryData = {
    canAdmin: true,
    members: [{ id: 'me', name: '远洋', email: 'me@example.org', status: 'active', teams: [], roles: [] }],
    teams: ['研发', '测试'].map((id) => ({ id, slug: id, name: id, memberCount: 0, nodeCount: 0, repoCount: 0 })),
    invitations: [
      {
        canManage: true,
        source: 'link',
        roleCode: 'member',
        email: null,
        id: 'previous',
        teamIds: ['研发'],
        usedCount: 7,
        maxUses: 50,
        allowedDomains: [],
        status: 'expired',
        expiresAt: '2020-01-01T00:00:00Z',
      },
    ],
    runs: [],
    links: [],
    accounts: [],
  };
  const refresh = vi.fn();
  const write = vi
    .fn()
    .mockResolvedValueOnce({
      items: [
        {
          id: 'new',
          expiresAt: '2099-01-01T00:00:00Z',
          acceptUrl: '/invite/accept?token=temporary',
          maxUses: 50,
          usedCount: 0,
        },
      ],
    })
    .mockResolvedValue({});
  const clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  const { container, unmount } = renderElement(
    <AdminMembersRolesPage
      organizationDirectory
      liveDirectory={{
        orgId: 'org',
        actorId: 'me',
        actorName: '旧姓名',
        read: vi.fn().mockResolvedValue({ acceptUrl: '/invite/accept?token=temporary' }),
        data,
        write,
        refresh,
      }}
    />,
  );
  const button = (label: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('[role=dialog] button')].find(
      (b) => b.textContent?.trim() === label,
    )!;
  const linkText = () => container.querySelector<HTMLElement>('[aria-label=邀请链接]');
  const invitation =
    '远洋 邀请你加入「研发」，点击链接加入团队： ' + location.origin + '/invite/accept?token=temporary';
  const changeTeam = (name: string) => {
    act(() => container.querySelector<HTMLButtonElement>('[aria-label=目标团队]')!.click());
    act(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
        .find((el) => el.textContent?.includes(name))!
        .click(),
    );
  };
  try {
    await pressSync('邀请成员');
    expect(container.textContent).toContain('请先选择目标团队');
    expect(button('复制链接').disabled).toBe(true);
    changeTeam('研发');
    expect(container.querySelector('.om-link')?.textContent).toContain('7/50');
    expect(container.querySelector('.om-expired')).toBeTruthy();
    expect(button('复制链接').disabled).toBe(true);
    await pressSync('重置链接');
    expect(write).not.toHaveBeenCalled();
    await pressSync('确认重置');
    expect(write).toHaveBeenCalledWith('invitations/previous/reset', {});
    expect(refresh).toHaveBeenCalledOnce();
    expect(container.textContent).not.toContain('邀请链接已生成');
    expect(button('复制链接').disabled).toBe(false);
    expect(linkText()?.textContent).toBe(invitation);
    const field = linkText()!;
    Object.defineProperty(field, 'scrollWidth', { value: 500 });
    vi.useFakeTimers();
    try {
      field.dispatchEvent(new MouseEvent('mouseenter'));
      vi.advanceTimersByTime(400);
      expect(document.querySelector('[role=tooltip]')?.textContent).toBe(invitation);
    } finally {
      vi.useRealTimers();
    }
    await pressSync('复制链接');
    expect(clipboard).toHaveBeenCalledWith(invitation);
    clipboard.mockRejectedValueOnce(new Error('denied'));
    await pressSync('复制链接');
    expect(window.getSelection()?.toString()).toBe(invitation);
    changeTeam('测试');
    expect(linkText()).toBeNull();
    expect(document.querySelector('[role=tooltip]')).toBeNull();
    expect(button('生成链接')).toBeTruthy();
    changeTeam('研发');
    expect(linkText()?.textContent).toBe(invitation);
    data.invitations[0] = {
      ...data.invitations[0]!,
      id: 'new',
      status: 'pending',
      expiresAt: '2099-01-01',
      usedCount: 0,
    };
    act(() => container.querySelector<HTMLButtonElement>('[aria-label=关闭邀请成员]')!.click());
    await pressSync('邀请成员');
    changeTeam('研发');
    await act(async () => {
      await Promise.resolve();
    });
    expect(linkText()?.textContent).toBe(invitation);
    expect(button('复制链接').disabled).toBe(false);
    expect(write).toHaveBeenCalledOnce();
    await pressSync('停用链接');
    await pressSync('确认停用');
    expect(write).toHaveBeenCalledWith('invitations/new/revoke', {});
    expect(linkText()).toBeNull();
    expect(document.querySelector('[role=tooltip]')).toBeNull();
    expect(button('复制链接').disabled).toBe(true);
    act(() => container.querySelector<HTMLButtonElement>('[aria-label=关闭邀请成员]')!.click());
    expect(refresh).toHaveBeenCalled();
  } finally {
    clipboard.mockRestore();
    unmount();
  }
});

it('shows email results in a separate dialog without replacing the invitation form', async () => {
  const team = { id: 'one', slug: 'one', name: '研发', memberCount: 0, nodeCount: 0, repoCount: 0 };
  const data: DirectoryData = {
    canAdmin: true,
    mailReady: false,
    teams: [team],
    members: [],
    departments: [{ id: 'dept', name: '预选部门' }],
    accounts: [],
    links: [],
    runs: [],
    invitations: [
      {
        id: 'full',
        source: 'link',
        roleCode: 'member',
        status: 'accepted',
        teamIds: ['one'],
        allowedDomains: [],
        usedCount: 50,
        maxUses: 50,
        email: null,
        expiresAt: '2099-01-01',
        canManage: true,
      },
      {
        id: 'mail',
        source: 'email',
        roleCode: 'member',
        status: 'pending',
        teamIds: ['one'],
        allowedDomains: [],
        usedCount: 0,
        maxUses: 1,
        email: 'retry@example.org',
        expiresAt: '2099-01-01',
        canManage: true,
      },
    ],
  };
  const items = [
    { email: 'one@example.org', delivery: 'failed', acceptUrl: '/invite/accept?token=one' },
    { email: 'two@example.org', delivery: 'failed', acceptUrl: '/invite/accept?token=two' },
    { email: 'three@example.org', delivery: 'sent' },
    { email: 'old@example.org', code: 'identity.member_deactivated', memberId: 'old' },
    { email: 'existing@example.org', code: 'identity.member_exists' },
  ];
  const write = vi
    .fn()
    .mockResolvedValueOnce({ items })
    .mockResolvedValueOnce({ items: [{ email: 'next@example.org', delivery: 'sent' }] })
    .mockResolvedValueOnce({ delivery: 'failed', acceptUrl: '/invite/accept?token=retry' });
  const refresh = vi.fn();
  const { container, unmount } = renderElement(
    <AdminMembersRolesPage organizationDirectory liveDirectory={{ orgId: 'org', data, write, refresh }} />,
  );
  const enter = (value: string) =>
    act(() => {
      const input = container.querySelector('textarea')!;
      Reflect.set(HTMLTextAreaElement.prototype, 'value', value, input);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const grant = { teamIds: ['one'], roleCode: 'member', roleCodes: ['member'] };
  try {
    await pressSync('邀请成员');
    const dialog = container.querySelector('.om-invite')!;
    expect(dialog.textContent).toContain('邀请人数已达上限（50/50），重置后可继续邀请');
    expect(dialog.textContent).toContain('当前组织尚未配置发信服务');
    expect(dialog.querySelector('a[href="/admin/mail"]')).toBeTruthy();
    await pressSync('邮箱邀请');
    expect(dialog.textContent).toContain('无法接收邮箱验证邮件');
    expect(dialog.querySelector('details,[name=roleCodes],[name=departmentId]')).toBeNull();
    enter('bad1 bad2 bad3 bad4');
    await pressSync('发送邀请');
    expect(dialog.querySelector('[role=alert]')?.textContent).toContain('bad1、bad2、bad3');
    expect(dialog.querySelector('[role=alert]')?.textContent).not.toContain('bad4');
    expect(write).not.toHaveBeenCalled();
    const emails = items.map((i) => i.email);
    enter(emails.join(' '));
    await pressSync('发送邀请');
    expect(write).toHaveBeenCalledWith('invitations', { ...grant, source: 'email', emails });
    expect(refresh).toHaveBeenCalledOnce();
    const results = container.querySelector('.om-receipts[role=dialog]')!;
    expect(dialog.querySelector('textarea')?.value).toBe(emails.join(' '));
    expect(dialog.textContent).not.toContain('邀请结果');
    expect(dialog.contains(results)).toBe(false);
    const rows = results.querySelectorAll('.om-receipt');
    expect(rows).toHaveLength(5);
    for (const [index, item] of items.slice(0, 2).entries()) {
      const row = rows[index]!;
      expect(row.textContent).toContain(item.email);
      expect(row.textContent).toContain('发信失败');
      expect(row.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(location.origin + item.acceptUrl!);
    }
    expect(rows[2]?.textContent).toContain('已发送邮件');
    expect(rows[3]?.textContent).toContain('重新激活');
    expect(rows[4]?.textContent).toContain('已在组织内');
    await pressSync('继续邀请');
    expect(container.querySelector('.om-receipts')).toBeNull();
    expect(dialog.querySelector('textarea')?.value).toBe('');
    expect(dialog.textContent).not.toContain('从通讯录选择');
    enter('next@example.org');
    await pressSync('发送邀请');
    expect(write).toHaveBeenCalledWith('invitations', { ...grant, source: 'email', emails: ['next@example.org'] });
    const success = container.querySelector('.om-receipts[role=dialog]')!;
    expect(success.textContent).toContain('邀请邮件已发送');
    expect(success.textContent).toContain('next@example.org');
    expect(success.textContent).toContain('研发');
    expect(success.querySelector('.om-receipt')).toBeNull();
    expect(dialog.querySelector('textarea')?.value).toBe('next@example.org');
    expect(dialog.textContent).not.toContain('已发送');
    await pressSync('完成');
    expect(container.querySelector('.om-invite,.om-receipts')).toBeNull();
    await pressSync('邀请记录');
    await pressSync('重发邮件');
    const link = container.querySelector<HTMLInputElement>('[aria-label="retry@example.org 的专属邀请链接"]')!;
    expect(link.value).toBe(location.origin + '/invite/accept?token=retry');
    const failed = link.closest('.fr-dialog')!;
    expect(failed.querySelector('header')?.textContent).toContain('发信失败');
    expect(failed.querySelector('.mi-row')).toBeNull();
    expect(failed.querySelector('footer')?.textContent).toBe('关闭复制专属邀请链接');
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    try {
      await pressSync('复制专属邀请链接');
      expect(copy).toHaveBeenCalledWith(link.value);
      expect(failed.querySelector('[role=status]')?.textContent).toContain('已复制');
      await pressSync('关闭');
      expect(failed.isConnected).toBe(false);
    } finally {
      copy.mockRestore();
    }
  } finally {
    unmount();
  }
});
it.each([true, false])(
  'does not offer a dead login link when provisioning fails (setup email failed=%s)',
  async (setupEmailFailed) => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          organizationName: '研发',
          teamNames: [],
          roleCode: 'member',
          status: 'pending',
          loginMethods: ['email', 'SSO', 'feishu', 'slack'],
          allowedDomains: [],
          maskedEmail: 'a***@example.org',
        }),
      )
      .mockResolvedValueOnce(Response.json({ loginReady: false, setupEmailFailed }));
    vi.stubGlobal('fetch', request);
    const { container, unmount } = renderElement(<InviteAcceptPage token="invite" />);
    try {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 5));
      });
      expect(container.textContent).toContain('邮箱登录 / 企业单点登录 / 飞书登录 / Slack 登录');
      container.querySelector<HTMLInputElement>('input[name=name]')!.value = ' 张三 ';
      await pressSync('接受邀请');
      expect(JSON.parse(request.mock.calls[1]![1]!.body as string)).toEqual({ token: 'invite', name: '张三' });
      expect(container.textContent).toContain(
        setupEmailFailed ? '初始设密邮件发送失败，请使用企业 SSO 或联系管理员重置密码' : '请联系管理员完成 SSO 关联',
      );
      expect(container.querySelector('a[href^="/auth/login"]')).toBeNull();
    } finally {
      unmount();
      vi.unstubAllGlobals();
    }
  },
);

it('displays only aggregate tenant size and refreshes pending invitations and protected platform roles', async () => {
  const org = {
    ...XINGHE_PLATFORM_ORGANIZATIONS[0]!,
    metrics: { teamCount: 3, activeMemberCount: 24, onlineNodeCount: 2 },
  };
  const resendAdmin = vi.fn().mockResolvedValue({
    email: 'first@example.org',
    invitations: { items: [{ acceptUrl: '/invite/accept?token=tenant' }] },
  });
  const inviteMember = vi.fn().mockResolvedValue({ acceptUrl: '/invite/accept?token=platform' });
  const writeRole = vi.fn().mockResolvedValue({});
  const readRoles = vi.fn(() =>
    Promise.resolve({
      members: [{ id: 'a', name: '林夏', email: 'lin@admin.test' }],
      items: [
        { id: 'r', memberId: 'a', roleCode: 'platform_admin' as const },
        ...(writeRole.mock.calls.length ? [{ id: 'o', memberId: 'a', roleCode: 'operator' as const }] : []),
      ],
      invitations: inviteMember.mock.calls.length
        ? [
            {
              id: 'i',
              email: 'review@test.example',
              roleCode: 'platform_auditor' as const,
              status: 'pending',
              expiresAt: '2027-05-02T00:00:00Z',
            },
          ]
        : [],
    }),
  );
  const { container, unmount } = renderElement(
    <PlatformOrganizationsPage organizations={[org]} {...{ resendAdmin, inviteMember, readRoles, writeRole }} />,
  );
  const click = async (node: HTMLElement) =>
    act(async () => {
      node.click();
      await Promise.resolve();
    });
  const roleButton = (label: string) => container.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')!;
  try {
    expect(container.textContent).toContain('3 团队 · 24 成员 · 2 在线节点');
    await click([...container.querySelectorAll('button')].find((b) => b.textContent === '重发首管邀请')!);
    expect(resendAdmin).toHaveBeenCalledWith(org.orgId);
    expect(container.querySelector<HTMLInputElement>('input[aria-label^="首位管理员邀请链接"]')?.value).toContain(
      'token=tenant',
    );
    await click(container.querySelector<HTMLElement>('#tab-roles')!);
    expect(roleButton('撤销林夏的平台管理员').disabled).toBe(true);
    expect(roleButton('授予林夏的平台审计员').disabled).toBe(true);
    await click(roleButton('授予林夏的平台运维'));
    expect(writeRole).toHaveBeenCalledWith('assign', { memberId: 'a', roleCode: 'operator' });
    expect(roleButton('撤销林夏的平台运维').disabled).toBe(false);
    await click(container.querySelector<HTMLElement>('[data-testid=c14-open]')!);
    const form = document.querySelector<HTMLInputElement>('input[name=email]')!.form!;
    form.querySelector<HTMLInputElement>('[name=name]')!.value = '谢琪';
    form.querySelector<HTMLInputElement>('[name=email]')!.value = 'review@test.example';
    await click(form.querySelector<HTMLElement>('[role=combobox]')!);
    await click(
      [...document.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent?.includes('平台审计员'))!,
    );
    await click(form.querySelector<HTMLButtonElement>('button[type=submit]')!);
    expect(inviteMember).toHaveBeenCalledWith({
      email: 'review@test.example',
      name: '谢琪',
      roleCode: 'platform_auditor',
    });
    expect(container.textContent).toContain('review@test.example');
    expect(container.querySelector<HTMLInputElement>('input[aria-label^="平台成员邀请链接"]')?.value).toContain(
      'token=platform',
    );
    expect(
      (await axe.run(container)).violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')),
    ).toEqual([]);
  } finally {
    unmount();
  }
});

it('persists each settings section independently and refreshes registered publishers from governance', async () => {
  const doc = structuredClone(XINGHE_PLATFORM_SETTINGS);
  const save = vi.fn((changes: object) => {
    for (const [key, values] of Object.entries(changes)) Object.assign(doc[key as keyof typeof doc], values);
    return Promise.resolve(doc);
  });
  const publisher = { publisher: '@example', signingKeyRef: 'kms://plugin', notes: '内部发布' };
  const registerPublisher = vi.fn().mockResolvedValue({});
  const listPublishers = vi.fn(() =>
    Promise.resolve(
      registerPublisher.mock.calls.length ? [{ ...publisher, id: 'pub1', createdAt: '2027-01-01T00:00:00Z' }] : [],
    ),
  );
  const { container, unmount } = renderElement(
    <PlatformSettingsPage
      api={{ save, load: () => Promise.resolve(doc), test: () => Promise.resolve(), registerPublisher, listPublishers }}
    />,
  );
  const field = (name: string) => container.querySelector<HTMLInputElement>('input[name="' + name + '"]')!;
  const tab = async (key: string) =>
    act(async () => {
      container.querySelector<HTMLButtonElement>('#tab-' + key)!.click();
      await Promise.resolve();
    });
  const submit = async (name: string) =>
    act(async () => {
      field(name).form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelectorAll('[role=tab]')).toHaveLength(5);
    field('keycloakIssuer').value = 'https://auth.example.org/realms/main';
    field('sessionTtlMinutes').value = '65';
    field('directorySyncCron').value = '15 4 * * *';
    field('enforceMfa').checked = true;
    await submit('keycloakIssuer');
    expect(save).toHaveBeenCalledWith({
      identityProvider: {
        keycloakIssuer: 'https://auth.example.org/realms/main',
        sessionTtlMinutes: 65,
        enforceMfa: true,
        directorySyncCron: '15 4 * * *',
      },
    });
    await tab('domainTls');
    field('primaryDomain').value = 'console.example.org';
    field('tlsAutoRenew').checked = false;
    await submit('primaryDomain');
    expect(save).toHaveBeenCalledWith({ domainTls: { primaryDomain: 'console.example.org', tlsAutoRenew: false } });
    await tab('dataRetention');
    field('traces').value = '90';
    await submit('traces');
    expect(save.mock.calls.at(-1)?.[0]).toMatchObject({ dataRetention: { traces: 90 } });
    expect(container.querySelector('[data-testid=c15-retention-saved]')).not.toBeNull();
    await tab('pluginSources');
    field('npmRegistryUrl').value = 'https://npm.example.org';
    field('ociRegistryUrl').value = 'oci.example.org';
    await submit('npmRegistryUrl');
    expect(save).toHaveBeenCalledWith({
      pluginSources: { npmRegistryUrl: 'https://npm.example.org', ociRegistryUrl: 'oci.example.org' },
    });
    for (const [key, value] of Object.entries(publisher)) field(key).value = value;
    await submit('publisher');
    expect(registerPublisher).toHaveBeenCalledWith(publisher);
    expect(listPublishers).toHaveBeenCalledTimes(2);
    expect(container.querySelector('table')?.textContent).toContain('kms://plugin');
    expect(
      (await axe.run(container)).violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')),
    ).toEqual([]);
    await tab('identityProvider');
    expect(field('sessionTtlMinutes').value).toBe('65');
  } finally {
    unmount();
  }
});

async function platformClick(text: string) {
  const button = [...document.querySelectorAll('button')].find((el) => el.textContent?.trim() === text);
  expect(button, text).toBeTruthy();
  await act(async () => {
    button!.click();
    await Promise.resolve();
  });
}

it('registers a candidate and lists incompatible nodes with their organization and required versions', async () => {
  const create = vi.fn().mockResolvedValue(undefined);
  const { container, unmount } = renderElement(
    <main>
      <PlatformReleasesPage
        releases={XINGHE_PLATFORM_RELEASES}
        onCreateRelease={create}
        incompatibleMachines={[
          { orgId: 'o1', orgName: '测试组织', nodeId: 'node-1', name: '构建节点', version: '0.1.5' },
        ]}
      />
    </main>,
  );
  try {
    for (const text of ['测试组织', '构建节点', '0.1.5', XINGHE_PLATFORM_RELEASES[0]!.minNodeVersion])
      expect(container.textContent).toContain(text);
    expect((await axe.run(container)).violations.map((v) => v.id)).toEqual([]);
    await platformClick('登记发布候选');
    const form = document.querySelector<HTMLInputElement>('input[name=componentVersion]')!.form!;
    for (const [name, value] of Object.entries({
      componentVersion: '0.6.0',
      minNodeVersion: '0.3.1',
      maxNodeVersion: '0.5.0',
      stagingAcceptanceRef: 'QA-7',
    })) {
      form.querySelector<HTMLInputElement>('[name=' + name + ']')!.value = value;
    }
    await platformClick('提交发布候选');
    expect(create).toHaveBeenCalledWith({
      componentVersion: '0.6.0',
      minNodeVersion: '0.3.1',
      maxNodeVersion: '0.5.0',
      releaseType: 'patch',
      stagingAcceptanceStatus: 'not_run',
      stagingAcceptanceRef: 'QA-7',
      notes: '',
    });
  } finally {
    unmount();
  }
});
it('keeps live operators read-only, saves inspections and requires all six checks for a passed restore', async () => {
  const report = XINGHE_PLATFORM_BACKUP_REPORT;
  const save = vi.fn<NonNullable<PlatformBackupsPageProps['onSaveBackupStatus']>>().mockResolvedValue(report);
  const page = (canEdit: boolean) => (
    <main>
      <PlatformBackupsPage report={report} canEdit={canEdit} onSaveBackupStatus={save} />
    </main>
  );
  const { container, unmount, rerender } = renderElement(page(false));
  try {
    expect(container.querySelector('button')).toBeNull();
    rerender(page(true));
    expect(container.querySelector('[data-testid=c18-toggle-wal-btn]')).toBeNull();
    expect((await axe.run(container)).violations.map((v) => v.id)).toEqual([]);
    await platformClick('更新备份巡检状态');
    act(() => document.querySelector<HTMLInputElement>('[name=walArchiveHealthy]')!.click());
    document.querySelector<HTMLInputElement>('[name=walArchiveFailedCount]')!.value = '0';
    document.querySelector<HTMLTextAreaElement>('[name=offlineKeyCustodians]')!.value = '林夏,唐棠\n王立';
    await platformClick('保存巡检状态');
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        walArchiveHealthy: true,
        walArchiveFailedCount: 0,
        offlineKeyCustodians: ['林夏', '唐棠', '王立'],
        lastFullBackupAt: report.status.lastFullBackupAt,
      }),
    );
    await platformClick('登记六步恢复演练');
    await platformClick('提交演练记录');
    expect(save).toHaveBeenCalledTimes(1);
    const checks = document.querySelectorAll<HTMLInputElement>('input[name=step]');
    expect(checks.length).toBe(6);
    act(() => checks.forEach((check) => check.click()));
    document.querySelector<HTMLInputElement>('input[name=minutes]')!.value = '15';
    await platformClick('提交演练记录');
    const drill = save.mock.calls[1]?.[0];
    expect(drill?.lastDrillStatus).toBe('passed');
    expect(drill?.lastDrillAt).toBeTruthy();
    expect(drill?.notes).toMatch(/6\/6.*耗时 15 分钟.*审计哈希链.*离线密钥/);
    expect(drill?.notes).toContain(report.status.notes);
    await platformClick('登记六步恢复演练');
    act(() => document.querySelector<HTMLElement>('.pa-form [role=combobox]')!.click());
    act(() =>
      [...document.querySelectorAll<HTMLElement>('[role=option]')]
        .find((o) => o.textContent?.includes('失败'))!
        .click(),
    );
    await platformClick('提交演练记录');
    const failed = save.mock.calls[2]?.[0];
    expect(failed?.lastDrillStatus).toBe('failed');
    expect(failed?.notes).toContain('未完成 拉取全量与 WAL 快照');
  } finally {
    unmount();
  }
});

it('filters deliveries and retries failed items only for the open channel', async () => {
  const read = vi.fn().mockResolvedValue({
    summary: { failed: 12, pending: 3, sent: 2, total: 17 },
    items: [
      {
        id: 'a',
        status: 'failed',
        channel: 'email',
        urgent: true,
        attempts: 2,
        notificationCount: 3,
        recipientName: '林夏',
        updatedAt: '2026-01-01',
        errorKind: 'config',
      },
    ],
  });
  const write = vi.fn().mockResolvedValue({});
  const { container, unmount } = renderElement(<DeliveryFailures channel="email" api={{ read, write }} />);
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.textContent).toContain('渠道配置或权限异常');
    expect(container.textContent).toContain('紧急');
    await pressSync('批量重试失败项');
    expect(write).toHaveBeenCalledWith('notification-outbox/retry-failed', { channel: 'email', limit: 50 });
    await act(async () => {
      await Promise.resolve();
      [...container.querySelectorAll('button')].find((b) => b.textContent?.startsWith('待发送'))!.click();
    });
    expect(read).toHaveBeenLastCalledWith(
      'notification-outbox?status=pending&limit=50&channel=email',
      expect.anything(),
    );
  } finally {
    unmount();
  }
});
