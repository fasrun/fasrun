// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { NotificationRoutingPanel } from './NotificationRoutingPanel.js';
it('simulates saved rules and offers preview, save and restore only for the organization', async () => {
  const div = document.createElement('div'),
    root = createRoot(div);
  document.body.appendChild(div);
  const row = {
    channel: 'email',
    scenario: 'identity_role_changed',
    locale: 'zh-CN',
    enabled: true,
    subjectTemplate: '提醒',
    bodyTemplate: '{{title}}',
    overridden: false,
  };
  const read = vi.fn(() => Promise.resolve({ items: [{ ...row }], variables: ['title'] }));
  const write = vi.fn((path: string, _data: object, method?: string) => {
    if (path.includes('simulate'))
      return Promise.resolve({
        matchedScope: 'organization',
        inQuietHours: true,
        channels: ['in_app'],
        explanation: '已静默',
      });
    if (path.includes('preview'))
      return Promise.resolve({ subject: '提醒', body: '权限调整 & R&D', htmlBody: '权限调整 &amp; R&amp;D' });
    row.overridden = method === 'PUT';
    return Promise.resolve({});
  });
  const click = (text: string) =>
    act(() => {
      [...div.querySelectorAll('button')].find((b) => b.textContent === text)!.click();
      return Promise.resolve();
    });
  const api = { read, write } as never;
  try {
    act(() => root.render(<NotificationRoutingPanel api={api} />));
    await click('试跑模拟');
    expect(div.textContent).toContain('已静默');
    expect(div.textContent).toContain('站内');
    await click('管理模板');
    expect(div.textContent).toContain('{{title}}');
    await click('渲染预览');
    expect(div.textContent).toContain('权限调整 & R&D');
    await click('保存模板');
    expect(row.overridden).toBe(true);
    await click('还原系统默认');
    expect(write).toHaveBeenLastCalledWith(expect.stringContaining('notification-templates?'), undefined, 'DELETE');
    expect(row.overridden).toBe(false);
    act(() => root.render(<NotificationRoutingPanel api={api} team="team" />));
    expect(div.textContent).not.toContain('通知模板覆盖');
    await click('试跑模拟');
    expect(write).toHaveBeenLastCalledWith('notification-routing/team/simulate', {
      topic: 'work.completed',
      severity: 'info',
    });
  } finally {
    act(() => root.unmount());
    div.remove();
  }
});
