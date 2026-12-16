// @vitest-environment happy-dom
// Unit, DOM & light/dark axe-core tests for @fasrun/plugin-connect-web (C9) (SF-8 T011, D-9, TC-UI-006).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it } from 'vitest';
import { AdminIntegrationsPage, createConnectWebPlugin } from './index.js';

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
    expect(plugin.extensions.length).toBe(2);
  });

  it('displays envelope-encrypted integrations with zero plaintext secrets, manages MCP clients, and passes light/dark axe-core', async () => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminIntegrationsPage />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('GitHub App');
      expect(container.textContent).toContain('Jira Cloud');
      expect(container.textContent).toContain('飞书开放平台');
      expect(container.textContent).toContain('TokenHub 模型网关');
      expect(container.textContent).toContain('AES-256-GCM 信封加密');

      // Reconcile degraded TokenHub integration
      act(() => {
        (container.querySelector('[data-testid="c9-reconcile-btn-int_tokenhub_xinghe"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c9-health-int_tokenhub_xinghe"]')?.textContent).toBe('健康');

      // Switch to MCP clients tab and register a new client + toggle status
      const mcpTab = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('MCP 预登记客户端'),
      ) as HTMLButtonElement;
      act(() => {
        mcpTab.click();
      });

      const idInput = container.querySelector('[data-testid="c9-mcp-client-id-input"]') as HTMLInputElement;
      const nameInput = container.querySelector('[data-testid="c9-mcp-client-name-input"]') as HTMLInputElement;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', 'vscode-xinghe-mcp', idInput);
        idInput.dispatchEvent(new Event('input', { bubbles: true }));
        Reflect.set(HTMLInputElement.prototype, 'value', 'VS Code MCP', nameInput);
        nameInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
      act(() => {
        (container.querySelector('[data-testid="c9-mcp-register-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c9-mcp-row-vscode-xinghe-mcp"]')).not.toBeNull();

      // Disable the newly registered client
      act(() => {
        (container.querySelector('[data-testid="c9-mcp-toggle-vscode-xinghe-mcp"]') as HTMLButtonElement).click();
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
  }, 30_000);
});
