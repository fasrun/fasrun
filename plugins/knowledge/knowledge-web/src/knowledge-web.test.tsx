// @vitest-environment happy-dom
// Unit & accessibility tests for @fasrun/plugin-knowledge-web B9 & B10 pages (SF-8 T010, R-knowledge-001, TC-UI-005).
import axe from 'axe-core';
import { STANDARD_PROCESS_TEMPLATES } from '@fasrun/plugin-knowledge-common';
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
  it('TC-UI-005 shows the five process definitions, typed steps, exclusions and synchronized proposal counts', () => {
    const processTemplates = STANDARD_PROCESS_TEMPLATES.map((f, index) => ({
      ...f,
      id: f.templateKey,
      templateVersion: 1,
      isBuiltinDefault: true,
      description: f.description ?? '',
      usage30d: 30 - index,
      activeCount: index,
    }));
    const changeProposals = (['proposed', 'proposed', 'approved'] as const).map((status, i) => ({
      status,
      id: String(i),
      orgId: state.orgId,
      retrospectiveId: null,
      workId: null,
      targetKind: 'process_template' as const,
      targetRef: 'small-change',
      title: '提案' + i,
      rationale: '来自复盘',
      proposedPayload: {},
      trust: 'untrusted' as const,
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      appliedResult: null,
      createdAt: '2026-12-12',
      updatedAt: '2026-12-12',
      createdBy: 'user',
      version: 1,
    }));
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage state={{ ...state, processTemplates, changeProposals }} actions={{}} />,
    );
    function click(selector: string) {
      act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
    }
    try {
      const panel = container.querySelector('#panel-processes')!;
      expect(panel.querySelectorAll('tbody tr')).toHaveLength(5);
      expect(Array.from(panel.querySelectorAll('tbody tr td:first-child .pill'), (el) => el.textContent)).toEqual(
        Array(5).fill('v1.0'),
      );
      expect(panel.querySelector('.mini-step-dot.system')?.textContent).toBe('接收');
      expect(panel.querySelector('.mini-step-dot.agent')?.textContent).toBe('起草变更摘要');
      expect(panel.querySelector('.mini-step-dot.human')?.textContent).toBe('等待确认');
      for (const text of [
        '系统（团队负责人）',
        '规模 = 小改动；涉及仓库数 = 1',
        '均不满足',
        '发送方是 bot',
        '涉及仓库数 ≥ 2；预计 ≥ 3 天',
      ])
        expect(panel.textContent).toContain(text);
      expect(container.querySelector('.proposal-strip-title')?.textContent).toContain('知识变更提案 2 条');
      expect(container.querySelector('.proposal-strip-body')).toBeNull();
      click('.proposal-trigger');
      expect(container.querySelectorAll('.proposal-row')).toHaveLength(2);
      expect(container.querySelector('.proposal-history')?.textContent).toContain('已确认');
      click('.proposal-strip-head button');
      expect(container.querySelector('.proposal-trigger')?.getAttribute('aria-expanded')).toBe('false');
      click('#panel-processes .filter-pill-btn:nth-child(3)');
      expect(panel.querySelectorAll('tbody tr')).toHaveLength(3);
      expect(panel.textContent).toContain('依赖安全修复');
    } finally {
      unmount();
    }
  });
  it('opens the process list and distinguishes a missing cache from an undeclared Fasfile', () => {
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage state={state} actions={{ saveGuideline: vi.fn() }} canEditKnowledge={false} />,
    );
    try {
      expect(Array.from(container.querySelectorAll('[role="tab"]'), (tab) => tab.id)).toEqual([
        'tab-processes',
        'tab-fasfile',
        'tab-guidelines',
        'tab-spec_templates',
      ]);
      expect(container.querySelectorAll('[role="tabpanel"]:not([hidden])')).toHaveLength(1);
      expect(container.querySelector('#tab-processes')?.getAttribute('aria-selected')).toBe('true');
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

  it('B9 pages filtered processes and guidelines independently in groups of ten', () => {
    const processTemplates = Array.from({ length: 13 }, (_, i) => ({
      ...state.processTemplates[0]!,
      id: 'flow' + i,
      templateKey: 'flow' + i,
      usage30d: i === 12 ? 30 : 2,
    }));
    const guidelines = Array.from({ length: 11 }, (_, i) => ({
      ...state.guidelines[0]!,
      id: 'rule' + i,
      slug: 'rule' + i,
    }));
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage state={{ ...state, processTemplates, guidelines }} actions={{}} />,
    );
    const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
    const count = (panel: string) => container.querySelectorAll('#panel-' + panel + ' tbody tr').length;
    try {
      expect(container.querySelector('select')).toBeNull();
      expect(container.querySelector('.field-search input.field-input[type=search]')).toBeTruthy();
      click('#panel-processes .toolbar-select[role=combobox]');
      click('#panel-processes .toolbar-right [role=option]:last-child');
      expect(container.querySelector('.toolbar-select')?.textContent).toContain('按最近更新');
      expect(count('processes')).toBe(10);
      click('#panel-processes [aria-label="下一页"]');
      expect(count('processes')).toBe(3);
      expect(container.querySelector('#panel-processes .table-footer')?.textContent).toContain(
        '显示 11–13 / 共 13 条流程',
      );
      click('#tab-guidelines');
      expect(count('guidelines')).toBe(10);
      click('#panel-guidelines [aria-label="下一页"]');
      expect(count('guidelines')).toBe(1);
      click('#panel-guidelines [aria-label="每页条数"]');
      click('#panel-guidelines [role="option"]:nth-child(2)');
      expect(count('guidelines')).toBe(11);
      expect(container.querySelector('#panel-guidelines .pager-btns')?.textContent).toContain('1 / 1');

      click('#tab-processes');
      expect(count('processes')).toBe(3);
      click('.filter-pill-btn:nth-child(2)');
      expect(count('processes')).toBe(1);
      click('.filter-pill-btn:first-child');
      expect(count('processes')).toBe(10);
      expect(container.querySelector('#panel-processes [aria-label="上一页"]')?.hasAttribute('disabled')).toBe(true);
    } finally {
      unmount();
    }
  });

  it('B9 groups versions, preserves unknown fields and keeps failed drafts open', async () => {
    const saveProcess = vi.fn().mockRejectedValueOnce(Error('保存失败')).mockResolvedValue(undefined);
    const f = {
      ...state.processTemplates[0]!,
      frontPhaseDefinition: { steps: ['spec.draft_tasks'], scheduled: true },
      usage30d: 12,
      activeCount: 1,
    };
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="dark">
        <main>
          <KnowledgeAndProcessesPage
            state={{ ...state, processTemplates: [{ ...f, id: 'old', templateVersion: 1 }, f] }}
            actions={{ saveProcess }}
            canEditKnowledge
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
      const panel = container.querySelector('#panel-processes')!;
      expect(panel.querySelectorAll('tbody tr')).toHaveLength(1);
      expect(panel.textContent).toContain('24 次');
      expect(panel.textContent).toContain('进行中 2 项');
      await click('.filter-pill-btn:nth-child(2)');
      await click('.text-action-btn');
      await click('dialog .chapter-chip:nth-child(2) input');
      const block = '[data-testid="process-spec-levels"]';
      expect(container.querySelector<HTMLInputElement>(block + ' tbody tr:nth-child(2) input')!.checked).toBe(true);
      await click(block + ' tbody tr:first-child input');
      await click(block + ' input[aria-label="默认层级 · 小改动"]');
      await click(block + ' tbody tr:last-child input');
      await click('.drawer-footer .btn-primary');
      expect(container.querySelector('[role=alert]')?.textContent).toContain('保存失败');
      await click('.drawer-footer .btn-primary');
      expect(saveProcess).toHaveBeenLastCalledWith(
        expect.objectContaining({
          expectedVersion: 2,
          frontPhaseDefinition: {
            ...f.frontPhaseDefinition,
            specLevels: { allowed: ['small', 'standard', 'clarify'], defaultLevel: 'small' },
          },
        }),
      );
      expect(container.querySelector('dialog')).toBeNull();
      expect(
        (await axe.run(container)).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      ).toEqual([]);
    } finally {
      unmount();
    }
  }, 30000);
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
      expect(container.querySelector('.kpi-grid')).toBeNull();
      const tabs = container.querySelectorAll<HTMLButtonElement>('.repo-tabs button');
      act(() => {
        tabs[1]!.click();
      });
      expect(container.querySelector('.inspector-card')).toBeNull();
      expect(container.querySelector('.empty')?.textContent).toContain('没有符合当前筛选条件的仓库');
      act(() => {
        tabs[0]!.click();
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
      activeWorksCount: (i % 2) * 2,
    }));
    const { container, unmount } = renderElement(<RepositoriesPage state={{ ...state, repoSettings }} actions={{}} />);
    try {
      const footer = container.querySelector('.repo-foot')!;
      expect(container.querySelector('.repo-header-stats')?.textContent).toContain(
        '20 项进行中工作（分布在 10 个仓库）',
      );
      expect(container.querySelector('.repo-tabs button:disabled')?.textContent).toContain('CI 运行异常—');
      expect(container.querySelector('.repo-tabs [data-scope=active] span')?.textContent).toBe('20');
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
      const resize = (i: number) => {
        act(() => footer.querySelector<HTMLButtonElement>('[aria-label="每页条数"]')!.click());
        act(() => footer.querySelectorAll<HTMLElement>('[role=option]')[i]!.click());
      };
      resize(1);
      expect(rows()).toHaveLength(20);
      expect(prev.disabled).toBe(true);
      resize(0);
      act(() => next.click());

      act(() => next.click());
      expect(rows()).toHaveLength(1);
      expect(next.disabled).toBe(true);
      expect(rows()[0]?.textContent).toContain('org/project-21');
      act(() => prev.click());
      expect(rows()).toHaveLength(10);
      act(() => container.querySelector<HTMLButtonElement>('.repo-tabs [data-scope="active"]')!.click());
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
      expect(container.querySelector('.repo-tabs [data-scope=all] span')?.textContent).toBe('0');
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
