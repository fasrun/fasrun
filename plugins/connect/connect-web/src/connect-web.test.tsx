// @vitest-environment happy-dom
// Unit, DOM & light/dark axe-core tests for @fasrun/plugin-connect-web (C9) (SF-8 T011, D-9, TC-UI-006).
import { XINGHE_EXTERNAL_INTEGRATIONS, XINGHE_MCP_CLIENTS } from './xinghe-connect-data.js';
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it } from 'vitest';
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
  it('registers built-in connect plugin with C9 route', () => {
    const plugin = createConnectWebPlugin();
    expect(plugin.id).toBe('fasrun.plugin.connect');
    expect(plugin.isBuiltIn).toBe(true);
    expect(plugin.extensions.length).toBe(4);
  });

  it('saves field direction and team overrides together on the expanded connector', async () => {
    const first = XINGHE_EXTERNAL_INTEGRATIONS[0]!;
    const calls: { id: string; teamStatusMapping: unknown }[] = [];
    const { container, unmount } = renderElement(
      <AdminIntegrationsPage
        orgId="test"
        integrations={[first]}
        teams={[{ teamId: 'team-a', name: 'A' }]}
        onMappings={(id, mapping) => {
          calls.push({ id, ...mapping });
          return Promise.resolve();
        }}
      />,
    );
    try {
      act(() => container.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click());
      const change = (selector: string, value: string) =>
        act(() => {
          const element = container.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
          const proto = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLSelectElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value);
          element.dispatchEvent(new Event(element instanceof HTMLInputElement ? 'input' : 'change', { bubbles: true }));
        });
      change('input[aria-label="标题"]', 'summary');
      change('select[aria-label="标题 · 方向"]', 'both');
      change('select[aria-label="团队"]', 'team-a');
      change('.status-line:last-child input', 'Resolved');
      await act(async () => {
        container.querySelector<HTMLButtonElement>('.mapping-heading button')!.click();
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
        container.querySelector<HTMLButtonElement>('.page-actions .btn-secondary')!.click();
        await Promise.resolve();
      });
      expect(calls).toEqual([first.id, 'second', 'unknown']);
      expect(container.textContent).toContain('验证通过 2 · 验证失败 Beta');
      expect(container.querySelector('[data-testid=c9-health-second]')?.textContent).toBe('降级');
      expect(container.querySelectorAll('.filter-pill')).toHaveLength(5);
      expect(container.querySelector<HTMLButtonElement>('.page-actions .btn-primary')?.disabled).toBe(true);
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
      click('.page-actions .btn-primary');
      const form = container.querySelector('form')!;
      const providers = ['github', 'gitlab', 'gitee', 'custom', 'jira', 'feishu', 'routeguard'];
      for (const provider of providers) {
        expect(form.querySelector(`[data-provider="${provider}"] [data-logo="${provider}"]`)).not.toBeNull();
      }
      expect(form.querySelector('button[data-provider=routeguard], [data-provider=routeguard] input')).toBeNull();
      expect(form.querySelector('[data-provider=routeguard]')?.textContent).toContain('待接入');
      form.querySelector<HTMLInputElement>('[name=token]')!.value = 'example';
      click('[data-provider=jira]');
      expect(container.querySelector('form')).toBe(form);
      expect(form.querySelector<HTMLInputElement>('[name=token]')?.value).toBe('');
      expect(form.querySelector('[name=repo]')).toBeNull();
      expect(form.querySelectorAll('input[type=password]')).toHaveLength(2);
      click('[data-provider=feishu]');
      expect(form.querySelector('[name=token]')).toBeNull();
      expect(form.querySelectorAll('input[type=password]')).toHaveLength(3);
      expect(form.querySelector<HTMLInputElement>('[name=encryptKey]')?.required).toBe(false);
      click('[data-provider=github]');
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
      const form = container.querySelector('form')!;
      const token = container.querySelector<HTMLInputElement>('[name=token]')!;
      token.value = 'unit-test-secret';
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
      expect(container.querySelector('.connector-card')).toBeNull();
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
      act(() => host.querySelector<HTMLButtonElement>('.page-actions .btn-primary')!.click());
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
      expect(host.querySelector('form,.connector-card')).toBeNull();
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
        expect(container.textContent).toContain('飞书开放平台');
        expect(container.textContent).toContain('GitLab');
        expect(container.textContent).toContain('AES-256-GCM 信封加密');

        // Reconcile degraded GitLab integration
        act(() => {
          (container.querySelector('[data-testid="c9-reconcile-btn-int_gitlab_xinghe"]') as HTMLButtonElement).click();
        });
        expect(container.querySelector('[data-testid="c9-health-int_gitlab_xinghe"]')?.textContent).toBe('健康');

        expect(container.textContent).not.toContain('MCP');
        expect(container.querySelectorAll('.kpi-card')).toHaveLength(5);
        act(() => container.querySelector<HTMLButtonElement>('.connector-name')!.click());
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
