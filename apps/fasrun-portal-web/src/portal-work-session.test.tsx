// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { FasrunThemeProvider } from '@fasrun/ui';
import { XINGHE_INITIAL_TODOS } from '@fasrun/plugin-entry-web';
import { AgentPage, AssistantBridge } from './web/shell/AgentPage.js';
import { portalApi, type TenantData, type WorkContext, type WorkSessionSnapshot } from './web/api/portal-api.js';
import type { PortalAuthSession } from './auth.js';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function interact(run: () => void) {
  await act(async () => {
    run();
    await Promise.resolve();
  });
}
async function press(label: string) {
  const button = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
  expect(button, label).toBeDefined();
  await interact(() => button!.click());
}
async function input(value: string, selector = '[data-testid="assistant-prompt-input"]') {
  const el = document.querySelector<HTMLTextAreaElement>(selector)!;
  expect(el.disabled).toBe(false);
  await interact(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
it.each(['light', 'dark'] as const)('工作会话 %s · 共享订阅、隐私、门禁定位、插话与点名、人工接管', async (theme) => {
  const orgId = 'org',
    teamId = 'tm',
    workId = 'w';
  const session = {
    orgId,
    teamId: theme === 'dark' ? null : teamId,
    user: { memberId: 'me', name: '小林' },
    roles: ['team_lead'],
  } as unknown as PortalAuthSession;
  const createdAt = new Date().toISOString();
  const work = {
    id: workId,
    workKey: 'FR-123',
    title: '回归验证',
    repo: 'repo',
    status: 'executing',
    teamId,
    triggerMemberId: 'me',
  };
  vi.spyOn(portalApi, 'load').mockResolvedValue({
    workList: [work],
    repos: [],
    processes: [],
  } as unknown as TenantData);
  vi.spyOn(portalApi, 'recent').mockResolvedValue({ targets: [], recentQueries: [], recentVisits: [] });
  vi.spyOn(portalApi, 'inbox').mockResolvedValue([
    { id: 't', workId, teamId, source: 'todo', kind: 'spec_review', title: '待办', urgency: 'normal', sessionId: 's' },
  ]);

  let status = 'running';
  let authorized = true;
  vi.spyOn(portalApi, 'workContext').mockImplementation((id) =>
    Promise.resolve({
      id,
      teamId,
      repo: 'team/project',
      paused: status === 'taken_over',
      availableActions: authorized ? ['pause', 'cancel'] : [],
      layers: [],
      steps: [],
      runs: [
        {
          id: 'r',
          attemptNumber: 1,
          status,
          updatedAt: createdAt,
          startedAt: createdAt,
          canSteer: authorized,
          canQueueSteer: authorized,
        },
      ],
    } as unknown as WorkContext),
  );
  const todo = {
    ...XINGHE_INITIAL_TODOS[0],
    id: 't',
    orgId,
    teamId,
    workId,
    kind: 'spec_review',
    status: 'pending',
    assigneeMemberIds: ['me'],
    decisionCard: { blockingReason: '确认范围', options: [{ id: 'yes', value: 'approve', label: '同意' }] },
  };
  let pending = true;
  const get = vi.spyOn(portalApi, 'workSession').mockImplementation((id) =>
    Promise.resolve({
      mentionableMembers: [
        { id: 'peer', name: '小秦' },
        { id: 'other', name: '王同事' },
      ],
      session: { id: 's', workId: id, orgId, contextRef: { teamId }, title: work.title },
      participants: [
        { memberId: 'me', role: 'owner' },
        { memberId: 'peer', name: '小秦', role: 'collaborator' },
      ],
      messages: ['peer', 'me'].map((ownerMemberId) => ({
        id: ownerMemberId,
        orgId,
        conversationId: 's',
        role: 'assistant',
        ownerMemberId,
        content: ownerMemberId === 'me' ? '本人成本' : '他人费用',
        createdAt,
        visibility: 'private_only',
        sources: [],
      })),
      activeTodos: pending ? [todo] : [],
      lastEventSeq: 1,
    } as unknown as WorkSessionSnapshot),
  );
  const read = vi.spyOn(portalApi, 'readSession').mockResolvedValue({});
  const steer = vi.spyOn(portalApi, 'steer').mockResolvedValue({ messageId: 'i', status: 'sent', sentAt: createdAt });
  const send = vi
    .spyOn(portalApi, 'sendSession')
    .mockResolvedValue({} as Awaited<ReturnType<typeof portalApi.sendSession>>);
  const take = vi.spyOn(portalApi, 'takeover').mockImplementation(() => {
    status = 'taken_over';
    return Promise.resolve();
  });
  const give = vi.spyOn(portalApi, 'handback').mockImplementation(() => {
    status = 'queued';
    return Promise.resolve();
  });
  const stream = new EventTarget();
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const submit = async () => {
    await interact(() => container.querySelector<HTMLButtonElement>('[data-testid="assistant-send-btn"]')!.click());
  };
  const renderRoom = (query: string) =>
    interact(() =>
      root.render(
        <FasrunThemeProvider theme={theme}>
          <AssistantBridge
            currentPageTitle="助手"
            open
            pageMode
            currentPath="/agent"
            query={query}
            session={session}
            revision={0}
            entryEvents={stream}
            effectivePermissions={new Set(['work.view', 'work.intervene', 'work.answer'])}
            onSummary={vi.fn()}
            onNavigate={vi.fn()}
            onClose={vi.fn()}
          >
            <AgentPage onSearch={vi.fn()} />
          </AssistantBridge>
        </FasrunThemeProvider>,
      ),
    );
  try {
    await renderRoom('work=w&todo=t');
    for (const label of ['进行中工作会话（1）', '自由对话', '本人成本', '仅自己可见', '回归验证'])
      expect(container.textContent).toContain(label);
    expect(container.textContent).not.toContain('他人费用');
    expect(read).toHaveBeenCalledWith('s', 'me');
    expect(container.querySelector('[data-testid="session-gate-t"]')?.getAttribute('data-highlighted')).toBe('true');
    pending = false;
    await act(async () => {
      stream.dispatchEvent(new Event('todo.updated'));
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(get).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[data-testid="session-gate-t"]')).toBeNull();
    await input('运行测试');
    await submit();
    expect(steer).toHaveBeenCalledWith(workId, 'r', '运行测试');
    await input('@');
    const member = Array.from(container.querySelectorAll<HTMLButtonElement>('[role=option]')).find((b) =>
      b.textContent?.includes('@member:peer'),
    );
    const control = container.querySelector<HTMLTextAreaElement>('[role=combobox][aria-autocomplete=list]')!;
    expect(control.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(control.getAttribute('aria-controls')!)?.textContent).toContain('王同事');
    const first = control.getAttribute('aria-activedescendant');
    await interact(() => control.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    const next = control.getAttribute('aria-activedescendant');
    expect(next).not.toBe(first);
    expect(document.getElementById(next!)?.getAttribute('aria-selected')).toBe('true');
    await interact(() => member!.click());
    expect(control.hasAttribute('aria-expanded')).toBe(false);
    expect(container.querySelector('[aria-label="移除提及 小秦"]')).not.toBeNull();
    await input('一起讨论');
    await submit();
    expect(send).toHaveBeenCalledWith('s', '一起讨论', ['@member:peer']);
    await input('@');
    await input('@employee:release_bot');
    await press('按标识提及 · @employee:release_bot');
    await input('请检查版本');
    await submit();
    expect(send).toHaveBeenLastCalledWith('s', '请检查版本', ['@employee:release_bot']);
    expect(steer).toHaveBeenCalledTimes(1);
    await press('接管');
    expect(take).not.toHaveBeenCalled();
    await input('人工修复', 'textarea[aria-label="人工说明"]');
    await press('确认');
    expect(take).toHaveBeenCalledWith('w', '人工修复');
    expect(container.textContent).toContain('已人工接管');
    await input('接管后讨论');
    await submit();
    expect(send).toHaveBeenLastCalledWith('s', '接管后讨论', []);
    await press('交还');
    expect(give).not.toHaveBeenCalled();
    await input('修复完毕', 'textarea[aria-label="人工说明"]');
    await press('确认');
    expect(give).toHaveBeenCalledWith('w', '修复完毕');
    expect(container.textContent).toContain('插话排队');
    await input('重试');
    await submit();
    expect(steer).toHaveBeenLastCalledWith('w', 'r', '重试');
    await input('保留我的草稿');
    get.mockRejectedValueOnce(Error('offline'));
    await act(async () => {
      stream.dispatchEvent(new Event('execution.updated'));
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(control.value).toBe('保留我的草稿');
    expect(container.contains(control)).toBe(true);
    const shell = container.querySelector('[data-testid=agent-page]');
    authorized = false;
    await renderRoom('work=other');
    expect(container.querySelector('[data-testid=agent-page]')).toBe(shell);
    expect(container.querySelector<HTMLTextAreaElement>('[data-testid=assistant-prompt-input]')?.value).toBe('');
    expect(container.textContent).toContain('team/project');
    expect(container.textContent).not.toContain('暂停');
    expect(container.textContent).not.toContain('插话排队');
    expect(container.textContent).not.toContain('快捷接管');
    await input('普通讨论');
    await submit();
    expect(send).toHaveBeenLastCalledWith('s', '普通讨论', []);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
