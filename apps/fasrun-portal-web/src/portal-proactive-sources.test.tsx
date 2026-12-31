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

async function setup(canManage: boolean, bound = true, appConnected = false, registered = false) {
  let groups: { chatId: string; enabled: boolean }[] = [];
  const writes = vi.fn();
  const get = <T,>(url: string) => {
    if (url.includes('/proactive/sources'))
      return Promise.resolve({
        github: false,
        jira: false,
        feishu: groups.some((g) => g.enabled),
        alert: registered,
        details: {
          github: { ready: false, reason: '缺少 GitHub 签名密钥' },
          jira: { ready: false, reason: '未关联当前团队或未绑定团队仓库' },
          feishu: {
            appConnected,
            groups,
            ready: groups.some((g) => g.enabled),
            reason: !appConnected ? '尚未连接飞书' : groups.length ? '' : '组织已连接飞书，但当前团队尚未绑定监听群聊',
          },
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
    if (url.endsWith('feishu-groups')) {
      const change = body as { chatId: string; enabled: boolean; remove?: boolean };
      groups = change.remove ? [] : [change];
    }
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
  ['GitHub', '缺少 GitHub 签名密钥', '系统集成'],
  ['Jira', '未关联当前团队或未绑定团队仓库', '系统集成'],
  ['飞书群', '尚未连接飞书', '账号集成'],
  ['告警 Webhook', '尚未为当前团队仓库注册签名告警 Webhook', '系统集成'],
])('explains %s and limits integration setup by permission', async (label, reason, target) => {
  for (const canManage of [false, true]) {
    const { el, click, cleanup, api, navigate } = await setup(canManage, false);
    try {
      await click(label);
      expect(el.textContent).toContain(reason);
      if (label === '飞书群') expect(el.querySelector('input[name=chatId]')).toBeNull();
      expect(api).not.toHaveProperty('createAlertWebhook');
      expect(el.querySelector('a[href^="/admin/"]')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
      expect(el.textContent).toContain(canManage ? '请在组织' : '请联系组织管理员');
      expect(el.textContent).toContain('「' + target + '」中');
      expect(el.textContent).not.toContain('随机生成密钥');
    } finally {
      cleanup();
    }
  }
});
it('copies a team alert callback without exposing credentials or registration', async () => {
  const { el, click, cleanup, writes } = await setup(true, true, false, true);
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  try {
    expect(el.textContent).toContain('已接入信号');
    await click('告警 Webhook');
    expect(el.textContent).not.toContain('随机生成密钥');
    expect(el.querySelector('input[type=password]')).toBeNull();
    expect(writes).not.toHaveBeenCalled();
    expect(el.textContent).toContain(path);
    await click('复制回调路径');
    expect(copy).toHaveBeenLastCalledWith(path);
  } finally {
    copy.mockRestore();
    cleanup();
  }
});

it('lets a team lead add, edit, pause and remove an observation-only Feishu listener', async () => {
  const { el, click, cleanup, writes, notify } = await setup(false, true, true);
  const chip = () => [...el.querySelectorAll('.pw-sources button')].find((b) => b.textContent?.includes('飞书群'));
  const input = (name: string) => el.querySelector<HTMLInputElement>('input[name=' + name + ']')!;
  try {
    await click('飞书群');
    expect(el.textContent).toContain('组织已连接飞书，但当前团队尚未绑定监听群聊');
    expect(el.textContent).toContain('不会自动建单');
    expect(el.textContent).not.toContain('other/api');
    input('chatId').value = 'oc_engineering';
    input('chatName').value = '研发群';
    await click('保存监听群');
    const url = '/api/orchestration/v1/proactive/feishu-groups';
    const mapping = { teamId, chatId: 'oc_engineering', chatName: '研发群', repo, enabled: true };
    expect(writes).toHaveBeenCalledWith(url, mapping, 'PUT');
    expect(notify).toHaveBeenCalledWith('飞书监听群已保存', 'success');
    expect(chip()?.textContent).toContain('已连接 · 仅观察');
    expect(el.textContent).toContain('研发群');
    await click('编辑');
    expect(input('chatId').readOnly).toBe(true);
    input('chatName').value = '值班群';
    await click('保存监听群');
    expect(el.textContent).toContain('值班群');
    await click('停用');
    expect(chip()?.textContent).toContain('未就绪');
    await click('启用');
    expect(chip()?.textContent).toContain('已连接 · 仅观察');
    await click('移除');
    expect(writes).toHaveBeenLastCalledWith(url, { teamId, chatId: mapping.chatId, remove: true }, 'PUT');
    expect(chip()?.textContent).toContain('未就绪');
    expect(el.textContent).not.toContain('值班群');
  } finally {
    cleanup();
  }
});
