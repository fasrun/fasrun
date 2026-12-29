// @vitest-environment happy-dom
// TC-UI-006: Admin Console M4 Governance & Connect Frontend Plugins (C1, C4, C6, C7, C8, C9, C11), role-based sidebar visibility, personal subscription zero-money, and light/dark axe-core (SF-8 T011, D-9, R-entry-009.S1, R-entry-009.S2).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { PortalWorkbenchApp, type PortalRolePreset } from './web/PortalWorkbenchApp.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderApp(node: ReactElement): { container: HTMLDivElement; unmount: () => void } {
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

function getVisibleAdminNavIds(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.config-center [data-nav-item-id]')).map(
    (el) => el.getAttribute('data-nav-item-id') ?? '',
  );
}

describe('TC-UI-006: Admin Console M4 Governance & Connect Frontend (C1/C4/C6/C7/C8/C9/C11)', () => {
  it('R-entry-009.S1 C1 supports queue reordering and over-budget forced-limit release approval', () => {
    const { container, unmount } = renderApp(
      <PortalWorkbenchApp initialPath="/admin/dispatch" rolePreset="org_admin" />,
    );
    try {
      expect(container.querySelector('[data-testid="page-admin-dispatch"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="dispatch-budget-releases-card"]')).not.toBeNull();

      // Move SF-1052 up in the queue
      const moveUpBtn = container.querySelector('[data-testid="queue-move-up-SF-1052"]') as HTMLButtonElement;
      expect(moveUpBtn).not.toBeNull();
      act(() => {
        moveUpBtn.click();
      });
      expect(container.textContent).toContain('已调整待调度队列顺序');

      // Approve pending over-budget release for SF-1050
      const approveBtn = container.querySelector(
        '[data-testid="approve-budget-release-brel_01J0XINGHE0000000000000001"]',
      ) as HTMLButtonElement;
      expect(approveBtn).not.toBeNull();
      act(() => {
        approveBtn.click();
      });
      expect(
        container.querySelector('[data-testid="budget-release-status-brel_01J0XINGHE0000000000000001"]')?.textContent,
      ).toContain('已批准放行');
    } finally {
      unmount();
    }
  });

  it('R-entry-009.S1 C4/C6/C7/C8/C9/C11 render Xinghe Tech dataset with full interactive governance & personal-subscription zero-money guarantee', () => {
    // 1. C4 Members & Roles (org_admin)
    const c4 = renderApp(<PortalWorkbenchApp initialPath="/admin/members" rolePreset="org_admin" />);
    try {
      expect(c4.container.querySelector('[data-testid="page-admin-members"]')).not.toBeNull();
      expect(c4.container.textContent).toContain('陈明远');
      expect(c4.container.querySelector('.om-body')).toBeTruthy();
      act(() => c4.container.querySelector<HTMLButtonElement>('[data-testid=om-advanced]')!.click());
      const team = c4.container.querySelector('.tm-main')!;
      expect(team.textContent).toContain('周景行');
      expect(team.textContent).toContain('顾星辰');
      expect(c4.container.textContent).toContain('顾星辰');
      act(() => {
        (
          c4.container.querySelector('[data-testid="c4-offboard-mbr_01J0XINGHE0000000000000004"]') as HTMLButtonElement
        ).click();
      });
      expect(c4.container.querySelector('[data-testid="c4-offboarding-report"]')).not.toBeNull();
      expect(c4.container.textContent).toContain('团队 API Key 与服务账号均不受影响');
    } finally {
      c4.unmount();
    }

    // 2. C6 Budgets & Costs (budget_admin) — personal subscription NEVER displays money
    const c6 = renderApp(<PortalWorkbenchApp initialPath="/admin/budgets" rolePreset="budget_admin" />);
    try {
      expect(c6.container.querySelector('[data-testid="page-admin-budgets"]')).not.toBeNull();
      const personalCard = c6.container.querySelector('[data-testid="c6-personal-sub-card"]')!;
      expect(personalCard.textContent).toContain('个人订阅额度');
      expect(personalCard.textContent).not.toMatch(/[$¥€£]/);
      const teamPersonalRow = c6.container.querySelector('[data-testid="c6-policy-personal-bpol_team_platform"]')!;
      expect(teamPersonalRow.textContent).not.toMatch(/[$¥€£]/);
    } finally {
      c6.unmount();
    }

    // 3. C7 Audit Logs (security_admin) — verify hash chain + export
    const c7 = renderApp(<PortalWorkbenchApp initialPath="/admin/audit" rolePreset="security_admin" />);
    try {
      expect(c7.container.querySelector('[data-testid="page-admin-audit"]')).not.toBeNull();
      act(() => {
        (c7.container.querySelector('[data-testid="c7-verify-chain-btn"]') as HTMLButtonElement).click();
      });
      expect(c7.container.querySelector('[data-testid="c7-verification-result"]')?.textContent).toContain(
        '哈希链校验通过',
      );
      act(() => {
        (c7.container.querySelector('[data-testid="c7-export-json-btn"]') as HTMLButtonElement).click();
      });
      expect(c7.container.querySelector('[data-testid="c7-export-preview"]')).not.toBeNull();
    } finally {
      c7.unmount();
    }

    // 4. C8 Security Policies (security_admin = 许知微) — dual-control SoD enforcement
    const c8 = renderApp(<PortalWorkbenchApp initialPath="/admin/security-policies" rolePreset="security_admin" />);
    try {
      expect(c8.container.querySelector('[data-testid="page-admin-security-policies"]')).not.toBeNull();
      // sprop_02 proposed by 许知微 -> blocked by SoD
      expect(c8.container.querySelector('[data-testid="c8-sod-blocked-sprop_02"]')).not.toBeNull();
      const confirm = c8.container.querySelector<HTMLButtonElement>('[data-testid="c8-confirm-btn-sprop_01"]')!;
      expect(confirm.disabled).toBe(true);
      act(() => confirm.click());
      expect(c8.container.querySelector('[data-testid="c8-proposal-status-sprop_01"]')).toBeNull();
    } finally {
      c8.unmount();
    }

    // 5. C9 External Integrations & MCP Clients (org_admin)
    const c9 = renderApp(<PortalWorkbenchApp initialPath="/admin/integrations" rolePreset="org_admin" />);
    try {
      expect(c9.container.querySelector('[data-testid="page-admin-integrations"]')).not.toBeNull();
      expect(c9.container.textContent).toContain('GitHub App');
      expect(c9.container.textContent).toContain('Jira Cloud');
      expect(c9.container.textContent).toContain('GitLab');
    } finally {
      c9.unmount();
    }

    // 6. C11 Execution Environments & Templates (env_template_admin)
    const c11 = renderApp(<PortalWorkbenchApp initialPath="/admin/env-templates" rolePreset="env_template_admin" />);
    try {
      expect(c11.container.querySelector('[data-testid="page-admin-env-templates"]')).not.toBeNull();
      expect(c11.container.textContent).toContain('Node 24 + PG 17 标准沙箱');
      expect(c11.container.textContent).toContain('个人配额（不计金额）');
      expect(c11.container.textContent).not.toMatch(/[$¥€£]/);
      act(() => {
        (c11.container.querySelector('[data-testid="env-template-bump-version"]') as HTMLButtonElement).click();
      });
      expect(c11.container.textContent).toContain('v4');
    } finally {
      c11.unmount();
    }
  });

  it('R-entry-009.S2 enforces exact role-perspective admin sidebar visibility across all 8 roles', () => {
    const cases: ReadonlyArray<{
      readonly role: PortalRolePreset;
      readonly initialPath: string;
      readonly expectedNavIds: readonly string[];
    }> = [
      {
        role: 'org_admin',
        initialPath: '/admin/members',
        expectedNavIds: [
          'identity.nav.admin.organization',
          'identity.nav.admin.roles',
          'identity.nav.admin.timezone',
          'identity.nav.admin.teams',
          'identity.nav.admin.credentials',
          'identity.nav.admin.members',
          'identity.nav.admin.accounts',
          'identity.nav.admin.member-security',
          'identity.nav.admin.watermark',
          'identity.nav.admin.mail',
          'identity.nav.admin.sms',
          'governance.nav.admin.budgets',
          'governance.nav.admin.audit',
          'governance.nav.admin.security',
          'connect.nav.admin.integrations',
          'connect.nav.admin.open-access',
          'environment.nav.admin.templates',
        ],
      },
      {
        role: 'security_admin',
        initialPath: '/admin/security-policies',
        expectedNavIds: ['governance.nav.admin.audit', 'governance.nav.admin.security'],
      },
      {
        role: 'budget_admin',
        initialPath: '/admin/budgets',
        expectedNavIds: ['governance.nav.admin.budgets'],
      },
      {
        role: 'platform_auditor',
        initialPath: '/admin/audit',
        expectedNavIds: [],
      },
      {
        role: 'operator',
        initialPath: '/admin/dispatch',
        expectedNavIds: ['orchestration.nav.admin.dispatch', 'insight.nav.admin.traces', 'environment.nav.admin.nodes'],
      },
      {
        role: 'env_template_admin',
        initialPath: '/admin/env-templates',
        expectedNavIds: ['environment.nav.admin.templates'],
      },
    ];

    for (const testCase of cases) {
      const rendered = renderApp(<PortalWorkbenchApp initialPath={testCase.initialPath} rolePreset={testCase.role} />);
      try {
        expect(getVisibleAdminNavIds(rendered.container).sort()).toEqual([...testCase.expectedNavIds].sort());
      } finally {
        rendered.unmount();
      }
    }

    // member and viewer MUST NOT see admin console entry and MUST be blocked on admin routes
    for (const nonAdminRole of ['member', 'viewer'] as const) {
      const home = renderApp(<PortalWorkbenchApp initialPath="/" rolePreset={nonAdminRole} />);
      try {
        act(() =>
          home.container.querySelector<HTMLButtonElement>('[data-testid="user-menu-trigger-sidebar"]')!.click(),
        );
        expect(home.container.querySelector('[data-testid="toggle-surface-btn"]')).toBeNull();
      } finally {
        home.unmount();
      }

      const forbidden = renderApp(<PortalWorkbenchApp initialPath="/admin/budgets" rolePreset={nonAdminRole} />);
      try {
        expect(forbidden.container.querySelector('[data-testid="page-forbidden"]')).not.toBeNull();
      } finally {
        forbidden.unmount();
      }
    }
  });

  it('TC-UI-006 passes axe-core with zero serious/critical violations across C1/C4/C6/C7/C8/C9/C11 in light & dark themes', async () => {
    const scenarios: ReadonlyArray<{
      readonly path: string;
      readonly role: PortalRolePreset;
      readonly theme: 'light' | 'dark';
    }> = [
      { path: '/admin/dispatch', role: 'org_admin', theme: 'light' },
      { path: '/admin/members', role: 'org_admin', theme: 'light' },
      { path: '/admin/budgets', role: 'budget_admin', theme: 'dark' },
      { path: '/admin/audit', role: 'security_admin', theme: 'light' },
      { path: '/admin/security-policies', role: 'security_admin', theme: 'dark' },
      { path: '/admin/integrations', role: 'org_admin', theme: 'light' },
      { path: '/admin/integrations', role: 'org_admin', theme: 'dark' },
      { path: '/admin/open-access', role: 'org_admin', theme: 'light' },
      { path: '/admin/open-access', role: 'org_admin', theme: 'dark' },
      { path: '/admin/plugins', role: 'org_admin', theme: 'light' },
      { path: '/admin/plugins', role: 'org_admin', theme: 'dark' },
      { path: '/admin/env-templates', role: 'env_template_admin', theme: 'dark' },
    ];

    for (const sc of scenarios) {
      const rendered = renderApp(
        <PortalWorkbenchApp initialPath={sc.path} rolePreset={sc.role} initialTheme={sc.theme} />,
      );
      try {
        const title = (
          { '/admin/plugins': '适配器', '/admin/integrations': '连接器', '/admin/open-access': '开放接入' } as Record<
            string,
            string
          >
        )[sc.path];
        if (title) expect(rendered.container.querySelector('.config-content h1')?.textContent).toContain(title);
        const results = await axe.run(rendered.container);
        const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(seriousOrCritical, `axe violations on ${sc.path} (${sc.theme})`).toEqual([]);
      } finally {
        rendered.unmount();
      }
    }
  }, 60_000);
});

it('groups organization API credentials with governance and security', () => {
  const { container, unmount } = renderApp(
    <PortalWorkbenchApp initialPath="/admin/credentials" rolePreset="org_admin" />,
  );
  try {
    const link = container.querySelector('[data-nav-item-id="identity.nav.admin.credentials"]');
    expect(link?.textContent).toBe('API 凭据');
    expect(link?.closest('section')?.textContent).toContain('治理与安全');
    expect(container.querySelector('.org-credentials h2')?.textContent).toBe('API 凭据');
  } finally {
    unmount();
  }
});
