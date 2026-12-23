// @vitest-environment happy-dom
// Unit, DOM & accessibility tests for @fasrun/plugin-environment-web C3 Machine & Execution Nodes (SF-7 T009, D-8, TC-UI-004).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  AdminNodesPage,
  MemberMachinesPage,
  XINGHE_MEMBER_OWNED_MACHINES,
  createEnvironmentWebPlugin,
  XINGHE_MANAGED_NODES,
  XINGHE_NODE_VERSION_POLICY,
  type EnvironmentNodesStateSnapshot,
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

const MAIN_ORG = 'org_01J0XINGHE0000000000000001';

describe('@fasrun/plugin-environment-web C3 Machine & Execution Nodes', () => {
  it('displays online/busy/offline/incompatible/revoked nodes, version compatibility policy, and passes axe-core', async () => {
    const state: EnvironmentNodesStateSnapshot = {
      orgId: MAIN_ORG,
      orgName: '星河科技',
      teamId: null,
      teamName: '全部团队',
      versionPolicy: XINGHE_NODE_VERSION_POLICY,
      nodes: XINGHE_MANAGED_NODES.filter((n) => n.orgId === MAIN_ORG),
    };
    const plugin = createEnvironmentWebPlugin({ getState: () => state });
    expect(plugin.id).toBe('fasrun.plugin.environment');

    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminNodesPage state={state} />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('0.1.0 ~ 0.9.99');
      expect(container.querySelector('[data-testid="node-upgrade-hint-legacy-dev-box.local"]')?.textContent).toContain(
        'fasrun node join --upgrade',
      );
      expect(container.textContent).toContain('retired-audit-node.local');
      expect(container.textContent).toContain('离线待补发');

      // Filter to attention tab (offline + incompatible)
      const attentionTab = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((t) =>
        t.textContent?.includes('离线与不兼容'),
      );
      act(() => {
        attentionTab?.click();
      });
      expect(container.querySelector('[data-testid="admin-node-card-legacy-dev-box.local"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="admin-node-card-xinghe-runner-01.local"]')).toBeNull();

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);
});

it('B11 filters visible machines, paginates, loads bounded history and only edits owned nodes', async () => {
  const onSave = vi.fn(),
    onRemove = vi.fn(),
    onRuns = vi.fn(() => Promise.resolve([]));
  const items = Array.from({ length: 12 }, (_, i) => ({
    ...XINGHE_MEMBER_OWNED_MACHINES[0]!,
    nodeId: 'm' + i,
    owned: i !== 1,
    hostname: 'machine-' + i,
    teamIds: ['team'],
    revision: 3,
  }));
  const { container, unmount } = renderElement(
    <FasrunThemeProvider theme="dark">
      <main>
        <MemberMachinesPage
          orgName="org"
          memberDisplayName="成员"
          availableTeams={[]}
          teamOptions={[{ teamId: 'team', name: '研发' }]}
          machines={items}
          onRuns={onRuns}
          onSave={onSave}
          onRemove={onRemove}
        />
      </main>
    </FasrunThemeProvider>,
  );
  const click = async (selector: string) =>
    act(async () => {
      container.querySelector<HTMLButtonElement>(selector)!.click();
      await Promise.resolve();
    });
  try {
    expect(container.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('.field-search input.field-input[type=search]')).toBeTruthy();
    await click('.toolbar-select[role=combobox]');
    await click('.toolbar-right [role=option]:last-child');
    expect(container.querySelector('.toolbar-select')?.textContent).toContain('按节点名称');
    await click('.toolbar-select');
    await click('.toolbar-right [role=option]:first-child');
    const scroll = container.querySelector<HTMLElement>('.table-scroll')!;
    scroll.scrollTop = 160;
    await click('[aria-label="下一页"]');
    expect(scroll.scrollTop).toBe(0);

    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
    await click('[aria-label="每页条数"]');
    await click('[role=option]:nth-child(2)');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(12);
    expect(container.querySelector('.pager-btns')?.textContent).toContain('1 / 1');
    await click('.page-tab-btn:nth-child(3)');
    expect(container.querySelector('.text-action-btn')).toBeNull();
    await click('.row-actions-cell .btn');
    expect(container.querySelector('.drawer-footer .btn-primary')).toBeNull();
    await click('.drawer-tab:nth-child(2)');
    expect(onRuns).toHaveBeenCalledWith('m1', expect.anything());
    await click('.fr-drawer-close');
    await click('.page-tab-btn:nth-child(2)');
    await click('.text-action-btn');
    await click('[role="switch"]');
    await click('.drawer-footer .btn-primary');
    expect(onSave).toHaveBeenCalledWith('m0', { teamIds: ['team'], enabledCallModes: ['team_api'], revision: 3 });
    await click('.text-action-btn');
    await click('.btn-danger-soft');
    expect(onRemove).not.toHaveBeenCalled();
    await click('.k-modal .btn-danger-soft');
    expect(onRemove).toHaveBeenCalledWith('m0', 3);
    expect(
      (await axe.run(container)).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  } finally {
    unmount();
  }
}, 30000);
