// @vitest-environment happy-dom
// Unit, DOM & accessibility tests for @fasrun/plugin-entry-web B2/B7/B16/B17/B18 components (SF-7 T008, D-8, TC-UI-002).
import { TODO_KINDS } from '@fasrun/plugin-entry-common';
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  AssistantPlaceholderDrawer,
  CommandPaletteModal,
  ContextAssistantDrawer,
  createEntryWebPlugin,
  NotificationsPage,
  SearchResultsPage,
  TodoInboxPage,
  WorkbenchHomePage,
  XINGHE_INITIAL_NOTIFICATIONS,
  XINGHE_INITIAL_RECENT_SEARCH,
  XINGHE_INITIAL_TODOS,
  XINGHE_ORG_MAIN_ID,
  XINGHE_PORTAL_NODES,
  XINGHE_PORTAL_REPOS,
  XINGHE_PORTAL_WORKS,
  XINGHE_SEARCH_CORPUS,
  type WorkbenchActions,
  type WorkbenchStateSnapshot,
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

function buildMainOrgState(): WorkbenchStateSnapshot {
  return {
    orgId: XINGHE_ORG_MAIN_ID,
    orgName: '星河科技',
    teamId: null,
    teamName: '全部团队',
    works: XINGHE_PORTAL_WORKS.filter((w) => w.orgId === XINGHE_ORG_MAIN_ID),
    todos: XINGHE_INITIAL_TODOS.filter((t) => t.orgId === XINGHE_ORG_MAIN_ID),
    notifications: XINGHE_INITIAL_NOTIFICATIONS.filter((n) => n.orgId === XINGHE_ORG_MAIN_ID),
    nodes: XINGHE_PORTAL_NODES.filter((n) => n.orgId === XINGHE_ORG_MAIN_ID),
    repos: XINGHE_PORTAL_REPOS.filter((r) => r.orgId === XINGHE_ORG_MAIN_ID),
    searchCorpus: XINGHE_SEARCH_CORPUS.filter((c) => c.orgId === XINGHE_ORG_MAIN_ID),
    recentSearch: XINGHE_INITIAL_RECENT_SEARCH,
  };
}

function buildMockActions(): WorkbenchActions {
  return {
    resolveTodo: vi.fn(),
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
    toggleNotificationSaved: vi.fn(),
    recordSearchQuery: vi.fn(),
    recordEntityVisit: vi.fn(),
  };
}

describe('@fasrun/plugin-entry-web B2/B7/B16/B17/B18 components', () => {
  it('keeps all ten pending kinds on the board without counting running work as a decision', () => {
    const state = buildMainOrgState();
    const pending = state.todos.find((t) => t.status === 'pending')!;
    const actions = buildMockActions();
    const todos = TODO_KINDS.map((kind) => ({ ...pending, kind, id: 'todo_' + kind }));
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <WorkbenchHomePage state={{ ...state, todos }} actions={actions} onNavigate={vi.fn()} />
      </FasrunThemeProvider>,
    );
    try {
      const count = () => container.querySelector('[data-testid="kpi-pending-todos-value"]')?.textContent;
      expect(count()).toBe('10');
      expect(
        Array.from(container.querySelectorAll('.hb-lane'), (lane) => lane.querySelectorAll('.hb-decision').length),
      ).toEqual([1, 8, 1]);
      for (const todo of todos)
        expect(container.querySelectorAll('[data-testid="home-todo-item-' + todo.id + '"]')).toHaveLength(1);
      act(() => container.querySelector<HTMLButtonElement>('.hb-running-toggle')!.click());
      expect(container.querySelectorAll('.hb-lane')).toHaveLength(4);
      expect(count()).toBe('10');
      act(() =>
        container.querySelector<HTMLButtonElement>('[data-testid="home-adopt-todo_release_approval"]')!.click(),
      );
      const confirmation = container.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(confirmation.textContent).toContain('输入「确认」以确认');
      expect(confirmation.querySelector<HTMLButtonElement>('footer button:last-child')!.disabled).toBe(true);
      act(() => confirmation.querySelector<HTMLButtonElement>('footer button:first-child')!.click());
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      expect(actions.resolveTodo).not.toHaveBeenCalled();
    } finally {
      unmount();
    }
  });

  it('renders B2 WorkbenchHomePage edit mode and triggers one-click recommended adoption', () => {
    const state = buildMainOrgState();
    const actions = buildMockActions();
    const onNavigate = vi.fn();

    const plugin = createEntryWebPlugin({ getState: () => state, actions });
    expect(plugin.id).toBe('fasrun.plugin.entry');
    expect(plugin.isBuiltIn).toBe(true);

    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <WorkbenchHomePage state={state} actions={actions} onNavigate={onNavigate} />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.querySelector('[data-testid="kpi-pending-todos-value"]')?.textContent).toBe('3');
      expect(container.textContent).toContain('SF-1051');

      act(() => {
        (container.querySelector('[data-testid="workbench-edit-toggle"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="workbench-edit-panel"]')).not.toBeNull();

      const adoptBtn = container.querySelector(
        '[data-testid="home-adopt-tod_01J0XINGHE0000000000001051"]',
      ) as HTMLButtonElement;
      act(() => {
        adoptBtn.click();
      });
      expect(actions.resolveTodo).toHaveBeenCalledWith({
        todoId: 'tod_01J0XINGHE0000000000001051',
        selectedOptionId: 'opt_retry_idempotent',
        adoptedRecommendation: true,
      });
    } finally {
      unmount();
    }
  });

  it('renders B16 TodoInboxPage tabs, decision cards, L1 escalation badge, and resolved channel attribution', () => {
    const state = buildMainOrgState();
    const actions = buildMockActions();
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <TodoInboxPage state={state} actions={actions} />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('Agent 推荐');
      expect(container.textContent).toContain('L1 升级待办');
      expect(container.textContent).toContain('第 3 次执行在补偿状态机遇到未决业务边界');

      // Switch to 已处理 tab and verify cross-channel attribution
      const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      const completedTab = tabs.find((t) => t.textContent?.includes('已处理'));
      expect(completedTab).toBeDefined();
      act(() => {
        completedTab?.click();
      });
      expect(container.textContent).toContain('已由 周景行 在 飞书 处理');
    } finally {
      unmount();
    }
  });

  it('renders B17 NotificationsPage with separated failed-channel warning badge and real B7 ContextAssistantDrawer', async () => {
    const state = buildMainOrgState();
    const actions = buildMockActions();
    const onNavigate = vi.fn();
    const onActionConfirmed = vi.fn();
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <NotificationsPage state={state} actions={actions} onNavigate={onNavigate} />
          <ContextAssistantDrawer
            open
            surface="workbench"
            currentPageTitle="通知"
            currentPath="/notifications"
            memberDisplayName="周景行"
            effectivePermissions={new Set(['work.view', 'team.manage', 'policy.propose'])}
            onClose={vi.fn()}
            onNavigate={onNavigate}
            onActionConfirmed={onActionConfirmed}
          />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('飞书 · 未送达');
      expect(container.querySelector('[data-testid="context-assistant-drawer"]')).not.toBeNull();
      expect(container.textContent).toContain('周景行 经助手');
      expect(container.textContent).not.toContain('需要平台管理员接入模型网关');

      // Trigger mutating quick prompt ("暂停工作 SF-1051") -> shows confirmation card first -> confirms with "经助手"
      const quickBtns = [
        ...container.querySelectorAll('[data-testid="assistant-quick-prompt"]'),
      ] as HTMLButtonElement[];
      const pauseBtn = quickBtns.find((b) => b.textContent?.includes('暂停工作'));
      expect(pauseBtn).toBeDefined();
      await act(async () => {
        pauseBtn!.click();
        await Promise.resolve();
      });
      expect(container.querySelector('[data-testid="assistant-action-card-confirm_action"]')).not.toBeNull();
      act(() => {
        (container.querySelector('[data-testid="assistant-card-confirm-btn"]') as HTMLButtonElement).click();
      });
      expect(onActionConfirmed).toHaveBeenCalledTimes(1);
      expect(container.querySelector('[data-testid="assistant-card-status"]')?.textContent).toContain('周景行 经助手');

      // Backward-compatible export still renders real drawer
      expect(AssistantPlaceholderDrawer).toBeTypeOf('function');

      act(() => {
        (container.querySelector('[data-testid="mark-all-notifications-read"]') as HTMLButtonElement).click();
      });
      expect(actions.markAllNotificationsRead).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
    }
  });

  it('renders B18 CommandPaletteModal (role-gated create command) & SearchResultsPage with 0 serious/critical axe violations', async () => {
    const state = buildMainOrgState();
    const actions = buildMockActions();
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <SearchResultsPage state={state} actions={actions} initialQuery="SF-1051" onNavigate={vi.fn()} />
          <CommandPaletteModal
            open
            state={state}
            actions={actions}
            canCreateWork={false}
            onClose={vi.fn()}
            onNavigate={vi.fn()}
            onSubmitFullSearch={vi.fn()}
          />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.querySelector('[data-testid="cmdk-create-work"]')).toBeNull();
      expect(container.textContent).toContain('SF-1051');

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);
});

describe('SF-10 T001 Workbench home', () => {
  it('submits an explicit alternative and keeps empty filters separate from the total', () => {
    const state = buildMainOrgState();
    const actions = buildMockActions();
    const { container, unmount } = renderElement(
      <WorkbenchHomePage state={state} actions={actions} onNavigate={vi.fn()} />,
    );
    try {
      const todo = state.todos.find((t) => t.kind === 'waiting_input' && t.status === 'pending')!;
      const row = container.querySelector(`[data-testid="home-todo-item-${todo.id}"]`)!;
      const idx = todo.decisionCard.options.findIndex(
        (o) => o.id !== todo.decisionCard.recommendedOptionId && !o.recommended,
      );
      act(() => {
        row.querySelectorAll<HTMLButtonElement>('.hb-options button')[idx]!.click();
      });
      act(() => {
        row.querySelector<HTMLButtonElement>('[data-testid^="home-adopt-"]')!.click();
      });
      expect(actions.resolveTodo).toHaveBeenCalledWith({
        todoId: todo.id,
        selectedOptionId: todo.decisionCard.options[idx]!.id,
        adoptedRecommendation: false,
      });
      act(() => {
        Array.from(container.querySelectorAll<HTMLButtonElement>('.hb-filters button'))
          .find((button) => button.textContent?.startsWith('待验收'))!
          .click();
      });
      expect(container.querySelector('[data-testid="home-todos-empty"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="kpi-pending-todos-value"]')?.textContent).toBe('3');
    } finally {
      unmount();
    }
  });
  it('reverts a draft on cancel and keeps the fixed inbox when cards are removed', () => {
    const dirty = vi.fn();
    const { container, unmount } = renderElement(
      <WorkbenchHomePage
        state={buildMainOrgState()}
        actions={buildMockActions()}
        onDirtyChange={dirty}
        onNavigate={vi.fn()}
      />,
    );
    const click = (text: string) =>
      act(() => {
        Array.from(container.querySelectorAll('button'))
          .find((b) => b.textContent === text)!
          .click();
      });
    try {
      click('编辑卡片');
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="移除"]')!.click());
      expect(dirty).toHaveBeenLastCalledWith(true);
      expect(container.querySelector('[data-testid="workbench-card-running"]')).toBeNull();
      expect(container.querySelector('[data-testid="home-needs-you-list"]')).not.toBeNull();
      click('取消');
      expect(dirty).toHaveBeenLastCalledWith(false);
      expect(container.querySelector('[data-testid="workbench-card-running"]')).not.toBeNull();
    } finally {
      unmount();
    }
  });
});

it('SF-10 T001 drags the entire editable card, highlights one target and reverts the order on cancel', () => {
  const dirty = vi.fn();
  const { container, unmount } = renderElement(
    <WorkbenchHomePage
      state={buildMainOrgState()}
      actions={buildMockActions()}
      onNavigate={vi.fn()}
      onDirtyChange={dirty}
    />,
  );
  try {
    const cards = () => Array.from(container.querySelectorAll<HTMLElement>('.hb-card'));
    const source = cards()[0]!,
      target = cards()[1]!;
    const dragEvent = (element: HTMLElement, type: string) =>
      act(() => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'dataTransfer', { value: { setData: vi.fn() } });
        element.dispatchEvent(event);
      });
    expect(source.getAttribute('draggable')).toBe('false');
    act(() => container.querySelector<HTMLButtonElement>('[data-testid="workbench-edit-toggle"]')!.click());
    expect(source.getAttribute('draggable')).toBe('true');
    dragEvent(source, 'dragstart');
    dragEvent(target, 'dragover');
    expect(source.dataset.dragging).toBe('true');
    expect(target.dataset.dragOver).toBe('true');
    dragEvent(source, 'dragend');
    expect(target.dataset.dragOver).toBe('false');
    expect(dirty).not.toHaveBeenCalled();
    dragEvent(source, 'dragstart');
    dragEvent(target, 'dragover');
    dragEvent(target, 'drop');
    expect(cards()[1]).toBe(source);
    expect(dirty).toHaveBeenCalledWith(true);
    act(() =>
      Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent === '取消')!
        .click(),
    );
    expect(cards()[0]).toBe(source);
  } finally {
    unmount();
  }
});

describe('SF-10 T001 todo inbox', () => {
  it('keeps an alternative selection across density changes and resolves it once', () => {
    const state = buildMainOrgState();
    const todo = state.todos.find((t) => t.kind === 'waiting_input')!;
    const actions = buildMockActions();
    const { container, unmount } = renderElement(
      <TodoInboxPage state={state} actions={actions} memberId={todo.assigneeMemberIds[0]!} canDecide />,
    );
    try {
      const card = container.querySelector<HTMLElement>('[data-testid="todo-card-' + todo.id + '"]')!;
      const radio = card.querySelectorAll<HTMLInputElement>('input[type=radio]')[1]!;
      act(() => radio.click());
      const density = container.querySelectorAll<HTMLButtonElement>('.density button');
      act(() => density[1]!.click());
      act(() => density[0]!.click());
      const submit = card.querySelector<HTMLButtonElement>('[data-testid^=todo-submit-btn]')!;
      act(() => {
        submit.click();
        submit.click();
      });
      expect(actions.resolveTodo).toHaveBeenCalledTimes(1);
      expect(actions.resolveTodo).toHaveBeenCalledWith({
        todoId: todo.id,
        selectedOptionId: radio.value,
        adoptedRecommendation: false,
      });
    } finally {
      unmount();
    }
  });
  it('keeps unassigned decisions read-only even with work creation permission', () => {
    const { container, unmount } = renderElement(
      <TodoInboxPage state={buildMainOrgState()} actions={buildMockActions()} memberId="unassigned" canDecide />,
    );
    try {
      expect(container.querySelector('.btn-primary')).toBeNull();
      expect(container.querySelector('input[type=radio]:enabled')).toBeNull();
      expect(container.querySelector('.note-input')).toBeNull();
    } finally {
      unmount();
    }
  });
});

it.each(['light', 'dark'] as const)(
  'gates live B7 on verified readiness and keeps failed prompts editable (%s)',
  async (theme) => {
    const send = vi.fn().mockRejectedValue(new Error('offline'));
    const onError = vi.fn();
    const gateway = vi
      .fn()
      .mockResolvedValueOnce({ status: 'unconfigured' })
      .mockResolvedValue({
        status: 'ready',
        models: [
          { provider: 'one', modelId: 'alpha' },
          { provider: 'two', modelId: 'beta' },
        ],
      });
    const client = { gateway, send, history: vi.fn(), conversation: vi.fn(), decide: vi.fn() };
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme={theme}>
        <ContextAssistantDrawer
          open
          currentPageTitle="工作台"
          orgName="测试组织"
          teamName="测试组"
          memberDisplayName="测试成员"
          onClose={vi.fn()}
          onError={onError}
          client={client}
        />
      </FasrunThemeProvider>,
    );
    try {
      await act(async () => {
        await Promise.resolve();
      });
      const field = () => container.querySelector<HTMLTextAreaElement>('.composer-input')!;
      expect(field().disabled).toBe(true);
      expect(container.textContent).not.toMatch(/星河|SF-1051|模拟已完成/);
      expect(container.querySelector<HTMLButtonElement>('.prompt-chip')!.disabled).toBe(true);
      await act(async () => {
        container.querySelector<HTMLButtonElement>('.gw-banner-btn')!.click();
        await Promise.resolve();
      });
      expect(field().disabled).toBe(false);
      act(() => {
        Reflect.set(HTMLTextAreaElement.prototype, 'value', '核对待办', field());
        field().dispatchEvent(new Event('input', { bubbles: true }));
      });
      const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
      click('.model-trigger');
      expect(container.querySelectorAll('[role=option]')).toHaveLength(2);
      click('.model-option:last-child');
      expect(container.querySelector('.model-trigger')?.textContent).toContain('beta');
      expect(field().value).toBe('核对待办');
      const enter = (options: KeyboardEventInit) =>
        field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...options }));
      act(() => {
        enter({ shiftKey: true });
        enter({ isComposing: true });
      });
      expect(send).not.toHaveBeenCalled();
      await act(async () => {
        enter({});
        enter({});
        await Promise.resolve();
      });
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[4]).toEqual({ provider: 'two', modelId: 'beta' });
      expect(onError).toHaveBeenCalledTimes(1);
      expect(field().value).toBe('核对待办');
      expect(
        (await axe.run(container)).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      ).toEqual([]);
    } finally {
      unmount();
    }
  },
);
