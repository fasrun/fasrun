// @vitest-environment happy-dom
// TC-UI-007: Admin Console C13 Usage Insights (4 metric groups) & independent "平台设置" secondary navigation (C14–C18), platform_admin isolation from org works/insights, WAL archive failure alert strip, and light/dark axe-core (SF-8 T012, D-9, R-entry-009.S1, R-entry-009.S2).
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

function getPlatformNavIds(container: HTMLElement): string[] {
  const nav = container.querySelector('[data-testid="sidebar-platform-nav"]');
  if (!nav) return [];
  return Array.from(nav.querySelectorAll('[data-nav-item-id]')).map((el) => el.getAttribute('data-nav-item-id') ?? '');
}

describe('TC-UI-007: C13 Usage Insights & C14–C18 Platform Settings Secondary Navigation', () => {
  it('R-entry-009.S1 renders C13 all 4 metric groups on Xinghe Tech dataset with CSV export & personal subscription zero-money', () => {
    const { container, unmount } = renderApp(
      <PortalWorkbenchApp initialPath="/admin/usage-insights" rolePreset="org_admin" />,
    );
    try {
      expect(container.querySelector('[data-testid="page-admin-usage-insights"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="c13-group-value"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="c13-group-reliance"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="c13-group-adoption"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="c13-group-cost"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="c13-completed-works"]')?.textContent).toContain('28');
      expect(container.querySelector('[data-testid="c13-saved-hours"]')?.textContent).toContain('114');

      const personalBox = container.querySelector('[data-testid="c13-personal-sub-box"]')!;
      expect(personalBox.textContent).toContain('个人订阅额度');
      expect(personalBox.textContent).not.toMatch(/[$¥€£]/);

      act(() => {
        (container.querySelector('[data-testid="c13-export-csv-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c13-csv-preview"]')).not.toBeNull();
    } finally {
      unmount();
    }
  });

  it('R-entry-009.S2 shows independent 平台设置 secondary nav ONLY to platform_admin (C14–C18) and operator (C18 only), and blocks platform_admin from org works & C13 usage insights', () => {
    // 1. platform_admin sees ALL 5 platform settings items (C14–C18) and WAL failure alert strip
    const plt = renderApp(<PortalWorkbenchApp initialPath="/admin/platform/orgs" rolePreset="platform_admin" />);
    try {
      expect(getPlatformNavIds(plt.container)).toEqual([
        'identity.nav.platform.orgs',
        'identity.nav.platform.settings',
        'insight.nav.platform.telemetry',
        'identity.nav.platform.releases',
        'identity.nav.platform.backups',
      ]);
      expect(plt.container.querySelector('[data-testid="global-backup-alert-banner"]')?.textContent).toContain('WAL');
    } finally {
      plt.unmount();
    }

    // 2. platform_admin MUST be forbidden on org works (/works, /) and C13 usage insights (/admin/usage-insights)
    for (const forbiddenPath of ['/', '/works', '/admin/usage-insights']) {
      const blocked = renderApp(<PortalWorkbenchApp initialPath={forbiddenPath} rolePreset="platform_admin" />);
      try {
        expect(
          blocked.container.querySelector('[data-testid="page-forbidden"]'),
          `platform_admin must be forbidden on ${forbiddenPath}`,
        ).not.toBeNull();
      } finally {
        blocked.unmount();
      }
    }

    // 3. operator sees ONLY C18 in 平台设置 secondary nav + WAL alert strip, and is forbidden on C14/C16/C17
    const op = renderApp(<PortalWorkbenchApp initialPath="/admin/platform/backups" rolePreset="operator" />);
    try {
      expect(getPlatformNavIds(op.container)).toEqual(['identity.nav.platform.backups']);
      expect(op.container.querySelector('[data-testid="global-backup-alert-banner"]')?.textContent).toContain('WAL');
      expect(op.container.querySelector('[data-testid="page-platform-backups"]')).not.toBeNull();
      // Mark WAL healthy -> global alert banner clears immediately
      act(() => {
        (op.container.querySelector('[data-testid="c18-toggle-wal-btn"]') as HTMLButtonElement).click();
      });
      expect(op.container.querySelector('[data-testid="global-backup-alert-banner"]')).toBeNull();
    } finally {
      op.unmount();
    }

    const opBlocked = renderApp(<PortalWorkbenchApp initialPath="/admin/platform/orgs" rolePreset="operator" />);
    try {
      expect(opBlocked.container.querySelector('[data-testid="page-forbidden"]')).not.toBeNull();
    } finally {
      opBlocked.unmount();
    }

    // 4. Non-platform roles (org_admin, team_lead, security_admin, budget_admin, platform_auditor, env_template_admin) see ZERO 平台设置 nav
    const nonPlatformRoles: readonly { readonly role: PortalRolePreset; readonly path: string }[] = [
      { role: 'org_admin', path: '/admin/usage-insights' },
      { role: 'team_lead', path: '/admin/usage-insights' },
      { role: 'security_admin', path: '/admin/security-policies' },
      { role: 'budget_admin', path: '/admin/budgets' },
      { role: 'platform_auditor', path: '/admin/audit' },
      { role: 'env_template_admin', path: '/admin/env-templates' },
    ];
    for (const item of nonPlatformRoles) {
      const r = renderApp(<PortalWorkbenchApp initialPath={item.path} rolePreset={item.role} />);
      try {
        expect(r.container.querySelector('[data-testid="sidebar-platform-nav"]'), item.role).toBeNull();
        expect(r.container.querySelector('[data-testid="global-backup-alert-banner"]'), item.role).toBeNull();
      } finally {
        r.unmount();
      }
    }
  });

  it('R-entry-009.S1 verifies C14 org provisioning, C15 retention floor, C16 telemetry level 2 agreement guard, and C17 staging release gate', () => {
    // C14 provision new org
    const c14 = renderApp(<PortalWorkbenchApp initialPath="/admin/platform/orgs" rolePreset="platform_admin" />);
    try {
      const nameEl = c14.container.querySelector('[data-testid="c14-org-name-input"]') as HTMLInputElement;
      const slugEl = c14.container.querySelector('[data-testid="c14-org-slug-input"]') as HTMLInputElement;
      const adminNameEl = c14.container.querySelector('[data-testid="c14-admin-name-input"]') as HTMLInputElement;
      const adminEmailEl = c14.container.querySelector('[data-testid="c14-admin-email-input"]') as HTMLInputElement;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', '星河智算研究院', nameEl);
        nameEl.dispatchEvent(new Event('input', { bubbles: true }));
        Reflect.set(HTMLInputElement.prototype, 'value', 'XingHe-AI-Lab', slugEl);
        slugEl.dispatchEvent(new Event('input', { bubbles: true }));
        Reflect.set(HTMLInputElement.prototype, 'value', '方清晏', adminNameEl);
        adminNameEl.dispatchEvent(new Event('input', { bubbles: true }));
        Reflect.set(HTMLInputElement.prototype, 'value', 'fang@xinghe.tech', adminEmailEl);
        adminEmailEl.dispatchEvent(new Event('input', { bubbles: true }));
      });
      act(() => {
        (c14.container.querySelector('[data-testid="c14-provision-btn"]') as HTMLButtonElement).click();
      });
      expect(c14.container.querySelector('[data-testid="c14-org-row-XingHe-AI-Lab"]')).not.toBeNull();
    } finally {
      c14.unmount();
    }

    // C15 retention floor guard
    const c15 = renderApp(<PortalWorkbenchApp initialPath="/admin/platform/settings" rolePreset="platform_admin" />);
    try {
      const tracesEl = c15.container.querySelector('[data-testid="c15-retention-traces"]') as HTMLInputElement;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', '1', tracesEl);
        tracesEl.dispatchEvent(new Event('input', { bubbles: true }));
      });
      act(() => {
        (c15.container.querySelector('[data-testid="c15-save-retention-btn"]') as HTMLButtonElement).click();
      });
      expect(c15.container.querySelector('[data-testid="c15-retention-error"]')?.textContent).toContain('下限');
    } finally {
      c15.unmount();
    }

    // C16 telemetry level 1 preview & level 2 agreement guard
    const c16 = renderApp(<PortalWorkbenchApp initialPath="/admin/platform/telemetry" rolePreset="platform_admin" />);
    try {
      act(() => {
        (c16.container.querySelector('[data-testid="c16-preview-btn"]') as HTMLButtonElement).click();
      });
      expect(c16.container.querySelector('[data-testid="c16-level1-preview"]')?.textContent).toContain(
        '"suppressedGroupCount": 1',
      );
      act(() => {
        (c16.container.querySelector('[data-testid="c16-level-radio-2"]') as HTMLInputElement).click();
      });
      act(() => {
        (c16.container.querySelector('[data-testid="c16-save-btn"]') as HTMLButtonElement).click();
      });
      expect(c16.container.querySelector('[data-testid="c16-error"]')?.textContent).toContain('数据协议编号');
    } finally {
      c16.unmount();
    }

    // C17 minor release staging gate
    const c17 = renderApp(<PortalWorkbenchApp initialPath="/admin/platform/releases" rolePreset="platform_admin" />);
    try {
      act(() => {
        (c17.container.querySelector('[data-testid="c17-approve-0.5.0"]') as HTMLButtonElement).click();
      });
      expect(c17.container.querySelector('[data-testid="c17-gate-error"]')?.textContent).toContain('验证环境验收');
    } finally {
      c17.unmount();
    }
  });

  it('TC-UI-007 passes axe-core with zero serious/critical violations across C13 and C14–C18 in light & dark themes', async () => {
    const scenarios: ReadonlyArray<{
      readonly path: string;
      readonly role: PortalRolePreset;
      readonly theme: 'light' | 'dark';
    }> = [
      { path: '/admin/usage-insights', role: 'org_admin', theme: 'light' },
      { path: '/admin/usage-insights', role: 'team_lead', theme: 'dark' },
      { path: '/admin/platform/orgs', role: 'platform_admin', theme: 'light' },
      { path: '/admin/platform/settings', role: 'platform_admin', theme: 'dark' },
      { path: '/admin/platform/telemetry', role: 'platform_admin', theme: 'light' },
      { path: '/admin/platform/releases', role: 'platform_admin', theme: 'dark' },
      { path: '/admin/platform/backups', role: 'operator', theme: 'light' },
    ];

    for (const sc of scenarios) {
      const rendered = renderApp(
        <PortalWorkbenchApp initialPath={sc.path} rolePreset={sc.role} initialTheme={sc.theme} />,
      );
      try {
        const results = await axe.run(rendered.container);
        const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(seriousOrCritical, `axe violations on ${sc.path} (${sc.theme})`).toEqual([]);
      } finally {
        rendered.unmount();
      }
    }
  }, 60_000);
});

it.each(
  ['dispatch', 'traces', 'nodes'].flatMap((name) => ['/admin/', '/admin/team/'].map((prefix) => [prefix + name, name])),
)('redirects legacy %s with its complete query', (path, name) => {
  const before = window.location.href;
  const query = 'team=T1&work=W1&trace=TR1';
  window.history.replaceState(null, '', path + '?' + query);
  const { unmount } = renderApp(<PortalWorkbenchApp initialPath={path} rolePreset="org_admin" syncBrowserUrl />);
  try {
    expect(location.pathname).toBe(name === 'nodes' ? '/machines' : '/works');
    expect(location.search).toBe(
      '?' + (name === 'nodes' ? '' : 'tab=' + (name === 'dispatch' ? 'queue' : 'traces') + '&') + query,
    );
  } finally {
    unmount();
    window.history.replaceState(null, '', before);
  }
});
it.each([['/admin/team/budgets', '查看实时成本明细', '/insights/costs']])(
  'returns from %s to the matching workbench destination',
  (path, label, destination) => {
    const before = window.location.href;
    window.history.replaceState(null, '', path + '?org=prior&team=prior');
    const { container, unmount } = renderApp(
      <PortalWorkbenchApp initialPath={path} rolePreset="org_admin" syncBrowserUrl />,
    );
    try {
      const button = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(label));
      expect(button).toBeDefined();
      act(() => button!.click());
      expect(window.location.pathname).toBe(destination);
      expect(new URLSearchParams(window.location.search).has('org')).toBe(false);
      expect(new URLSearchParams(window.location.search).has('team')).toBe(false);
    } finally {
      unmount();
      window.history.replaceState(null, '', before);
    }
  },
);

it('hides personal consumption for the budget-only role', () => {
  const { container, unmount } = renderApp(
    <PortalWorkbenchApp initialPath="/admin/budgets" rolePreset="budget_admin" />,
  );
  try {
    expect(container.querySelector('[data-testid=page-admin-budgets]')).toBeTruthy();
    expect(container.textContent).not.toContain('查看实时成本明细');
  } finally {
    unmount();
  }
});

it.each(['/admin/usage-insights', '/admin/team/usage-insights'])('moves %s to the scoped attribution tab', (path) => {
  const before = location.href;
  history.replaceState(null, '', path + '?team=T1');
  const ui = renderApp(<PortalWorkbenchApp initialPath={path} syncBrowserUrl rolePreset="org_admin" />);
  try {
    expect(location.pathname + location.search).toBe('/insights/analytics?tab=attribution&team=T1');
    expect(ui.container.querySelector('[data-testid=page-admin-usage-insights]')).toBeTruthy();
  } finally {
    ui.unmount();
    history.replaceState(null, '', before);
  }
});
