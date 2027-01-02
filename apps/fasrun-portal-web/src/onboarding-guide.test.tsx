// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { useGuideFacts, UsageGuide, useGettingStarted, GuideBar, GettingStarted } from './web/shell/GettingStarted.js';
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
    const style = document.createElement('style');
    // happy-dom does not cascade layer blocks. Verify the wrapper before measuring its contents.
    const css = readFileSync(import.meta.dirname + '/web/shell/getting-started.css', 'utf8');
    const layer = /^@layer fasrun\.shell\s*\{([\s\S]*)\}\s*$/.exec(css);
    expect(layer).not.toBeNull();
    style.textContent = layer![1]!;
    document.head.appendChild(style);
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
      expect(save).not.toHaveBeenCalled();
      expect(node.querySelector('.fr-intro-welcome')?.textContent).toContain(title);
      expect(node.querySelector('summary')?.textContent).toContain(count + '/4');
      const click = async (selector: string) =>
        act(async () => {
          node.querySelector<HTMLButtonElement>(selector)!.click();
          await Promise.resolve();
        });
      await click('.fr-intro-welcome footer button:last-child');
      const surfaces = node.querySelectorAll('.fr-intro-guide, .intro-focus, .fr-intro-guide li button');
      expect(surfaces).toHaveLength(6);
      for (const radius of ['3px', '7px']) {
        node.style.setProperty('--fasrun-radius', radius);
        for (const item of surfaces) expect(getComputedStyle(item).borderRadius).toBe(radius);
      }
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
      style.remove();
      node.remove();
      vi.restoreAllMocks();
    }
  });
}

it('isolates observed facts per tenant and lets a viewer finish without creating work', async () => {
  const node = document.createElement('div');
  document.body.appendChild(node);
  const root = createRoot(node);
  vi.spyOn(profileApi, 'preferences').mockResolvedValue({} as Awaited<ReturnType<typeof profileApi.preferences>>);
  const save = vi.spyOn(profileApi, 'savePreferences').mockResolvedValue({});
  const navigate = vi.fn();
  function Guide({ scope, role }: { scope: string; role: string }) {
    const { facts, onHomeReady } = useGuideFacts(scope);
    const guide = useGettingStarted(scope, [role], false, facts);
    return (
      <>
        <button data-fact onClick={() => onHomeReady('notice,local,inbox')}>
          observe
        </button>
        <output>{guide.done.length}/4</output>
        <GettingStarted guide={guide} orgName="Org" close={() => guide.dismiss()} navigate={navigate} />
      </>
    );
  }
  const render = async (scope: string, role: string) =>
    act(async () => {
      await Promise.resolve();
      root.render(<Guide scope={scope} role={role} />);
    });
  const click = async (selector: string) =>
    act(async () => {
      await Promise.resolve();
      node.querySelector<HTMLButtonElement>(selector)!.click();
    });
  try {
    await render('a/team', 'viewer');
    await click('[data-fact]');
    expect(save).not.toHaveBeenCalled();
    await click('.fr-intro-welcome li:nth-child(3) button');
    await click('.intro-focus button');
    expect(navigate).toHaveBeenLastCalledWith('/works');
    await click('.intro-focus button:last-child');
    expect(node.querySelector('output')?.textContent).toBe('4/4');
    for (const role of ['team_lead', 'org_admin']) {
      await render('b/' + role, role);
      expect(node.querySelector('output')?.textContent).toBe('0/4');
      await click('.fr-intro-welcome li:nth-child(3) button');
      await click('.intro-focus button');
      expect(navigate).toHaveBeenLastCalledWith('/knowledge');
    }
    await render('c/team', 'viewer');
    expect(node.querySelector('output')?.textContent).toBe('0/4');
    act(() => root.render(<UsageGuide hasWorkbench={false} close={() => undefined} act={navigate} />));
    navigate.mockClear();
    for (const button of node.querySelectorAll('button')) button.click();
    expect(navigate.mock.calls.flat()).toEqual([
      'search',
      '/admin/platform/orgs',
      '/admin/platform/settings',
      '/about',
    ]);
  } finally {
    act(() => root.unmount());
    node.remove();
    vi.restoreAllMocks();
  }
});
