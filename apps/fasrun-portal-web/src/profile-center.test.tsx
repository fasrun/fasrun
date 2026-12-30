// @vitest-environment happy-dom
import { PERMISSION_POINTS } from '@fasrun/plugin-identity-common';
import { FasrunLocaleContext, FasrunThemeProvider } from '@fasrun/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ProfileCenter } from './web/shell/ProfileCenter.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('uses member APIs, enforces token lifetime, forgets plaintext and saves notification selection', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const requests: { url: string; method: string; body: unknown }[] = [];
  const secret = 'temporary-example';
  const me = '/api/identity/v1/me/';
  let preferences: unknown[] = [{ eventType: 'governance.budget', channels: ['workbench'], mandatory: false }];
  let externalLinks: unknown[] = [];
  let offline = true;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    requests.push({ url, method: init.method ?? 'GET', body });
    if (offline && url === me + 'connections') return Promise.resolve(new Response(null, { status: 503 }));
    if (url === me + 'connections')
      return Promise.resolve(
        Response.json({
          orgMaxPatDays: 14,
          notificationPreferences: preferences,
          personalAccessTokens: [],
          authorizedClients: [
            { id: 'id', clientId: 'cli', clientName: 'Test CLI', scopes: ['work.view'], grantedAt: '2026-01-01' },
          ],
          externalLinks,
        }),
      );
    if (url === me + 'tokens') return Promise.resolve(Response.json({ plaintextToken: secret }));
    if (url.endsWith('notification-preferences') && !body)
      return Promise.resolve(Response.json({ availableChannels: { workbench: true, email: true, feishu: true } }));
    if (url.endsWith('notification-preferences')) preferences = [body];
    return Promise.resolve(new Response(null, { status: 204 }));
  });
  const click = async (sel: string) =>
    act(async () => {
      container.querySelector<HTMLElement>(sel)!.click();
      await Promise.resolve();
    });
  const props = {
    notificationNavigation: { enabled: true, disabled: false, failed: false, toggle: vi.fn(), retry: vi.fn() },
    notify: vi.fn(),
    name: '陈月',
    provider: 'feishu',
    email: 'chen@example.test',
    summary: '成员',
    theme: 'light',
    toggle: vi.fn(),
    logout: vi.fn(),
    close: vi.fn(),
    initial: 'profile',
    live: true,
    permissions: new Set(['work.view']),
  };
  try {
    act(() => root.render(<ProfileCenter key="pending" {...props} />));
    expect(container.querySelector('[data-testid=feishu-binding]')).toBeNull();
    await act(async () => {
      await Promise.resolve();
    });
    expect(props.notify).toHaveBeenCalled();
    expect(container.querySelector('[data-testid=feishu-binding]')).toBeNull();
    offline = false;
    await act(async () => {
      root.render(<ProfileCenter {...props} />);
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid=feishu-binding]')?.textContent).toContain('未关联');
    externalLinks = [
      { provider: 'feishu', status: 'pending_confirmation', externalUserId: 'ou_pending' },
      { provider: 'feishu', status: 'linked', externalUserId: 'ou_actual', externalUsername: 'Chen' },
    ];
    await act(async () => {
      root.render(<ProfileCenter key="linked" {...props} />);
      await Promise.resolve();
    });
    const binding = container.querySelector('[data-testid=feishu-binding]')?.textContent;
    expect(binding).toContain('ou_actual');
    expect(binding).toContain('Chen');
    expect(binding).not.toContain('ou_pending');
    expect(container.textContent).toContain('GitHub Issues');
    expect(container.textContent).toContain('关联 GitHub 后可管理工单同步');
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await click('.pc-item .pc-entry');
    expect(container.querySelector('[data-testid=profile-roles] [data-granted=false]')).toBeTruthy();
    expect(container.querySelector('.prm-banner span')?.textContent).toBe(
      '1 / ' + PERMISSION_POINTS.length + ' 项权限',
    );
    expect(container.querySelectorAll('.prm-group button')).toHaveLength(PERMISSION_POINTS.length);
    expect(container.querySelectorAll('.prm-group [data-granted=false]')).toHaveLength(PERMISSION_POINTS.length - 1);
    expect(container.querySelector('.prm-group [data-granted=false] small')?.textContent).toBe('未授予');
    await click('.prm-toolbar input[type=checkbox]');
    expect(container.querySelectorAll('.prm-group button')).toHaveLength(1);
    await click('.prm-group button');
    expect(writeText).toHaveBeenCalledWith('work.view');
    await click('.prm-toolbar button:last-child');
    expect(container.querySelector('.prm-raw button')?.textContent).toBe('work.view');
    await click('.fr-dialog footer button:first-child');
    expect(writeText).toHaveBeenLastCalledWith('work.view');
    await click('.fr-dialog footer button:last-child');
    expect(container.querySelector('.fr-dialog')).toBeNull();
    await click('#pc-tab-pat');
    expect(container.querySelectorAll('.pc-new-token')).toHaveLength(2);
    await click('.pc-item button');
    const form = container.querySelector('.pc-token-form')!;
    expect(form.textContent).toContain('查看工作项与执行进度');
    expect(form.textContent).not.toContain('work.view');
    expect(form.querySelectorAll('input[type=checkbox]')).toHaveLength(1);
    expect(form.textContent).toContain('最长 14 天');
    const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!;
    const field = form.querySelector<HTMLInputElement>('input[required]')!;
    expect(submit.disabled).toBe(true);
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'CLI');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(submit.disabled).toBe(true);
    await click('.pc-config input[type=checkbox]');
    expect(submit.disabled).toBe(false);
    await click('.pc-config [type=submit]');
    expect(requests).toContainEqual({
      url: me + 'tokens',
      method: 'POST',
      body: { name: 'CLI', scopes: ['work.view'], expiresInDays: 14 },
    });
    expect(container.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(secret);
    await click('#pc-tab-notifications');
    expect(container.innerHTML).not.toContain(secret);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="到期提醒 email"]')?.checked).toBe(true);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="需人处理 email"]')?.checked).toBe(true);
    for (const channel of ['workbench', 'feishu', 'email']) {
      const control = container.querySelector<HTMLInputElement>('input[aria-label="预算预警与放行 ' + channel + '"]');
      expect(control).toMatchObject({ checked: true, disabled: true });
      expect(control?.closest('tr')?.textContent).toContain('必达 / 强制');
    }
    const roleFeishu = 'input[aria-label="角色与权限变更 feishu"]';
    expect(container.querySelector<HTMLInputElement>(roleFeishu)?.checked).toBe(true);
    await click(roleFeishu);
    expect(requests).toContainEqual({
      url: '/api/entry/v1/notification-preferences',
      method: 'PUT',
      body: { eventType: 'identity.role', channels: ['workbench'] },
    });
    for (const label of ['欢迎通知', '账号安全']) {
      expect(container.querySelector<HTMLInputElement>('input[aria-label="' + label + ' feishu"]')).toMatchObject({
        checked: false,
        disabled: false,
      });
      expect(container.querySelector<HTMLInputElement>('input[aria-label="' + label + ' email"]')).toMatchObject({
        checked: true,
        disabled: true,
      });
    }
    const email = 'input[aria-label="评审与验收 email"]';
    await click(email);
    expect(requests).toContainEqual({
      url: '/api/entry/v1/notification-preferences',
      method: 'PUT',
      body: { eventType: 'todo.review', channels: ['workbench', 'feishu', 'email'] },
    });
    expect(container.querySelector<HTMLInputElement>(email)?.checked).toBe(true);
    expect(container.querySelector<HTMLInputElement>('input[aria-label="评审与验收 workbench"]')?.disabled).toBe(true);
    await click('.pc-expand');
    const expanded = container.querySelector('[data-testid=page-personal-settings][data-fullscreen]');
    expect(expanded?.querySelector('#pc-tab-notifications')?.getAttribute('aria-selected')).toBe('true');
    expect(expanded?.querySelector(email)).toBeTruthy();
    await click('.pc-collapse');
    expect(
      container.querySelector('[data-testid=profile-drawer] #pc-tab-notifications')?.getAttribute('aria-selected'),
    ).toBe('true');
    expect(container.querySelector<HTMLInputElement>(email)?.checked).toBe(true);
    await click('#pc-tab-security');
    await click('.pc-item:last-child button');
    expect(requests.some((r) => r.method === 'DELETE')).toBe(false);
    await click('.fr-dialog footer button:last-child');
    expect(requests).toContainEqual({ url: me + 'clients/cli', method: 'DELETE', body: null });
    await click('#pc-tab-pat');
    expect(container.querySelector('input[readonly]')).toBeNull();
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it('localizes mail controls in dark mode and saves the selected IANA zone at both levels', async () => {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  const save = vi.fn();
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (url.endsWith('notification-preferences'))
      return Promise.resolve(Response.json({ availableChannels: { workbench: true, email: false, feishu: false } }));
    if (url.endsWith('connections'))
      return Promise.resolve(
        Response.json({
          externalLinks: [],
          authorizedClients: [],
          personalAccessTokens: [],
          notificationPreferences: [],
        }),
      );
    if (init.method === 'PUT' && typeof init.body === 'string') save(JSON.parse(init.body) as unknown);
    return Promise.resolve(Response.json({ preferences: { timezone: 'Asia/Taipei' } }));
  });
  try {
    await act(async () => {
      root.render(
        <FasrunThemeProvider theme="dark">
          <FasrunLocaleContext.Provider value="en">
            <ProfileCenter
              initial="notifications"
              notificationNavigation={{
                enabled: true,
                disabled: false,
                failed: false,
                toggle: vi.fn(),
                retry: vi.fn(),
              }}
              live
              name="Test"
              email="test@example.com"
              summary="Member"
              theme="dark"
              toggle={vi.fn()}
              logout={vi.fn()}
              close={vi.fn()}
              notify={vi.fn()}
              permissions={new Set()}
            />
          </FasrunLocaleContext.Provider>
        </FasrunThemeProvider>,
      );
      await Promise.resolve();
    });
    expect(el.textContent).toContain('Email unavailable');
    expect(el.textContent).toContain('Quiet hours start');
    expect(el.querySelector<HTMLInputElement>('[aria-label="Account security email"]')?.disabled).toBe(true);
    const zone = el.querySelector<HTMLInputElement>('#personal-timezone')!;
    expect(zone.value).toContain('跟随组织默认（当前：Asia/Taipei）');
    const submit = () =>
      act(async () => {
        el.querySelector<HTMLFormElement>('.fr-mail-prefs-form')!.requestSubmit();
        await Promise.resolve();
      });
    await submit();
    expect(save.mock.calls.at(-1)?.[0]).not.toHaveProperty('timezone');
    const pick = (text: string) => {
      act(() => {
        zone.focus();
        zone.click();
      });
      act(() =>
        Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
          .find((o) => o.textContent?.includes(text))!
          .click(),
      );
    };
    pick('协调世界时');
    await submit();
    expect(save.mock.calls.at(-1)?.[0]).toMatchObject({ timezone: 'UTC', mail: { timezone: 'UTC' } });
    pick('跟随组织默认');
    await submit();
    expect(save.mock.calls.at(-1)?.[0]).toMatchObject({ timezone: null });
  } finally {
    act(() => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});
