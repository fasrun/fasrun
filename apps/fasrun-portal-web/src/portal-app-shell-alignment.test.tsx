// @vitest-environment happy-dom
import axe from 'axe-core';
import { XINGHE_ORG_BRANCH_ID } from '@fasrun/plugin-entry-web';
import { act } from 'react';
import { AgentEntry } from './web/shell/AgentPage.js';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS } from '@fasrun/ui';
import { PortalWorkbenchApp, type PortalWorkbenchAppProps } from './web/PortalWorkbenchApp.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const mount = (props: PortalWorkbenchAppProps = {}) => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(<PortalWorkbenchApp {...props} />));
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const click = (id: string) => act(() => find(id)!.click());
  const text = (label: string) =>
    act(() =>
      Array.from(container.querySelectorAll('button'))
        .find((el) => el.textContent?.includes(label))!
        .click(),
    );
  const unmount = () => {
    act(() => root.unmount());
    container.remove();
  };
  return { container, find, click, text, unmount };
};
const key = (key: string, ctrlKey = false, target: Window | HTMLElement = window) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true }));
  });
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
afterEach(() => {
  vi.useRealTimers();
});

describe('TC-UI-010 · R-entry-011.S1/S2', () => {
  it('groups shortcut names with separate keycaps and hides unavailable quick actions', () => {
    const { text, unmount } = mount();
    try {
      key('?');
      const list = document.querySelector('.fr-shortcut-list')!;
      expect([...list.querySelectorAll('dt')].map((t) => t.textContent)).toEqual([
        '全局命令面板',
        '展开或收起侧栏',
        '打开 AI 助手',
        '快捷键一览',
        '关闭当前浮层',
      ]);
      expect([...list.querySelectorAll('dd')[0]!.querySelectorAll('kbd')].map((k) => k.textContent)).toEqual([
        '⌘',
        'Ctrl',
        'K',
      ]);
      text('知道了');
      expect(document.querySelector('.fr-shortcut-list')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('shows a personal late-night reminder in Agent and switches at 5am', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 28, 4, 59, 59));
    const { container, unmount } = mount({ initialPath: '/agent' });
    try {
      const heading = () => container.querySelector('.agent-welcome h2')?.textContent;
      expect(heading()).toMatch(/^.+，夜深了，记得早点休息$/);
      advance(1000);
      expect(heading()).toMatch(/^早上好，.+$/);
    } finally {
      unmount();
    }
  });

  it('expands the Agent permission card on hover and supports touch and keyboard', () => {
    const { find, unmount } = mount({ initialPath: '/agent' });
    try {
      const card = find('assistant-context-bar')!;
      const pointer = (type: string, pointerType: string) =>
        act(() => {
          card.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType }));
        });
      expect(card.getAttribute('aria-expanded')).toBe('false');
      expect(card.textContent).toContain('团队 API');
      expect(card.textContent).toContain('仅用本人权限 · 不提权');
      pointer('pointerover', 'mouse');
      expect(card.getAttribute('aria-expanded')).toBe('true');
      expect(card.textContent).toContain('对话仅本人可见，默认保留 30 天');
      expect(card.textContent).toContain('需第二位管理员确认');
      pointer('pointerout', 'mouse');
      expect(card.getAttribute('aria-expanded')).toBe('false');
      pointer('pointerover', 'touch');
      act(() => card.click());
      pointer('pointerout', 'touch');
      expect(card.getAttribute('aria-expanded')).toBe('true');
      key('Escape', false, card);
      expect(card.getAttribute('aria-expanded')).toBe('false');
    } finally {
      unmount();
    }
  });

  it('opens the skill center, searches within a category and applies a skill without sending the draft', () => {
    const { find, click, unmount } = mount();
    try {
      key('j', true);
      click('assistant-expand');
      expect(find('agent-history')?.textContent).not.toContain('暂无对话');
      const draft = find('assistant-prompt-input')!;
      act(() => {
        Reflect.set(HTMLTextAreaElement.prototype, 'value', '请看这个 PR', draft);
        draft.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(find('agent-new')?.getAttribute('aria-current')).toBe('true');
      click('agent-skills');
      expect(find('agent-new')?.getAttribute('aria-current')).toBe('false');
      const center = find('agent-skill-center')!;
      const cards = () => center.querySelectorAll('article');
      expect(cards()).toHaveLength(8);
      expect(find('agent-skills')?.getAttribute('aria-pressed')).toBe('true');
      const categories = center.querySelectorAll<HTMLButtonElement>('.skill-categories button');
      expect(categories).toHaveLength(5);
      act(() => categories[3]!.click());
      expect(cards()).toHaveLength(2);
      const search = center.querySelector('input')!;
      const type = (value: string) =>
        act(() => {
          Reflect.set(HTMLInputElement.prototype, 'value', value, search);
          search.dispatchEvent(new Event('input', { bubbles: true }));
        });
      type(' PR ');
      expect(cards()).toHaveLength(0);
      expect(center.textContent).toContain('未找到匹配的技能');
      type('webhook');
      expect(cards()).toHaveLength(1);
      expect(cards()[0]?.textContent).toContain('连接器诊断');
      type('PR');
      act(() => categories[4]!.click());
      act(() => center.querySelector<HTMLButtonElement>('article button')!.click());
      expect(find('agent-skill-center')).toBeNull();
      expect(find('agent-skills')?.getAttribute('aria-pressed')).toBe('false');
      expect(find('agent-new')?.getAttribute('aria-current')).toBe('true');
      const composer = find('assistant-prompt-input') as HTMLTextAreaElement;
      expect(composer.value).toContain('请看这个 PR\n请从安全');
      expect(document.activeElement).toBe(composer);
    } finally {
      unmount();
    }
  });

  it('keeps the draft between the companion and the workspace, with independent / and command search', () => {
    const { find, click, unmount } = mount();
    try {
      key('j', true);
      const field = find('assistant-prompt-input')!;
      act(() => {
        Reflect.set(HTMLTextAreaElement.prototype, 'value', '待确认草稿', field);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      click('assistant-expand');
      expect(find('context-assistant-drawer')).toBeNull();
      expect(find('agent-page')).toBeTruthy();
      expect((find('assistant-prompt-input') as HTMLTextAreaElement).value).toBe('待确认草稿');
      expect(find('agent-history')?.querySelector('header')?.textContent).toBe('Fasrun AI 助手');
      expect(find('agent-history')?.querySelector('footer')).toBeNull();
      expect(find('agent-history')?.querySelector('kbd')?.textContent).toBe('/');
      key('/');
      expect(document.activeElement).toBe(find('agent-history')?.querySelector('input'));
      key('k', true);
      expect(find('command-palette-modal')).toBeTruthy();
      key('Escape');
      click('agent-companion');
      expect(find('context-assistant-drawer')).toBeTruthy();
      expect((find('assistant-prompt-input') as HTMLTextAreaElement).value).toBe('待确认草稿');
    } finally {
      unmount();
    }
  });
  it('announces Agent status changes and opens the standalone page from the navigation row', () => {
    const element = document.createElement('div');
    const root = createRoot(element);
    const visit = vi.fn();
    try {
      for (const status of ['在线', '运行中', '待确认', '离线'] as const) {
        act(() => root.render(<AgentEntry active={false} status={status} visit={visit} />));
        const entry = element.querySelector('button')!;
        expect(entry.getAttribute('aria-label')).toBe('AI工作台 · ' + status);
        expect(entry.querySelector('.fr-agent-dot')?.getAttribute('data-state')).toBe(status);
        act(() => entry.click());
      }
      expect(visit).toHaveBeenCalledTimes(4);
    } finally {
      act(() => root.unmount());
    }
  });

  it('uses shared tooltips for the search command and the sidebar shortcut', () => {
    const { container, find, unmount } = mount({ previewSlot: true, initialPath: '/about' });
    try {
      for (const [testId, label, placement] of [
        ['topbar-search-trigger', '全局搜索与命令 ⌘K', 'bottom'],
        ['sidebar-toggle', '收起侧栏 ⌘\\', 'right'],
      ] as const) {
        const button = find(testId)!;
        act(() => button.focus());
        const tip = container.querySelector<HTMLElement>('.fr-tooltip[role=tooltip]')!;
        expect(tip.textContent).toBe(label);
        expect(tip.dataset.placement).toBe(placement);
        expect(button.getAttribute('aria-describedby')).toBe(tip.id);
        key('Escape');
        expect(container.querySelector('[role=tooltip]')).toBeNull();
        expect(button.hasAttribute('aria-describedby')).toBe(false);
      }
    } finally {
      unmount();
    }
  });

  it('shows expanded navigation tips only for clipped labels', () => {
    const { find, container, unmount } = mount();
    try {
      const button = find('nav-item-entry.nav.todos')!;
      act(() => button.focus());
      expect(container.querySelector('[role=tooltip]')).toBeNull();
      act(() => button.blur());
      Object.defineProperty(button.querySelector('.nav-item-label')!, 'scrollWidth', { value: 300 });
      act(() => button.focus());
      expect(container.querySelector('[role=tooltip]')?.textContent).toContain('收件箱');
    } finally {
      unmount();
    }
  });
  it('places inbox under Agent and the notification bell next to the account', () => {
    const { find, click, unmount } = mount();
    try {
      const shortcuts = find('sidebar-shortcuts')!;
      expect(shortcuts.parentElement).toBe(find('desktop-sidebar'));
      expect(find('sidebar-scope-trigger')).toBeNull();
      expect(find('scope-switcher-trigger')).toBeNull();
      expect([...shortcuts.querySelectorAll('.nav-item-label')].map((label) => label.textContent)).toEqual([
        '搜索',
        'AI工作台',
        '收件箱',
      ]);
      const bell = find('sidebar-notifications-btn')!;
      expect(bell.parentElement?.contains(find('user-menu-trigger-sidebar'))).toBe(true);
      expect(bell.querySelector('.nav-item-label')).toBeNull();
      expect(shortcuts.contains(find('nav-item-entry.nav.todos'))).toBe(true);
      expect(shortcuts.nextElementSibling?.tagName).toBe('HR');
      const scrollArea = shortcuts.nextElementSibling?.nextElementSibling;
      expect(scrollArea?.classList.contains('sidebar-nav')).toBe(true);
      expect(scrollArea?.querySelector('.nav-group')).toBeTruthy();
      expect(scrollArea?.contains(find('help-trigger'))).toBe(false);
      expect(find('sidebar-search-trigger')?.textContent).toContain('⌘K');
      click('sidebar-search-trigger');
      expect(find('command-palette-modal')).toBeTruthy();
      key('Escape');
      click('sidebar-toggle');
      click('agent-entry');
      expect(find('agent-page')).toBeTruthy();
      expect(find('fasrun-portal-shell')?.dataset.toolbar).toBe('none');
      expect(find('topbar-search-trigger')).toBeNull();
      expect(find('agent-companion')).toBeTruthy();
      const welcome = find('agent-page')!.querySelector('.agent-welcome')!;
      expect(welcome.querySelectorAll('.agent-cards button')).toHaveLength(3);
      expect(welcome.querySelectorAll('.agent-lists section')).toHaveLength(2);
      act(() => welcome.querySelector<HTMLButtonElement>('.agent-shortcuts button')!.click());
      expect((find('assistant-prompt-input') as HTMLTextAreaElement).value).toContain('Fasrun');
      act(() => welcome.querySelector<HTMLButtonElement>('.agent-cards button')!.click());
      expect(welcome.querySelector('.agent-cards small')?.textContent).toBe('已挂载');
      expect(find('agent-entry')?.getAttribute('aria-current')).toBe('page');
    } finally {
      unmount();
    }
  });
  it('opens notifications from the mobile menu without leaving navigation over the page', () => {
    const { find, click, unmount } = mount({ mobileViewport: true });
    try {
      click('mobile-menu-toggle');
      expect(find('mobile-nav-drawer')?.closest('.fr-drawer[data-size=navigation]')).toBeTruthy();
      expect(find('mobile-nav-drawer')?.querySelector('.nav-group-title')).toBeNull();
      expect(find('sidebar-scope-trigger')).toBeNull();
      click('sidebar-notifications-btn');
      expect(find('mobile-nav-drawer')).toBeNull();
      expect(find('notifications-drawer')).not.toBeNull();
    } finally {
      unmount();
    }
  });
  it('keeps the home editor shortcut separate from the shell command palette', () => {
    const { find, container, unmount } = mount();
    try {
      expect(container.querySelector('.hb-heading')?.textContent).not.toContain('⌘K');
      key('e');
      expect(find('home-card-editor')).toBeTruthy();
      key('Escape');
      expect(find('home-card-editor')).toBeNull();
      key('e');
      expect(find('workbench-edit-panel')).toBeNull();
      key('k', true);
      expect(find('command-palette-modal')).toBeTruthy();
      key('e', false, find('command-palette-input')!);
      expect(find('workbench-edit-panel')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('protects unsent assistant text before switching organization', () => {
    const app = mount({ rolePreset: 'team_lead', initialPath: '/agent' });
    try {
      const input = app.find('assistant-prompt-input') as HTMLTextAreaElement;
      act(() => {
        Reflect.set(HTMLTextAreaElement.prototype, 'value', '未发草稿', input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      app.click('user-menu-trigger-sidebar');
      app.click('scope-switcher-trigger');
      app.click('scope-option-' + XINGHE_ORG_BRANCH_ID + '-all');
      expect(app.container.textContent).toContain('放弃并离开');
      expect(input.value).toBe('未发草稿');
    } finally {
      app.unmount();
    }
  });
  it('shares saved layouts across organizations but isolates accounts', () => {
    const rolePreset = 'team_lead';
    const first = mount({ rolePreset });
    try {
      first.click('workbench-edit-toggle');
      first.text('添加卡片');
      first.click('toggle-card-reviews');
      key('Escape');
      first.click('workbench-edit-toggle');
      first.click('workbench-edit-toggle');
      first.text('恢复默认');
      first.text('取消');
      first.click('user-menu-trigger-sidebar');
      first.click('scope-switcher-trigger');
      first.click('scope-option-' + XINGHE_ORG_BRANCH_ID + '-all');
      first.click('user-menu-trigger-sidebar');
      expect(first.find('scope-switcher-trigger')?.textContent).toContain('星河云研');
      key('Escape');
      expect(first.find('workbench-card-reviews')).toBeTruthy();
      first.click('workbench-edit-toggle');
      first.text('添加卡片');
      first.click('toggle-card-activity');
      key('Escape');
      first.click('workbench-edit-toggle');
    } finally {
      first.unmount();
    }
    const other = mount({ rolePreset: 'member' });
    try {
      expect(other.find('workbench-card-reviews')).toBeNull();
    } finally {
      other.unmount();
    }
    const restored = mount({ rolePreset });
    try {
      expect(restored.find('workbench-card-reviews')).toBeTruthy();
      expect(restored.find('workbench-card-activity')).toBeTruthy();
    } finally {
      restored.unmount();
      window.localStorage.removeItem('fasrun.workbench.layout.v2:mem_01J0XINGHE0000000000000003');
    }
  });

  it('migrates a layout saved under another organization for the same account', () => {
    const member = 'mem_01J0XINGHE0000000000000003';
    const legacy = 'fasrun.workbench.layout.v1:' + JSON.stringify([member, XINGHE_ORG_BRANCH_ID]);
    const account = 'fasrun.workbench.layout.v2:' + member;
    const layout = JSON.stringify([{ id: 'reviews', wide: true }]);
    window.localStorage.setItem(legacy, layout);
    const app = mount({ rolePreset: 'team_lead' });
    try {
      expect(app.find('workbench-card-reviews')?.dataset.wide).toBe('true');
      expect(window.localStorage.getItem(account)).toBe(layout);
    } finally {
      app.unmount();
      window.localStorage.removeItem(legacy);
      window.localStorage.removeItem(account);
    }
  });

  it('scopes machine details, merged work and weekly team API costs on the home cards', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 18, 12));
    const app = mount({ rolePreset: 'team_lead' });
    try {
      expect(app.find('workbench-card-machines')?.textContent).toContain('服务 平台研发组、业务研发组 · 执行中 1');
      expect(app.find('workbench-card-completed')?.textContent).toContain('PR #204 已合并');
      expect(app.find('workbench-card-cost')?.textContent).toContain('$7.20');
      expect(app.container.querySelector('.hb-machine-expiry')).toBeNull();
    } finally {
      app.unmount();
    }
    vi.setSystemTime(new Date(2027, 4, 15, 12));
    const lead = mount({ rolePreset: 'team_lead' });
    try {
      expect(lead.container.querySelector('.hb-machine-expiry')?.textContent).toContain('06-01 到期');
    } finally {
      lead.unmount();
    }
    const member = mount({ rolePreset: 'member' });
    try {
      expect(member.container.querySelector('.hb-machine-expiry')).toBeNull();
      expect(member.find('workbench-card-cost')?.textContent).not.toMatch(/[$¥]/);
    } finally {
      member.unmount();
    }
  });
  it('keeps a flat personal sidebar, page groups and paired collapse state in both themes', () => {
    for (const tokens of [FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS]) {
      expect(
        ['topbar-h', 'sidebar-w', 'sidebar-w-collapsed', 'statusbar-h'].map((k) => tokens['--fasrun-' + k]),
      ).toEqual(['56px', '200px', '54px', '32px']);
    }
    const { container, find, click, unmount } = mount();
    try {
      expect(find('brand-zone')?.textContent).toContain('Fasrun 帆驭Team');
      expect(find('brand-home-btn')?.getAttribute('aria-label')).toBe('Fasrun 帆驭 Team');
      expect(find('brand-home-btn')?.getAttribute('data-shell-tip')).toBe('Fasrun 帆驭 Team 个人工作台');
      const footer = container.querySelector('.sidebar-footer')!;
      expect(footer.contains(find('help-trigger'))).toBe(true);
      expect(footer.contains(find('user-menu-trigger-sidebar'))).toBe(true);
      expect(find('help-trigger')?.textContent).toBe('帮助中心');
      expect(find('user-menu-trigger-sidebar')?.querySelector('.fr-footer-label')?.textContent).toBeTruthy();
      expect(
        container.querySelector('.topbar [data-popup="user"], .topbar [data-popup="help"], .quota-card'),
      ).toBeNull();
      expect(find('global-status-bar')).toBeNull();
      expect(container.querySelector('.sidebar-nav .nav-group-title')).toBeNull();
      expect(container.querySelectorAll('.sidebar [role=navigation]')).toHaveLength(1);
      expect(find('nav-item-spec.nav.current')?.querySelector('.nav-item-label')?.textContent).toBe('规格管理');
      expect(find('nav-item-entry.nav.home')?.dataset.shellTip).toContain('仪表盘');
      expect(find('nav-item-orchestration.nav.works')?.dataset.shellTip).toContain('工作管理');
      expect(find('nav-item-knowledge.nav.repos')?.dataset.shellTip).toContain('代码仓库');
      expect(find('nav-item-spec.nav.current')?.dataset.shellTip).toContain('规格管理');
      expect(find('sidebar-library-nav')?.textContent).toContain('知识与工作流');
      expect(
        [...find('sidebar-insights-nav')!.querySelectorAll('.nav-item-label')].map((el) => el.textContent),
      ).toEqual(['组织效能', '成本管理', '活动日志']);
      expect(find('user-menu-trigger-sidebar')?.querySelector('[data-user-avatar=sidebar]')).toBeTruthy();
      expect(find('breadcrumb-scope-trigger')).toBeNull();
      click('user-menu-trigger-sidebar');
      expect(find('user-menu-popover-sidebar')?.contains(find('scope-switcher-trigger'))).toBe(true);
      expect(find('user-menu-popover-sidebar')?.querySelector('[data-user-avatar=account]')).toBeTruthy();
      expect(find('open-profile')?.textContent).toBe('个人中心');
      act(() => {
        find('scope-switcher-trigger')!.dispatchEvent(
          new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }),
        );
      });
      expect(find('scope-switcher-trigger')?.textContent).toContain('全部团队');
      expect(find('scope-switcher-popover')?.textContent).toContain('全部团队');
      expect(find('scope-switcher-popover')?.textContent).toContain('业务研发组');
      key('Escape');
      expect(find('scope-switcher-popover')).toBeNull();
      expect(find('user-menu-popover-sidebar')).not.toBeNull();
      key('Escape');
      key('\\', true);
      expect(find('fasrun-portal-shell')?.dataset.collapsed).toBe('true');
      click('help-trigger');
      expect(footer.querySelector('.fr-help')).not.toBeNull();
      click('user-menu-trigger-sidebar');
      expect(footer.querySelector('.fr-help')).toBeNull();
      expect(find('user-menu-popover-sidebar')).not.toBeNull();
      key('Escape');
      expect(find('user-menu-popover-sidebar')).toBeNull();
      act(() => find('nav-item-entry.nav.todos')!.focus());
      expect(container.querySelector('[role=tooltip]')?.textContent).toContain('收件箱');
      click('sidebar-toggle');
      expect(find('fasrun-portal-shell')?.dataset.collapsed).toBe('false');
      expect(container.querySelector('.topbar-inner')).toBeNull();
      expect(find('home-quick-create')).toBeTruthy();
      click('nav-item-orchestration.nav.works');
      const toolbar = find('works-toolbar')!;
      expect(toolbar.querySelector('strong')?.textContent).toBe('工作');
      expect(toolbar.querySelector('[aria-current="page"]')?.textContent).toBe('工作管理');
      expect(toolbar.contains(find('topbar-create-work'))).toBe(true);
      expect(find('topbar-search-trigger')).toBeNull();
      expect(find('topbar-notifications-btn')).toBeNull();
      click('nav-item-entry.nav.todos');
      expect(find('works-toolbar')).toBeNull();
      expect(find('page-todo-inbox')).toBeTruthy();
      expect(container.querySelector('.topbar-inner')).toBeNull();
      expect(find('sidebar-search-trigger')).toBeTruthy();
      for (const [item, title] of [
        ['spec.nav.current', '规格'],
        ['knowledge.nav.library', '工作流'],
        ['knowledge.nav.repos', '仓库'],
        ['environment.nav.machines', '执行节点'],
      ]) {
        click('nav-item-' + item);
        const library = find('library-toolbar')!;
        expect(library.querySelector('strong')?.textContent).toBe('库');
        expect(library.querySelector('[aria-current="page"]')?.textContent).toBe(title);
        const surface = container.querySelector('.fr-list-page')!;
        const head = surface.querySelector(':scope > .fr-list-head')!;
        expect(surface.querySelector('.main-card, .repo-panel')).toBeTruthy();
        expect(container.querySelectorAll('.fr-list-page')).toHaveLength(1);
        expect(head.querySelector('h1')?.textContent).toBe(title);
        expect(head.querySelector('.fr-list-top :is([aria-selected=true],[aria-pressed=true])')).toBeTruthy();
        expect(head.querySelector('.fr-list-bottom .fr-list-total')?.textContent).toContain('共');
        expect(head.querySelector('.fr-list-options .field-search kbd')?.textContent?.trim()).toBe('/');
        key('/', false, document.body);
        expect(document.activeElement).toBe(head.querySelector('.fr-list-options input'));
        (document.activeElement as HTMLElement).blur();
        expect(find('topbar-create-work')).toBeNull();
        expect(find('topbar-search-trigger')).toBeNull();
      }
      click('nav-item-insight.nav.workbench.analytics');
      expect(find('insights-toolbar')).toBeNull();
      expect(find('page-personal-analytics')?.querySelector('h1')?.textContent).toBe('组织效能');
      for (const [page, title] of [
        ['costs', '成本管理'],
        ['activity', '活动日志'],
      ]) {
        click('nav-item-insight.nav.workbench.' + page);
        const insights = find('insights-toolbar')!;
        expect(insights.querySelector('strong')?.textContent).toBe('洞察');
        expect(insights.querySelector('[aria-current="page"]')?.textContent).toBe(title);
        expect(find('toolbar-create')).toBeNull();
        expect(container.querySelector('.topbar-inner')).toBeNull();
      }
      click('user-menu-trigger-sidebar');
      const version = find('user-menu-version-sidebar')!;
      expect(version.textContent).toBe('当前版本： —');
      expect(version.matches('button, a, [role=menuitem], [tabindex]')).toBe(false);
      act(() => version.click());
      expect(find('user-menu-popover-sidebar')).not.toBeNull();
      expect(find('insights-toolbar')).not.toBeNull();
      click('help-trigger');
      click('help-about');
      click('quick-actions');
      expect(container.textContent).toContain('接入执行节点');
    } finally {
      unmount();
    }
  });
  it('uses the grouped palette, compact help and permission-scoped console menus', () => {
    const { container, find, click, unmount } = mount({ previewSlot: true, initialPath: '/about' });
    try {
      expect(find('shell-content-slot')).not.toBeNull();
      act(() => find('topbar-assistant-btn')!.focus());
      expect(container.querySelector('[role=tooltip]')?.textContent).toBe('AI 助手 ⌘J');
      click('help-trigger');
      expect(container.querySelector('[role=tooltip]')).toBeNull();
      expect(container.querySelector('.fr-help')?.textContent).toContain('版本更新日志v2.4');
      key('Escape');
      key('k', true);
      const input = find('command-palette-input')!;
      const rows = container.querySelectorAll('[role=option]');
      expect(rows[0]?.textContent).toBe('概览工作');
      key('ArrowDown', false, input);
      expect(rows[1]?.getAttribute('aria-selected')).toBe('true');
      key('Enter', false, input);
      expect(find('command-palette-modal')).toBeNull();
      expect(find('shell-content-slot')).toBeNull();
      click('user-menu-trigger-sidebar');
      expect(find('toggle-surface-btn')).toBeNull();
      click('config-trigger');
      expect(find('user-menu-popover-sidebar')).toBeNull();
      const link = container.querySelector('.config-links a');
      expect(link?.getAttribute('href')).toMatch(/^\/admin\//);
      expect(link?.getAttribute('target')).toBe(link?.textContent === '组织配置' ? '_blank' : null);
      key('Escape');
      expect(container.querySelector('.config-links')).toBeNull();
      click('user-menu-trigger-sidebar');
      click('scope-switcher-trigger');
      expect(find('scope-switcher-popover')?.textContent).toContain('切换所属组织');
    } finally {
      unmount();
    }
  });
  it('runs self-check, pauses countdown and undoes scoped notification reads', () => {
    vi.useFakeTimers();
    const { container, find, click, text, unmount } = mount({ initialPath: '/about' });
    try {
      click('health-trigger');
      click('health-check');
      expect(find('top-progress-bar')?.parentElement).toBe(container.querySelector('.fr-body'));
      expect(container.querySelector('.fr-toast')?.getAttribute('data-tone')).toBe('loading');
      advance(1200);
      expect(find('top-progress-bar')).toBeNull();
      const item = container.querySelector('.fr-toast')!;
      expect(item.getAttribute('data-tone')).toBe('success');
      act(() => {
        item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      advance(5000);
      expect(item.isConnected).toBe(true);
      act(() => {
        item.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      });
      advance(4501);
      expect(item.isConnected).toBe(false);
      const unread = find('sidebar-unread-badge')!.textContent;
      expect(find('sidebar-notifications-btn')?.querySelector('.notif-badge')).toBe(find('sidebar-unread-badge'));
      click('sidebar-notifications-btn');
      const drawer = find('notifications-drawer')!;
      expect(drawer.dataset.layout).toBe('panel');
      expect(drawer.querySelectorAll('[role=tablist]')).toHaveLength(1);
      expect(drawer.querySelector('nav')).toBeNull();
      expect(drawer.querySelector('footer button:last-child')).toBe(find('view-all-notifications'));
      expect(drawer.querySelectorAll('.notice-types [role=tab] span')).toHaveLength(5);
      const row = drawer.querySelector('article[data-unread="true"]')!;
      expect(row.querySelector('time')?.textContent).toMatch(/^\d{2}-\d{2} \d{2}:\d{2}$/);
      expect(row.querySelector('.notice-heading .notice-source')).toBeTruthy();
      expect(drawer.querySelector('.notice-unread')).toBeNull();
      expect(drawer.querySelector('article[data-unread=false]')).toBeNull();
      expect(drawer.textContent).not.toMatch(/仅看未读|标为未读/);
      expect(row.querySelector('.notice-summary')?.textContent).toBeTruthy();
      expect(row.querySelector('header button')?.textContent).toBe('标为已读');
      expect(row.querySelector('.fr-notice-link')?.getAttribute('title')).toBe('前往关联页面');
      expect(row.querySelector('.fr-notice-link svg')).toBeTruthy();
      text('全部标为已读');
      expect(find('topbar-unread-badge')).toBeNull();
      expect(find('sidebar-unread-badge')).toBeNull();
      text('撤销');
      expect(find('sidebar-unread-badge')?.textContent).toBe(unread);
      expect(find('topbar-unread-badge')).toBeNull();
    } finally {
      unmount();
    }
  });
  it.each([
    '/',
    '/works',
    '/repos',
    '/machines',
    '/knowledge',
    '/specs',
    '/insights/analytics',
    '/insights/costs',
    '/insights/activity',
  ])('limits the shared page actions to the title on %s', (initialPath) => {
    const { container, unmount } = mount({ initialPath });
    try {
      const actions = container.querySelectorAll('[data-fasrun-page-actions]');
      expect(actions.length).toBeGreaterThan(0);
      for (const group of actions) {
        expect(group.closest('header')?.querySelector('h1')).toBeTruthy();
        expect(group.closest('dialog, [role="dialog"], table')).toBeNull();
      }
    } finally {
      unmount();
    }
  });
  it('coordinates four drawers, presence, command palette and layered Escape', () => {
    const { find, click, container, unmount } = mount();
    try {
      click('user-menu-trigger-sidebar');
      expect(container.querySelector('[data-presence]')).toBeNull();
      click('open-profile');
      expect(find('profile-drawer')?.querySelectorAll('nav button')).toHaveLength(4);
      key('j', true);
      expect(find('profile-drawer')).toBeNull();
      expect(find('context-assistant-drawer')).not.toBeNull();
      key('k', true);
      expect(find('command-palette-modal')).not.toBeNull();
      expect(document.activeElement).toBe(find('command-palette-input'));
      key('Escape');
      expect(find('command-palette-modal')).toBeNull();
      expect(find('context-assistant-drawer')).not.toBeNull();
      key('?', false, find('assistant-prompt-input')!);
      expect(container.querySelector('.fr-dialog')).toBeNull();
      key('?');
      expect(container.querySelector('.fr-dialog')).not.toBeNull();
      key('Escape');
      key('Escape');
      click('user-menu-trigger-sidebar');
      click('menu-quota');
      expect(find('quota-drawer')?.textContent).not.toMatch(/[¥$€]/);
      click('sidebar-notifications-btn');
      expect(find('notifications-drawer')).not.toBeNull();
      expect(container.querySelectorAll('.fr-drawer')).toHaveLength(1);
    } finally {
      unmount();
    }
  });
  it('blocks dirty routes and expires inline logout confirmation', () => {
    vi.useFakeTimers();
    const { find, click, container, text, unmount } = mount({ initialPath: '/works/new' });
    try {
      act(() => {
        find('create-work-title')!.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(container.querySelector('.draft-pill')).not.toBeNull();
      click('nav-item-entry.nav.todos');
      expect(find('shell-confirm')).not.toBeNull();
      key('Escape');
      expect(find('create-work-form')).not.toBeNull();
      click('nav-item-entry.nav.todos');
      text('放弃并离开');
      expect(find('page-todo-inbox')).not.toBeNull();
      click('user-menu-trigger-sidebar');
      text('退出登录');
      expect(container.querySelector('.fr-logout')?.textContent).toContain('再次点击确认退出');
      advance(4001);
      expect(container.querySelector('.fr-logout')?.textContent).toBe('退出登录');
      text('退出登录');
      key('Escape');
      click('user-menu-trigger-sidebar');
      expect(container.querySelector('.fr-logout')?.textContent).toBe('退出登录');
      text('退出登录');
      text('再次点击确认退出');
      expect(find('toast-stack')?.textContent).toContain('OIDC');
    } finally {
      unmount();
    }
  });
  it('embeds organization management in the personal workbench content slot', () => {
    const { find, container, unmount } = mount({ initialPath: '/admin/members', rolePreset: 'org_admin' });
    try {
      expect(find('config-center')?.dataset.surface).toBe('org-admin');
      expect(container.querySelector('.app-content-slot > .config-center h1')?.textContent).toBe('组织管理');
      for (const id of ['desktop-sidebar', 'sidebar-notifications-btn', 'help-trigger', 'user-menu-trigger-sidebar'])
        expect(find(id)).not.toBeNull();
      expect(container.querySelector('.config-center > nav button svg')).toBeNull();
      expect(container.querySelector('.sidebar .config-center')).toBeNull();
      expect(find('sidebar-platform-nav')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('keeps platform-only navigation isolated and displays offline feedback', () => {
    const { container, find, unmount } = mount({
      rolePreset: 'platform_admin',
      initialPath: '/admin/platform/orgs',
      healthStatus: 'offline',
    });
    try {
      expect(container.querySelectorAll('.config-center>nav section')).toHaveLength(1);
      expect(find('sidebar-platform-nav')).not.toBeNull();
      expect(find('sidebar-notifications-btn')).not.toBeNull();
      expect(container.querySelector('.fr-banner[data-tone=offline]')).not.toBeNull();
      expect(find('quota-trigger')).toBeNull();
    } finally {
      unmount();
    }
  });
  for (const initialTheme of ['light', 'dark'] as const)
    for (const mobileViewport of [false, true]) {
      it(
        'axe ' + initialTheme + ' mobile=' + mobileViewport,
        async () => {
          for (const initialPath of ['/', '/admin/team/execution-policy']) {
            const { container, unmount } = mount({ initialTheme, mobileViewport, initialPath });
            try {
              const results = await axe.run(container);
              expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
            } finally {
              unmount();
            }
          }
        },
        90_000,
      );
    }
});

it('switches the workspace between UTF-8 locales without changing tenant names and retains the choice on reload', () => {
  sessionStorage.setItem('wizardLocale', 'en');
  const view = mount();
  try {
    expect(document.documentElement.lang).toBe('en');
    expect(view.find('nav-item-entry.nav.home')?.textContent).toContain('Dashboard');
    expect(view.find('workbench-edit-toggle')?.textContent).toContain('Edit cards');
    view.click('user-menu-trigger-sidebar');
    view.click('open-profile');
    act(() => view.container.querySelector<HTMLButtonElement>('[data-language="zh-TW"]')!.click());
    expect(document.documentElement.lang).toBe('zh-TW');
    expect(view.find('nav-item-entry.nav.home')?.textContent).toContain('儀表板');
    expect(view.find('workbench-edit-toggle')?.textContent).toContain('編輯卡片');
    expect(view.find('workbench-count-definition')?.textContent).not.toContain('星河科技');
    const reloaded = mount();
    try {
      expect(reloaded.find('nav-item-entry.nav.home')?.textContent).toContain('儀表板');
      reloaded.click('user-menu-trigger-sidebar');
      expect(reloaded.find('scope-switcher-trigger')?.textContent).toContain('星河科技');
      reloaded.click('open-profile');
      act(() => reloaded.container.querySelector<HTMLButtonElement>('[data-language="zh-CN"]')!.click());
      expect(reloaded.find('nav-item-entry.nav.home')?.textContent).toContain('仪表盘');
    } finally {
      reloaded.unmount();
    }
  } finally {
    view.unmount();
    sessionStorage.removeItem('wizardLocale');
    localStorage.removeItem('fasrun.personal.offline.locale');
  }
});
