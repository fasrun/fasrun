// @vitest-environment happy-dom
// Unit & accessibility tests for @fasrun/plugin-knowledge-web B9 & B10 pages (SF-8 T010, R-knowledge-001, TC-UI-005).
import { parse } from 'yaml';
import axe from 'axe-core';
import { PROCESS_STEPS, STANDARD_PROCESS_TEMPLATES } from '@fasrun/plugin-knowledge-common';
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

  it('filters repository health, opens the four tabs and protects active work on unbind', async () => {
    const configured = {
      ...state.repoSettings[0]!,
      repo: 'org/app',
      activeWorksCount: 1,
      activeWorksSample: [{ workKey: 'WRK-3001', title: '治理', phase: 'front' }],
      teamName: 'Alpha',
      teamId: 'a',
      connector: { connectorCode: 'CON-099', healthStatus: 'healthy', name: 'GitHub', scope: ['org/*'] },
    };
    const legacy = {
      ...state.repoSettings[1]!,
      connector: configured.connector,
      repo: 'org/legacy',
      activeWorksCount: 0,
      teamName: 'Beta',
      teamId: 'b',
    };
    const file = {
      ...state.fasfiles[0]!,
      repo: configured.repo,
      branch: 'main',
      rawYaml: 'version: 1\nagent:\n  commands: [pnpm build]\nsecurity_overrides:\n  excluded_paths: [private/**]',
    };
    const onboard = vi.fn(() => Promise.resolve({ workKey: 'WRK-3002', onboarding: { capabilityCount: 1 } }));
    const unbind = vi.fn(() => Promise.resolve());
    const loadMap = vi.fn(() =>
      Promise.resolve({
        repo: configured.repo,
        branch: 'main',
        commitSha: '123abcd',
        dataRef: 'ref://abc',
        buildCommands: [],
        testCommands: [],
        modules: [
          {
            modulePath: 'src/payment',
            directory: 'src',
            exportedSymbols: [],
            files: [],
            imports: [],
            testFiles: [],
            specReferences: ['R-demo-001'],
          },
        ],
        totalSymbols: 2,
        excludedFileCount: 3,
      }),
    );
    const openWork = vi.fn();
    const updateMap = vi.fn(() => Promise.resolve());
    const view = renderElement(
      <RepositoriesPage
        onOpenWork={openWork}
        state={{
          ...state,
          repoSettings: [configured, legacy],
          fasfiles: [file, { ...file, repo: legacy.repo, rawYaml: '' }],
        }}
        actions={{ updateRepoSetting: vi.fn() }}
        operations={{ loadMap, updateMap, onboard, unbind }}
        canEditRepoSettings
      />,
    );
    const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
    const button = (label: string) =>
      Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!;
    const click = (selector: string) => act(() => find(selector).click());
    const press = (label: string) =>
      act(async () => {
        button(label).click();
        await Promise.resolve();
      });
    try {
      expect(document.querySelectorAll('.repo-kpis article')).toHaveLength(4);
      expect(find('.repo-table').textContent).toContain('组织连接器 · 共享 2 仓');
      expect(find('.repo-kpis').textContent).toContain('1 已配 Fasfile · 1 待存量接入');
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }));
      });
      expect(document.activeElement).toBe(find('.repo-query input'));
      expect(
        document.activeElement!.dispatchEvent(
          new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }),
        ),
      ).toBe(true);
      click('[data-scope=legacy]');
      expect(find('.repo-table').textContent).not.toContain('org/app');
      await press('存量接入');
      expect(find('.rp-dialog input').getAttribute('type')).toBe('number');
      await press('发起接入工作');
      expect(onboard).toHaveBeenCalledWith(legacy.repo, 72);
      expect(find('.rp-dialog').textContent).toContain('WRK-3002');
      await press('关闭');
      await press('解绑');
      expect(button('确认解绑').disabled).toBe(true);
      const input = find('.rp-dialog input');
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, legacy.repo);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await press('确认解绑');
      expect(unbind).toHaveBeenCalledWith(legacy.repo);
      click('[data-scope=all]');
      click('[aria-label="按默认团队筛选"]');
      act(() =>
        Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
          .find((el) => el.textContent === 'Alpha')!
          .click(),
      );
      expect(find('.repo-table').textContent).not.toContain('legacy');
      expect(find('.repo-table').textContent).toContain('CON-099');
      click('.repo-name');
      expect(document.querySelectorAll('[data-tab]')).toHaveLength(4);
      await act(async () => {
        find('[data-tab=map]').click();
        await Promise.resolve();
      });
      expect(document.body.textContent).toContain('private/**');
      expect(document.body.textContent).toContain('src/payment');
      await press('原始 YAML');
      expect(find('pre').textContent).toContain('version: 1');
      await press('增量更新地图');
      expect(updateMap).toHaveBeenCalledWith(configured.repo);
      expect(loadMap).toHaveBeenCalledTimes(2);
      click('[data-tab=config]');
      expect(find('.repo-choice')).toBeTruthy();
      click('[data-tab=runs]');
      expect(find('.rp-list').textContent).toContain('WRK-3001');
      click('.rp-list a');
      expect(openWork).toHaveBeenCalledWith('WRK-3001');
      await press('安全解绑仓库');
      expect(find('.rp-dialog').textContent).toContain('WRK-3001');
      expect(button('确认解绑')).toBeUndefined();
      expect(unbind).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
    }
  });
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
      expect(b9.container.querySelector('.fasfile-kv-table')?.textContent).toContain('结算写操作');
      act(() =>
        b9.container.querySelector<HTMLButtonElement>('#panel-fasfile .process-modes button:last-child')!.click(),
      );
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
  it('TC-UI-005 shows the six process definitions, typed steps, exclusions and synchronized proposal counts', () => {
    const processTemplates = STANDARD_PROCESS_TEMPLATES.map((f, index) => ({
      ...f,
      id: f.templateKey,
      templateVersion: 1,
      isBuiltinDefault: true,
      description: f.description ?? '',
      frontPhaseDefinition: {
        ...f.frontPhaseDefinition,
        ...(index === 0
          ? {
              stepExecutors: {
                spec_draft: { executor: 'agy', modelId: 'neon', reasoningEffort: 'high' },
                code_execute: { executor: 'codex' },
              },
            }
          : {}),
      },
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
      expect(panel.querySelectorAll('tbody tr')).toHaveLength(6);
      expect(panel.textContent).toContain('自举研发（双执行器）');
      expect(panel.textContent).toContain('规格 AGY · 编码 Codex');
      expect(panel.textContent).toContain('沿用默认策略');
      expect(panel.textContent).toContain('组织共享');
      expect(Array.from(panel.querySelectorAll('tbody tr td:first-child .pill.mono'), (el) => el.textContent)).toEqual(
        Array(6).fill('v1.0'),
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
      click('#panel-processes .row-actions-cell .btn-secondary');
      expect(container.querySelector('[role=dialog]')?.textContent).toContain('AGY · 模型 neon · 推理强度 高');
      click('[role=dialog] .process-modes button:last-child');
      const lines = Array.from(container.querySelectorAll('.process-line code'), (n) => n.textContent);
      expect(lines[0]).toBe('# fasrun/workflows/small-change.yaml');
      expect(parse(lines.join('\n'))).toMatchObject({
        version: 'v1.0',
        match_rules: [{ type: 'all', rules: ['small', 'singleRepo'] }],

        stage_executors: { spec_draft: { modelId: 'neon' } },
        defaults: { gate_timeout_hours: processTemplates[0]!.gateTimeoutHours },
      });
      expect(parse(lines.join('\n'))).toHaveProperty('frontend_pipeline.0.actor', '系统');
      expect(container.querySelector('.process-source-bar')?.textContent).toContain(lines.length + ' 行');
      click('.drawer-footer .btn-secondary');
      click('.fr-list-options .process-filter');
      click('.fr-list-options [role=option]:nth-child(3)');
      expect(panel.querySelectorAll('tbody tr')).toHaveLength(4);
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
      click('.fr-list-options .toolbar-select[role=combobox]');
      click('.fr-list-options [role=option]:last-child');
      expect(container.querySelector('.toolbar-select')?.textContent).toContain('按最近更新');
      expect(count('processes')).toBe(10);
      click('#panel-processes [aria-label="下一页"]');
      expect(count('processes')).toBe(3);
      expect(container.querySelector('#panel-processes .table-footer')?.textContent).toContain(
        '显示 11–13 / 共 13 条工作流',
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
      expect(container.querySelector('#panel-processes .table-toolbar')).toBeNull();
      click('.fr-list-options .process-filter');
      const options = container.querySelectorAll('.fr-list-options [role=option]');
      expect(options).toHaveLength(4);
      expect(options[0]?.textContent).toBe('全部工作流 13');
      expect(options[1]?.textContent).toBe('高频使用（≥20次） 1');
      click('.fr-list-options [role=option]:nth-child(2)');
      expect(container.querySelector('.fr-list-total')?.textContent).toBe('共 1 项');
      expect(count('processes')).toBe(1);
      click('.fr-list-options .process-filter');
      click('.fr-list-options [role=option]:nth-child(1)');
      expect(count('processes')).toBe(10);
      expect(container.querySelector('#panel-processes [aria-label="上一页"]')?.hasAttribute('disabled')).toBe(true);
    } finally {
      unmount();
    }
  });

  it('creates a team process with structured rules, step identities and version notes', async () => {
    const saveProcess = vi.fn().mockResolvedValue(undefined);
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage teamName="核心研发组" state={state} actions={{ saveProcess }} canEditKnowledge />,
    );
    const click = async (sel: string) =>
      act(async () => {
        container.querySelector<HTMLButtonElement>(sel)!.click();
        await Promise.resolve();
      });
    const fill = (selector: string, value: string) =>
      act(() => {
        const field = container.querySelector<HTMLInputElement>(selector)!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
    try {
      await click('.page-header-right .btn-primary');
      expect(container.querySelector('.drawer-title')?.textContent).toBe('新建团队工作流');
      expect(container.querySelector<HTMLInputElement>('[role=dialog] input[readonly]')?.value).toBe('核心研发组');
      expect(container.querySelectorAll('.canvas .step-node')).toHaveLength(4);
      fill('[role=dialog] input[required]', '紧急修复');
      await click('[data-rule="bug"]');
      await click('[data-rule="standard"]');
      await click('.canvas .step-node:last-child');
      fill('.step-fields label:last-child input', '项目负责人');
      fill('[name="gateTimeoutHours"]', '12');
      fill('.process-parameters [placeholder="例如：需求评审 24 小时"]', '1 天');
      expect(container.querySelectorAll('.flow-lint .pill-green')).toHaveLength(4);
      await click('.drawer-tabs button:last-child');
      expect(container.querySelector('.k-code')?.textContent).toContain('gate_timeout_hours: 12');
      await click('.drawer-footer .btn-primary');
      expect(saveProcess).toHaveBeenCalledOnce();
      const draft: unknown = saveProcess.mock.calls[0]![0];
      expect(draft).toHaveProperty('templateKey', expect.stringMatching(/^flow-/));
      expect(draft).toMatchObject({
        name: '紧急修复',
        expectedVersion: 0,
        gateTimeoutHours: 12,
        maxReplans: 3,
        frontPhaseDefinition: {
          gateNote: '1 天',
          teamName: '核心研发组',
          changeNote: '初始版本创建',
          conditions: [{ type: 'all', rules: ['bug', 'standard'] }],
          steps: ['system.receive', 'agent.draft_spec', 'system.check_spec', 'human.confirm'],
        },
      });
      expect(draft).toHaveProperty('frontPhaseDefinition.stepDetails.3.actor', '项目负责人');
    } finally {
      unmount();
    }
  });
  it('clones a complete draft, rearranges nodes and simulates its unpublished rules without writing', async () => {
    const saveProcess = vi.fn().mockResolvedValue(undefined);
    const flow = {
      ...state.processTemplates[0]!,
      applicableWorkTypes: ['feature' as const],
      frontPhaseDefinition: {
        steps: ['system.receive', 'human.confirm'],
        stepExecutors: { spec_draft: { executor: 'agy' } },
        conditions: [{ type: 'all', rules: ['scan'] }],
        majorVersion: 2,
        custom: 'keep',
      },
    };
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage
        state={{ ...state, processTemplates: [flow] }}
        actions={{ saveProcess }}
        canEditKnowledge
      />,
    );
    const get = (selector: string) => container.querySelector<HTMLButtonElement>(selector)!;
    const click = async (selector: string) =>
      act(async () => {
        get(selector).click();
        await Promise.resolve();
      });
    try {
      await click('.fr-list-options .process-filter');
      await click('.fr-list-options [role=option]:nth-child(4)');
      await click('.clone-flow');
      expect(get('[role=dialog] input[required]').value).toContain('（自定义副本）');
      expect(get('[data-rule=scan]').getAttribute('aria-pressed')).toBe('true');
      await click('.insert-step');
      await click('[aria-label="右移步骤"]');
      expect(get('.canvas .step-node:last-child').textContent).toContain('起草规格');
      expect(get('.flow-lint .pill-orange').textContent).toContain('校验');
      await click('[aria-label="左移步骤"]');
      await click('[data-step="system.check_spec"]');
      for (const step of Object.keys(PROCESS_STEPS))
        expect(container.querySelector('[data-step="' + step + '"]')).toBeTruthy();
      expect(container.querySelectorAll('.canvas .step-node')).toHaveLength(4);
      await click('[aria-label="移除步骤 4"]');
      await click('[data-rule=standard]');
      await click('.verify-route');
      expect(get('.route-simulator').textContent).toContain('回落兜底');
      await click('.route-simulator input[type=checkbox]');
      expect(get('.route-simulator .d-card').textContent).toContain('条件命中');
      expect(get('.route-simulator .d-card').textContent).toContain('（草稿）');
      expect(saveProcess).not.toHaveBeenCalled();
      await click('.k-modal .fr-dialog-close');
      await click('.drawer-footer .btn-primary');
      const saved: unknown = saveProcess.mock.calls[0]?.[0];
      expect(saved).toHaveProperty('templateKey', expect.stringMatching(/^flow-/));
      expect(saved).toMatchObject({
        expectedVersion: 0,
        frontPhaseDefinition: {
          steps: ['system.receive', 'agent.draft_spec', 'human.confirm'],
          stepExecutors: flow.frontPhaseDefinition.stepExecutors,
          conditions: [{ type: 'all', rules: ['scan', 'standard'] }],
          custom: 'keep',
        },
      });
    } finally {
      unmount();
    }
  });
  it('keeps historical object steps intact and rejects invalid numeric settings', async () => {
    const saveProcess = vi.fn().mockResolvedValue(undefined);
    const steps = [{ custom: { action: 'review' } }];
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage
        state={{ ...state, processTemplates: [{ ...state.processTemplates[0]!, frontPhaseDefinition: { steps } }] }}
        actions={{ saveProcess }}
        canEditKnowledge
      />,
    );
    try {
      act(() => container.querySelector<HTMLButtonElement>('.text-action-btn')!.click());
      expect(container.querySelector('[role=dialog]')?.textContent).toContain('保存时保留原值');
      expect(container.querySelector('.canvas')).toBeNull();
      const max = container.querySelector<HTMLInputElement>('[name=maxReplans]')!;
      const submit = container.querySelector<HTMLButtonElement>('.drawer-footer .btn-primary')!;
      for (const v of ['', '-1', '11', '1.5', '0']) {
        act(() => {
          Reflect.set(HTMLInputElement.prototype, 'value', v, max);
          max.dispatchEvent(new Event('input', { bubbles: true }));
        });
        expect(submit.disabled).toBe(v !== '0');
      }
      await act(async () => {
        submit.click();
        await Promise.resolve();
      });
      expect(saveProcess.mock.calls[0]?.[0]).toMatchObject({ maxReplans: 0, frontPhaseDefinition: { steps } });
    } finally {
      unmount();
    }
  });
  it('focuses only the active search with / and leaves typing and command palette shortcuts alone', () => {
    const { container, unmount } = renderElement(<KnowledgeAndProcessesPage state={state} actions={{}} />);
    try {
      const key = (key: string) =>
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, metaKey: key === 'k' });
      expect(window.dispatchEvent(key('k'))).toBe(true);
      for (const tab of ['processes', 'guidelines', 'fasfile']) {
        act(() => container.querySelector<HTMLButtonElement>('#tab-' + tab)!.click());
        const input = container.querySelector<HTMLInputElement>('.fr-list-options input[type=search]')!;
        expect(window.dispatchEvent(key('/'))).toBe(false);
        expect(document.activeElement).toBe(input);
        expect(input.dispatchEvent(key('/'))).toBe(true);
      }
      expect(container.querySelector('.clone-flow')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('filters the read-only Fasfile list and opens onboarding for the selected repo', () => {
    const onOpenRepo = vi.fn();
    const missing = { ...state.fasfiles[0]!, repo: state.repoSettings[1]!.repo, rawYaml: '' };
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage
        state={{ ...state, fasfiles: [state.fasfiles[0]!, missing] }}
        actions={{}}
        onOpenRepo={onOpenRepo}
      />,
    );
    const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
    try {
      click('#tab-fasfile');
      click('.repo-filter button:last-child');
      expect(container.querySelectorAll('.repo-nav-btn')).toHaveLength(1);
      click('.open-repo');
      expect(onOpenRepo).toHaveBeenCalledWith(missing.repo);
      click('.repo-filter button:first-child');
      const input = container.querySelector<HTMLInputElement>('.fr-list-options input')!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', missing.repo, input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(container.querySelectorAll('.repo-nav-btn')).toHaveLength(1);
      expect(container.querySelector('.repo-nav-btn')?.getAttribute('title')).toBe(missing.repo);
    } finally {
      unmount();
    }
  });
  it('shows review evidence, enforces a rejection note, and confirms a Fasfile PR draft only on submit', async () => {
    const openWork = vi.fn();
    const reviewProposal = vi.fn().mockResolvedValue(undefined);
    const flow = state.processTemplates[0]!;
    const changeProposals = (['process_template', 'fasfile'] as const).map((targetKind) => ({
      targetKind,
      id: targetKind,
      workId: 'wrk_1',
      title: '更新',
      orgId: state.orgId,
      retrospectiveId: null,
      targetRef: flow.templateKey,
      rationale: '复盘记录',
      proposedPayload: targetKind === 'fasfile' ? { fasfilePatch: '+ build: make' } : { gateTimeoutHours: 72 },
      status: 'proposed' as const,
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
      <KnowledgeAndProcessesPage
        state={{ ...state, changeProposals }}
        actions={{ reviewProposal }}
        onOpenWork={openWork}
        loadWorkKey={() => Promise.resolve('WRK-1001')}
        canEditKnowledge
      />,
    );
    const get = (selector: string) => container.querySelector<HTMLButtonElement>(selector)!;
    const click = async (selector: string) =>
      act(async () => {
        get(selector).click();
        await Promise.resolve();
      });
    try {
      await click('.proposal-trigger');
      await click('.proposal-actions .btn-ghost');
      expect(get('[role=dialog]').textContent).toContain('WRK-1001');
      await click('[role=dialog] a[href*="WRK-1001"]');
      expect(openWork).toHaveBeenCalledWith('WRK-1001');
      expect(get('.diff-before').textContent).toContain(String(flow.gateTimeoutHours));
      expect(get('.diff-after').textContent).toContain('72');
      const submit = get('.fr-dialog > footer .btn-primary');
      const note = get('[role=dialog] textarea');
      for (const value of ['短意见', '请补充时限依据']) {
        act(() => {
          Reflect.set(HTMLTextAreaElement.prototype, 'value', value, note);
          note.dispatchEvent(new Event('input', { bubbles: true }));
        });
        expect(submit.disabled).toBe(value.length < 6);
      }
      await click('.fr-dialog > footer .btn-primary');
      expect(reviewProposal).toHaveBeenCalledWith('process_template', 'reject', '请补充时限依据');
      await click('.proposal-row:nth-child(2) .btn-primary');
      expect(get('.proposal-patch .diff-after').textContent).toContain('build: make');
      expect(get('[role=dialog]').textContent).toContain('采纳仅生成待审 PR 草案');
      expect(reviewProposal).toHaveBeenCalledOnce();
      await click('.fr-dialog > footer .btn-primary');
      expect(reviewProposal).toHaveBeenLastCalledWith('fasfile', 'approve', '');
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
    const errors = vi.spyOn(console, 'error');
    try {
      const panel = container.querySelector('#panel-processes')!;
      expect(panel.querySelectorAll('tbody tr')).toHaveLength(1);
      expect(panel.textContent).toContain('24 次');
      expect(panel.textContent).toContain('进行中 2 项');
      await click('#panel-processes .row-actions-cell .btn-secondary');
      expect(container.querySelector('.drawer-sub-row')?.textContent).toContain('v2.0 · 当前');
      expect(container.querySelector('[role=dialog] .process-preview')?.textContent).toContain('fasrun/workflows/');
      expect(container.querySelector('[role=dialog] .process-source')).toBeNull();
      await click('[role=dialog] .process-preview button:nth-child(2)');
      expect(container.querySelector('[role=dialog] .process-source')?.textContent).toContain('version: v2.0');
      await click('.process-versions button:last-child');
      expect(container.querySelector('[role=dialog] .process-source')?.textContent).toContain('version: v1.0');
      expect(errors.mock.calls.flat().join(' ')).not.toContain('Encountered two children with the same key');
      expect(container.querySelector('.drawer-footer .btn-primary')).toBeNull();
      await click('.drawer-footer .btn-secondary');
      await click('.fr-list-options .process-filter');
      await click('.fr-list-options [role=option]:nth-child(2)');
      await click('.text-action-btn');
      expect(container.querySelector('.drawer-sub-row')?.textContent).toContain('v2.0 → v2.1');
      await click('.drawer-back');
      expect(container.querySelector('[role=dialog] .process-preview')).not.toBeNull();
      await click('.drawer-footer .btn-primary');
      await click('[role=dialog] .chapter-chip:nth-child(2) input');
      await click('.drawer-back');
      expect(container.querySelector('.fr-drawer .fr-dialog')?.textContent).toContain('放弃修改');
      await click('.fr-drawer .fr-dialog .btn-secondary');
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
            majorVersion: 2,
            specLevels: { allowed: ['small', 'standard', 'clarify'], defaultLevel: 'small' },
          },
        }),
      );
      expect(container.querySelector('[role=dialog]')).toBeNull();
      expect(
        (await axe.run(container)).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      ).toEqual([]);
    } finally {
      errors.mockRestore();
      unmount();
    }
  }, 30000);
  it('protects default headings and validates missing sections even if the task ID remains', () => {
    for (const valid of [true, false]) {
      const specTemplates = state.specTemplates.map((t) =>
        t.layer === 'tasks' && !valid ? { ...t, bodyMarkdown: '## 验证说明\nT001' } : t,
      );
      const { container, unmount } = renderElement(
        <KnowledgeAndProcessesPage state={{ ...state, specTemplates }} actions={{}} />,
      );
      try {
        const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
        click('#tab-spec_templates');
        click('.template-item:nth-last-of-type(1)');
        const toolbar = '#panel-spec_templates .process-preview';
        expect(container.querySelector(toolbar)?.textContent).toContain('tasks.md');
        click(toolbar + ' .process-modes button:last-child');
        expect(container.querySelector('[aria-label="模板源码"]')?.textContent).toContain('T001');
        expect(container.querySelector('.template-card')).toBeNull();
        click('[data-testid="spec-template-validate-btn"]');
        const result = container.querySelector('[data-testid="spec-template-validation-msg"]')?.textContent;
        expect(result).toContain(valid ? '校验通过' : '校验失败，缺少 任务');
        click(toolbar + ' .process-modes button:first-child');
        expect(container.querySelector('.template-card')).not.toBeNull();
      } finally {
        unmount();
      }
    }
  });
  it('appends and removes a custom chapter without changing the fixed headings or nested examples', async () => {
    const saveTemplate = vi.fn().mockResolvedValue(undefined);
    const base = '## 目标\n## 范围\n## 用户场景\n### US-1 用户目标\nR-example-001\n## 成功标准\n## 待澄清';
    const after = base + '\n\n## 安全目标\n\n';
    for (const [index, bodyMarkdown] of [base, after].entries()) {
      const item = { ...state.specTemplates[0]!, bodyMarkdown, templateVersion: index + 1 };
      const { container, unmount } = renderElement(
        <KnowledgeAndProcessesPage
          state={{ ...state, specTemplates: [item] }}
          actions={{ saveTemplate }}
          canEditKnowledge
        />,
      );
      const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
      try {
        click('#tab-spec_templates');
        expect(container.querySelectorAll('.chapter-list .chapter-chip')).toHaveLength(5);
        expect(container.querySelector('#panel-spec_templates')?.textContent).toContain('锁定编号规则US-R-');
        expect(container.querySelectorAll('.custom-chapter')).toHaveLength(index);
        if (index === 0) {
          click('.chapter-add');
          const field = container.querySelector<HTMLInputElement>('[role=dialog] input[required]')!;
          act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, '安全目标');
            field.dispatchEvent(new Event('input', { bubbles: true }));
          });
        } else {
          click('.custom-chapter button');
        }
        await act(async () => {
          container.querySelector<HTMLButtonElement>('[role=dialog] button[type="submit"]')!.click();
          await Promise.resolve();
        });
        expect(saveTemplate).toHaveBeenLastCalledWith(
          expect.objectContaining({
            expectedVersion: index + 1,
            layer: 'requirements',
            bodyMarkdown: index === 0 ? after : base + '\n\n',
          }),
        );
      } finally {
        unmount();
      }
    }
  });
  it('keeps creation scoped to the selected tab and switches the template preview from the left column', () => {
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage
        state={state}
        actions={{ saveProcess: vi.fn(), saveTemplate: vi.fn() }}
        canEditKnowledge
      />,
    );
    const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
    const primary = () => container.querySelector('.fr-list-create .btn-primary')?.textContent;
    try {
      expect(primary()).toContain('新建工作流');
      click('#tab-fasfile');
      expect(primary()).toBeUndefined();
      click('#tab-spec_templates');
      expect(primary()).toContain('新增定制章节');
      expect(container.querySelector('.process-filter')).toBeNull();
      const nav = '.template-nav .template-item';
      expect(Array.from(container.querySelectorAll(nav), (item) => item.textContent)).toEqual(['需求', '设计', '任务']);
      click(nav + ':nth-of-type(2)');
      expect(container.querySelector(nav + '[aria-pressed=true]')?.textContent).toBe('设计');
      expect(container.querySelector('.templates-body .process-preview')?.textContent).toContain('design.md');
      click('.fr-list-create .chapter-add');
      expect(container.querySelector('.fr-dialog > header')?.textContent).toContain('新增定制章节');
    } finally {
      unmount();
    }
  });

  it('switches the primary action to create a guideline and previews the selected policy', () => {
    const { container, unmount } = renderElement(
      <KnowledgeAndProcessesPage
        state={state}
        actions={{ saveProcess: vi.fn(), saveGuideline: vi.fn() }}
        canEditKnowledge
      />,
    );
    const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
    try {
      click('#tab-guidelines');
      const action = '.page-header-right .btn-primary';
      expect(container.querySelector(action)?.textContent).toContain('新建规范');
      click(action);
      expect(container.querySelector('[role=dialog] .drawer-title')?.textContent).toBe('新建规范');
      expect(container.querySelector('[role=dialog] [role=combobox]')?.textContent).toContain('工程协作');
      expect(container.querySelector('[role=dialog]')?.textContent).toContain('全组织');
      click('[role=dialog] .drawer-tabs button:last-child');
      expect(container.querySelector('[role=dialog] textarea')).toBeNull();
      expect(container.querySelector('[role=dialog] .d-card')?.textContent).toContain('工程协作');
      click('[role=dialog] .fr-drawer-close');
      click('#panel-guidelines .row-actions-cell button');
      expect(container.querySelector('[role=dialog] .drawer-sub-row')?.textContent).toContain('组织规范 · 只读');
      click('[role=dialog] .process-modes button:last-child');
      expect(container.querySelector('[role=dialog] .process-source-bar')?.textContent).toContain('org-policies/');
      click('[role=dialog] .fr-drawer-close');
      click('#tab-processes');
      expect(container.querySelector(action)?.textContent).toContain('新建工作流');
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
      for (const label of ['暂无工作流', '暂无关联仓库', '暂无组织规范', '暂无规格模板'])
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
      expect(container.querySelectorAll('.repo-kpis article')).toHaveLength(4);
      const tabs = container.querySelectorAll<HTMLButtonElement>('.repo-tabs button');
      act(() => {
        container.querySelector<HTMLButtonElement>('[data-scope=l3]')!.click();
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
      expect(drawer.querySelector<HTMLInputElement>('[name=autoMergeOnExternalApproval]')?.checked).toBe(true);
      click('[name=autoMergeOnExternalApproval]');
      click('[data-tab=runs]');
      expect(drawer.querySelector('[data-tab=config] i')).not.toBeNull();
      expect(drawer.textContent).toContain('主干规格与追溯健康');
      click('.ins-foot button');
      expect(container.querySelector('.fr-dialog')).not.toBeNull();
      expect(specs).not.toHaveBeenCalled();
      click('.fr-dialog header button');
      click('[data-tab=config]');
      expect(container.querySelector('.fr-drawer')).toBe(drawer);
      expect(container.querySelectorAll('.fr-drawer')).toHaveLength(1);
      expect(drawer.querySelector<HTMLInputElement>('[value=L1]')?.checked).toBe(true);
      click('.repo-form button[type=submit]');
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ autoMergeOnExternalApproval: false }));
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
              credentials={vi.fn()}
              actions={{}}
              management={{
                busy: false,
                teams: [{ teamId: 'team-a', name: 'Team A' }],
                environments: [],
                integrations: [{ id: 'int_example', connectorCode: 'CON-001', name: 'GitHub', scope: [] }],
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
        click('.repo-heading .fr-list-create button');
        expect(mode()).toBe('新增仓库');
        const advanced = container.querySelector('details:has([name=defaultProcessTemplateId])')!;
        expect(advanced.hasAttribute('open')).toBe(false);
        expect(advanced.textContent).toContain('兜底工作流（仅未命中规则时生效）');
        expect(advanced.querySelector('button')?.textContent).toContain('按组织/团队工作流规则自动匹配');
        click('[name=integrationId] + button, [aria-label="连接器"][role=combobox]');
        expect(container.textContent).toContain('GitHub · CON-001');
        click('[aria-label="连接器"][role=combobox]');
        expect(container.querySelectorAll('.repo-form-card')).toHaveLength(4);
        await checkA11y();
        click('.repo-platforms button:nth-child(2)');
        expect(container.querySelector('.fr-provider-name')?.textContent).toBe('GitLab');
        click('.fr-drawer-close');
        click('.fr-dialog footer button:last-child');
        click('.repo-name');
        const drawer = container.querySelector('.fr-drawer');
        expect(mode()).toBe('仓库详情');
        expect(drawer?.getAttribute('data-layout')).not.toBe('panel');
        expect(drawer?.querySelectorAll('.drawer-tabs .drawer-tab')).toHaveLength(4);
        expect(drawer?.querySelector('.fr-form-body-grid > .fr-form-card')).toBeTruthy();
        expect(drawer?.querySelector('.fr-drawer-form > .fr-form-footer')).toBeTruthy();
        await checkA11y();
        click('[data-tab=runs]');
        click('.ins-foot button:last-child');
        expect(mode()).toBe('编辑配置');
        expect(drawer?.querySelectorAll('.fr-drawer-form > .fr-form-body > .fr-form-card')).toHaveLength(3);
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

  it('filters repositories by platform in the toolbar and resets pagination', () => {
    const repoSettings = Array.from({ length: 12 }, (_, i) => ({
      ...state.repoSettings[0]!,
      repo: 'org/repo-' + i,
      provider: i === 11 ? ('gitlab' as const) : ('github' as const),
    }));
    const { container, unmount } = renderElement(<RepositoriesPage state={{ ...state, repoSettings }} actions={{}} />);
    const click = (selector: string) => act(() => container.querySelector<HTMLElement>(selector)!.click());
    const select = '.fr-list-options [role=combobox][aria-label="代码平台"]';
    try {
      expect(container.querySelector('.repo-toolbar')).toBeNull();
      click('.repo-foot [aria-label="下一页"]');
      click(select);
      expect(Array.from(container.querySelectorAll('.repo-search [role=option]'), (item) => item.textContent)).toEqual([
        '全部平台 12',
        'GitHub 11',
        'GitLab 1',
        'Gitee 0',
        '自建 Git 0',
      ]);
      click('.repo-search [role=option]:nth-child(3)');
      expect(container.querySelector(select)?.textContent).toBe('GitLab 1');
      expect(container.querySelector('.fr-list-total')?.textContent).toBe('共 1 个仓库');
      expect(container.querySelector('.repo-table tbody')?.textContent).toContain('org/repo-11');
      click(select);
      click('.repo-search [role=option]:first-child');
      expect(container.querySelector('.repo-foot')?.textContent).toContain('显示 1–10 / 共 12 个仓库');
    } finally {
      unmount();
    }
  });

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
      expect(container.querySelector('.repo-tabs button:disabled')).toBeNull();
      expect(container.querySelectorAll('.repo-tabs button')).toHaveLength(5);
      expect(container.querySelector('.repo-tabs [data-scope=active] span')?.textContent).toBe('20');
      const prev = footer.querySelector<HTMLButtonElement>('[aria-label="上一页"]')!;
      const next = footer.querySelector<HTMLButtonElement>('[aria-label="下一页"]')!;
      const rows = () => container.querySelectorAll('.repo-table tbody tr');
      expect(footer.textContent).toContain('同步仅从默认分支读取 Fasfile 和现行规格');
      expect(prev.disabled).toBe(true);
      expect(rows()).toHaveLength(10);
      expect(footer.textContent).toContain('显示 1–10 / 共 21 个仓库');
      const scroller = container.querySelector<HTMLElement>('.repo-scroll tbody')!;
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
