// @vitest-environment happy-dom
import axe from 'axe-core';
import { act, useState, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import {
  StepAssignments,
  TemplateAssignments,
  ReviewList,
  type InspectorContext,
} from '@fasrun/plugin-orchestration-web';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const options: ComponentProps<typeof StepAssignments>['options'] = {
  branch: 'main',
  references: [],
  knowledge: [],
  nodes: [
    {
      id: 'node',
      name: '开发机',
      online: true,
      personal: true,
      owned: true,
      teamApi: false,
      active: 0,
      capacity: 1,
      executors: [
        { executorKey: 'agy', personalSubscriptionLoggedIn: true, models: [{ id: 'gemini-neon', label: 'Neon' }] },
        {
          executorKey: 'codex',
          personalSubscriptionLoggedIn: true,
          models: [{ id: 'gpt-test', supportedEfforts: ['high', 'xhigh'], defaultEffort: 'high' }],
        },
      ],
    },
  ],
};
it.each(['light', 'dark'])(
  'TC-UI-013 %s routes each stage, renders dependencies and repairs the original PR',
  async (theme) => {
    const container = document.createElement('main');
    container.dataset.theme = theme;
    document.body.appendChild(container);
    const root = createRoot(container);
    const repairPr = vi.fn(async () => {}),
      onRefresh = vi.fn();
    const pr = {
      kind: 'code',
      order: 2,
      prNumber: 217,
      layerLabel: '代码',
      prUrl: 'https://example.test/project/pull/217',
      title: '实现',
      status: 'changes_requested',
      reviewers: [],
    };
    const context: InspectorContext = {
      id: 'work',
      layers: [],
      runs: [
        {
          id: 'review',
          attemptNumber: 3,
          executionCode: 'EXE-1002-3',
          stageRole: 'ai_review',
          executorKey: 'agy',
          actualModel: 'gemini-neon',
          modelSource: 'process.stepExecutors',
          status: 'completed',
          branchName: 'fasrun/WRK-1002',
          updatedAt: '2026-12-25T00:00:00Z',
        },
      ],
      steps: [],
      prChain: [
        { ...pr, order: 1, prNumber: 216, kind: 'spec', status: 'merged', layerLabel: '规格' },
        {
          ...pr,
          dependsOnPrNumber: 216,
          checks: [{ name: 'lint', status: 'failed', title: '格式错误' }],
          reviewComments: [{ summary: '请修复类型' }],
        },
      ],
      repairPr,
    };
    function View() {
      const [value, setValue] = useState<ComponentProps<typeof StepAssignments>['value']>({});
      const [template, setTemplate] = useState<unknown>({});
      return (
        <>
          <StepAssignments personal options={options} value={value} onChange={setValue} />
          <TemplateAssignments options={options} value={template} change={setTemplate} />
          <ReviewList work={{ reviewPrs: [] }} context={context} layers={[]} onRefresh={onRefresh} />
        </>
      );
    }
    const click = (el: Element | null | undefined) =>
      act(() => {
        (el as HTMLElement).click();
      });
    const select = (label: string, option: string, form = 0) => {
      click(container.querySelectorAll('[role="combobox"][aria-label="' + label + '"]')[form]);
      const list = Array.from(container.querySelectorAll('[role="option"]'));
      click(list.find((el) => el.textContent?.includes(option)));
    };
    try {
      act(() => root.render(<View />));
      click(container.querySelector('summary'));
      click(container.querySelectorAll('summary')[1]);
      select('评审执行器', 'Google Antigravity CLI', 1);
      select('评审模型', 'gemini-neon', 1);
      expect(container.querySelectorAll('[aria-label="评审模型"]')[1]?.textContent).toContain('Neon');
      select('规格执行器', 'Google Antigravity CLI');
      select('规格模型', 'gemini-neon');
      select('编码执行器', 'Codex');
      select('编码模型', 'gpt-test');
      select('编码推理强度', '极高');
      expect(container.textContent).toContain('Neon');
      expect(container.textContent).toContain('EXE-1002-3 · 评审 · agy · gemini-neon · 流程模板');
      expect(container.textContent).toContain('依赖 PR #216');
      expect(container.textContent).toContain('代码 PR #217');
      expect(container.textContent).toContain('格式错误');
      expect(container.textContent).toContain('请修复类型');
      await act(async () => {
        Array.from(container.querySelectorAll('button'))
          .find((el) => el.textContent === '原分支续修')!
          .click();
        await Promise.resolve();
      });
      expect(repairPr).toHaveBeenCalledOnce();
      expect(onRefresh).toHaveBeenCalledOnce();
      expect(
        (await axe.run(container)).violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? '')),
      ).toEqual([]);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);
