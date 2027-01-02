// @vitest-environment happy-dom
// Unit & accessibility tests for @fasrun/ui tokens, 17+6 dual-layer status badges, formatters, and UiSpecimenPage (SF-7 T001, D-1, R-platform-019.S1, TC-UI-001).
import { accessSync, constants, statSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { FASRUN_VARIABLES_CSS } from './token-source.js';
import axe from 'axe-core';
import { act, createRef, useState, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  FasrunConfigProvider,
  useFasrunConfig,
  PageHeader,
  Empty,
  Descriptions,
  Tooltip,
  Dropdown,
  PluginBoundary,
  Loading,
  MemberSelect,
  TAG_COLORS,
  Alert,
  FormError,
  Progress,
  Slider,
  Switch,
  Textarea,
  TimePicker,
  TimeRangePicker,
  Tag,
  AvatarIdentity,
  AVATAR_COLORS,
  ProviderDrawerHeading,
  Avatar,
  AvatarGroup,
  Badge,
  Guidance,
  ToastStack,
  animateDrawerExit,
  overflowTooltip,
  Dialog,
  ConfirmDialog,
  Link,
  Filter,
  FormLabel,
  Popconfirm,
  type FilterGroup,
  Input,
  NumberInput,
  DatePicker,
  DateRangePicker,
  SlideOverDrawer,
  Button,
  Card,
  TabBar,
  ListPageHeader,
  FasrunThemeProvider,
  UserAvatar,
  Select,
  EXECUTION_STATUS_CODES,
  EXECUTION_STATUS_META,
  FASRUN_DARK_TOKENS,
  FASRUN_FONT_MONO,
  FASRUN_FONT_SANS,
  FASRUN_LIGHT_TOKENS,
  FASRUN_TOKENS_CSS,
  formatCostDisplay,
  formatDurationChinese,
  resolveThemeMode,
  UiSpecimenPage,
  StatusBadge,
  WorkStatusBadge,
  ExecutionStatusBadge,
  WORK_STATUS_CODES,
  WORK_STATUS_META,
} from './index.js';

it('renders solid toast variants with optional descriptions, actions and dismiss controls', () => {
  const run = vi.fn(),
    dismiss = vi.fn();
  const { container, unmount } = renderElement(
    <ToastStack
      items={[
        { id: 'a', message: '正在处理', tone: 'loading', closable: false },
        { id: 'b', message: '完成', tone: 'success', description: '保存成功', action: { label: '查看', run } },
        { id: 'c', message: '警告', tone: 'warning' },
        { id: 'd', message: '失败', tone: 'error' },
      ]}
      onDismiss={dismiss}
    />,
  );
  try {
    expect(container.querySelectorAll('.fr-toast')).toHaveLength(4);
    expect(container.querySelectorAll('[aria-label="关闭提示"]')).toHaveLength(3);
    expect(container.querySelector('small')?.textContent).toBe('保存成功');
    expect(container.querySelector('[role=alert]')?.textContent).toContain('失败');
    act(() => container.querySelector<HTMLButtonElement>('[data-tone=success] button')!.click());
    expect(run).toHaveBeenCalledOnce();
    expect(dismiss).toHaveBeenCalledWith('b');
  } finally {
    unmount();
  }
});

it('centers each toast horizontally at the original offset below the top bar', () => {
  const stack = FASRUN_TOKENS_CSS.match(/\.fr-toasts\{([^}]*)\}/)?.[1];
  expect(stack).toContain('top:calc(var(--fasrun-topbar-h) + 16px + env(safe-area-inset-top, 0px))');
  expect(stack).toContain('left:50%;transform:translateX(-50%)');
  expect(stack).toContain('justify-items:center');
  expect(stack).not.toContain('translateY');
});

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

it('steps a numeric field within its limits without submitting or losing input focus', () => {
  function Example() {
    const [value, setValue] = useState<number | null>(3);
    return <NumberInput aria-label="数量" min={1} max={5} step={2} value={value} onValueChange={setValue} />;
  }
  const { container, unmount } = renderElement(<Example />);
  try {
    const input = container.querySelector('input')!;
    const up = container.querySelector<HTMLButtonElement>('[aria-label="增加"]')!;
    const down = container.querySelector<HTMLButtonElement>('[aria-label="减少"]')!;
    expect(up.type).toBe('button');
    expect(up.getAttribute('aria-controls')).toBe(input.id);
    act(() => up.click());
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('5');
    expect(up.disabled).toBe(true);
    act(() => down.click());
    act(() => down.click());
    expect(input.value).toBe('1');
    expect(down.disabled).toBe(true);
  } finally {
    unmount();
  }
});

it('keeps optional numbers empty and prevents stepping read-only and disabled fields', () => {
  const onChange = vi.fn();
  const { container, unmount } = renderElement(
    <>
      <NumberInput value={null} onValueChange={onChange} placeholder="不限" readOnly />
      <NumberInput value={5} onValueChange={onChange} disabled />
    </>,
  );
  try {
    expect(container.querySelector('input')!.value).toBe('');
    for (const button of container.querySelectorAll('button')) {
      expect(button.disabled).toBe(true);
      act(() => button.click());
    }
    expect(onChange).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});

function tabFixture(select: (key: string) => void) {
  return (
    <FasrunThemeProvider theme="light">
      <TabBar
        label="视图"
        activeKey="first"
        tabs={[
          { key: 'first', label: '全部' },
          { key: 'second', label: '已完成' },
        ]}
        onSelect={select}
      />
      <ListPageHeader
        caption="工作"
        tabs={
          <div>
            <button aria-pressed="true">全部工作</button>
          </div>
        }
        total="0"
        actions={<button>导出</button>}
      />
    </FasrunThemeProvider>
  );
}
it('shares page tab states across tab bars and list headers without styling toolbar actions', () => {
  const select = vi.fn();
  const { container, unmount } = renderElement(tabFixture(select));
  try {
    const active = container.querySelector('[role=tab][aria-selected=true]')!;
    const filter = container.querySelector('[aria-pressed=true]')!;
    expect(active.parentElement?.hasAttribute('data-fasrun-page-tabs')).toBe(true);
    for (const tab of [active, filter]) {
      // happy-dom has no CSS layer cascade. Check computed styles in Chromium below.
      expect(tab).toBeTruthy();
      expect(tab.getAttribute('style') ?? '').not.toMatch(/background|font-weight/);
    }
    expect(container.querySelector('.fr-list-tools button')).toBeTruthy();
    act(() => container.querySelector<HTMLButtonElement>('[aria-selected=false]')!.click());
    expect(select).toHaveBeenCalledWith('second');
  } finally {
    unmount();
  }
});

describe('Input', () => {
  it('counts edits and native form resets with the same length units as maxLength', async () => {
    const { container, unmount } = renderElement(
      <form>
        <Input aria-label="视图名称" aria-describedby="hint" placeholder="请输入视图名称" maxLength={32} />
      </form>,
    );
    try {
      const field = container.querySelector('input')!;
      const counter = container.querySelector('.fr-input-count')!;
      expect(field.maxLength).toBe(32);
      expect(field.getAttribute('aria-describedby')).toBe('hint ' + counter.id);
      expect(counter.textContent).toBe('0/32');
      act(() => {
        field.value = '视图🚀';
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(counter.textContent).toBe('4/32');
      await act(async () => {
        field.form!.reset();
        await Promise.resolve();
      });
      expect(counter.textContent).toBe('0/32');
    } finally {
      unmount();
    }
  });

  it('keeps the native input ref, validation and submission inside a counted field', () => {
    const ref = createRef<HTMLInputElement>();
    const { container, unmount } = renderElement(
      <form>
        <Input name="team" value="星🚀" count={{ current: 2, limit: 64 }} readOnly ref={ref} />
        <Input type="number" name="days" min={1} defaultValue={0} />
      </form>,
    );
    try {
      expect(container.textContent).toBe('2/64');
      const form = container.querySelector('form')!;
      expect(ref.current).toBe(form.elements.namedItem('team'));
      expect(new FormData(form).get('team')).toBe('星🚀');
      expect(form.checkValidity()).toBe(false);
    } finally {
      unmount();
    }
  });

  it('keeps embedded and decorated inputs next to icons without a second frame', () => {
    const { container, unmount } = renderElement(
      <label className="field-frame">
        <Input variant="embedded" maxLength={10} />
        <Input variant="decorated" type="search" maxLength={128} />
      </label>,
    );
    try {
      expect(container.querySelectorAll('label > input[data-fr-input]')).toHaveLength(2);
      expect(container.querySelector('.fr-input-count')).toBeNull();
    } finally {
      unmount();
    }
  });

  it('uses the controlled value and omits counters for hidden, unlimited and password fields', () => {
    const { container, unmount } = renderElement(
      <>
        <Input value="我的视图" maxLength={32} readOnly />
        <Input defaultValue="测试" maxLength={32} showCount={false} />
        <Input type="password" maxLength={32} />
        <Input disabled />
      </>,
    );
    try {
      expect(container.textContent).toBe('4/32');
      expect(container.querySelectorAll('input[aria-describedby]')).toHaveLength(1);
    } finally {
      unmount();
    }
  });
});

describe('TC-UI-001 @fasrun/ui design tokens, 17+6 status badges, specimen page & accessibility (R-platform-019.S1)', () => {
  it('shares system typography between standalone CSS, theme roots and dialogs', () => {
    const css = readFileSync(import.meta.dirname + '/tokens.css', 'utf8').replace(/\s+/g, ' ');
    const scale = {
      '--fasrun-font-sans': FASRUN_FONT_SANS,
      '--fasrun-type-body': '400 14px/22px var(--fasrun-font-sans)',
      '--fasrun-type-label': '500 13px/20px var(--fasrun-font-sans)',
      '--fasrun-type-title': '500 18px/26px var(--fasrun-font-sans)',
    };
    expect(FASRUN_FONT_SANS).toMatch(/^-apple-system, BlinkMacSystemFont, .*PingFang SC/);
    for (const theme of [FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS]) expect(theme).toMatchObject(scale);
    for (const [key, value] of Object.entries(scale)) expect(css).toContain(key + ': ' + value + ';');
    expect(FASRUN_TOKENS_CSS).toContain('font: var(--fasrun-type-section-title);');
    expect(FASRUN_TOKENS_CSS).toContain('font: var(--fasrun-type-label);');
    const { container, unmount } = renderElement(<Button>复制链接</Button>);
    try {
      expect(container.querySelector('button')?.style.fontWeight).toBe('');
      expect(FASRUN_TOKENS_CSS).toMatch(/\.fr-btn:where\([^{}]+\{[^}]*font-weight:400/);
    } finally {
      unmount();
    }
  });

  it('keeps the shared shape scale and separates controls from menus', () => {
    for (const theme of [FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS]) {
      expect(['', '-xs', '-sm', '-md', '-lg'].map((suffix) => theme['--fasrun-radius' + suffix])).toEqual([
        '3px',
        '4px',
        '6px',
        '8px',
        '10px',
      ]);
    }
    const { container, unmount } = renderElement(
      <Card title="卡片">
        <Button>确认</Button>
      </Card>,
    );
    try {
      expect(container.firstElementChild?.classList.contains('fr-card')).toBe(true);
      expect(FASRUN_TOKENS_CSS).toMatch(/\.fr-card\{[^}]*border-radius:var\(--fasrun-radius\)/);
      expect(container.querySelector('button')?.style.borderRadius).toBe('');
      expect(FASRUN_TOKENS_CSS).toMatch(/\.fr-btn:where\([^{}]+\{[^}]*border-radius:var\(--fasrun-radius-control\)/);
      expect(FASRUN_TOKENS_CSS).toMatch(/fr-select-list\[role=listbox\][^}]*border-radius:var\(--fasrun-radius\)/);
    } finally {
      unmount();
    }
  });

  it('uses grapheme-safe names, member-stable colors and the three measured avatar sizes', () => {
    const { container, unmount } = renderElement(
      <>
        <UserAvatar name="陈远洋" size="sidebar" memberId="same" />
        <UserAvatar name="林夏" size="account" memberId="same" decorative />
        <UserAvatar name="慕容初夏" />
        <UserAvatar name="alex" />
        <UserAvatar name="👩‍💻李三" />
        <UserAvatar name="—" />
      </>,
    );
    try {
      const avatars = Array.from(container.querySelectorAll<HTMLElement>('[data-user-avatar]'));
      expect(
        avatars
          .slice(0, 3)
          .map((e) => [e.style.width, e.style.getPropertyValue('--fr-avatar-font'), e.dataset['shape']]),
      ).toEqual([
        ['24px', '8px', 'circle'],
        ['30px', '11px', 'circle'],
        ['32px', '12px', 'circle'],
      ]);
      expect(avatars.map((e) => e.textContent)).toEqual(['远洋', '林夏', '初夏', 'AL', '👩‍💻李', '']);
      expect(avatars[0]!.style.getPropertyValue('--fr-avatar-fill')).toBe(
        avatars[1]!.style.getPropertyValue('--fr-avatar-fill'),
      );
      expect(avatars[0]!.getAttribute('aria-label')).toBe('陈远洋');
      expect(avatars[1]!.getAttribute('aria-hidden')).toBe('true');
      expect(avatars[5]!.querySelector('svg')).toBeTruthy();
    } finally {
      unmount();
    }
  });

  it('pairs the same fill and foreground for explicit, name-hashed and member-hashed avatars', () => {
    const { container, unmount } = renderElement(
      <>
        <Avatar content="黄" color="yellow" />
        <Avatar content="张小明" />
        <UserAvatar name="林夏" memberId="same" />
        <Avatar content="林夏" />
      </>,
    );
    try {
      const avatars = Array.from(container.querySelectorAll<HTMLElement>('.fr-avatar'));
      expect(
        avatars.map(({ style }) => [
          style.getPropertyValue('--fr-avatar-fill'),
          style.getPropertyValue('--fr-avatar-ink'),
        ]),
      ).toEqual(
        ['yellow', 'yellow', 'yellow', 'green'].map((color) => [
          'var(--fasrun-palette-' + color + '-fill)',
          'var(--fasrun-palette-' + color + '-on-fill)',
        ]),
      );
      for (const [key, fill] of Object.entries(AVATAR_COLORS)) {
        expect(fill).toBe('var(--fasrun-palette-' + key + '-fill)');
      }
    } finally {
      unmount();
    }
  });

  it('crops photos and falls back to the member name on load error', () => {
    const { container, unmount } = renderElement(<UserAvatar name="林夏" src="/profile.png" />);
    try {
      const photo = container.querySelector('img')!;
      expect(photo.style.objectFit).toBe('cover');
      act(() => {
        photo.dispatchEvent(new Event('error'));
      });
      expect(container.querySelector('img')).toBeNull();
      expect(container.textContent).toBe('林夏');
    } finally {
      unmount();
    }
  });

  it('shares control heights across regular, compact and inline actions', () => {
    const { container, unmount } = renderElement(
      <>
        <Button>确认</Button>
        <Button size="sm">筛选</Button>
        <Button size="xs" iconOnly aria-label="关闭">
          ×
        </Button>
      </>,
    );
    try {
      const buttons = Array.from(container.querySelectorAll('button'));
      expect(buttons.map((b) => b.style.height)).toEqual([
        'var(--fasrun-control-height)',
        'var(--fasrun-control-height-sm)',
        'var(--fasrun-control-height-xs)',
      ]);
      expect(buttons.map((b) => b.dataset['buttonSize'])).toEqual(['md', 'sm', 'xs']);
      for (const [size, font] of [
        ['md', 14],
        ['sm', 12],
        ['xs', 12],
      ] as const)
        expect(FASRUN_TOKENS_CSS).toContain(
          '[data-button-size=' + size + ']:not([data-embedded])) {font-size:' + font + 'px',
        );
      expect(buttons[2]!.style.width).toBe('var(--fasrun-control-height-xs)');
      expect(FASRUN_TOKENS_CSS).toContain('--fasrun-control-height-lg: 36px');
    } finally {
      unmount();
    }
  });

  it('keeps the shared dark surfaces and Fasrun blues identical in both token exports', () => {
    const css = readFileSync(import.meta.dirname + '/tokens.css', 'utf8').split("[data-theme='dark'] {")[1];
    expect(FASRUN_DARK_TOKENS).toMatchObject({
      '--fasrun-bg-canvas': '#101218',
      '--fasrun-bg-surface': '#171922',
      '--fasrun-bg-subtle': '#1F222E',
      '--fasrun-brand-600': '#85A8FF',
      '--fasrun-color-accent': '#5B89FF',
    });
    for (const [name, value] of Object.entries(FASRUN_DARK_TOKENS)) {
      if (value.startsWith('#')) expect(css).toContain(`${name}: ${value};`);
    }
  });

  it('TC-UI-001 defines light/dark --fasrun-* tokens, tabular-nums monospace Chinese fallback, duration/cost formatters, and distinct 4 key states', () => {
    expect(Object.keys(FASRUN_LIGHT_TOKENS).every((k) => k.startsWith('--fasrun-'))).toBe(true);
    expect(Object.keys(FASRUN_DARK_TOKENS).every((k) => k.startsWith('--fasrun-'))).toBe(true);
    expect(FASRUN_LIGHT_TOKENS['--fasrun-color-bg']).not.toBe(FASRUN_DARK_TOKENS['--fasrun-color-bg']);
    expect(FASRUN_TOKENS_CSS).toContain('font-variant-numeric: tabular-nums');
    expect(FASRUN_FONT_MONO).toContain('PingFang SC');
    expect(resolveThemeMode('system', true)).toBe('dark');
    expect(resolveThemeMode('system', false)).toBe('light');
    expect(resolveThemeMode('light', true)).toBe('light');

    // Exact 17 work statuses & 6 execution statuses (1.3 状态)
    expect(WORK_STATUS_CODES).toHaveLength(17);
    expect(WORK_STATUS_META.merge_queued).toMatchObject({ label: '合并队列中', tone: 'info' });
    expect(EXECUTION_STATUS_CODES).toHaveLength(6);
    expect(WORK_STATUS_CODES.includes('failed' as never)).toBe(false);

    // Failed, cancelled, waiting_input, and needs_human MUST have distinct icons, tones, and primary actions!
    const fourStates = [
      EXECUTION_STATUS_META.failed,
      EXECUTION_STATUS_META.cancelled,
      WORK_STATUS_META.waiting_input,
      WORK_STATUS_META.needs_human,
    ];
    expect(new Set(fourStates.map((s) => s.iconName)).size).toBe(4);
    expect(new Set(fourStates.map((s) => s.tone)).size).toBe(4);
    expect(new Set(fourStates.map((s) => s.primaryActionLabel)).size).toBe(4);
    expect(EXECUTION_STATUS_META.cancelled.allowRetry).toBe(false);
    expect(EXECUTION_STATUS_META.cancelled.primaryActionLabel).toBeNull();
    expect(WORK_STATUS_META.cancelled.allowRetry).toBe(false);
    expect(WORK_STATUS_META.cancelled.primaryActionLabel).toBeNull();

    // Chinese duration formatting
    expect(formatDurationChinese(1_110_000)).toBe('18 分 30 秒');
    expect(formatDurationChinese(7_500_000)).toBe('2 小时 5 分');
    expect(formatDurationChinese(42_000)).toBe('42 秒');
    expect(formatDurationChinese(250)).toBe('< 1 秒');

    // Personal subscription NEVER displays monetary cost!
    const personal = formatCostDisplay({ callMode: 'personal_subscription', costCents: 1234 });
    expect(personal.showsMoney).toBe(false);
    expect(personal.displayText).not.toContain('¥');
    expect(personal.displayText).not.toContain('$');
    expect(personal.displayText).toContain('个人订阅');

    const teamApi = formatCostDisplay({ callMode: 'team_api', costCents: 425 });
    expect(teamApi.showsMoney).toBe(true);
    expect(teamApi.displayText).toBe('¥4.25');
  });

  it('TC-UI-001 renders UiSpecimenPage in both light and dark modes with all 17+6 badges and zero serious/critical axe-core violations', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const { container, unmount } = renderElement(<UiSpecimenPage initialTheme={theme} />);
      try {
        const themeRoot = container.querySelector('[data-fasrun-theme-root="true"]');
        expect(themeRoot?.getAttribute('data-theme')).toBe(theme);

        const names = Array.from(container.querySelectorAll('h3 code'), (el) => el.textContent);
        expect(names).toEqual(
          expect.arrayContaining([
            'WorkStatusBadge',
            'Input',
            'NumberInput',
            'DatePicker',
            'DateRangePicker',
            'Button',
            'Link',
            'Popconfirm',
            'TimeRangePicker',
          ]),
        );
        expect(container.querySelector('.ds-variant code')?.textContent).toBe('primary');
        expect(container.querySelector('[data-testid="specimen-switch"] h3')?.textContent).toContain('开关');
        const workBadges = container.querySelectorAll(
          '[data-testid="specimen-work-statuses"] [data-fasrun-status-layer="work"]',
        );
        const execBadges = container.querySelectorAll(
          '[data-testid="specimen-execution-statuses"] [data-fasrun-status-layer="execution"]',
        );
        expect(workBadges).toHaveLength(WORK_STATUS_CODES.length);
        expect(execBadges).toHaveLength(6);
        for (const badge of [...workBadges, ...execBadges]) {
          const running = ['executing', 'running'].includes(badge.getAttribute('data-fasrun-status') ?? '');
          expect(badge.querySelectorAll('.fr-execution-spinner[aria-hidden=true]')).toHaveLength(running ? 1 : 0);
        }

        // Verify custom NeedsHumanIcon SVG is rendered
        expect(container.querySelector('[data-fasrun-icon="needs-human"]')).not.toBeNull();

        // Verify personal_subscription CostDisplay renders without currency
        const personalCost = container.querySelector('[data-fasrun-call-mode="personal_subscription"]');
        expect(personalCost?.getAttribute('data-fasrun-shows-money')).toBe('false');
        expect(personalCost?.textContent).not.toContain('¥');

        const results = await axe.run(container);
        const severe = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
        expect(severe).toEqual([]);
      } finally {
        unmount();
      }
    }
  }, 15_000);
});

it('supports loading, validation and arrow-free searchable selects', () => {
  const { container, unmount } = renderElement(
    <>
      <Select searchable loading aria-label="加载中">
        <option>P1</option>
      </Select>
      <Select searchable showArrow={false} aria-invalid aria-label="优先级">
        <option>P1</option>
      </Select>
    </>,
  );
  try {
    const [loading, invalid] = container.querySelectorAll<HTMLInputElement>('[role=combobox]');
    expect(loading!.disabled).toBe(true);
    expect(loading!.getAttribute('aria-busy')).toBe('true');
    expect(loading!.parentElement!.querySelector('.fr-execution-spinner')).not.toBeNull();
    expect(invalid!.getAttribute('aria-invalid')).toBe('true');
    expect(invalid!.parentElement!.querySelector('svg')).toBeNull();
  } finally {
    unmount();
  }
});

it('uses a keyboard-accessible shared popup, skips disabled options and submits only the chosen value', () => {
  const { container, unmount } = renderElement(
    <form>
      <Select name="level" aria-label="等级">
        <option value="a">第一个</option>
        <option disabled value="b">
          第二个
        </option>
        <option value="c">第三个</option>
      </Select>
    </form>,
  );
  try {
    const trigger = container.querySelector<HTMLButtonElement>('[role=combobox]')!;
    const press = (key: string) =>
      act(() => {
        trigger.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      });
    const value = () => new FormData(container.querySelector('form')!).get('level');
    expect(container.querySelector('select')).toBeNull();
    act(() => trigger.click());
    expect(container.querySelectorAll('[role=option]')).toHaveLength(3);
    press('ArrowDown');
    press('Escape');
    expect(value()).toBe('a');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    press('Enter');
    press('ArrowDown');
    press('Enter');
    expect(value()).toBe('c');
    act(() => container.querySelector('form')!.reset());
    expect(value()).toBe('a');
  } finally {
    unmount();
  }
});

it('keeps only an inert, scrubbed drawer during exit and cleans it up when the motion ends', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const backdrop = document.createElement('div');
  backdrop.className = 'fr-backdrop';
  backdrop.dataset.drawer = 'true';
  const panel = document.createElement('div');
  panel.className = 'fr-drawer';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.innerHTML =
    '<input type="password" name="secret" value="sample"><textarea autocomplete="off" id="key">sample</textarea>';
  backdrop.append(panel);
  host.append(backdrop);
  Object.defineProperty(panel, 'offsetWidth', { value: 680 });
  const media = vi.spyOn(window, 'matchMedia');
  const previous = Object.getOwnPropertyDescriptor(Element.prototype, 'getAnimations');
  const { promise, resolve } = Promise.withResolvers<void>();
  try {
    Object.defineProperty(Element.prototype, 'getAnimations', {
      configurable: true,
      value: () => [{ animationName: 'fr-slide-out', finished: promise }],
    });
    media.mockReturnValue({ matches: false } as MediaQueryList);
    animateDrawerExit(panel);
    backdrop.remove();
    await Promise.resolve();
    expect(host.childElementCount).toBe(0);
    host.append(backdrop);
    media.mockReturnValue({ matches: true } as MediaQueryList);
    animateDrawerExit(panel);
    backdrop.remove();
    await Promise.resolve();
    const layer = host.querySelector<HTMLElement>('[data-exiting]')!;
    expect(layer.inert).toBe(true);
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    expect(layer.querySelector('[role=dialog],[name],[id]')).toBeNull();
    expect(layer.querySelector('input')!.value).toBe('');
    expect(layer.querySelector('textarea')!.value).toBe('');
    expect(panel.querySelector('input')!.value).toBe('sample');
    resolve();
    await promise;
    expect(host.childElementCount).toBe(0);
  } finally {
    media.mockRestore();
    if (previous) Object.defineProperty(Element.prototype, 'getAnimations', previous);
    else Reflect.deleteProperty(Element.prototype, 'getAnimations');
    host.remove();
  }
});

it('lets a panel own its spacing without changing nested standard drawers', () => {
  const close = vi.fn();
  const { container, unmount } = renderElement(
    <SlideOverDrawer title="Panel" layout="panel" onClose={close}>
      <section>Custom content</section>
      <SlideOverDrawer title="Settings" onClose={close}>
        Settings
      </SlideOverDrawer>
    </SlideOverDrawer>,
  );
  try {
    const [panel, settings] = container.querySelectorAll('.fr-drawer');
    expect(panel?.getAttribute('data-layout')).toBe('panel');
    expect(panel?.querySelector(':scope > .fr-overlay-content > section')?.textContent).toBe('Custom content');
    expect(settings?.hasAttribute('data-layout')).toBe(false);
    expect(FASRUN_TOKENS_CSS).toContain('.fr-drawer:not([data-layout=panel]) > .fr-overlay-content');
  } finally {
    unmount();
  }
});

it('keeps nested modal actions outside scrolling content and scopes both shared layout layers', () => {
  const close = vi.fn();
  const { container, unmount } = renderElement(
    <SlideOverDrawer title="Settings" onClose={close} fullscreen>
      <Dialog large title="Roles" onClose={close} footer={<button>Done</button>}>
        Content
      </Dialog>
    </SlideOverDrawer>,
  );
  try {
    const modal = container.querySelector('.fr-drawer[data-fullscreen] .fr-dialog[data-size=large]');
    expect(modal?.querySelector(':scope > .fr-overlay-content')?.textContent).toBe('Content');
    expect(modal?.querySelector(':scope > footer')?.textContent).toBe('Done');
    const overlays = FASRUN_TOKENS_CSS.split('@layer fasrun.overlays {')[1];
    expect(overlays).not.toContain('@scope');
    expect(overlays).toContain(':not(:where(.fr-dialog .fr-drawer *))');
    expect(overlays).toContain(':not(:where(.fr-drawer .fr-dialog *))');
    expect(FASRUN_TOKENS_CSS).toContain('.fr-dialog-close:enabled:is(:hover, :focus-visible)');
  } finally {
    unmount();
  }
});

it('only shows full text for clipped lines and dismisses it on Escape, scroll or unmount', () => {
  vi.useFakeTimers();
  const text = '工作标题 · <em>不是 HTML</em>';
  const { container, unmount } = renderElement(<span ref={overflowTooltip}>{text}</span>);
  const label = container.querySelector('span')!;
  const tip = () => document.querySelector('[role=tooltip]');
  const enter = () => label.dispatchEvent(new MouseEvent('mouseenter'));
  try {
    enter();
    vi.advanceTimersByTime(500);
    expect(tip()).toBeNull();
    for (const dimension of ['scrollWidth', 'scrollHeight']) {
      Object.defineProperty(label, dimension, { configurable: true, value: 500 });
      enter();
      vi.advanceTimersByTime(100);
      expect(tip()).toBeNull();
      vi.advanceTimersByTime(300);
      expect(tip()?.textContent).toBe(text);
      expect(tip()?.querySelector('em')).toBeNull();
      expect((tip() as HTMLElement).style.background).toBe('var(--fasrun-bg-tooltip)');
      expect(tip()?.querySelector<HTMLElement>('[aria-hidden]')?.style.bottom).toBe('100%');
      if (dimension === 'scrollWidth') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      else container.dispatchEvent(new Event('scroll'));
      expect(tip()).toBeNull();
      Reflect.deleteProperty(label, dimension);
    }
    Object.defineProperty(label, 'scrollHeight', { value: 500 });
    enter();
    vi.advanceTimersByTime(500);
    expect(tip()).toBeTruthy();
  } finally {
    unmount();
    vi.useRealTimers();
  }
  expect(tip()).toBeNull();
});

it('keeps Escape, initial focus and backdrop dismissal inside the active shared overlay', () => {
  const closeDrawer = vi.fn(),
    closeDialog = vi.fn();
  const { container, unmount } = renderElement(
    <SlideOverDrawer size="preview" title="Preview" onClose={closeDrawer}>
      <Dialog title="Edit" onClose={closeDialog} closeLabel="Dismiss">
        <input data-initial-focus="" />
      </Dialog>
    </SlideOverDrawer>,
  );
  try {
    expect(container.querySelector('dialog')).toBeNull();
    expect(container.querySelector('.fr-drawer')?.getAttribute('data-size')).toBe('preview');
    const dialog = container.querySelector<HTMLElement>('.fr-dialog')!;
    const field = dialog.querySelector('input')!;
    expect(document.activeElement).toBe(field);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(closeDialog).toHaveBeenCalledOnce();
    dialog.parentElement!.click();
    expect(closeDialog).toHaveBeenCalledTimes(2);
    expect(closeDrawer).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});

it('locks close, backdrop and Escape together during modal submission', () => {
  const close = vi.fn();
  const { container, unmount } = renderElement(
    <Dialog title="Save" closeDisabled onClose={close}>
      Saving
    </Dialog>,
  );
  try {
    const dialog = container.querySelector<HTMLElement>('.fr-dialog')!;
    expect(dialog.querySelector<HTMLButtonElement>('.fr-dialog-close')?.disabled).toBe(true);
    dialog.parentElement!.click();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(close).not.toHaveBeenCalled();
  } finally {
    unmount();
  }
});

describe('Calendar pickers', () => {
  function calendar(element: ReactElement) {
    const view = renderElement(element);
    const byLabel = (label: string) => view.container.querySelector<HTMLElement>('[aria-label="' + label + '"]')!;
    const click = (label: string) => act(() => byLabel(label).click());
    const press = (label: string, key: string) =>
      act(() => {
        byLabel(label).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      });
    return { ...view, byLabel, click, press };
  }
  it('steps from leap day into March with the keyboard and keeps a single panel', () => {
    const change = vi.fn();
    const { container, click, press, unmount } = calendar(<DatePicker value="2024-02-29" onValueChange={change} />);
    try {
      click('日期');
      expect(container.querySelectorAll('.fr-date-month')).toHaveLength(1);
      press('日期', 'ArrowRight');
      press('日期', 'Enter');
      expect(change).toHaveBeenCalledWith('2024-03-01');
      expect(container.querySelector('[role=dialog]')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('shows consecutive months and commits one ordered range only after both dates are selected', () => {
    const change = vi.fn();
    const { container, byLabel, click, press, unmount } = calendar(
      <DateRangePicker value={['2026-12-28', '2027-01-03']} onValueChange={change} />,
    );
    try {
      click('结束日期');
      expect((byLabel('结束日期') as HTMLInputElement).value).toBe('2027-01-03');
      expect(container.querySelectorAll('.fr-date-month')).toHaveLength(2);
      expect(container.querySelectorAll('button[data-range=true]')).toHaveLength(7);
      press('结束日期', 'Escape');
      click('开始日期');
      click('2027-01-01');
      expect(change).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(byLabel('结束日期'));
      click('2026-12-31');
      expect(change.mock.calls).toEqual([[['2026-12-31', '2027-01-01']]]);
      expect(container.querySelector('[role=dialog]')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('cancels a partial range on outside press and supports same-day and end-only changes', () => {
    const change = vi.fn();
    const { byLabel, click, unmount } = calendar(
      <DateRangePicker value={['2026-12-28', '2027-01-03']} onValueChange={change} />,
    );
    try {
      click('选择日期');
      click('下一年');
      click('2027-12-10');
      act(() => {
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      });
      expect(change).not.toHaveBeenCalled();
      expect((byLabel('开始日期') as HTMLInputElement).value).toBe('2026-12-28');
      click('结束日期');
      click('2027-01-02');
      expect(change).toHaveBeenCalledWith(['2026-12-28', '2027-01-02']);
      click('开始日期');
      click('2026-12-28');
      click('2026-12-28');
      expect(change).toHaveBeenLastCalledWith(['2026-12-28', '2026-12-28']);
    } finally {
      unmount();
    }
  });
});

it('renders the five loading sizes with independent gradients and accessible labels', () => {
  const { container, unmount } = renderElement(
    <>
      <Loading />
      <Loading size={32} />
      <Loading direction="vertical" />
      <Loading direction="vertical" size={32} />
      <Loading direction="vertical" size={48} label="正在加载" />
    </>,
  );
  try {
    const indicators = [...container.querySelectorAll('[role=status]')];
    expect(
      indicators.map((e) => [e.getAttribute('data-direction'), e.querySelector('svg')?.getAttribute('width')]),
    ).toEqual([
      ['horizontal', '16'],
      ['horizontal', '32'],
      ['vertical', '16'],
      ['vertical', '32'],
      ['vertical', '48'],
    ]);
    expect(indicators[4]?.textContent).toBe('正在加载');
    expect(new Set(indicators.map((e) => e.querySelector('path')?.getAttribute('stroke'))).size).toBe(5);
  } finally {
    unmount();
  }
});

it('distinguishes read-only tags, disabled controls and removable invalid options', () => {
  const remove = vi.fn(),
    toggle = vi.fn();
  const { container, unmount } = renderElement(
    <>
      <Tag color="purple" appearance="dark">
        标签
      </Tag>
      <Tag variant="system" onClick={toggle}>
        状态
      </Tag>
      <Tag variant="selector">只读</Tag>
      <Tag variant="selector" disabled onRemove={remove}>
        禁用
      </Tag>
      <Tag variant="selector" invalid avatar={{ name: 'Wendy' }} onRemove={remove}>
        失效
      </Tag>
    </>,
  );
  try {
    expect(container.querySelector('[data-invalid] [data-user-avatar]')?.textContent).toBe('W');
    expect(container.querySelectorAll('button')).toHaveLength(3);
    act(() => container.querySelectorAll('button').forEach((button) => button.click()));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveBeenCalledTimes(1);
  } finally {
    unmount();
  }
});

it('Avatar.Group shows only hidden names with compact initials on focus', () => {
  const { container, unmount } = renderElement(
    <Avatar.Group>
      {['小蓝', '小红', '小绿', '小紫', '小黄'].map((name) => (
        <Avatar key={name} content={name} />
      ))}
    </Avatar.Group>,
  );
  try {
    const rest = container.querySelector<HTMLElement>('.fr-avatar-rest')!;
    expect(rest.textContent).toBe('+2');
    act(() => rest.focus());
    expect(
      Array.from(container.querySelectorAll('.fr-avatar-member'), (row) => [
        row.firstChild?.textContent,
        row.lastChild?.textContent,
      ]),
    ).toEqual([
      ['紫', '小紫'],
      ['黄', '小黄'],
    ]);
  } finally {
    unmount();
  }
});

it('uses compact initials, displays avatar details and exposes overflow and add controls', () => {
  const more = vi.fn(),
    add = vi.fn();
  const { container, unmount } = renderElement(
    <>
      <AvatarIdentity name="张三" label="负责人" />
      <UserAvatar size="compact" name="张三" />
      <UserAvatar size="large" name="WW" />
      <AvatarGroup
        members={['甲', '乙', '丙', '丁', '戊', '己'].map((name) => ({ name }))}
        onMore={more}
        selected
        onAdd={add}
      />
    </>,
  );
  try {
    expect(container.querySelector('small')?.textContent).toBe('负责人');
    expect(container.querySelector('[data-user-avatar=compact]')?.textContent).toBe('三');
    expect(container.querySelector<HTMLElement>('[data-user-avatar=large]')?.style.width).toBe('96px');
    expect(container.querySelectorAll('[role=group] [data-user-avatar]')).toHaveLength(3);
    expect(container.querySelector('[aria-pressed=true]')?.textContent).toBe('+3');
    act(() => container.querySelector<HTMLElement>('[aria-pressed=true]')?.focus());
    expect(Array.from(container.querySelectorAll('.fr-avatar-member'), (row) => row.lastChild?.textContent)).toEqual([
      '丁',
      '戊',
      '己',
    ]);
    act(() => container.querySelectorAll('button').forEach((button) => button.click()));
    expect(more).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledTimes(1);
  } finally {
    unmount();
  }
});

it('caps badge counts without losing full values or zero', () => {
  const { container, unmount } = renderElement(
    <>
      <Badge count={0} />
      <Badge count={100} />
      <Badge color="blue" size="large" count={99} />
      <Badge color="gray" selected count={10000} />
    </>,
  );
  try {
    expect([...container.querySelectorAll('.fr-badge')].map((b) => b.textContent)).toEqual(['0', '99+', '99', '9999+']);
    expect(container.querySelector('[data-selected=true]')?.getAttribute('title')).toBe('10000');
  } finally {
    unmount();
  }
});

it('supports guidance navigation, close, Escape and a footer-free hint', () => {
  const close = vi.fn(),
    next = vi.fn(),
    prev = vi.fn();
  const { container, unmount } = renderElement(
    <>
      <Guidance
        title="第一步"
        arrow="left"
        onClose={close}
        progress={{ current: 1, total: 2 }}
        primary={{ label: '继续', onClick: next }}
        secondary={{ label: '返回', onClick: prev, disabled: true }}
      >
        内容
      </Guidance>
      <Guidance title="说明" onClose={close}>
        提示
      </Guidance>
    </>,
  );
  try {
    expect(container.querySelectorAll('footer')).toHaveLength(1);
    expect(container.querySelector('footer span')?.textContent).toBe('1/2');
    act(() => {
      container.querySelectorAll<HTMLButtonElement>('footer button').forEach((button) => button.click());
      const x = container.querySelector<HTMLButtonElement>('[aria-label="关闭引导"]')!;
      x.click();
      x.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(next).toHaveBeenCalledOnce();
    expect(prev).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
  }
});

describe('Shared form controls and feedback', () => {
  it('distinguishes informational notes from urgent messages and exposes bounded progress', () => {
    const { container, unmount } = renderElement(
      <>
        <Alert>说明</Alert>
        <Alert type="success">成功</Alert>
        <Alert tone="warning">警示</Alert>
        <Alert tone="danger">危险</Alert>
        <Progress aria-label="准备" value={-2} />
        <Progress aria-label="执行" shape="circle" display="percent" value={25} />
        <Progress aria-label="失败" status="failed" display="icon" value={105} />
      </>,
    );
    try {
      expect(container.querySelectorAll('[role=note] svg')).toHaveLength(3);
      for (const tone of ['info', 'success', 'warning', 'danger']) {
        const alert = container.querySelector<HTMLElement>('.fr-alert[data-tone=' + tone + ']')!;
        const token = '--fasrun-color-' + (tone === 'info' ? 'primary' : tone);
        expect(alert.style.getPropertyValue('--fr-alert-bg')).toBe('var(' + token + '-bg)');
        expect(alert.style.getPropertyValue('--fr-alert-border')).toBe('var(' + token + '-border)');
        expect(alert.style.getPropertyValue('--fr-alert-icon')).toBe('var(' + token + ')');
      }
      expect(container.querySelector('[role=alert]')?.textContent).toBe('危险');
      const bars = Array.from(container.querySelectorAll('[role=progressbar]'));
      expect(bars.map((b) => b.getAttribute('aria-valuenow'))).toEqual(['0', '25', '100']);
      expect(bars[1]?.textContent).toBe('25%');
      expect(bars[1]?.querySelector('circle:last-child')?.getAttribute('stroke-dashoffset')).toBe('75');
      expect(bars[2]?.getAttribute('aria-valuetext')).toContain('失败');
    } finally {
      unmount();
    }
  });
  it('keeps busy switches locked and clears textarea via a native input event', () => {
    const changed = vi.fn();
    const { container, unmount } = renderElement(
      <>
        <Switch loading defaultChecked onChange={changed} />
        <Switch onChange={changed} />
        <Textarea clearable showCount maxLength={8} defaultValue="测试" />
      </>,
    );
    try {
      const [busy, free] = container.querySelectorAll<HTMLInputElement>('[role=switch]');
      expect(busy?.disabled).toBe(true);
      act(() => {
        free!.click();
      });
      expect(changed).toHaveBeenCalledTimes(1);
      expect(container.querySelector('small')?.textContent).toBe('2/8');
      act(() => container.querySelector('button')!.click());
      expect(container.querySelector('textarea')?.value).toBe('');
      expect(container.querySelector('small')?.textContent).toBe('0/8');
    } finally {
      unmount();
    }
  });
  function enter(el: HTMLInputElement, value: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  it('clamps each slider handle to its neighbour and snaps number edits to steps', () => {
    const change = vi.fn();
    const { container, unmount } = renderElement(
      <Slider range value={[20, 60]} onValueChange={change} step={5} inputPosition="right" aria-label="范围" />,
    );
    try {
      const [low, high] = container.querySelectorAll<HTMLInputElement>('input[type=range]');
      enter(low!, '85');
      expect(change).toHaveBeenLastCalledWith([60, 60]);
      enter(high!, '5');
      expect(change).toHaveBeenLastCalledWith([20, 20]);
      enter(container.querySelector<HTMLInputElement>('input[type=number]')!, '32');
      expect(change).toHaveBeenLastCalledWith([30, 60]);
    } finally {
      unmount();
    }
  });
  it('confirms time column choices and cancels an invalid draft on Escape', () => {
    const change = vi.fn();
    const { container, unmount } = renderElement(<TimePicker value="08:42" onValueChange={change} />);
    try {
      const field = container.querySelector('input')!;
      act(() => field.focus());
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="时 09"]')!.click());
      expect(change).not.toHaveBeenCalled();
      act(() => container.querySelector<HTMLButtonElement>('.fr-time-actions button:last-child')!.click());
      expect(change).toHaveBeenCalledWith('09:42');
      act(() => field.click());
      enter(field, '24:81');
      expect(container.querySelector<HTMLButtonElement>('.fr-time-actions button:last-child')?.disabled).toBe(true);
      act(() => {
        field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(field.value).toBe('08:42');
      expect(container.querySelector('[role=dialog]')).toBeNull();
      expect(change).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
    }
  });
  it('commits both ends of a time range together, including seconds', () => {
    const change = vi.fn();
    const { container, unmount } = renderElement(<TimeRangePicker value={['', '']} onValueChange={change} />);
    try {
      const [start, end] = container.querySelectorAll('input');
      const confirm = () =>
        act(() => container.querySelector<HTMLButtonElement>('.fr-time-actions button:last-child')!.click());
      act(() => start!.focus());
      enter(start!, '22:08:23');
      confirm();
      expect(document.activeElement).toBe(end);
      expect(change).not.toHaveBeenCalled();
      enter(end!, '22:30:00');
      confirm();
      expect(change).toHaveBeenCalledWith(['22:08:23', '22:30:00']);
    } finally {
      unmount();
    }
  });
});

it('labels controls and opens protected external links with both button icon slots', () => {
  const { container, unmount } = renderElement(
    <>
      <FormLabel required htmlFor="topic" help="帮助内容">
        标题
      </FormLabel>
      <Input id="topic" />
      <Button startIcon="+" endIcon="↓" variant="danger-outline">
        选项
      </Button>
      <Link external inverse href="/todos">
        查看
      </Link>
    </>,
  );
  try {
    expect(container.querySelector('label')?.htmlFor).toBe('topic');
    expect(container.querySelectorAll('.fr-btn-icon')).toHaveLength(2);
    expect(container.querySelector('a')?.target).toBe('_blank');
    expect(container.querySelector('a')?.rel).toContain('noopener');
    expect(container.querySelector('.fr-form-star')).toBeTruthy();
  } finally {
    unmount();
  }
});

it('edits AND conditions, removes an OR group by tag and clears filters', () => {
  function Demo() {
    const [groups, set] = useState<FilterGroup[]>([]);
    return (
      <Filter
        fields={[{ key: 'name', type: 'text', label: '名称' }]}
        value={groups}
        onValueChange={set}
        resultCount={3}
      />
    );
  }
  const { container, unmount } = renderElement(<Demo />);
  const click = (s: string) => act(() => container.querySelector<HTMLButtonElement>(s)!.click());
  try {
    click('.fr-filter>.fr-btn');
    click('.fr-filter-add');
    click('.fr-filter>.fr-btn');
    expect(container.querySelectorAll('.fr-filter-row')).toHaveLength(3);
    expect(container.querySelectorAll('.fr-filter-divider')).toHaveLength(1);
    click('.fr-tag-remove');
    click('.fr-tag-remove');
    expect(container.querySelectorAll('.fr-filter-divider')).toHaveLength(0);
    expect(container.querySelectorAll('.fr-filter-row')).toHaveLength(1);
    click('.fr-filter-results>.fr-btn');
    expect(container.querySelectorAll('.fr-filter-row')).toHaveLength(0);
  } finally {
    unmount();
  }
});

it('selects ISO weeks and confirms date and seconds as a single local value', () => {
  const changed = vi.fn();
  const { container, unmount } = renderElement(
    <>
      <DatePicker mode="week" value="2020-W53" onValueChange={changed} />
      <DatePicker showTime="seconds" value="2024-02-29 00:00:00" onValueChange={changed} />
    </>,
  );
  const click = (s: string) => act(() => container.querySelector<HTMLElement>(s)!.click());
  try {
    click('input');
    click('[aria-label="2020-12-31"]');
    expect(changed).toHaveBeenCalledWith('2020-W53');
    changed.mockClear();
    click('[data-timed=true] input');
    click('[aria-label="2024-02-28"]');
    click('[aria-label="秒 09"]');
    expect(changed).not.toHaveBeenCalled();
    click('.fr-date-confirm');
    expect(changed).toHaveBeenCalledWith('2024-02-28 00:00:09');
    click('[data-timed=true] input');
    const input = container.querySelector<HTMLInputElement>('[data-timed=true] input')!;
    const type = (value: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    type('2024-02-29 24:01:00');
    expect(container.querySelector<HTMLButtonElement>('.fr-date-confirm')!.disabled).toBe(true);
    type('2024-03-01 21:30:59');
    click('.fr-date-confirm');
    expect(changed).toHaveBeenLastCalledWith('2024-03-01 21:30:59');
    click('.fr-date-clear');
    expect(changed).toHaveBeenLastCalledWith('');
  } finally {
    unmount();
  }
});

it('navigates year and month panels and applies range presets', () => {
  const changed = vi.fn();
  const { container, unmount } = renderElement(
    <>
      <DatePicker mode="month" value="2023-04" onValueChange={changed} />
      <DateRangePicker presets value={['', '']} onValueChange={changed} />
    </>,
  );
  const click = (s: string) => act(() => container.querySelector<HTMLElement>(s)!.click());
  try {
    click('input');
    click('.fr-date-heading button:nth-child(2)');
    click('.fr-date-period button:nth-child(6)');
    click('.fr-date-period button:nth-child(7)');
    click('.fr-date-confirm');
    expect(changed).toHaveBeenCalledWith('2024-07');
    click('[aria-label="开始日期"]');
    click('.fr-date-presets button:nth-child(5)');
    const dates = changed.mock.lastCall?.[0] as string[];
    expect(dates[0]).toBe(dates[1]);
  } finally {
    unmount();
  }
});

it('requires the confirmation word and cancels a popconfirm on Escape', () => {
  const confirm = vi.fn(),
    cancel = vi.fn();
  const { container, unmount } = renderElement(
    <>
      <ConfirmDialog title="删除" word="确认删除" onClose={cancel} onConfirm={confirm}>
        此操作无法撤销
      </ConfirmDialog>
      <Popconfirm title="确认？" arrow="left" onConfirm={confirm} onCancel={cancel}>
        <Button>打开</Button>
      </Popconfirm>
    </>,
  );
  try {
    const ok = container.querySelector<HTMLButtonElement>('footer button:last-child')!;
    expect(ok.disabled).toBe(true);
    const input = container.querySelector('input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '确认删除');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => ok.click());
    expect(confirm).toHaveBeenCalledOnce();
    act(() => [...container.querySelectorAll('button')].find((b) => b.textContent === '打开')!.click());
    const pop = container.querySelector('.fr-popconfirm')!;
    expect(pop.getAttribute('data-arrow')).toBe('left');
    act(() => {
      pop.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(container.querySelector('.fr-popconfirm')).toBeNull();
  } finally {
    unmount();
  }
});

it('keeps a failed Popconfirm open for retry and returns focus after success', async () => {
  const confirm = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error('请重试'))
    .mockResolvedValueOnce(undefined);
  const { container, unmount } = renderElement(
    <Popconfirm title="确认提交？" onConfirm={confirm}>
      <Button>提交</Button>
    </Popconfirm>,
  );
  try {
    const trigger = container.querySelector('button')!;
    act(() => trigger.click());
    const submit = container.querySelector<HTMLButtonElement>('.fr-popconfirm button:last-child')!;
    await act(async () => {
      submit.click();
      await Promise.resolve();
    });
    expect(container.querySelector('[role=alert]')?.textContent).toBe('请重试');
    expect(submit.disabled).toBe(false);
    await act(async () => {
      submit.click();
      await Promise.resolve();
    });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(container.querySelector('.fr-popconfirm')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  } finally {
    unmount();
  }
});

describe('DS-1 design invariants', () => {
  it('publishes exactly the variables used by the theme provider in both modes', () => {
    const css = readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8');
    expect(css).toBe(FASRUN_VARIABLES_CSS);
    expect(FASRUN_TOKENS_CSS).toContain(css);
    expect(Object.keys(FASRUN_LIGHT_TOKENS).sort()).toEqual(Object.keys(FASRUN_DARK_TOKENS).sort());
    for (const [theme, primary] of [
      [FASRUN_LIGHT_TOKENS, '#245BFF'],
      [FASRUN_DARK_TOKENS, '#5B89FF'],
    ] as const) {
      expect(theme['--fasrun-color-primary']).toBe(primary);
      expect(theme['--fasrun-color-info']).not.toBe(primary);
      expect(theme['--fasrun-primitive-brand-950']).toBe('#0B1847');
      expect(theme['--fasrun-color-accent']).toBe(primary);
      expect(TAG_COLORS.every((c) => theme['--fasrun-palette-' + c])).toBe(true);
      expect(
        ['sticky', 'drawer', 'modal', 'dropdown', 'popconfirm', 'toast'].map((z) => theme['--fasrun-z-' + z]),
      ).toEqual(['100', '900', '1200', '1500', '1550', '1600']);
      for (const name of ['success', 'warning', 'danger', 'info', 'primary', 'discovery']) {
        for (const state of ['', '-hover', '-active', '-bg', '-bg-hover', '-border', '-text'])
          expect(theme['--fasrun-color-' + name + state]).toMatch(/^#[0-9A-F]{6}$/i);
      }
    }
  });
  it('keeps neutral dividers distinct from interactive control outlines in both themes', () => {
    expect(FASRUN_LIGHT_TOKENS).toMatchObject({
      '--fasrun-color-text-primary': '#1F2329',
      '--fasrun-color-text-secondary': '#525866',
      '--fasrun-bg-canvas': '#F7F8FA',
      '--fasrun-bg-surface': '#FFFFFF',
      '--fasrun-border-subtle': '#ECEFF4',
      '--fasrun-border-default': '#E2E6EE',
      '--fasrun-border-strong': '#CBD5E1',
      '--fasrun-border-control': '#D0D5DD',
    });
    expect(FASRUN_DARK_TOKENS).toMatchObject({
      '--fasrun-color-text-primary': '#F3F5FA',
      '--fasrun-color-text-secondary': '#BFC5D4',
      '--fasrun-border-subtle': '#232734',
      '--fasrun-border-default': '#2D3242',
      '--fasrun-border-strong': '#62626d',
      '--fasrun-border-control': '#4C536A',
    });
  });
  it('keeps component colors in the theme and rejects legacy blues even in the palette', () => {
    expect(FASRUN_TOKENS_CSS).not.toMatch(/#(?:06f|0066ff|0064ff)(?:[a-f\d]{2})?\b/i);
    expect(FASRUN_TOKENS_CSS.replace(FASRUN_VARIABLES_CSS, '')).not.toMatch(/#[a-f\d]{3,8}\b|rgba?\(\s*\d/i);
    for (const file of [
      'action',
      'feedback',
      'tag',
      'filter',
      'date-picker',
      'time-picker',
      'slider',
      'dialog',
      'drawer',
      'guidance',
      'avatar',
    ]) {
      expect(readFileSync(join(import.meta.dirname, file + '-styles.ts'), 'utf8'), file).not.toMatch(
        /#[a-f\d]{3,8}\b|rgba?\(\s*\d/i,
      );
    }
  });

  // happy-dom cannot compute layout or blended backgrounds. Use an isolated browser
  // with local axe-core and the actual server-rendered components, without a dev server.
  const chrome = [
    process.env['CHROME_BIN'],
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
  ].find((path) => {
    if (!path) return false;
    try {
      accessSync(path, constants.X_OK);
      return statSync(path).isFile();
    } catch {
      return false;
    }
  });
  if (!chrome) {
    const reason = 'Chrome/Chromium executable missing. Set CHROME_BIN for visual regression.';
    if (process.env['CI'] === 'true') throw new Error(reason);
    console.warn('Skipping browser tests. ' + reason);
  }
  it.runIf(chrome)(
    'measures the four control rows and runs axe color-contrast on light and dark controls',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'fasrun-ds-'));
      try {
        const fixture = renderToStaticMarkup(
          <main>
            {(['light', 'dark'] as const).map((theme) => (
              <FasrunThemeProvider theme={theme} key={theme}>
                {(['xs', 'sm', 'md', 'lg'] as const).map((size) => (
                  <div
                    key={size}
                    data-control-row=""
                    data-fasrun-control-size={size === 'md' ? undefined : size}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 6 }}
                  >
                    <Input aria-label="名称" defaultValue="任务" />
                    <NumberInput aria-label="数量" value={2} onValueChange={() => {}} />
                    <Select aria-label="状态">
                      <option value="done">已完成</option>
                    </Select>
                    <MemberSelect aria-label="成员" members={[]} placeholder="选择成员" />
                    <DatePicker value="2027-01-01" onValueChange={() => {}} aria-label="日期" />
                    <TimePicker value="12:30" onValueChange={() => {}} aria-label="时间" />
                    <Button variant="primary" {...(size === 'md' ? {} : { size })}>
                      保存
                    </Button>
                  </div>
                ))}
                <div data-contrast-sample="">
                  <Button variant="primary">保存</Button>
                  <Button variant="primary" disabled>
                    保存
                  </Button>
                  <span />
                  <FormError>内容无效</FormError>
                  {(['info', 'success', 'warning', 'danger'] as const).map((tone) => (
                    <Alert key={tone} tone={tone}>
                      {tone}
                    </Alert>
                  ))}
                </div>
                <PageHeader
                  title="设置"
                  subtitle="测试组件"
                  actions={<Dropdown items={[{ key: 'a', label: '操作' }]}>更多</Dropdown>}
                />
                <Empty title="空状态" description="描述" />
                <Descriptions items={[{ label: '团队', value: '测试组', copyable: true }]} bordered />
                <Tooltip content="提示">
                  <Button>帮助</Button>
                </Tooltip>
                <div className="fr-drawer-form" data-fasrun-form="" data-border-sample="">
                  <Button variant="ghost">重置</Button>
                  <Select aria-label="优先级" searchable>
                    <option>P2</option>
                  </Select>
                  <Select aria-label="默认模板">
                    <option>继承组织默认</option>
                  </Select>
                  <Input aria-label="节点标签" maxLength={64} showCount />
                  <Input aria-label="项目名称" className="field-input" />
                  <NumberInput aria-label="容量" value={2} onValueChange={() => {}} />
                  <DatePicker aria-label="截止日期" value="2027-01-01" onValueChange={() => {}} />
                  <TimePicker aria-label="截止时间" value="12:30" onValueChange={() => {}} />
                  <Textarea aria-label="描述" />
                  <label className="field-frame field-search">
                    <Input variant="embedded" type="search" aria-label="按名称搜索" />
                  </label>
                </div>
                {(['primary', 'secondary', 'danger', 'danger-outline', 'link', 'default', 'subtle'] as const).map(
                  (variant) => (
                    <span key={variant}>
                      <Button variant={variant} data-test-hover>
                        悬停
                      </Button>
                      <Button variant={variant} data-test-active>
                        按下
                      </Button>
                    </span>
                  ),
                )}
                <Button variant="danger">删除</Button>
                <Button variant="secondary">取消</Button>
                <Link href="#sample">查看文档</Link>
                <Badge count={4} />
                <Tag variant="selector" disabled>
                  已禁用
                </Tag>
                {TAG_COLORS.map((c) => (
                  <Tag color={c} key={c}>
                    {c}
                  </Tag>
                ))}
                {TAG_COLORS.map((c) => (
                  <Tag appearance="dark" color={c} key={c}>
                    {c}
                  </Tag>
                ))}
                {TAG_COLORS.map((color) => (
                  <Badge key={color} color={color} count={8} />
                ))}
                {TAG_COLORS.map((color) => (
                  <Avatar key={color} content="成员" color={color} tooltipProps={false} />
                ))}
                <ProviderDrawerHeading mode="create" label="新建" icon={null} provider="GitLab" title="集成" />
                <div className="fr-form-heading">
                  <span>配置</span>
                </div>
                {['info', 'success', 'warning'].map((tone) => (
                  <div key={tone} className="fr-toast" data-tone={tone}>
                    <span className="fr-toast-copy">{tone}</span>
                  </div>
                ))}
                {WORK_STATUS_CODES.map((code) => (
                  <WorkStatusBadge key={'work-' + code} status={code} />
                ))}
                {EXECUTION_STATUS_CODES.map((code) => (
                  <ExecutionStatusBadge key={'execution-' + code} status={code} />
                ))}
                <StatusBadge tone="warning" dot>
                  警告
                </StatusBadge>
                <Alert>默认设置</Alert>
                <Alert tone="success">保存成功</Alert>
                <Alert tone="warning">请复核变更</Alert>
                <Alert type="error" density="compact" title="错误">
                  同步失败
                </Alert>
              </FasrunThemeProvider>
            ))}
          </main>,
        );
        const file = join(dir, 'index.html');
        const axeFile = pathToFileURL(createRequire(import.meta.url).resolve('axe-core/axe.min.js')).href;
        writeFileSync(
          file,
          '<!doctype html><meta charset="utf-8"><style>' +
            // Include transient button states in the static axe fixture at unchanged specificity.
            readFileSync(join(import.meta.dirname, 'styles.css'), 'utf8')
              .replaceAll(':hover', ':is(:hover,[data-test-hover])')
              .replaceAll(':active', ':is(:active,[data-test-active])') +
            '@layer fasrun.page {#nested .fr-drawer{height:11px} #nested .fr-dialog{max-height:12px} #nested input{border-color:transparent}}' +
            '</style><div id="nested">' +
            renderToStaticMarkup(
              <SlideOverDrawer title="面板" layout="panel" onClose={() => {}}>
                <SlideOverDrawer title="设置" onClose={() => {}}>
                  <Input aria-label="标准抽屉" />
                  <Dialog title="校验" onClose={() => {}} footer={<Button>确认</Button>}>
                    <Input aria-invalid="true" aria-label="名称" />
                  </Dialog>
                </SlideOverDrawer>
              </SlideOverDrawer>,
            ) +
            '</div><div id="tabs">' +
            renderToStaticMarkup(tabFixture(() => {})) +
            '</div>' +
            (['compact', 'default', 'comfortable'] as const)
              .map((density) =>
                renderToStaticMarkup(
                  <FasrunConfigProvider density={density}>
                    <Button className="density-sample">密度</Button>
                  </FasrunConfigProvider>,
                ),
              )
              .join('') +
            fixture +
            '<script src="' +
            axeFile +
            '"></script>' +
            `<script>
   const panel=document.querySelector('#nested .fr-drawer');
   const modal=panel.querySelector('.fr-dialog');
   const field=modal.querySelector('input');
   field.focus();
   const overlay={
     panelInset:getComputedStyle(panel.querySelector(':scope > .fr-overlay-content')).paddingLeft,
     drawerInset:getComputedStyle(panel.querySelector('.fr-drawer > .fr-overlay-content input[aria-label="标准抽屉"]').closest('.fr-overlay-content')).paddingLeft,
     drawerField:getComputedStyle(panel.querySelector('input')).paddingLeft,
     dialogField:getComputedStyle(field).paddingLeft,
     drawerHeight:panel.offsetHeight, viewport:innerHeight, dialogMaxHeight:getComputedStyle(modal).maxHeight,
     footerButton:modal.querySelector('footer button').offsetHeight, invalidBorder:getComputedStyle(field).borderColor,
     focused:getComputedStyle(field).boxShadow!=='none', scrollbar:getComputedStyle(modal).scrollbarWidth
   };
   document.getElementById('nested').remove();
   // Measure the solid toast after its opacity entrance animation.
   document.querySelectorAll('.fr-toast').forEach(toast=>toast.getAnimations().forEach(animation=>animation.finish()));
   const headings=Array.from(document.querySelectorAll('.fr-provider-mode.create,.fr-provider-name,.fr-form-heading>span'),el=>getComputedStyle(el).color);
   const toasts=Array.from(document.querySelectorAll('.fr-toast'),el=>getComputedStyle(el).backgroundColor);
   const accents=Array.from(document.querySelectorAll('[data-fasrun-status-layer][data-fasrun-tone=info]'),badge=>
     [getComputedStyle(badge).color,getComputedStyle(badge).backgroundColor,getComputedStyle(badge.querySelector('svg')).color]);
   const dots=Array.from(document.querySelectorAll('.fr-status-badge[data-tone=warning] i'),dot=>getComputedStyle(dot).backgroundColor);
   const heights=Array.from(document.querySelectorAll('.density-sample'),button=>button.getBoundingClientRect().height);
   const tabShadows=['[role=tab][aria-selected=true]','[aria-pressed=true]','.fr-list-tools button'].map(selector=>getComputedStyle(document.querySelector('#tabs '+selector)).boxShadow);
   const rows=Array.from(document.querySelectorAll('[data-control-row]'),row=>
     Array.from(row.children).filter(el=>el.getBoundingClientRect().width).map(el=>el.getBoundingClientRect().height));
   const ghosts=Array.from(document.querySelectorAll('[data-fasrun-button-variant=ghost]'),button=>{
     const css=getComputedStyle(button);
     const borders=Array.from(button.parentElement.querySelectorAll('.fr-btn,.fr-select,.fr-input.field-frame,.field-input,.fr-date-picker,.fr-time,.fr-textarea>textarea,.field-search'),el=>getComputedStyle(el).borderColor);
     const normal=[css.color,css.backgroundColor];
     button.focus();
     const focused=[css.color,css.borderColor,css.backgroundColor];
     button.blur();
     return {normal,focused,borders};
   });
   const ratios=[];
   const luminance=rgb=>rgb.match(/[0-9.]+/g).slice(0,3).reduce((sum,channel,i)=>{
     const c=Number(channel)/255;
     return sum+[0.2126,0.7152,0.0722][i]*(c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
   },0);
   for(const root of document.querySelectorAll('[data-contrast-sample]')){
     const button=root.querySelector('button');
     const style=getComputedStyle(button);
     const chip=root.querySelector('span');
     const color=prop=>{chip.style.color='var(--fasrun-'+prop+')';return getComputedStyle(chip).color};
     const check=(label,fg,bg,min=4.5)=>{
       const x=luminance(fg),y=luminance(bg);
       ratios.push([root.closest('[data-theme]').dataset.theme+' '+label,(Math.max(x,y)+0.05)/(Math.min(x,y)+0.05),min]);
     };
     check('primary',style.color,style.backgroundColor);
     check('hover',color('color-primary-hover-text'),color('btn-primary-hover'));
     button.focus();
     check('focus',style.outlineColor,color('btn-surface'),3);
     button.blur();
     const disabled=getComputedStyle(root.querySelector(':disabled'));
     check('disabled',disabled.color,disabled.backgroundColor);
     check('selected',color('tab-active'),color('card-bg'));
     check('field error',getComputedStyle(root.querySelector('.fr-form-error')).color,color('card-bg'));
     check('error',color('color-danger-text'),color('color-danger-bg'));
     for (const alert of root.querySelectorAll('.fr-alert')){
       const bg=getComputedStyle(alert).backgroundColor;
       check(alert.dataset.tone+' text',getComputedStyle(alert).color,bg);
       check(alert.dataset.tone+' icon',getComputedStyle(alert.querySelector('svg')).color,bg,3);
     }
   }
   axe.run(document,{runOnly:['color-contrast']}).then(result=>{
     const failures=result.violations.flatMap(v=>v.nodes.map(n=>[n.target,n.failureSummary]));
     const checks=result.passes.flatMap(v=>v.nodes).length;
     document.body.textContent='MEASURE'+encodeURIComponent(JSON.stringify({ratios,overlay,rows,ghosts,failures,checks,tabShadows,heights,accents,dots,headings,toasts}))+'ENDRESULT'
   })
   </script>`,
        );
        const html = execFileSync(
          chrome!,
          [
            '--headless',
            '--disable-gpu',
            '--disable-background-networking',
            '--no-first-run',
            '--user-data-dir=' + join(dir, 'profile'),
            '--window-size=1800,1500',
            '--virtual-time-budget=15000',
            '--dump-dom',
            pathToFileURL(file).href,
          ],
          { encoding: 'utf8', timeout: 25000, stdio: ['ignore', 'pipe', 'pipe'] },
        );
        const data = html.match(/MEASURE(%7B.*?)ENDRESULT/)?.[1];
        expect(data, 'browser did not complete axe').toBeTruthy();
        const result = JSON.parse(decodeURIComponent(data!)) as {
          overlay: {
            drawerHeight: number;
            viewport: number;
            dialogMaxHeight: string;
            footerButton: number;
            invalidBorder: string;
            focused: boolean;
            scrollbar: string;
          };
          rows: number[][];
          heights: number[];
          headings: string[];
          toasts: string[];
          accents: string[][];
          dots: string[];
          tabShadows: string[];
          ratios: [string, number, number][];
          ghosts: { normal: string[]; focused: string[]; borders: string[] }[];
          failures: string[];
          checks: number;
        };
        expect(result.ratios).toHaveLength(30);
        for (const [name, ratio, min] of result.ratios) expect(ratio, name).toBeGreaterThanOrEqual(min);
        expect(result.failures).toEqual([]);
        expect(result.checks).toBeGreaterThan(10);
        const rgb = (hex: string) =>
          'rgb(' +
          hex
            .slice(1)
            .match(/../g)!
            .map((pair) => parseInt(pair, 16))
            .join(', ') +
          ')';
        expect(result.overlay).toMatchObject({
          panelInset: '0px',
          drawerInset: '24px',
          drawerField: '11px',
          dialogField: '12px',
          drawerHeight: result.overlay.viewport,
          dialogMaxHeight: result.overlay.viewport - 40 + 'px',
          footerButton: 30,
          invalidBorder: rgb(FASRUN_LIGHT_TOKENS['--fasrun-color-danger']!),
          focused: true,
          scrollbar: 'none',
        });
        const themes = [FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS];
        expect(result.headings).toEqual(
          themes.flatMap((tokens) => Array<string>(3).fill(rgb(tokens['--fasrun-color-primary-text']!))),
        );
        expect(result.toasts).toEqual(
          themes.flatMap((tokens) => [
            rgb(tokens['--fasrun-color-primary']!),
            rgb(tokens['--fasrun-palette-green-fill']!),
            rgb(tokens['--fasrun-palette-orange-fill']!),
          ]),
        );
        expect(result.accents).toEqual(
          themes.flatMap((tokens) =>
            Array.from({ length: 6 }, () => [
              rgb(tokens['--fasrun-color-primary-text']!),
              rgb(tokens['--fasrun-color-primary-bg']!),
              rgb(tokens['--fasrun-color-primary']!),
            ]),
          ),
        );
        expect(result.dots).toEqual(themes.map((tokens) => rgb(tokens['--fasrun-color-warning']!)));
        expect(result.heights).toEqual([26, 30, 34]);
        expect(result.tabShadows.map((shadow) => shadow.includes('-3px'))).toEqual([true, true, false]);
        expect(result.ghosts).toEqual(
          [FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS].map((tokens) => {
            const primary = rgb(tokens['--fasrun-color-primary']!);
            return {
              borders: Array<string>(10).fill(rgb(tokens['--fasrun-border-control']!)),
              normal: [rgb(tokens['--fasrun-color-text-secondary']!), 'rgba(0, 0, 0, 0)'],
              focused: [primary, primary, rgb(tokens['--fasrun-color-primary-weak']!)],
            };
          }),
        );
        expect(result.rows).toEqual([24, 24, 30, 36, 24, 24, 30, 36].map((h) => Array<number>(7).fill(h)));
      } finally {
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      }
    },
    30000,
  );
});

describe('DS-2 configuration and primitives', () => {
  it('uses the configured time zone for the calendar instead of the browser date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T12:01:00Z'));
    const { container, unmount } = renderElement(
      <FasrunConfigProvider theme="light" timeZone="Pacific/Kiritimati" locale="en">
        <DatePicker aria-label="Date" value="" onValueChange={() => {}} />
      </FasrunConfigProvider>,
    );
    try {
      act(() => {
        container.querySelector('input')!.click();
      });
      expect(container.querySelector('[aria-current=date]')?.textContent).toBe('2');
    } finally {
      unmount();
      vi.useRealTimers();
    }
  });
  it('positions click hints in a custom container and dismisses outside without losing existing descriptions', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const { container, unmount } = renderElement(
      <Tooltip
        trigger="click"
        placement="rightBottom"
        title="  访问权限  "
        description="仅限管理员"
        overlayClassName="hint"
        getPopupContainer={() => host}
      >
        <Button aria-describedby="extra">说明</Button>
      </Tooltip>,
    );
    try {
      const button = container.querySelector('button')!;
      act(() => button.click());
      const hint = host.querySelector<HTMLElement>('.hint[role=tooltip]')!;
      expect(hint.dataset.placement).toBe('rightBottom');
      expect(hint.textContent).toBe('访问权限仅限管理员');
      expect(button.getAttribute('aria-describedby')).toBe('extra ' + hint.id);
      act(() => {
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      });
      expect(host.querySelector('[role=tooltip]')).toBeNull();
      expect(button.getAttribute('aria-describedby')).toBe('extra');
    } finally {
      unmount();
      host.remove();
    }
  });
  it('mounts an initially open tooltip in the configured container before positioning it', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const { container, unmount } = renderElement(
      <FasrunConfigProvider theme="light" getPopupContainer={() => host}>
        <Tooltip defaultOpen title="帮助" placement="topRight">
          <Button>操作</Button>
        </Tooltip>
      </FasrunConfigProvider>,
    );
    try {
      const hint = host.querySelector<HTMLElement>('[role=tooltip]')!;
      expect(hint.dataset.side).toBeTruthy();
      expect(container.querySelector('button')?.getAttribute('aria-describedby')).toBe(hint.id);
    } finally {
      unmount();
      host.remove();
    }
  });
  it('respects enter and leave delays, ignores blank tips and supports disabled button focus', () => {
    vi.useFakeTimers();
    const { container, unmount } = renderElement(
      <>
        <Tooltip title="   " defaultOpen>
          <Button>空</Button>
        </Tooltip>
        <Tooltip title="未授权" mouseEnterDelay={0.2} mouseLeaveDelay={0.3} delay={0}>
          <Button disabled>提交</Button>
        </Tooltip>
      </>,
    );
    try {
      const anchor = container.querySelector<HTMLElement>('.fr-tooltip-anchor[tabindex="0"]')!;
      const hint = () => container.querySelector('[role=tooltip]');
      act(() => {
        anchor.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      act(() => {
        vi.advanceTimersByTime(199);
      });
      expect(hint()).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(hint()?.textContent).toBe('未授权');
      act(() => {
        anchor.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      });
      act(() => {
        vi.advanceTimersByTime(299);
      });
      expect(hint()).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(hint()).toBeNull();
      act(() => anchor.focus());
      expect(anchor.getAttribute('aria-describedby')).toBe(hint()?.id);
    } finally {
      unmount();
      vi.useRealTimers();
    }
  });
  it('honors controlled tooltip state on hover', () => {
    const change = vi.fn();
    const { container, unmount } = renderElement(
      <Tooltip content="Help" open={false} delay={0} onOpenChange={change}>
        <Button>Hint</Button>
      </Tooltip>,
    );
    try {
      act(() => {
        container.querySelector('button')!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      });
      expect(change).toHaveBeenCalledWith(true);
      expect(container.querySelector('[role=tooltip]')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('uses white light-theme hover and solid tag text except on amber', () => {
    expect(['', '-hover', '-active'].map((s) => FASRUN_LIGHT_TOKENS['--fasrun-color-danger' + s])).toEqual([
      '#D9261C',
      '#DF3127',
      '#B91C1C',
    ]);
    expect(FASRUN_LIGHT_TOKENS['--fasrun-color-primary-hover']).toBe('#3669FF');
    for (const name of ['primary', 'danger']) {
      const key = '--fasrun-color-' + name + '-hover-text';
      expect(FASRUN_LIGHT_TOKENS[key]).toBe('#FFFFFF');
      expect(FASRUN_DARK_TOKENS[key]).toBe('#101218');
    }
    for (const color of TAG_COLORS)
      expect(FASRUN_LIGHT_TOKENS['--fasrun-palette-' + color + '-on-fill']).toBe(
        color === 'yellow' ? '#422006' : '#FFFFFF',
      );
  });
  it.each(['light', 'dark'] as const)('shares config and accessible primitives in %s', async (theme) => {
    function Content() {
      const config = useFasrunConfig();
      return (
        <main>
          <PageHeader
            title="团队"
            breadcrumb="组织"
            subtitle={config.timeZone}
            badge="Beta"
            actions={<Dropdown items={[{ key: 'add', label: 'Add' }]}>Menu</Dropdown>}
          />
          <Empty context="teams" description="Try again" action={<Button>Retry</Button>} />
          <Descriptions
            bordered
            columns={3}
            items={[
              { label: '语言', value: config.locale, copyable: true, span: 2 },
              { label: '主题', value: config.theme },
            ]}
          />
          <Tooltip content="Hint">
            <Button>Help</Button>
          </Tooltip>
        </main>
      );
    }
    const { container, unmount } = renderElement(
      <FasrunConfigProvider
        theme={theme}
        locale="en"
        timeZone="Asia/Taipei"
        density="compact"
        renderEmpty={(key) => 'Empty ' + key}
      >
        <Content />
      </FasrunConfigProvider>,
    );
    try {
      expect(container.querySelector('h1')?.textContent).toBe('团队');
      expect(container.textContent).toContain('Asia/Taipei');
      expect(container.textContent).toContain('Empty teams');
      expect(container.querySelector('.fr-empty')?.getAttribute('data-compact')).toBe('true');
      expect(container.querySelector('dl>div')?.getAttribute('style')).toContain('span 2');
      expect(container.querySelector('dd:last-child')?.textContent).toContain('en');
      expect(container.querySelector('dl')?.textContent).toContain(theme);
      expect((await axe.run(container)).violations).toEqual([]);
      const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
      await act(async () => {
        container.querySelector<HTMLButtonElement>('[aria-label=Copy]')!.click();
        await Promise.resolve();
      });
      expect(copy).toHaveBeenCalledWith('en');
      expect(container.textContent).toContain('Copied');
    } finally {
      vi.restoreAllMocks();
      unmount();
    }
  });
  it('navigates enabled menu items, selects, restores focus and dismisses outside', () => {
    const select = vi.fn();
    const { container, unmount } = renderElement(
      <Dropdown
        onSelect={select}
        items={[
          { key: 'a', label: '编辑' },
          { type: 'divider' },
          { key: 'b', label: '无权限', disabled: true },
          { key: 'c', label: '删除', danger: true },
        ]}
      >
        菜单
      </Dropdown>,
    );
    try {
      const trigger = container.querySelector('button')!;
      const key = (k: string) =>
        act(() => {
          document.activeElement!.dispatchEvent(
            new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }),
          );
        });
      trigger.focus();
      key('ArrowDown');
      expect(document.activeElement?.textContent).toBe('编辑');
      key('ArrowDown');
      expect(document.activeElement?.textContent).toBe('删除');
      key('ArrowUp');
      expect(document.activeElement?.textContent).toBe('编辑');
      key('Escape');
      expect(document.activeElement).toBe(trigger);
      key('ArrowUp');
      act(() => {
        (document.activeElement as HTMLElement).click();
      });
      expect(select).toHaveBeenCalledWith('c');
      act(() => trigger.click());
      act(() => document.body.click());
      expect(container.querySelector('[role=menu]')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('delays keyboard hints, links the description and closes on Escape', () => {
    vi.useFakeTimers();
    const { container, unmount } = renderElement(
      <Tooltip placement="left" delay={80} content="帮助">
        <Button>说明</Button>
      </Tooltip>,
    );
    try {
      const button = container.querySelector('button')!;
      act(() => button.focus());
      expect(container.querySelector('[role=tooltip]')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(80);
      });
      const hint = container.querySelector('[role=tooltip]')!;
      expect(hint.getAttribute('data-placement')).toBe('left');
      expect(button.getAttribute('aria-describedby')).toBe(hint.id);
      act(() => {
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(container.querySelector('[role=tooltip]')).toBeNull();
    } finally {
      unmount();
      vi.useRealTimers();
    }
  });
  it('isolates plugin failures and remounts the child on retry', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    function Broken() {
      if (broken) throw new Error('private failure');
      return <p>已恢复</p>;
    }
    const { container, unmount } = renderElement(
      <>
        <p>宿主</p>
        <PluginBoundary pluginId="test" pluginName="示例">
          <Broken />
        </PluginBoundary>
      </>,
    );
    try {
      expect(container.querySelector('[data-plugin-id=test] [role=alert]')?.textContent).toContain('示例');
      expect(container.textContent).not.toContain('private failure');
      broken = false;
      act(() => container.querySelector('button')!.click());
      expect(container.textContent).toBe('宿主已恢复');
    } finally {
      unmount();
      log.mockRestore();
    }
  });
});
