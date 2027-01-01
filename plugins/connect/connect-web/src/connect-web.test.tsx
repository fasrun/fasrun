// @vitest-environment happy-dom
// Unit, DOM & light/dark axe-core tests for @fasrun/plugin-connect-web (C9) (SF-8 T011, D-9, TC-UI-006).
import { ConnectorDetail } from './ConnectorDetail.js';
import { MappingEditor } from './connector-settings.js';
import { XINGHE_EXTERNAL_INTEGRATIONS, XINGHE_MCP_CLIENTS } from './xinghe-connect-data.js';
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import { OpenAccessPage, AdminIntegrationsPage, createConnectWebPlugin } from './index.js';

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

describe('@fasrun/plugin-connect-web C9 External Integrations & MCP Clients', () => {
  it('opens alert registration once, scopes repositories by team, and submits only the alert fields', async () => {
    const previous = location.href;
    history.replaceState(null, '', '/admin/integrations?org=org_A&open=alert&team=b');
    const register = vi.fn().mockResolvedValue({ id: 'int_X', healthStatus: 'healthy' });
    const refresh = vi.fn();
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="org_A"
        integrations={[]}
        onRegisterCredential={vi.fn()}
        onRegisterAlertWebhook={register}
        refresh={refresh}
        teams={[
          { teamId: 'a', name: '团队甲' },
          { teamId: 'b', name: '团队乙' },
          { teamId: 'c', name: '新团队' },
        ]}
        repos={[
          { id: 'a', teamId: 'a', repo: 'org/api' },
          { id: 'b', teamId: 'b', repo: 'org/web' },
        ]}
      />,
    );
    const click = (element: HTMLElement) => act(() => element.click());
    const button = (label: string) => [...container.querySelectorAll('button')].find((b) => b.textContent === label)!;
    const input = (name: string) => container.querySelector<HTMLInputElement>('form input[name=' + name + ']')!;
    const choose = (label: string) => {
      click(container.querySelector<HTMLButtonElement>('form [aria-label="归属团队"]')!);
      click([...container.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === label)!);
    };
    try {
      expect(location.search).toBe('?org=org_A');
      expect(container.querySelector('form [data-provider=alert]')?.getAttribute('aria-pressed')).toBe('true');
      expect(container.querySelector('form .cx-tabs')).toBeNull();
      expect(input('teamId').value).toBe('b');
      expect(input('repo').value).toBe('org/web');
      choose('新团队');
      expect(container.textContent).toContain('绑定团队仓库');
      expect(button('注册告警 Webhook').disabled).toBe(true);
      choose('团队甲');
      expect(input('repo').value).toBe('org/api');
      expect(input('webhookSecret').type).toBe('password');
      click(button('随机生成密钥'));
      click(button('显示密钥'));
      expect(input('webhookSecret').type).toBe('text');
      const webhookSecret = input('webhookSecret').value;
      expect(webhookSecret).toMatch(/^[0-9a-f]{64}$/);
      await act(async () => {
        button('复制密钥').click();
        await Promise.resolve();
      });
      expect(copy).toHaveBeenCalledWith(webhookSecret);
      click(button('隐藏密钥'));
      input('name').value = '值班告警';
      input('project').value = ' prod ';
      await act(async () => {
        button('注册告警 Webhook').click();
        await Promise.resolve();
      });
      expect(register).toHaveBeenCalledExactlyOnceWith({
        name: '值班告警',
        teamId: 'a',
        repo: 'org/api',
        project: 'prod',
        webhookSecret,
      });
      expect(refresh).toHaveBeenCalledOnce();
      expect(container.querySelector('form')).toBeNull();
      click(container.querySelector<HTMLButtonElement>('[data-testid=cx-add]')!);
      expect(container.querySelector('[data-provider=github]')?.getAttribute('aria-pressed')).toBe('true');
      click(container.querySelector<HTMLButtonElement>('[data-provider=alert]')!);
      expect(input('webhookSecret').value).toBe('');
    } finally {
      copy.mockRestore();
      unmount();
      history.replaceState(null, '', previous);
    }
  });

  it.each([
    ['custom', true, '主动告警推送 · 团队/仓库', '团队主动工作将不再收到对应线索'],
    ['github', true, '代码托管与 PR · 主动事件推送', '主动工作事件推送也将一并暂停'],
    ['github', false, '代码托管与 PR', '停止该连接器的事件接收和仓库同步'],
    ['jira', true, '工单同步 · 主动事件推送', '主动工作事件推送也将一并暂停'],
  ] as const)('shows %s capabilities and warns before disabling (signed=%s)', (provider, signed, label, warning) => {
    const onDisable = vi.fn();
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="org_A"
        onDisable={onDisable}
        integrations={[
          {
            ...XINGHE_EXTERNAL_INTEGRATIONS[0]!,
            provider,
            healthStatus: 'healthy',
            credentials: signed
              ? [{ secretKind: 'webhook_secret', keyFingerprint: 'redacted', lastRotatedAt: null }]
              : [],
            ...(provider === 'custom' ? { config: { provider: 'alert' } } : {}),
          },
        ]}
      />,
    );
    try {
      const tags = container.querySelector('.cx-row .cx-tags')!;
      expect(tags.textContent).toContain(label);
      if (provider === 'custom') expect(tags.textContent).not.toMatch(/工单同步|字段/);
      if (!signed) expect(tags.textContent).not.toContain('主动事件推送');
      act(() => container.querySelector<HTMLButtonElement>('.cx-switch')!.click());
      expect(container.textContent).toContain(warning);
      expect(onDisable).not.toHaveBeenCalled();
    } finally {
      unmount();
    }
  });

  it('registers built-in connect plugin with C9 route', () => {
    const plugin = createConnectWebPlugin();
    expect(plugin.id).toBe('fasrun.plugin.connect');
    expect(plugin.isBuiltIn).toBe(true);
    expect(plugin.extensions.length).toBe(4);
  });

  it.each([
    [
      'github',
      '/webhooks/github?orgId=org_A&integrationId=int_X',
      'Issues、Dependabot alerts、Code scanning alerts、Workflow runs 与 Check runs 事件，格式选择 application/json',
    ],
    ['jira', '/webhooks/jira/int_X', 'X-Hub-Signature-256'],
    ['custom', '/webhooks/alert/org_A/int_X', 'Sentry-Hook-Signature'],
  ] as const)(
    'offers the %s webhook path and signature or subscription instructions in overview',
    (provider, path, guide) => {
      const { container, unmount } = renderElement(
        <AdminIntegrationsPage
          orgId="org_A"
          teams={[{ teamId: 'team_A', name: '团队甲' }]}
          integrations={[
            {
              ...XINGHE_EXTERNAL_INTEGRATIONS[0]!,
              id: 'int_X',
              orgId: 'org_A',
              provider,
              ...(provider === 'custom' ? { config: { provider: 'alert', teamId: 'team_A' } } : {}),
            },
          ]}
        />,
      );
      try {
        const trigger = container.querySelector<HTMLButtonElement>('.connector-name')!;
        if (provider === 'custom') expect(trigger.textContent).toContain('告警 Webhook');
        act(() => trigger.click());
        expect(container.querySelector('button[title="' + path + '"]')?.textContent).toBe(path);
        expect(container.textContent).toContain(guide);
        if (provider === 'custom') {
          expect(container.textContent).toContain('团队甲 · ');
          expect(container.textContent).not.toContain('前往团队主动工作');
        }
      } finally {
        unmount();
      }
    },
  );

  it('TC-UI-006 renders real KPI states, scopes the search shortcut and jumps to a valid page', () => {
    const integrations = Array.from({ length: 11 }, (_, i) => ({
      ...XINGHE_EXTERNAL_INTEGRATIONS[0]!,
      id: 'test-' + i,
      healthStatus: i === 0 ? ('degraded' as const) : ('healthy' as const),
    }));
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        integrations={integrations}
        metrics={{
          totalCount: 11,
          healthyCount: 10,
          inboundEvents24h: 0,
          medianLatencyMs: null,
          failedRetries24h: 3,
          gatewaySecretsCount: 11,
          executorSecretsCount: 0,
          lastRotatedAt: null,
        }}
      />,
    );
    try {
      expect(container.querySelectorAll('.kpi-card')).toHaveLength(5);
      expect(container.querySelector('button.kpi-card.cx-alert')?.textContent).toContain('1 项降级待处理');
      expect(container.querySelector('div.kpi-card.cx-alert .kpi-number')?.textContent).toBe('3');
      expect(container.querySelector('.cx-zero')?.getAttribute('title')).toBe('0');
      expect(container.querySelector('.kbd-hint')?.textContent).toBe('/');
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, key: 'k', cancelable: true }));
      });
      expect(document.activeElement).not.toBe(container.querySelector('.cx-toolbar .search-input'));
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', cancelable: true }));
      });
      expect(document.activeElement).toBe(container.querySelector('.cx-toolbar .search-input'));
      expect(container.querySelector('.cx-sha button svg')).toBeTruthy();
      expect(container.querySelector('.cx-pages')?.textContent).toContain('显示 11 项');
      act(() => {
        (document.activeElement as HTMLElement).blur();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }));
      });
      expect(document.activeElement).toBe(container.querySelector('.connector-name'));
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
      });
      expect(container.querySelectorAll('.cx-row.selected')).toHaveLength(1);
      expect(container.querySelector('.cx-jump')?.textContent).toBe('前往页');
      const jump = container.querySelector<HTMLInputElement>('.cx-jump input')!;
      const go = (value: string) =>
        act(() => {
          jump.value = value;
          jump.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        });
      go('3');
      expect(container.querySelectorAll('.cx-row')).toHaveLength(10);
      go('2');
      expect(container.querySelectorAll('.cx-row')).toHaveLength(1);
      expect(container.querySelector('.cx-row')?.getAttribute('data-testid')).toBe('c9-integration-row-test-10');
    } finally {
      unmount();
    }
  });

  it('TC-UI-006 renders the credential kind, real checks and inherited status values before editing', async () => {
    let probes = 0;
    const first = XINGHE_EXTERNAL_INTEGRATIONS[0]!;
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="test"
        integrations={[
          {
            ...first,
            providerLabel: 'GitHub',
            credentials: [{ secretKind: 'private_key', keyFingerprint: first.keyFingerprint, lastRotatedAt: null }],
            recentEvents: [{ receivedAt: '2026-12-23T00:14:00Z', eventType: 'issues', status: 'processed' }],
            checks: [{ at: '2026-12-23T00:15:00Z', status: 'healthy' }],
            lastSyncedAt: '2026-12-19T09:58:00Z',
            lastIssueSyncAt: '2026-12-20T09:58:00Z',
            lastRepositorySyncAt: '2026-12-22T09:58:00Z',
            eventCount24h: 142,
            eventMedianMs: 184,
          },
        ]}
        teams={[{ teamId: 'team-a', name: 'A' }]}
        onVerify={() => {
          probes++;
          return Promise.resolve();
        }}
        onSettings={() => Promise.resolve()}
      />,
    );
    const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
    try {
      click('.connector-name');
      expect(container.querySelector('.fr-provider-heading .fr-provider-name')?.textContent).toBe('GitHub App');
      expect(container.querySelector('.fr-provider-heading h2')?.textContent).toBe(first.name);
      const overview = container.querySelector('.cx-overview')!;
      expect(overview.closest('.fr-drawer')?.getAttribute('data-layout')).toBe('panel');
      expect(overview.textContent).toContain('最近同步 · 2026/12/22');
      expect(overview.textContent).not.toContain('最近探测');
      expect(overview.textContent).toContain('142 条 · 184 ms');
      expect(overview.querySelector('.cx-trajectory')?.textContent).toContain('142 · 184ms');
      expect(container.querySelectorAll('.cx-trajectory i')).toHaveLength(10);
      expect(container.querySelector('.cx-vault .fingerprint-pill')?.textContent).toContain(first.keyFingerprint);
      expect(container.querySelector('.cx-tabs button:last-child')?.textContent).toContain('事件与验证日志 (2)');
      click('.cx-tabs button:last-child');
      expect(container.querySelectorAll('.cx-logs li')).toHaveLength(2);
      expect(container.querySelector('.cx-logs li:last-child')?.textContent).toContain('入站事件已处理');
      await act(async () => {
        container.querySelector<HTMLButtonElement>('.cx-logs button')!.click();
        await Promise.resolve();
      });
      expect(probes).toBe(1);
      click('.cx-tabs button:nth-child(2)');
      expect(container.querySelectorAll('.cx-fields tbody tr')).toHaveLength(8);
      expect(container.querySelectorAll('.cx-state-map code')).toHaveLength(4);
      click('.cx-mappings .fr-select');
      click('[role=option]:last-child');
      expect(container.querySelector('.cx-state-map div:last-child code')?.textContent).toBe('closed');
      click('.cx-mappings .btn');
      expect(container.querySelector('.fr-drawer[data-layout=panel] .fr-form-body .map-line')).not.toBeNull();
      expect(container.querySelector('.map-line input')?.hasAttribute('disabled')).toBe(false);
    } finally {
      unmount();
    }
  });
  it.each([
    [true, 'ok', '连接探测暂时不可达'],
    [false, 'ok', '仓库验证失败，请检查只读访问权限'],
    [true, 'failed', '对账失败'],
  ] as const)('shows the latest probe reason (transient %s, sync %s)', (transient, lastSyncStatus, title) => {
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        integrations={[
          {
            ...XINGHE_EXTERNAL_INTEGRATIONS[0]!,
            healthStatus: 'degraded',
            lastSyncStatus,
            checks: [
              {
                at: '2026-12-23T00:01:00Z',
                status: 'degraded',
                source: 'manual',
                ...(transient ? { transient: true } : {}),
              },
              { at: '2026-12-23T00:00:00Z', status: 'degraded', source: 'scheduled', transient: true },
            ],
          },
        ]}
        onVerify={async () => {}}
        onSettings={async () => {}}
        onRotate={async () => {}}
      />,
    );
    const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
    try {
      click('.connector-name');
      const alert = container.querySelector('.cx-degraded')!;
      expect(alert.querySelector('h3')?.textContent).toBe(title);
      if (transient && lastSyncStatus !== 'failed') {
        expect(container.querySelector('.cx-row')?.textContent).toContain('连接探测暂时不可达');
        expect(alert.textContent).toContain('现有凭据未确认失效');
        expect(alert.textContent).not.toContain('仓库验证失败');
        expect(alert.querySelector('.cx-repair button')?.textContent).toBe('重新验证');
        expect(alert.textContent).toContain('轮换凭据修复');
        expect(alert.textContent).toContain('编辑授权范围');
      }
      expect(container.querySelector('.cx-bars i[title*="自动探测（网络或网关暂不可达）"]')).toBeTruthy();
      click('.cx-tabs button:last-child');
      const labels = Array.from(container.querySelectorAll('.cx-logs li strong'), (el) => el.textContent);
      expect(labels).toEqual([
        transient ? '验证连接（网络或网关暂不可达）' : '验证连接',
        '自动探测（网络或网关暂不可达）',
      ]);
    } finally {
      unmount();
    }
  });
  it.each([
    ['en', 'Connection temporarily unreachable', 'network or gateway temporarily unreachable'],
    ['zh-TW', '連線探測暫時無法連通', '網路或閘道暫時無法連通'],
  ] as const)('localizes temporary failures in %s', (locale, title, tooltip) => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light" locale={locale}>
        <AdminIntegrationsPage
          integrations={[
            {
              ...XINGHE_EXTERNAL_INTEGRATIONS[0]!,
              healthStatus: 'degraded',
              lastSyncStatus: 'ok',
              checks: [{ at: '2026-12-23T00:01:00Z', status: 'degraded', source: 'scheduled', transient: true }],
            },
          ]}
        />
      </FasrunThemeProvider>,
    );
    try {
      act(() => container.querySelector<HTMLButtonElement>('.connector-name')!.click());
      expect(container.querySelector('.cx-degraded h3')?.textContent).toBe(title);
      expect(container.querySelector('.cx-bars i[title]')?.getAttribute('title')).toContain(tooltip);
    } finally {
      unmount();
    }
  });
  it('retains the original detail and clears the secret on failure, retry and dismissal', async () => {
    const item = XINGHE_EXTERNAL_INTEGRATIONS[0]!;
    let attempts = 0;
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        integrations={[
          {
            ...item,
            lastSyncedAt: '—',
            eventCount24h: 0,
            eventMedianMs: null,
            healthStatus: 'degraded',
            checks: [{ at: '2026-12-23T00:00:00Z', status: 'degraded', source: 'scheduled', durationMs: 72 }],
          },
        ]}
        onSettings={async () => {}}
        onTestSettings={() => Promise.resolve()}
        onRotate={() => (++attempts === 1 ? Promise.reject(Error('upstream failed')) : Promise.resolve())}
      />,
    );
    const click = async (s: string) =>
      act(async () => {
        container.querySelector<HTMLButtonElement>(s)!.click();
        await Promise.resolve();
      });
    try {
      await click('.connector-name');
      const detail = container.querySelector('.fr-drawer')!;
      const overview = detail.querySelector('.cx-overview')!;
      expect(overview.textContent).toContain('最近同步 · —');
      expect(overview.textContent).toContain('0 条 · —');
      expect(overview.textContent).not.toContain('72 ms');
      await click('.cx-tabs button:last-child');
      expect(detail.querySelector('.cx-logs')?.textContent).toContain('72 ms');
      await click('.cx-tabs button:first-child');
      expect(detail.textContent).toContain('仓库验证失败');
      await click('.cx-repair button:nth-last-child(2)');
      expect(container.querySelectorAll('.fr-drawer')).toHaveLength(1);
      await click('.fr-dialog footer button');
      expect(container.querySelector('.fr-dialog')).toBeNull();
      await click('.cx-vault .btn');
      const input = container.querySelector<HTMLTextAreaElement>('.fr-dialog [name=secret]')!;
      input.value = 'test-only';
      await click('.fr-dialog footer .btn-primary');
      expect(input.value).toBe('');
      expect(container.querySelector('.fr-dialog [role=alert]')).toBeTruthy();
      input.value = 'another-test';
      await click('.fr-dialog footer .btn-primary');
      expect(attempts).toBe(2);
      expect(container.querySelector('.fr-dialog')).toBeNull();
      expect(container.querySelector('.fr-drawer')).toBe(detail);
      await click('.cx-repair button:last-child');
      expect(container.querySelector('.cx-tabs')?.textContent).toContain('基础与凭据');
      expect(container.querySelector('.drawer-footer > button[value=test] svg')).toBeTruthy();
      expect(container.querySelector('.drawer-footer .btn-secondary[type=button]')?.textContent).toBe('取消');
      await click('.drawer-footer .btn-secondary[type=button]');
      expect(container.querySelector('.cx-vault')).toBeTruthy();
    } finally {
      unmount();
    }
  });
  it('adds a platform suffix only for display and keeps failed edits in one alert', async () => {
    const first = XINGHE_EXTERNAL_INTEGRATIONS[0]!;
    const name = 'Fasrun 团队主仓库';
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="test"
        integrations={[{ ...first, name }]}
        onSettings={() =>
          Promise.reject(Object.assign(Error('private upstream response'), { status: 409, code: 'connect.conflict' }))
        }
      />,
    );
    try {
      expect(container.querySelector('.connector-name')?.textContent).toBe(name + '（GitHub）');
      act(() => container.querySelector<HTMLButtonElement>('.cx-actions [aria-label="编辑连接器"]')!.click());
      expect(container.querySelector<HTMLInputElement>('input[name=name]')?.value).toBe(name);
      await act(async () => {
        container.querySelector<HTMLButtonElement>('.drawer-footer .btn-primary')!.click();
        await Promise.resolve();
      });
      expect(container.querySelector('[role=alert]')?.textContent).toContain('连接器已更新');
      expect(container.querySelector('.fr-toast')).toBeNull();
      expect(container.textContent).not.toContain('private upstream response');
    } finally {
      unmount();
    }
  });
  it('saves field direction and team overrides together in the shared edit drawer', async () => {
    const first = XINGHE_EXTERNAL_INTEGRATIONS[0]!;
    const calls: { id: string; teamStatusMapping: unknown }[] = [];
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="test"
        integrations={[first]}
        teams={[{ teamId: 'team-a', name: 'A' }]}
        onSettings={(id, settings) => {
          const mapping = settings.mappings!;
          calls.push({ id, ...mapping });
          return Promise.resolve();
        }}
      />,
    );
    try {
      act(() => container.querySelector<HTMLButtonElement>('.cx-actions [aria-label="编辑连接器"]')!.click());
      act(() => container.querySelector<HTMLButtonElement>('.cx-tabs button:nth-child(2)')!.click());
      const change = (selector: string, value: string) =>
        act(() => {
          const element = container.querySelector<HTMLInputElement>(selector)!;
          const proto = HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value);
          element.dispatchEvent(new Event('input', { bubbles: true }));
        });
      change('input[aria-label="标题"]', 'summary');
      expect(container.querySelector('select')).toBeNull();
      const choose = (label: string, text: string) => {
        act(() => container.querySelector<HTMLButtonElement>('[role=combobox][aria-label="' + label + '"]')!.click());
        act(() =>
          Array.from(container.querySelectorAll<HTMLElement>('[role=option]'))
            .find((option) => option.textContent === text)!
            .click(),
        );
      };
      choose('标题 · 方向', '双向');
      choose('团队', 'A');
      change('.status-line:last-child input', 'Resolved');
      await act(async () => {
        container.querySelector<HTMLButtonElement>('.drawer-footer .btn-primary')!.click();
        await Promise.resolve();
      });
      expect(calls).toMatchObject([
        {
          id: first.id,
          fieldMapping: { title: { field: 'summary', direction: 'both' } },
        },
      ]);
      expect(calls[0]?.teamStatusMapping).toContainEqual({
        teamId: 'team-a',
        workStatus: 'done',
        ticketStatus: 'Resolved',
      });
    } finally {
      unmount();
    }
  });

  it('shares selection and pagination between views and reports partial changes', async () => {
    const item = XINGHE_EXTERNAL_INTEGRATIONS[0]!;
    const calls: string[] = [];
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="test"
        integrations={Array.from({ length: 11 }, (_, j) => ({
          ...item,
          id: String(j),
          name: 'test-' + j,
          healthStatus: j === 0 ? 'disabled' : 'healthy',
        }))}
        onEnable={(id) => {
          calls.push('enable-' + id);
          return Promise.resolve();
        }}
        onDisable={(id) => {
          if (id === '2') throw Error('secret');
          calls.push('disable-' + id);
          return Promise.resolve();
        }}
      />,
    );
    const click = async (s: string) =>
      act(async () => {
        container.querySelector<HTMLButtonElement>(s)!.click();
        await Promise.resolve();
      });
    try {
      expect(container.querySelectorAll('.cx-row')).toHaveLength(10);
      expect(container.querySelector('select')).toBeNull();
      await click('.cx-pages [role=combobox]');
      await click('[role=option]:first-child');
      expect(container.querySelectorAll('.cx-row')).toHaveLength(4);
      await click('.cx-pages [role=combobox]');
      await click('[role=option]:nth-child(2)');
      await click('.cx-toolbar [role=combobox]');
      await click('[role=option]:nth-child(3)');
      expect(container.querySelectorAll('.cx-row')).toHaveLength(0);
      await click('.cx-toolbar [role=combobox]');
      await click('[role=option]:first-child');
      await click('.cx-head .btn');
      await click('.cx-columns input');
      await click('.cx-head .tab-btn:last-child');
      expect(container.querySelectorAll('.cx-cards .selected')).toHaveLength(10);
      await click('.cx-pages button:last-of-type');
      expect(container.querySelectorAll('.cx-row')).toHaveLength(1);
      await click('.cx-batch div:last-child button:nth-child(2)');
      await click('.fr-dialog footer button:last-child');
      expect(calls).toEqual(['enable-0']);
      await click('.cx-pages .btn-secondary');
      await click('.cx-batch div:first-child button');
      await click('.cx-batch div:last-child button:last-child');
      await click('.fr-dialog footer button:last-child');
      expect(calls).toContain('disable-9');
      expect(container.textContent).toContain('操作失败 test-2');
      expect(container.textContent).not.toContain('secret');
      expect(container.querySelectorAll('.cx-row.selected')).toHaveLength(1);
    } finally {
      unmount();
    }
  });
  it('verifies only enabled Git credentials and reports partial failure without changing tenant health', async () => {
    const first = XINGHE_EXTERNAL_INTEGRATIONS[0]!;
    const calls: string[] = [];
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="isolated"
        integrations={[
          first,
          { ...first, id: 'second', name: 'Beta', healthStatus: 'degraded' },
          { ...first, id: 'off', healthStatus: 'disabled' },
          { ...first, id: 'unknown', provider: 'jira', healthStatus: 'unknown' },
        ]}
        onVerify={(id) => {
          calls.push(id);
          return id === 'second' ? Promise.reject(new Error('offline')) : Promise.resolve();
        }}
      />,
    );
    try {
      await act(async () => {
        container.querySelector<HTMLButtonElement>('[data-testid="cx-verify-all"]')!.click();
        await Promise.resolve();
      });
      expect(calls).toEqual([first.id, 'second', 'unknown']);
      expect(container.textContent).toContain('验证通过 2 · 验证失败 Beta');
      expect(container.querySelector('[data-testid=c9-health-second]')?.textContent).toBe('降级');
      expect(container.querySelectorAll('.filter-pill')).toHaveLength(5);
      expect(container.querySelector<HTMLButtonElement>('[data-testid="cx-add"]')?.disabled).toBe(true);
    } finally {
      unmount();
    }
  });
  it('checks a new credential without saving or closing, then registers the same settings', async () => {
    const calls: unknown[] = [];
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="tenant"
        integrations={[]}
        canTestRegistration
        onRegisterCredential={(_provider, data, options) => {
          expect(data.repo).toBe('fasrun/*,other/repo');
          expect(data.name).toBe('Team');
          calls.push(options);
          return Promise.resolve();
        }}
      />,
    );
    const click = async (selector: string) =>
      act(async () => {
        container.querySelector<HTMLButtonElement>(selector)!.click();
        await Promise.resolve();
      });
    try {
      await click('[data-testid="cx-add"]');
      await click('[data-auth=pat]');
      container.querySelector<HTMLInputElement>('[name=token]')!.value = 'test-value';
      container.querySelector<HTMLInputElement>('[name=name]')!.value = 'Team';
      container.querySelector<HTMLTextAreaElement>('[name=repo]')!.value =
        'github.com/fasrun/*,https://github.com/other/repo';
      await click('.cx-section input[data-policy=readOnly]');
      await click('button[value=test]');
      expect(calls).toEqual([{ testOnly: true, policies: { readOnly: true, reconciliation: true } }]);
      expect(container.querySelector('[name=repo]')).toBeTruthy();
      await click('[data-testid=c9-register-submit]');
      expect(calls[1]).toEqual({ policies: { readOnly: true, reconciliation: true } });
      expect(container.querySelector('[name=repo]')).toBeNull();
    } finally {
      unmount();
    }
  });

  it('excludes collaboration accounts while keeping custom repositories', () => {
    const first = XINGHE_EXTERNAL_INTEGRATIONS[0]!;
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        integrations={[
          { ...first, provider: 'custom', name: 'repo-keep' },
          { ...first, provider: 'custom', config: { provider: 'slack' }, name: 'slack-hide', id: 's' },
          { ...first, provider: 'feishu', name: 'feishu-hide', id: 'f' },
        ]}
      />,
    );
    try {
      expect(container.textContent).toContain('repo-keep');
      expect(container.textContent).not.toMatch(/slack-hide|feishu-hide/);
    } finally {
      unmount();
    }
  });
  it('uses a single registration form and discards secrets when the provider changes', () => {
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage orgId="tenant" integrations={[]} onRegisterCredential={() => Promise.resolve()} />,
    );
    try {
      const click = (selector: string) => act(() => container.querySelector<HTMLButtonElement>(selector)!.click());
      click('[data-testid="cx-add"]');
      const form = container.querySelector('form')!;
      const drawer = form.closest('.fr-drawer');
      expect(drawer?.getAttribute('data-layout')).toBe('panel');
      expect(drawer?.getAttribute('data-size')).toBe('lg');
      const body = form.querySelector<HTMLElement>('.fr-form-body')!;
      expect(body.contains(form.querySelector('.drawer-footer'))).toBe(false);
      body.scrollTop = 180;
      click('.cx-tabs button:last-child');
      expect(body.scrollTop).toBe(0);
      click('.cx-tabs button:first-child');
      const providers = ['github', 'gitlab', 'gitee', 'custom', 'jira', 'routeguard'];
      for (const provider of providers) {
        expect(form.querySelector(`[data-provider="${provider}"] [data-logo="${provider}"]`)).not.toBeNull();
      }
      expect(form.querySelector('button[data-provider=routeguard], [data-provider=routeguard] input')).toBeNull();
      expect(form.querySelector('[data-provider=routeguard]')?.textContent).toContain('待接入');
      const heading = container.querySelector('.fr-provider-heading')!;
      expect(heading.querySelector('h2')?.textContent).toBe('接入新的外部代码或协作系统');
      expect(heading.querySelector('.fr-provider-mode')?.textContent).toBe('新增连接器');
      expect(heading.querySelector('.fr-provider-name')?.textContent).toBe('GitHub App');
      expect(Array.from(form.querySelectorAll('.cx-tabs button'), (b) => b.textContent)).toEqual([
        '1. 平台与接入凭据',
        '2. 工单与状态映射',
      ]);
      expect(Array.from(form.querySelectorAll('.platform-option-title'), (el) => el.textContent).slice(0, 4)).toEqual([
        'GitHub App',
        'Jira Cloud',
        'GitLab',
        'Gitee',
      ]);
      expect(form.querySelector('[data-testid=c9-register-submit]')?.textContent).toBe('创建并接入');
      expect(form.querySelector('.cx-platforms')?.textContent).toContain('自动预填推荐字段与状态映射');
      expect(form.querySelectorAll('.credential-platforms .platform-option-desc')).toHaveLength(5);
      expect(Array.from(form.querySelectorAll('.cx-base h3'), (el) => el.textContent)).toEqual([
        '基础信息与授权范围',
        '凭据托管与安全策略',
      ]);
      expect(form.querySelector('.cx-base [name=name][required]')).toBeTruthy();
      expect(form.querySelector('.cx-base [name=repo][rows="1"]')).toBeTruthy();
      expect(form.querySelector('.cx-base [name=privateKey]')).toBeTruthy();
      click('[data-auth=pat]');
      expect(heading.querySelector('.fr-provider-name')?.textContent).toBe('GitHub PAT');
      form.querySelector<HTMLInputElement>('[name=token]')!.value = 'example';
      click('[data-provider=jira]');
      expect(heading.querySelector('.fr-provider-name')?.textContent).toBe('Jira Cloud');
      expect(heading.querySelector('[data-logo=jira]')).toBeTruthy();
      expect(container.querySelector('form')).toBe(form);
      expect(form.querySelector<HTMLInputElement>('[name=token]')?.value).toBe('');
      expect(form.querySelector('[name=repo]')).toBeNull();
      expect(form.querySelectorAll('input[type=password]')).toHaveLength(2);
      expect(form.querySelector('[data-provider=feishu],[data-provider=slack]')).toBeNull();
      click('[data-provider=gitlab]');
      expect(form.querySelector('[name=privateKey]')).toBeNull();
      expect(form.querySelector('[name=token]')).toBeTruthy();
      click('[data-provider=github]');
      click('[data-auth=pat]');
      expect(form.querySelector('[name=appSecret]')).toBeNull();
      expect(form.querySelector<HTMLInputElement>('[name=token]')?.value).toBe('');
    } finally {
      unmount();
    }
  });
  it('keeps failed credential registration editable and never displays the submitted secret in an error', async () => {
    let attempts = 0;
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="tenant"
        integrations={[]}
        onRegisterCredential={(provider, fields) => {
          expect(provider).toBe('github');
          expect(fields.repo).toBe('owner/repo');
          return ++attempts === 1 ? Promise.reject(new Error(fields.token)) : Promise.resolve();
        }}
      />,
    );
    try {
      const register = container.querySelector<HTMLButtonElement>('.empty-state .btn-primary')!;
      expect(register.textContent).toBe('新增第一个连接器');
      expect(register.querySelector('svg')).not.toBeNull();
      expect(container.querySelector('.empty-desc')?.textContent).toContain('所有凭据均以密文信封隔离存储');
      act(() => register.click());
      act(() => container.querySelector<HTMLButtonElement>('[data-auth=pat]')!.click());
      const form = container.querySelector('form')!;
      const token = container.querySelector<HTMLInputElement>('[name=token]')!;
      token.value = 'unit-test-secret';
      form.querySelector<HTMLInputElement>('[name=name]')!.value = 'Team';
      container.querySelector<HTMLInputElement>('[name=repo]')!.value = 'owner/repo';
      const submit = () =>
        act(async () => {
          form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          await Promise.resolve();
        });
      await submit();
      expect(container.textContent).toContain('登记失败');
      expect(container.textContent).not.toContain(token.value);
      expect(container.querySelector<HTMLInputElement>('[name=token]')!.value).toBe('unit-test-secret');
      await submit();
      expect(attempts).toBe(2);
      expect(container.querySelector('form')).toBeNull();
      expect(container.querySelector('.cx-row')).toBeNull();
    } finally {
      unmount();
    }
  });
  it('locks pending submissions and resets forms and data across organizations', async () => {
    let attempts = 0;
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() =>
        root.render(
          <AdminIntegrationsPage
            orgId="first"
            integrations={XINGHE_EXTERNAL_INTEGRATIONS}
            onRegisterCredential={() => {
              attempts++;
              return pending;
            }}
          />,
        ),
      );
      act(() => host.querySelector<HTMLButtonElement>('[data-testid="cx-add"]')!.click());
      const form = host.querySelector('form')!;
      const submit = () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      };
      act(submit);
      expect(host.querySelector<HTMLButtonElement>('[data-testid=c9-register-submit]')?.disabled).toBe(true);
      act(submit);
      expect(attempts).toBe(1);
      act(() => root.render(<AdminIntegrationsPage orgId="next" />));
      await act(async () => {
        finish();
        await pending;
      });
      expect(host.querySelector('form,.cx-row')).toBeNull();
      expect(host.textContent).not.toContain('星河');
      expect(host.textContent).not.toContain('凭据已登记');
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });
  it('does not mutate server-owned clients after a failed change', async () => {
    const { container, unmount } = renderElement(
      <OpenAccessPage
        orgId="test"
        mcpClients={[XINGHE_MCP_CLIENTS[0]!]}
        onToggleMcpClient={() => Promise.reject(new Error('offline'))}
      />,
    );
    try {
      act(() => container.querySelector<HTMLButtonElement>('[data-testid^=c9-mcp-toggle]')!.click());
      await act(async () => {
        container.querySelector<HTMLButtonElement>('[data-testid=c9-disable] footer button:last-child')!.click();
        await Promise.resolve();
      });
      expect(container.querySelector('[data-testid=c9-disable]')?.textContent).toContain('offline');
      expect(container.querySelector('[data-testid^=c9-mcp-status]')?.textContent).toContain('已启用');
    } finally {
      unmount();
    }
  });
  it.each(['light', 'dark'] as const)(
    '%s displays envelope-encrypted integrations with zero plaintext secrets, manages MCP clients, and passes light/dark axe-core',
    async (theme) => {
      const { container, unmount } = renderElement(
        <FasrunThemeProvider theme={theme}>
          <main>
            <AdminIntegrationsPage />
          </main>
        </FasrunThemeProvider>,
      );
      try {
        expect(container.textContent).toContain('GitHub App');
        expect(container.textContent).toContain('Jira Cloud');
        expect(container.textContent).not.toContain('飞书开放平台');
        expect(container.querySelector('.cx-heading h1')?.textContent).toBe('系统集成');
        expect(container.querySelector('.org-hint a[href="/admin/accounts"]')?.textContent).toBe('账号集成');
        expect(container.querySelector('.cx-row.degraded .connector-name')?.textContent).toBe(
          'xinghe/portal-web（GitLab）',
        );
        expect(container.textContent).toContain('GitLab');
        expect(container.querySelector('.cx-metric-note[title]')?.getAttribute('title')).toContain(
          'AES-256-GCM 信封加密',
        );

        // Reconcile degraded GitLab integration
        act(() => {
          (container.querySelector('[data-testid="c9-reconcile-btn-int_gitlab_xinghe"]') as HTMLButtonElement).click();
        });
        expect(container.querySelector('[data-testid="c9-health-int_gitlab_xinghe"]')?.textContent).toBe('健康');

        expect(container.textContent).not.toContain('MCP');
        expect(container.querySelectorAll('.kpi-card')).toHaveLength(5);
        act(() => container.querySelector<HTMLButtonElement>('.connector-name')!.click());
        expect(container.querySelectorAll('.cx-tabs button')).toHaveLength(3);
        act(() => container.querySelector<HTMLButtonElement>('.cx-tabs button:nth-child(2)')!.click());
        expect(container.textContent).toContain('统一工单模型 · 字段映射');
        expect(container.textContent).toContain('工作状态 → 工单状态（按团队）');
        expect(
          (await axe.run(container)).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
        ).toEqual([]);
      } finally {
        unmount();
      }
    },
    30000,
  );
  it.each(['light', 'dark'] as const)(
    'TC-MCP-001 %s manages clients on Open Access',
    async (theme) => {
      const { container, unmount } = renderElement(
        <FasrunThemeProvider theme={theme}>
          <main>
            <OpenAccessPage />
          </main>
        </FasrunThemeProvider>,
      );
      try {
        expect(container.textContent).toContain('开放接入');
        expect(container.querySelector('.connector-name')?.textContent).not.toContain('GitHub');
        act(() =>
          Array.from(container.querySelectorAll('button'))
            .find((b) => b.textContent === '预登记客户端')!
            .click(),
        );
        const idInput = container.querySelector('[data-testid="c9-mcp-client-id-input"]') as HTMLInputElement;
        const nameInput = container.querySelector('[data-testid="c9-mcp-client-name-input"]') as HTMLInputElement;
        act(() => {
          Reflect.set(HTMLInputElement.prototype, 'value', 'vscode-xinghe-mcp', idInput);
          idInput.dispatchEvent(new Event('input', { bubbles: true }));
          Reflect.set(HTMLInputElement.prototype, 'value', 'VS Code MCP', nameInput);
          nameInput.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await act(async () => {
          await Promise.resolve();
          (container.querySelector('[data-testid="c9-mcp-register-btn"]') as HTMLButtonElement).click();
        });
        expect(container.querySelector('[data-testid="c9-mcp-row-vscode-xinghe-mcp"]')).not.toBeNull();

        // Disable the newly registered client
        act(() => {
          (container.querySelector('[data-testid="c9-mcp-toggle-vscode-xinghe-mcp"]') as HTMLButtonElement).click();
        });
        await act(async () => {
          await Promise.resolve();
          container.querySelector<HTMLButtonElement>('[data-testid="c9-disable"] footer button:last-child')!.click();
        });
        expect(container.querySelector('[data-testid="c9-mcp-status-vscode-xinghe-mcp"]')?.textContent).toContain(
          '已停用',
        );

        const results = await axe.run(container);
        const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        expect(seriousOrCritical).toEqual([]);
      } finally {
        unmount();
      }
    },
    30_000,
  );
});

it('routes plugin management through the SPA when navigation is provided', () => {
  const onNavigate = vi.fn();
  const { container, unmount } = renderElement(
    <AdminIntegrationsPage integrations={[]} canViewPlugins onNavigate={onNavigate} />,
  );
  act(() => {
    container.querySelector<HTMLAnchorElement>('a[href="/admin/plugins"]')!.click();
  });
  expect(onNavigate).toHaveBeenCalledWith('/admin/plugins');
  unmount();
});

it.each([true, false])('previews current mappings without saving (readOnly %s)', async (readOnly) => {
  const preview = vi.fn().mockResolvedValue({
    sourceKind: 'builtin_sample',
    sourceSample: { title: '源标题' },
    mappedWork: {
      title: '映射标题',
      labels: [],
      workType: 'bug',
      priority: 'P1',
      fasrunStatus: 'todo',
      mappedTeamId: null,
    },
    warnings: ['状态映射冲突，将采用首条匹配规则'],
  });
  const { container, unmount } = renderElement(
    <MappingEditor preview={preview} readOnly={readOnly} disabled={false} item={{ provider: 'jira' }} teams={[]} />,
  );
  try {
    if (!readOnly) {
      const input = container.querySelector<HTMLInputElement>('.map-line input')!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'custom_key');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    await act(async () => {
      await Promise.resolve();
      [...container.querySelectorAll('button')].find((b) => b.textContent === '样例试跑预览')!.click();
    });
    expect(preview).toHaveBeenCalledTimes(1);
    if (!readOnly) expect(JSON.stringify(preview.mock.calls[0])).toContain('custom_key');
    expect(container.textContent).toContain('源标题');
    expect(container.textContent).toContain('映射标题');
    expect(container.textContent).toContain('状态映射冲突');
    act(() => container.querySelector<HTMLButtonElement>('[aria-label=试跑样例]')!.click());
    act(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
        .find((o) => o.textContent?.includes('自定义模拟样例'))!
        .click(),
    );
    const statusField = container.querySelectorAll<HTMLInputElement>('.cx-preview-grid input')[1]!;
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    await act(async () => {
      statusField.dispatchEvent(enter);
      await Promise.resolve();
    });
    expect(enter.defaultPrevented).toBe(true);
    expect(preview).toHaveBeenLastCalledWith(
      expect.objectContaining({ sample: expect.objectContaining({ status: 'In QA', priority: 'High' }) }),
    );
  } finally {
    unmount();
  }
});

it('loads a team view and previews the effective status mapping', async () => {
  const binding = vi
    .fn()
    .mockResolvedValue({ binding: { teamId: 'T', projectOrBoardKey: 'QA', statusOverrides: { done: 'Accepted' } } });
  const preview = vi.fn().mockRejectedValue(new Error());
  const { container, unmount } = renderElement(
    <MappingEditor
      item={{ provider: 'jira' }}
      disabled={false}
      teams={[{ teamId: 'T', name: '研发组' }]}
      readOnly
      preview={preview}
      binding={binding}
      connectorId="int-a"
      scope={['QA']}
    />,
  );
  try {
    act(() => container.querySelector<HTMLButtonElement>('[aria-label=团队]')!.click());
    await act(async () => {
      await Promise.resolve();
      [...document.querySelectorAll<HTMLElement>('[role=option]')].find((el) => el.textContent === '研发组')!.click();
    });
    expect(container.textContent).toContain('团队视图与状态覆写');
    const click = (label: string) =>
      [...container.querySelectorAll('button')].find((b) => b.textContent === label)!.click();
    await act(async () => {
      click('保存团队视图');
      await Promise.resolve();
    });
    expect(binding).toHaveBeenLastCalledWith('int-a', 'T', expect.objectContaining({ projectOrBoardKey: 'QA' }));
    await act(async () => {
      click('样例试跑预览');
      await Promise.resolve();
    });
    expect(preview.mock.calls[0]?.[0]).toMatchObject({
      mappings: {
        teamStatusMapping: expect.arrayContaining([
          { teamId: 'T', ticketStatus: 'Accepted', workStatus: 'done' },
        ]) as unknown,
      },
    });
  } finally {
    unmount();
  }
});

it('shows fingerprints, effective overrides and read-only inherited keys in the team library', async () => {
  const { VariableLibrary } = await import('./VariableLibrary.js');
  const base = {
    key: 'ORG_KEY',
    kind: 'secret' as const,
    allowTeamOverride: false,
    organization: 'sha256:org',
    teamOverride: null,
    effective: 'sha256:org',
    source: 'organization' as const,
    references: ['工作流'],
    description: '',
  };
  const variables = vi.fn(() =>
    Promise.resolve({
      items: [
        base,
        {
          ...base,
          key: 'CUSTOM',
          allowTeamOverride: true,
          teamOverride: 'sha256:team',
          effective: 'sha256:team',
          source: 'team_override' as const,
        },
      ],
    }),
  );
  const { container, unmount } = renderElement(
    <VariableLibrary team="team_x" api={{ variables, changeVariable: vi.fn() }} />,
  );
  await act(async () => {
    container.querySelector('button')!.click();
    await Promise.resolve();
  });
  expect(variables).toHaveBeenCalledWith('team_x');
  expect(container.textContent).toContain('继承自组织 · 只读');
  expect(container.textContent).toContain('当前生效 · sha256:team');
  expect(container.textContent).toContain('恢复继承');
  expect(container.querySelector('input[type=password]')).toBeNull();
  unmount();
});

async function clickText(text: string) {
  const target = Array.from(document.querySelectorAll<HTMLElement>('button,[role=option]')).find(
    (node) => node.textContent?.trim() === text,
  );
  expect(target, text).toBeTruthy();
  await act(async () => {
    await Promise.resolve();
    target!.click();
  });
}
function fill(label: string, text: string) {
  const node = document.querySelector<HTMLInputElement>('input[aria-label="' + label + '"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, text);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('manages subscriptions, retries only the specified delivery and confirms inbound DLQ replay', async () => {
  const calls: string[] = [];
  const request = <T,>(path: string, method?: string) => {
    calls.push((method ?? 'GET') + ' ' + path);
    const items = path.includes('/dead-letters')
      ? [{ id: 'wh1', deliveryId: 'received', provider: 'github', payloadSummary: { safe: true } }]
      : path.endsWith('/deliveries')
        ? [{ id: 'd1', status: 'failed', eventId: 'ev1' }]
        : [{ id: 's1', name: '研发', eventTypes: ['work'], enabled: true }];
    return Promise.resolve({ items } as T);
  };
  const page = renderElement(<AdminIntegrationsPage integrations={[]} webhookRequest={request} />);
  try {
    await clickText('外发 Webhook 订阅');
    await clickText('新建订阅');
    fill('订阅名称', '团队');
    fill('目标地址', 'https://example.org/hook');
    fill('签名密钥', '0123456789abcdef');
    await clickText('创建');
    const base = '/api/connect/v1/webhook-subscriptions';
    expect(calls).toContain('POST ' + base);
    await clickText('近期投递');
    await clickText('重试');
    await clickText('确认投递');
    expect(calls).toContain('POST ' + base + '/s1/deliveries/d1/retry');
    await clickText('停用');
    expect(calls).toContain('PUT ' + base + '/s1');
    await clickText('删除');
    await clickText('确认删除');
    expect(calls).toContain('DELETE ' + base + '/s1');
    await clickText('入站死信重放（DLQ）');
    fill('提供方', 'github');
    await clickText('筛选');
    expect(calls.at(-1)).toContain('provider=github');
    await clickText('重新投递');
    const replay = 'POST /api/connect/v1/webhook-inbox/wh1/replay';
    expect(calls).not.toContain(replay);
    await clickText('确认投递');
    expect(calls).toContain(replay);
    expect(page.container.textContent).toContain('重新投递成功');
  } finally {
    page.unmount();
  }
});

it.each([
  [409, '已处理或正在重放'],
  [503, '网关或连接器不可用'],
] as const)('explains failed DLQ replay (%s) without exposing backend details', async (status, reason) => {
  const page = renderElement(
    <AdminIntegrationsPage
      integrations={[]}
      webhookRequest={<T,>(_url: string, method?: string) => {
        if (method) return Promise.reject(Object.assign(new Error('internal detail'), { status }));
        return Promise.resolve({ items: [{ id: 'a', deliveryId: '1', provider: 'github' }] } as T);
      }}
    />,
  );
  try {
    await clickText('入站死信重放（DLQ）');
    await clickText('重新投递');
    await clickText('确认投递');
    expect(page.container.textContent).toContain(reason);
    expect(page.container.textContent).not.toContain('internal detail');
  } finally {
    page.unmount();
  }
});

it.each(['create', 'retry'])(
  'locks the %s dialog during writes and explains an outbound failure',
  async (operation) => {
    let fail!: () => void;
    const pending = new Promise<never>((_resolve, reject) => {
      fail = () => reject(Object.assign(new Error('gateway'), { status: 503 }));
    });
    const reads: string[] = [];
    const page = renderElement(
      <AdminIntegrationsPage
        integrations={[]}
        webhookRequest={<T,>(path: string, method?: string) => {
          if (method) return pending;
          reads.push(path);
          const items = path.endsWith('/deliveries')
            ? [{ id: 'd1', eventId: 'e1', status: 'failed' }]
            : [{ id: 's1', name: '测试订阅', enabled: true, eventTypes: ['work'] }];
          return Promise.resolve({ items } as T);
        }}
      />,
    );
    try {
      await clickText('外发 Webhook 订阅');
      if (operation === 'create') {
        await clickText('新建订阅');
        fill('订阅名称', '新订阅');
        fill('目标地址', 'https://example.org/hook');
        fill('签名密钥', '0123456789abcdef');
        await clickText('创建');
      } else {
        await clickText('近期投递');
        await clickText('重试');
        await clickText('确认投递');
      }
      const cancel = Array.from(document.querySelectorAll<HTMLButtonElement>('.fr-dialog button')).find(
        (n) => n.textContent === '取消',
      );
      expect(cancel?.disabled).toBe(true);
      await act(async () => {
        fail();
        await pending.catch(() => undefined);
      });
      if (operation === 'create') {
        expect(reads).toHaveLength(1);
        expect(cancel?.disabled).toBe(false);
        expect(document.querySelector<HTMLInputElement>('[aria-label="订阅名称"]')?.value).toBe('新订阅');
      } else expect(page.container.textContent).toContain('目标订阅地址投递失败或网关不可用，请稍后重试。');
    } finally {
      page.unmount();
    }
  },
);
it('offers discovered fields and status choices while preserving manual mapping inputs', async () => {
  const { container, unmount } = renderElement(
    <MappingEditor
      disabled={false}
      teams={[]}
      item={{ provider: 'jira' }}
      discover={() =>
        Promise.resolve({
          fields: [{ name: 'summary' }, { name: 'status', enumValues: ['Review'] }],
          fallback: false,
        })
      }
    />,
  );
  try {
    await act(() => {
      [...container.querySelectorAll('button')].find((b) => b.textContent === '探测远端字段')!.click();
      return Promise.resolve();
    });
    expect(container.textContent).toContain('实时探测');
    expect(container.querySelector('datalist option[value="Review"]')).toBeTruthy();
    expect(container.querySelector('input[list]')).toBeTruthy();
  } finally {
    unmount();
  }
});

it.each([
  ['github', 'healthy', false],
  ['gitlab', 'healthy', true],
  ['jira', 'disabled', false],
  ['feishu', 'healthy', true],
  ['custom', 'healthy', false],
] as const)('limits schema discovery for %s in state %s', (provider, healthStatus, visible) => {
  const { container, unmount } = renderElement(
    <ConnectorDetail
      item={{ ...XINGHE_EXTERNAL_INTEGRATIONS[0]!, provider, healthStatus }}
      teams={[]}
      editing={false}
      initialTab="工单映射"
      busy={false}
      error=""
      copy={() => null}
      stamp={() => ''}
      save={vi.fn()}
      close={vi.fn()}
      footer={null}
      verify={null}
      discover={vi.fn()}
    />,
  );
  try {
    expect(container.textContent?.includes('探测远端字段')).toBe(visible);
  } finally {
    unmount();
  }
});
