// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { useGettingStarted, GuideBar, GettingStarted } from './web/shell/GettingStarted.js';
import { profileApi, platformApi } from './web/api/portal-api.js';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
for (const [role, title, facts, count] of [
  ['platform_admin', '核查组织与 SSO', '', 1],
  ['org_admin', '连接仓库', 'repo,online', 2],
  ['team_lead', '确认 Fasfile 规格基线', 'spec', 1],
  ['member', '配置个人通知偏好', 'mine', 1],
] as const) {
  it('welcomes ' + role + ' independently of workspace age and preserves verified progress', async () => {
    vi.spyOn(profileApi, 'preferences').mockResolvedValue({} as Awaited<ReturnType<typeof profileApi.preferences>>);
    const save = vi.spyOn(profileApi, 'savePreferences').mockResolvedValue({});
    vi.spyOn(platformApi, 'load').mockResolvedValue({ notificationChannels: { lastTestStatus: 'ok' } } as Awaited<
      ReturnType<typeof platformApi.load>
    >);
    const node = document.createElement('div');
    document.body.append(node);
    const root = createRoot(node);
    function Example() {
      const guide = useGettingStarted('org/member', [role], true, facts);
      return (
        <>
          <GuideBar guide={guide} />
          <GettingStarted guide={guide} orgName="Test" close={() => guide.dismiss()} navigate={() => undefined} />
        </>
      );
    }
    try {
      await act(async () => {
        root.render(<Example />);
        await Promise.resolve();
      });
      expect(node.querySelector('dialog')?.textContent).toContain(title);
      expect(node.querySelector('summary')?.textContent).toContain(count + '/4');
      const click = async (selector: string) =>
        act(async () => {
          node.querySelector<HTMLButtonElement>(selector)!.click();
          await Promise.resolve();
        });
      await click('.intro-actions button');
      await click('.intro-focus button');
      await click('[aria-label="收起引导"]');
      expect(node.querySelector('.fr-guide-mini')?.textContent).toContain(count + '/4');
      await click('.fr-guide-mini');
      await click('[aria-label="关闭新手入门"]');
      const persisted = save.mock.calls.at(-1)?.[0].onboarding;
      expect(persisted?.dismissed).toBe(true);
      expect(persisted?.welcomedAt).toEqual(expect.any(String));
    } finally {
      act(() => root.unmount());
      node.remove();
      vi.restoreAllMocks();
    }
  });
}
