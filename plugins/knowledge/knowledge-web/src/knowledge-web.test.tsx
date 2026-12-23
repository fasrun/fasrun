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

  it('TC-UI-005 renders B9 guidelines/processes/add-only spec templates/read-only Fasfile and B10 org autonomy ceiling with 0 axe violations', async () => {
    const updateRepoSetting = vi.fn();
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
      const levels = b10.container.querySelector('[data-testid="repo-autonomy-select-xinghe/trade-core"]')!;
      const blocked = levels.querySelector<HTMLInputElement>('[value="L3"]')!;
      expect(blocked.disabled).toBe(true);
      act(() => blocked.click());
      expect(blocked.checked).toBe(false);
      expect(updateRepoSetting).not.toHaveBeenCalled();
      act(() => levels.querySelector<HTMLInputElement>('[value="L1"]')!.click());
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
  it('opens the overview and distinguishes a missing cache from an undeclared Fasfile', () => {
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage state={state} actions={{ saveGuideline: vi.fn() }} canEditKnowledge={false} />,
    );
    try {
      expect(container.querySelector('#tab-all')?.getAttribute('aria-selected')).toBe('true');
      expect(container.querySelector('form')).toBeNull();
      const repo = container.querySelector<HTMLButtonElement>('[title="xinghe/portal-web"]');
      act(() => {
        repo?.click();
      });
      expect(container.querySelector('.info-strip:last-child')?.textContent).toContain('暂无同步数据');
      expect(container.querySelector('[data-testid^="fasfile-pr-link-"]')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('validates headings in the edited draft even when the task identifier remains', () => {
    const { container, unmount } = renderElement(<KnowledgeAndProcessesPage state={state} actions={{}} />);
    try {
      const click = (selector: string) =>
        act(() => {
          (container.querySelector(selector) as HTMLButtonElement).click();
        });
      click('#tab-spec_templates');
      click('.template-item:nth-last-of-type(1)');
      const editor = container.querySelector('details textarea') as HTMLTextAreaElement;
      const validate = '[data-testid="spec-template-validate-btn"]';
      const feedback = '[data-testid="spec-template-validation-msg"]';
      click(validate);
      expect(container.querySelector(feedback)?.textContent).toContain('校验通过');
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(editor, '## 验证说明\nT001');
        editor.dispatchEvent(new Event('input', { bubbles: true }));
      });
      click(validate);
      expect(container.querySelector(feedback)?.textContent).toContain('校验失败');
      expect(container.querySelector(feedback)?.textContent).toContain('任务');
    } finally {
      unmount();
    }
  });
  it('renders an empty snapshot without phantom flows, templates or repositories', () => {
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage
        state={{ ...state, guidelines: [], processTemplates: [], specTemplates: [], fasfiles: [], repoSettings: [] }}
        actions={{}}
      />,
    );
    try {
      for (const label of ['暂无处理流程', '暂无关联仓库', '暂无组织规范', '暂无规格模板'])
        expect(container.textContent).toContain(label);
      expect(container.querySelector('form')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('hides editing for viewers and clears stale repository details when filtering', () => {
    const { container, unmount } = renderElement(
      <RepositoriesPage state={state} actions={{ updateRepoSetting: vi.fn() }} canEditRepoSettings={false} />,
    );
    try {
      expect(container.querySelector('[data-testid^="repo-edit-btn-"]')).toBeNull();
      expect(container.querySelectorAll('.repo-table tbody tr')).toHaveLength(state.repoSettings.length);
      expect(container.querySelector('.inspector-card')).toBeNull();
      const open = () =>
        act(() => {
          container.querySelector<HTMLButtonElement>('.repo-name')!.click();
        });
      open();
      expect(container.querySelector('.inspector-card')).not.toBeNull();
      expect(container.querySelector('[data-tab=config]')).toBeNull();
      act(() => {
        container.querySelector<HTMLButtonElement>('.fr-drawer header button')!.click();
      });
      const cards = container.querySelectorAll<HTMLButtonElement>('.kpi-card');
      act(() => {
        cards[1]!.click();
      });
      expect(container.querySelector('.inspector-card')).toBeNull();
      expect(container.querySelector('.empty')?.textContent).toContain('没有符合当前筛选条件的仓库');
      act(() => {
        cards[0]!.click();
      });
      expect(container.querySelector('.fr-drawer')).toBeNull();
      open();
      expect(container.querySelector('.inspector-card')).not.toBeNull();
    } finally {
      unmount();
    }
  });
  it('shares one drawer and guards the configuration draft across repository tabs', () => {
    const save = vi.fn(),
      specs = vi.fn();
    const { container, unmount } = renderElement(
      <RepositoriesPage state={state} actions={{ updateRepoSetting: save }} onSpecs={specs} />,
    );
    const click = (s: string) =>
      act(() => {
        container.querySelector<HTMLButtonElement>(s)!.click();
      });
    try {
      click('.repo-name');
      const drawer = container.querySelector('.fr-drawer')!;
      expect(drawer.querySelector('[data-tab=overview]')?.getAttribute('aria-selected')).toBe('true');
      click('[data-tab=config]');
      click('.repo-choice input[value=L1]');
      click('[data-tab=runs]');
      expect(drawer.querySelector('[data-tab=config] i')).not.toBeNull();
      expect(drawer.textContent).toContain('最近 CI 状态');
      click('.ins-foot button');
      expect(container.querySelector('.fr-dialog')).not.toBeNull();
      expect(specs).not.toHaveBeenCalled();
      click('.fr-dialog header button');
      click('[data-tab=config]');
      expect(container.querySelector('.fr-drawer')).toBe(drawer);
      expect(container.querySelectorAll('.fr-drawer')).toHaveLength(1);
      expect(drawer.querySelector<HTMLInputElement>('[value=L1]')?.checked).toBe(true);
      click('.repo-form button[type=submit]');
      expect(save).toHaveBeenCalledOnce();
      expect(container.querySelector('.fr-drawer')).toBeNull();
    } finally {
      unmount();
    }
  });
  it.each(['light', 'dark'] as const)(
    'shares provider headings and grouped form cards in %s repository drawers',
    async (theme) => {
      const save = vi.fn();
      const { container, unmount } = renderElement(
        <FasrunThemeProvider theme={theme}>
          <main>
            <RepositoriesPage
              state={state}
              actions={{}}
              management={{
                busy: false,
                teams: [{ teamId: 'team-a', name: 'Team A' }],
                environments: [],
                integrations: [],
                save,
                sync: vi.fn(),
              }}
            />
          </main>
        </FasrunThemeProvider>,
      );
      const click = (s: string) => act(() => container.querySelector<HTMLButtonElement>(s)!.click());
      const mode = () => container.querySelector('.fr-provider-mode')?.textContent;
      const checkA11y = async () => {
        const result = await axe.run(container);
        expect(result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
      };
      try {
        expect(container.querySelector('.repo-title svg')).not.toBeNull();
        expect(container.querySelector('.repo-title')?.textContent).not.toContain(state.orgName);
        click('.repo-heading .repo-actions button');
        expect(mode()).toBe('新增仓库');
        expect(container.querySelectorAll('.repo-form-card')).toHaveLength(4);
        await checkA11y();
        click('.repo-platforms button:nth-child(2)');
        expect(container.querySelector('.fr-provider-name')?.textContent).toBe('GitLab');
        click('.fr-drawer-close');
        click('.fr-dialog footer button:last-child');
        click('.repo-name');
        const drawer = container.querySelector('.fr-drawer');
        expect(mode()).toBe('仓库详情');
        await checkA11y();
        click('[data-tab=runs]');
        click('.ins-foot button:last-child');
        expect(mode()).toBe('编辑配置');
        expect(container.querySelectorAll('.repo-form-card')).toHaveLength(3);
        await checkA11y();
        click('.repo-choice input[value=L1]');
        click('.repo-back');
        expect(container.querySelector('.fr-dialog')?.textContent).toContain('放弃并返回');
        click('.fr-dialog footer button:last-child');
        expect(container.querySelector('.fr-drawer')).toBe(drawer);
        expect(container.querySelector('[data-tab=runs]')?.getAttribute('aria-selected')).toBe('true');
        click('[data-tab=config]');
        expect(container.querySelector('[data-tab=config] i')).toBeNull();
        click('.repo-form footer button:first-child');
        expect(mode()).toBe('仓库详情');
        click('.fr-drawer-close');
        click('[data-testid^=repo-edit-btn-]');
        click('.repo-form footer button:first-child');
        expect(container.querySelector('.fr-drawer')).toBeNull();
        expect(save).not.toHaveBeenCalled();
      } finally {
        unmount();
      }
    },
  );

  it('pages filtered repositories from the footer and resets to page one when filters change', () => {
    const repoSettings = Array.from({ length: 21 }, (_, i) => ({
      ...state.repoSettings[0]!,
      repo: 'org/project-' + (i + 1),
      activeWorksCount: i % 2,
    }));
    const { container, unmount } = renderElement(<RepositoriesPage state={{ ...state, repoSettings }} actions={{}} />);
    try {
      const footer = container.querySelector('.repo-foot')!;
      const prev = footer.querySelector<HTMLButtonElement>('[aria-label="上一页"]')!;
      const next = footer.querySelector<HTMLButtonElement>('[aria-label="下一页"]')!;
      const rows = () => container.querySelectorAll('.repo-table tbody tr');
      expect(footer.textContent).toContain('同步仅从默认分支读取 Fasfile 和现行规格');
      expect(prev.disabled).toBe(true);
      expect(rows()).toHaveLength(10);
      expect(footer.textContent).toContain('显示 1–10 / 共 21 个仓库');
      const scroller = container.querySelector<HTMLElement>('.repo-scroll')!;
      scroller.scrollTop = 200;
      act(() => next.click());
      expect(scroller.scrollTop).toBe(0);
      expect(footer.textContent).toContain('显示 11–20 / 共 21 个仓库');
      act(() => next.click());
      expect(rows()).toHaveLength(1);
      expect(next.disabled).toBe(true);
      expect(rows()[0]?.textContent).toContain('org/project-21');
      act(() => prev.click());
      expect(rows()).toHaveLength(10);
      act(() => container.querySelectorAll<HTMLButtonElement>('.repo-tabs button')[2]!.click());
      expect(footer.textContent).toContain('显示 10 / 共 10 个仓库');
      expect(prev.disabled).toBe(true);
      expect(next.disabled).toBe(true);
      expect(rows()).toHaveLength(10);
    } finally {
      unmount();
    }
  });
  it('shows zero repositories without an editor for an empty snapshot', () => {
    const { container, unmount } = renderElement(
      <RepositoriesPage
        state={{ ...state, repoSettings: [] }}
        actions={{ updateRepoSetting: vi.fn() }}
        canEditRepoSettings
      />,
    );
    try {
      expect(container.querySelector('.kpi-val')?.textContent).toBe('0');
      expect(container.querySelector('[data-testid^="repo-edit-btn-"]')).toBeNull();
      expect(container.querySelector('.empty')?.textContent).toContain('暂无已接入的代码仓库');
    } finally {
      unmount();
    }
  });
});

import { repositoryPath } from './RepositoryEditor.js';
it('normalizes only GitHub repository remotes without accepting other hosts, embedded credentials or paths', () => {
  for (const remote of [
    'owner/repo',
    'https://github.com/owner/repo.git',
    'git@github.com:owner/repo.git',
    'https://github.com/owner/repo/',
  ])
    expect(repositoryPath(remote)).toBe('owner/repo');
  for (const remote of [
    'https://other.example/owner/repo',
    'https://name@github.com/owner/repo',
    'https://github.com/owner/repo/issues',
  ])
    expect(repositoryPath(remote)).toBe(remote);
});
