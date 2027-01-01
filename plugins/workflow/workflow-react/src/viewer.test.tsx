// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import axe from 'axe-core';
import { FasrunThemeProvider } from '@fasrun/ui';
import { ExecutableGraphSchema } from '@fasrun/plugin-workflow-common';
import { WorkflowGraphViewer, WorkflowRunInspector } from './index.js';

it.each(['light', 'dark'] as const)(
  'renders ordered nodes, recovery edges and sanitized execution metadata in %s',
  async (theme) => {
    const step = { kind: 'step', catalogKey: 'example', catalogVersion: '1.0.0' };
    const graph = ExecutableGraphSchema.parse({
      nodes: [
        { ...step, id: 'recovery' },
        { ...step, id: 'request', errorStrategy: { mode: 'fail_branch', targetStepId: 'recovery' } },
      ],
    });
    const container = document.createElement('div');
    document.body.append(container);
    try {
      container.innerHTML = renderToStaticMarkup(
        <FasrunThemeProvider theme={theme}>
          <WorkflowGraphViewer graph={graph} statuses={{ request: 'failed', recovery: 'running' }} />
          <WorkflowRunInspector
            nodes={[
              {
                nodeId: 'request',
                nodeKind: 'step',
                status: 'failed',
                durationMs: 18,
                tainted: true,
                inputsSummary: '1 项输入',
                outputsSummary: '0 项输出',
                errorCode: 'WORKFLOW_STEP_FAILED',
                errorKind: 'transient',
              },
            ]}
            debugResult={{
              nodeId: 'request',
              dryRun: true,
              tainted: false,
              outputsSummary: '1 项输出',
              status: 'resolved',
            }}
          />
        </FasrunThemeProvider>,
      );
      expect(container.querySelector('.wf-node code')?.textContent).toBe('request');
      for (const text of ['运行中', '失败 → recovery', '含污点', '18 ms', 'WORKFLOW_STEP_FAILED', '单节点调试'])
        expect(container.textContent).toContain(text);
      expect((await axe.run(container)).violations.map((v) => v.id)).toEqual([]);
    } finally {
      container.remove();
    }
  },
);
