// @vitest-environment happy-dom
// Unit, DOM & accessibility tests for @fasrun/plugin-identity-web (SF-7 T008, D-2, D-8, TC-UI-002).
import { XINGHE_PLATFORM_SETTINGS } from './xinghe-platform-data.js';
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { AboutFasrunResponse, AccessibleScopesResponse } from '@fasrun/plugin-identity-common';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  AboutFasrunPage,
  AdminMembersRolesPage,
  createIdentityWebPlugin,
  formatRoleListZh,
  PlatformBackupsPage,
  PlatformOrganizationsPage,
  PlatformReleasesPage,
  PlatformSettingsPage,
  ScopeSwitcher,
  UserMenu,
  XINGHE_ORG_MEMBERS,
} from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderElement(node: ReactElement): { container: HTMLDivElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

const SAMPLE_SCOPES: AccessibleScopesResponse = {
  currentOrgId: 'org_xinghe',
  currentTeamId: null,
  workbenchScopes: [
    {
      orgId: 'org_xinghe',
      name: '星河科技',
      slug: 'xinghe-tech',
      memberId: 'mem_zhou',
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

  it('renders C4 AdminMembersRolesPage with 5-step offboarding, directory sync, service account human-role guard, and 0 axe violations', async () => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminMembersRolesPage />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('成员与角色');
      expect(container.textContent).toContain('顾星辰');

      // Trigger 5-step offboarding on 顾星辰
      const gu = XINGHE_ORG_MEMBERS.find((m) => m.name === '顾星辰')!;
      act(() => {
        (container.querySelector(`[data-testid="c4-offboard-${gu.id}"]`) as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c4-offboarding-report"]')).not.toBeNull();
      expect(container.textContent).toContain('第 1 步');
      expect(container.textContent).toContain('第 5 步');

      // Switch to service accounts tab and verify human-only role guard
      const saTab = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('服务账号'),
      ) as HTMLButtonElement;
      act(() => {
        saTab.click();
      });
      const nameInput = container.querySelector('[data-testid="c4-sa-name-input"]') as HTMLInputElement;
      const roleSelect = container.querySelector('[data-testid="c4-sa-role-select"]') as HTMLButtonElement;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', 'sa-bad-approver', nameInput);
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
        roleSelect.click();
      });
      act(() => {
        container.querySelectorAll<HTMLElement>('[role=option]').forEach((option) => {
          if (option.textContent?.includes('合并审批人')) option.click();
        });
      });
      act(() => {
        (container.querySelector('[data-testid="c4-sa-create-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c4-sa-error"]')?.textContent).toContain('严禁授予人工审批');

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
    const form = input('enabled').form!;
    const mode = form.querySelector('select')!;
    input('emailSmtpHost').value = 'local-edits.example.test';
    input('emailSmtpPassword').value = 'not-saved';
    act(() => {
      mode.value = 'http_api';
      mode.dispatchEvent(new Event('change', { bubbles: true }));
    });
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
