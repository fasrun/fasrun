// @vitest-environment happy-dom
// Unit & accessibility tests for @fasrun/plugin-knowledge-web B9 & B10 pages (SF-8 T010, R-knowledge-001, TC-UI-005).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  createKnowledgeWebPlugin,
  KnowledgeAndProcessesPage,
  RepositoriesPage,
  XINGHE_FASFILE_CACHES,
  XINGHE_ORG_GUIDELINES,
  XINGHE_PROCESS_TEMPLATES,
  XINGHE_REPO_SETTINGS,
  XINGHE_SPEC_TEMPLATES,
} from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderElement(node: ReactElement) {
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

describe('@fasrun/plugin-knowledge-web B9 & B10', () => {
  it('TC-UI-005 renders B9 guidelines/processes/add-only spec templates/read-only Fasfile and B10 org autonomy ceiling with 0 axe violations', async () => {
    const updateRepoSetting = vi.fn();
    const state = {
      orgId: 'org_01J0XINGHE0000000000000001',
      orgName: '星河科技',
      orgMaxAutonomyLevel: 'L2' as const,
      guidelines: XINGHE_ORG_GUIDELINES,
      processTemplates: XINGHE_PROCESS_TEMPLATES,
      specTemplates: XINGHE_SPEC_TEMPLATES,
      fasfiles: XINGHE_FASFILE_CACHES,
      repoSettings: XINGHE_REPO_SETTINGS,
    };

    const plugin = createKnowledgeWebPlugin({ getState: () => state, actions: { updateRepoSetting } });
    expect(plugin.id).toBe('fasrun.plugin.knowledge');
    expect(plugin.isBuiltIn).toBe(true);

    const b9 = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <KnowledgeAndProcessesPage state={state} actions={{}} canEditKnowledge />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(b9.container.textContent).toContain('星河科技先规格后代码工程规范');
      // Switch to Fasfile read-only tab
      act(() => {
        (b9.container.querySelector('#tab-fasfile') as HTMLButtonElement).click();
      });
      expect(b9.container.querySelector('[data-testid="fasfile-readonly-code-xinghe/trade-core"]')).not.toBeNull();
      expect(b9.container.querySelector('[data-testid="fasfile-pr-link-xinghe/trade-core"]')).not.toBeNull();

      const res = await axe.run(b9.container);
      expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    } finally {
      b9.unmount();
    }

    const b10 = renderElement(
      <FasrunThemeProvider theme="dark">
        <main>
          <RepositoriesPage state={state} actions={{ updateRepoSetting }} canEditRepoSettings />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      act(() => {
        (b10.container.querySelector('[data-testid="repo-edit-btn-xinghe/trade-core"]') as HTMLButtonElement).click();
      });
      // Selecting L3 when orgMaxAutonomyLevel is L2 MUST be blocked!
      const select = b10.container.querySelector(
        '[data-testid="repo-autonomy-select-xinghe/trade-core"]',
      ) as HTMLSelectElement;
      act(() => {
        select.value = 'L3';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      act(() => {
        (b10.container.querySelector('[data-testid="repo-save-btn-xinghe/trade-core"]') as HTMLButtonElement).click();
      });
      expect(b10.container.querySelector('[data-testid="repo-autonomy-error"]')).not.toBeNull();
      expect(updateRepoSetting).not.toHaveBeenCalled();

      // Selecting L1 succeeds!
      act(() => {
        select.value = 'L1';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      act(() => {
        (b10.container.querySelector('[data-testid="repo-save-btn-xinghe/trade-core"]') as HTMLButtonElement).click();
      });
      expect(updateRepoSetting).toHaveBeenCalledTimes(1);

      const res = await axe.run(b10.container);
      expect(res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    } finally {
      b10.unmount();
    }
  }, 30_000);
});
