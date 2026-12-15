// @vitest-environment happy-dom
// Unit, DOM & accessibility tests for @fasrun/plugin-environment-web C3 Machine & Execution Nodes (SF-7 T009, D-8, TC-UI-004).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it } from 'vitest';
import {
  AdminNodesPage,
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
