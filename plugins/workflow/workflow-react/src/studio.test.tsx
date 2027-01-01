// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
let el: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  el = document.createElement('div');
  document.body.append(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});
const click = async (name: string) =>
  act(async () => {
    const btn = [...document.querySelectorAll<HTMLElement>('button,[role=option],[role=tab]')].find(
      (b) => b.textContent?.trim() === name || b.getAttribute('aria-label') === name,
    );
    expect(btn, name).toBeTruthy();
    btn!.click();
    await Promise.resolve();
  });
const fill = (input: HTMLInputElement, text: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
import { WorkflowDefinitionSchema } from '@fasrun/plugin-workflow-common';
import { WorkflowStudio, type WorkflowStudioApi } from './index.js';
const step = { key: 'workflow.human', version: '1.0.0', resumable: true };
const child = WorkflowDefinitionSchema.parse({
  id: 'wfd_' + '1'.repeat(26),
  name: '复核流程',
  version: 1,
  status: 'published',
  teamId: 'team',
  graph: {
    nodes: [{ kind: 'step', id: 'start', catalogKey: step.key, catalogVersion: step.version, waitKind: 'human' }],
  },
});
const id = 'wfd_' + '2'.repeat(26);
const run = {
  id: 'run',
  definitionId: child.id,
  teamId: 'team',
  status: 'running',
  commandState: 'running',
  definitionVersion: 1,
  durationMs: 10,
  triggerKind: 'manual',
};
const stop = vi.fn();
async function render(onDirtyChange = vi.fn(), supportsDryRun = true) {
  const api = {
    definitions: vi.fn().mockResolvedValue([{ ...child, published: child }]),
    steps: vi.fn().mockResolvedValue([
      { ...step, supportsDryRun },
      { ...step, key: 'workflow.timer' },
    ]),
    create: vi.fn().mockResolvedValue({ ...child, id, status: 'draft', version: 0, published: null }),
    save: vi
      .fn()
      .mockImplementation((key: string, graph: typeof child.graph) =>
        Promise.resolve({ ...child, id: key, graph, status: 'draft', published: null }),
      ),
    publish: vi.fn().mockResolvedValue({ ...child, id, published: { ...child, id } }),
    debug: vi.fn().mockResolvedValue({
      nodeId: 'start',
      status: 'resolved',
      tainted: true,
      outputsSummary: 'mock result',
      dryRun: true,
    }),
    start: vi.fn(),
    triggers: vi.fn().mockResolvedValue([]),
    createTrigger: vi.fn().mockResolvedValue({ id: 'wft_test', secret: 'single-display' }),
    toggle: vi.fn(),
    removeTrigger: vi.fn(),
    runs: vi.fn().mockResolvedValue([run]),
    detail: vi.fn().mockResolvedValue({
      ...run,
      nodes: [
        {
          nodeId: 'start',
          nodeKind: 'step',
          status: 'waiting',
          durationMs: 3,
          tainted: true,
          inputsSummary: 'input',
          outputsSummary: 'output',
        },
      ],
    }),
    command: vi.fn().mockResolvedValue(run),
    subscribe: vi.fn().mockReturnValue(stop),
  } satisfies WorkflowStudioApi;
  await act(async () => {
    root.render(
      <WorkflowStudio
        onDirtyChange={onDirtyChange}
        api={api}
        teams={[{ teamId: 'team', name: '研发' }]}
        teamId="team"
      />,
    );
    await Promise.resolve();
  });
  return api;
}
it('creates and publishes the selected team draft with approval fields and a child, then debugs', async () => {
  const api = await render();
  await click('新建草稿');
  fill(document.querySelector<HTMLInputElement>('[role=dialog] input')!, '自动检查');
  await click('创建草稿');
  expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ teamId: 'team', name: '自动检查' }));
  await click('添加审批字段');
  await click('节点类型');
  await click('子流程');
  await click('添加节点');
  await click('保存草稿');
  expect(api.save).toHaveBeenCalledWith(id, {
    nodes: [
      expect.objectContaining({ approvalFormSchema: expect.anything() as unknown }),
      expect.objectContaining({ kind: 'sub_workflow', definitionId: child.id }),
    ],
  });
  await click('发布版本');
  expect(api.publish).toHaveBeenCalledWith(id);
  await click('单节点调试');
  await click('开始调试');
  expect(api.debug).toHaveBeenCalledWith(id, 'start', {});
  expect(document.body.textContent).toContain('mock result');
});
it('only reveals a webhook secret until dismissed', async () => {
  const api = await render();
  await click('触发器管理');
  await click('新建触发器');
  await click('触发类型');
  await click('入站 Webhook');
  api.triggers.mockResolvedValue([
    {
      kind: 'webhook',
      teamId: 'team',
      definitionId: child.id,
      id: 'wft_test',
      enabled: true,
      config: { mode: 'async_ack', secretFingerprint: 'safe' },
    },
  ]);
  await click('确认创建');
  expect(api.createTrigger).toHaveBeenCalledWith(expect.objectContaining({ kind: 'webhook', teamId: 'team' }));
  expect(document.body.textContent).toContain('single-display');
  expect(document.body.textContent).toContain('/api/workflow/v1/webhooks/wft_test');
  await click('我已保存');
  expect(el.textContent).toContain('POST /api/workflow/v1/webhooks/wft_test');
  expect(document.body.textContent).not.toContain('single-display');
});
it('inspects executions, controls the run and disconnects on tab switch', async () => {
  const api = await render();
  await click('运行历史与实时回放');
  expect(el.querySelector('[aria-label=节点执行时间线]')?.textContent).toContain('output');
  expect(api.subscribe).toHaveBeenCalledWith('run', expect.any(Function), expect.any(Function));
  await click('暂停');
  expect(api.command).toHaveBeenCalledWith('run', 'pause');
  await click('中止');
  await click('确认');
  expect(api.command).toHaveBeenCalledWith('run', 'abort');
  stop.mockClear();
  await click('定义与编排');
  expect(stop).toHaveBeenCalledOnce();
});

it('preserves edits and assigns unique approval keys after deletion, trimming option lines on save', async () => {
  const dirty = vi.fn();
  const api = await render(dirty, false);
  const button = (s: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === s)!;
  expect(button('放弃修改').disabled).toBe(true);
  expect(button('单节点调试').disabled).toBe(true);
  expect(el.textContent).toContain('不支持安全试跑');
  await click('添加审批字段');
  await click('添加审批字段');
  await click('删除字段');
  await click('添加审批字段');
  await click('字段类型');
  await click('单选');
  const text = el.querySelector('.wfs-form textarea')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(text, ' 通过 \n \n 退回  \n');
    text.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(dirty).toHaveBeenLastCalledWith(true);
  await click('保存草稿');
  const graph = api.save.mock.calls[0]?.[1] as typeof child.graph;
  expect(graph.nodes[0]).toMatchObject({
    approvalFormSchema: [{ key: 'field2', options: ['通过', '退回'] }, { key: 'field1' }],
  });
  expect(dirty).toHaveBeenLastCalledWith(false);
});
it('allows clearing a delay while typing and selects the first asynchronously available team', async () => {
  const api = await render();
  await click('等待类型');
  await click('定时唤醒');
  const input = el.querySelector<HTMLInputElement>('input[type=number]')!;
  fill(input, '');
  expect(input.value).toBe('');
  fill(input, '120');
  await click('保存草稿');
  expect((api.save.mock.calls[0]?.[1] as typeof child.graph).nodes[0]).toMatchObject({ delaySec: 120 });
  await act(async () => {
    root.render(<WorkflowStudio key="org" api={api} teams={[]} />);
    await Promise.resolve();
  });
  await act(async () => {
    root.render(<WorkflowStudio key="org" api={api} teams={[{ teamId: 'later', name: '新团队' }]} />);
    await Promise.resolve();
  });
  await click('新建草稿');
  fill(document.querySelector<HTMLInputElement>('[role=dialog] input')!, '新流程');
  await click('创建草稿');
  expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ teamId: 'later' }));
});
