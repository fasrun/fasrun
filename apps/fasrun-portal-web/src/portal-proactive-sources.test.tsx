// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { AdminProactiveWorkPage } from '@fasrun/plugin-orchestration-web';
import type { PortalAuthSession } from './auth.js';
import { adminData } from './web/api/admin.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const teamId = 'team_A',
  orgId = 'org_A',
  repo = 'team/api';
const session: PortalAuthSession = {
  authMode: 'oidc',
  provider: 'feishu',
  user: { name: '负责人', email: 'user@example.org', memberId: 'lead', sub: 'test' },
  orgId,
  orgName: '组织',
  teamId,
  teamName: '团队',
  roles: ['team_lead'],
  permissions: [],
  scopes: { currentOrgId: orgId, currentTeamId: teamId, adminScopes: [], workbenchScopes: [] },
};
const path = '/webhooks/alert/org_A/int_X';

async function setup(canManage: boolean, bound = true) {
  let registered = false;
  const writes = vi.fn();
  const get = <T,>(url: string) => {
    if (url.includes('/proactive/sources'))
      return Promise.resolve({
        github: false,
        jira: false,
        feishu: false,
        alert: registered,
        details: {
          github: { ready: false, reason: '缺少 GitHub 签名密钥' },
          jira: { ready: false, reason: '未关联当前团队或未绑定团队仓库' },
          feishu: { ready: false, reason: '群消息主动监听入站将在下一步接入' },
          alert: registered
            ? { ready: true, webhookUrls: [{ name: '监控', repo, url: path }] }
            : { ready: false, reason: '尚未为当前团队仓库注册签名告警 Webhook' },
        },
      } as T);
    return Promise.resolve({
      items: url.endsWith('repo-settings')
        ? [{ repo: 'other/api', teamId: 'team_B', id: 'B' }, ...(bound ? [{ repo, teamId, id: 'A' }] : [])]
        : [],
      capacity: { pendingCount: 0, maxPendingDecisions: 20 },
    } as T);
  };
  const write = <T,>(url: string, body: object, method: string) => {
    writes(url, body, method);
    registered = true;
    return Promise.resolve({ id: 'int_X', healthStatus: 'healthy' } as T);
  };
  const props = await adminData(
    session,
    '/admin/proactive',
    new Set(['automation.manage', ...(canManage ? ['integration.manage'] : [])]),
    get,
    write,
  );
  const navigate = vi.fn(),
    notify = vi.fn();
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(<AdminProactiveWorkPage {...props.proactive} onNavigate={navigate} notify={notify} />);
    await Promise.resolve();
  });
  const click = async (label: string) => {
    const target = [...el.querySelectorAll('button,a')].find((e) => e.textContent?.startsWith(label)) as HTMLElement;
    expect(target, label).toBeTruthy();
    await act(async () => {
      target.click();
      await Promise.resolve();
    });
  };
  return {
    el,
    navigate,
    notify,
    writes,
    click,
    api: props.proactive?.automation,
    cleanup: () => {
      act(() => root.unmount());
      el.remove();
    },
  };
}

it.each([
  ['GitHub', '缺少 GitHub 签名密钥', 'integrations'],
  ['Jira', '未关联当前团队或未绑定团队仓库', 'integrations'],
  ['飞书群', '群消息主动监听入站将在下一步接入', 'accounts'],
  ['告警 Webhook', '尚未为当前团队仓库注册签名告警 Webhook', ''],
])('explains %s and limits integration setup by permission', async (label, reason, target) => {
  for (const canManage of [false, true]) {
    const { el, click, cleanup, api, navigate } = await setup(canManage, false);
    try {
      await click(label);
      expect(el.textContent).toContain(reason);
      if (!canManage) {
        expect(api?.createAlertWebhook).toBeUndefined();
        expect(el.textContent).toContain('请联系组织管理员');
        expect(el.querySelector('a[href^="/admin/"]')).toBeNull();
      } else if (target) {
        await click(target === 'accounts' ? '前往账号集成' : '前往系统集成');
        expect(navigate).toHaveBeenCalledWith('/admin/' + target + '?org=org_A');
      } else {
        expect(el.textContent).toContain('绑定团队仓库');
        expect(el.textContent).not.toContain('随机生成密钥');
      }
    } finally {
      cleanup();
    }
  }
});
it('registers a signed alert for the current team, reloads the open drawer and copies the returned path', async () => {
  const { el, click, cleanup, writes, notify } = await setup(true);
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  try {
    await click('告警 Webhook');
    expect(el.textContent).not.toContain('other/api');
    el.querySelector<HTMLInputElement>('input[name=name]')!.value = '监控';
    el.querySelector<HTMLInputElement>('input[name=project]')!.value = ' prod ';
    expect(el.querySelector<HTMLButtonElement>('form button[type=submit]')!.disabled).toBe(true);
    await click('随机生成密钥');
    await click('复制密钥');
    const webhookSecret = copy.mock.calls[0]?.[0];
    expect(webhookSecret).toMatch(/^[a-f0-9]{64}$/);
    await click('注册告警 Webhook');
    expect(writes).toHaveBeenCalledWith(
      '/api/connect/v1/integrations/alert',
      { teamId, name: '监控', repo, project: 'prod', webhookSecret },
      'POST',
    );
    expect(notify).toHaveBeenCalledWith('告警 Webhook 已注册', 'success');
    expect(el.querySelector<HTMLInputElement>('input[type=password]')!.value).toBe('');
    expect(el.querySelector('.pw-sources [data-ready=true]')?.textContent).toContain('告警 Webhook');
    expect(el.textContent).toContain(path);
    await click('复制回调路径');
    expect(copy).toHaveBeenLastCalledWith(path);
  } finally {
    copy.mockRestore();
    cleanup();
  }
});
