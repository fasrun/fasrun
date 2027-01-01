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
import { AssistantPersonaSettings } from './web/AssistantPersonaSettings.js';
import { portalApi } from './web/api/portal-api.js';
import { CreateAssistantEmployeeSchema } from '@fasrun/plugin-entry-common';
const id = 'aem_' + '1'.repeat(26);
const person = {
  ...CreateAssistantEmployeeSchema.parse({
    name: '发布评审员',
    slug: 'release',
    allowedToolNames: ['change'],
    skillPolicies: { change: 'ask' },
    shortcutTasks: [{ id: 'check', label: '检查', prompt: '请检查', pages: [], toolHint: 'change' }],
  }),
  version: 2,
  id,
};
async function setup(scope: string, settings: object = {}) {
  const api = {
    ...portalApi,
    personaSettings: vi.fn().mockResolvedValue(settings),
    employees: vi.fn().mockResolvedValue([person]),
    saveEmployee: vi.fn().mockResolvedValue(person),
    deleteEmployee: vi.fn(),
    employeeTools: vi.fn().mockResolvedValue([
      { name: 'change', title: '变更', readOnly: true, requiresSecondApprover: true, source: 'workflow' },
      { name: 'write', title: '推送', readOnly: false, source: 'plugin' },
    ]),
    personaGuidelines: vi.fn().mockResolvedValue([
      { id: 'doc1', title: '团队文档', teamId: 'team' },
      { id: 'doc2', title: '其他团队文档', teamId: 'other' },
    ]),
  };
  await act(async () => {
    root.render(<AssistantPersonaSettings scope={scope} api={api} teams={[{ teamId: 'team', name: '研发' }]} />);
    await Promise.resolve();
  });
  return api;
}
it('edits team document bindings and shortcuts without crossing team boundaries', async () => {
  const api = await setup('team');
  expect(el.textContent).not.toContain('其他团队文档');
  act(() => el.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
  await click('保存分身设置');
  expect(api.personaSettings).toHaveBeenLastCalledWith(
    'team',
    expect.objectContaining({ spec_reviewer: expect.objectContaining({ knowledgeDocumentIds: ['doc1'] }) as unknown }),
  );
});
it('manages employees, locks write skills to Ask and clears removed skill references', async () => {
  const api = await setup('organization');
  expect(el.textContent).toContain('全组织');
  await click('编辑');
  await click('change 权限');
  const allow = [...document.querySelectorAll('[role=option]')].find((x) => x.textContent?.includes('Allow'));
  expect(allow?.getAttribute('aria-disabled')).toBe('true');
  await click('change 权限');
  const form = document.querySelector('[role=dialog]')!;
  const field = [...form.querySelectorAll('label')].find((x) => x.textContent?.includes('变更'))!;
  act(() => field.querySelector('input')!.click());
  await click('保存员工');
  const data = api.saveEmployee.mock.calls[0]?.[0] as typeof person;
  expect(data).not.toHaveProperty('id');
  expect(data).not.toHaveProperty('version');
  expect(data.allowedToolNames).toEqual([]);
  expect(data.skillPolicies).toEqual({});
  expect(data.shortcutTasks[0]?.toolHint).toBeUndefined();
  expect(api.saveEmployee.mock.calls[0]?.[1]).toBe(id);
  await click('新建员工');
  const input = (title: string) =>
    [...document.querySelectorAll('[role=dialog] label')]
      .find((x) => x.textContent?.includes(title))!
      .querySelector('input')!;
  fill(input('员工标识'), 'test_bot');
  fill(input('员工名称'), '测试员工');
  await click('保存员工');
  expect(api.saveEmployee).toHaveBeenLastCalledWith(
    expect.objectContaining({ name: '测试员工', slug: 'test_bot' }),
    undefined,
  );
  await click('删除');
  await click('确认');
  expect(api.deleteEmployee).toHaveBeenCalledWith(id);
});

it('cancels settings initialization on unmount and refuses incomplete model pairs', async () => {
  const api = await setup('organization');
  const signal = api.personaSettings.mock.calls[0]?.[2] as AbortSignal;
  fill(el.querySelector<HTMLInputElement>('input[name="spec_reviewer.provider"]')!, 'gateway');
  await click('保存分身设置');
  expect(el.textContent).toContain('模型提供方与模型 ID 需成对填写');
  expect(api.personaSettings).toHaveBeenCalledOnce();
  act(() => root.render(null));
  expect(signal.aborted).toBe(true);
});
it('reports the invalid shortcut field before saving team settings', async () => {
  const api = await setup('team', {
    spec_reviewer: { shortcutTasks: [{ id: 'quick', label: '任务', prompt: '提示词', pages: ['invalid'] }] },
  });
  await click('保存分身设置');
  expect(el.textContent).toContain('第 1 个快捷任务的适用页面必须以单个 / 开头');
  expect(api.personaSettings).toHaveBeenCalledOnce();
});
it('removes stale document bindings without losing visible ones', async () => {
  const api = await setup('team', { spec_reviewer: { knowledgeDocumentIds: ['doc1', 'gone'] } });
  expect(el.textContent).toContain('已删除文档');
  await click('移除已删除文档 gone');
  expect(el.textContent).not.toContain('已删除文档');
  await click('保存分身设置');
  expect(api.personaSettings.mock.calls.at(-1)?.[1]).toMatchObject({
    spec_reviewer: { knowledgeDocumentIds: ['doc1'] },
  });
});
