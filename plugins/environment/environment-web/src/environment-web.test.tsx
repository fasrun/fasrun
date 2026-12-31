// @vitest-environment happy-dom
// Unit, DOM & accessibility tests for @fasrun/plugin-environment-web C3 Machine & Execution Nodes (SF-7 T009, D-8, TC-UI-004).
import axe from 'axe-core';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  type MemberMachineItem,
  AdminNodesPage,
  MemberMachinesPage,
  XINGHE_MEMBER_OWNED_MACHINES,
  createEnvironmentWebPlugin,
  XINGHE_MANAGED_NODES,
  XINGHE_NODE_VERSION_POLICY,
  type EnvironmentNodesStateSnapshot,
} from './index.js';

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

const MAIN_ORG = 'org_01J0XINGHE0000000000000001';

describe('@fasrun/plugin-environment-web C3 Machine & Execution Nodes', () => {
  it('displays online/busy/offline/incompatible/revoked nodes, version compatibility policy, and passes axe-core', async () => {
    const state: EnvironmentNodesStateSnapshot = {
      orgId: MAIN_ORG,
      orgName: '星河科技',
      teamId: null,
      teamName: '全部团队',
      versionPolicy: XINGHE_NODE_VERSION_POLICY,
      nodes: XINGHE_MANAGED_NODES.filter((n) => n.orgId === MAIN_ORG),
    };
    const plugin = createEnvironmentWebPlugin({ getState: () => state });
    expect(plugin.id).toBe('fasrun.plugin.environment');

    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminNodesPage state={state} />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('0.1.0 ~ 0.9.99');
      expect(container.querySelector('[data-testid="node-upgrade-hint-legacy-dev-box.local"]')?.textContent).toContain(
        'fasrun node join --upgrade',
      );
      expect(container.textContent).toContain('retired-audit-node.local');
      expect(container.textContent).toContain('离线待补发');

      // Filter to attention tab (offline + incompatible)
      const attentionTab = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find((t) =>
        t.textContent?.includes('离线与不兼容'),
      );
      act(() => {
        attentionTab?.click();
      });
      expect(container.querySelector('[data-testid="admin-node-card-legacy-dev-box.local"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="admin-node-card-xinghe-runner-01.local"]')).toBeNull();

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);
});

it('B11 filters visible machines, paginates, loads bounded history and only edits owned nodes', async () => {
  const onSave = vi.fn(),
    onRemove = vi.fn(),
    onRuns = vi.fn(() => Promise.resolve([]));
  const items = Array.from({ length: 12 }, (_, i) => ({
    ...XINGHE_MEMBER_OWNED_MACHINES[0]!,
    nodeId: 'm' + i,
    owned: i !== 1,
    hostname: 'machine-' + i,
    paused: i === 11,
    teamIds: ['team'],
    revision: 3,
  }));
  const { container, unmount } = renderElement(
    <FasrunThemeProvider theme="dark">
      <main>
        <MemberMachinesPage
          orgName="org"
          memberDisplayName="成员"
          availableTeams={[]}
          teamOptions={[{ teamId: 'team', name: '研发' }]}
          machines={items}
          onRuns={onRuns}
          onSave={onSave}
          onRemove={onRemove}
        />
      </main>
    </FasrunThemeProvider>,
  );
  const click = async (selector: string) =>
    act(async () => {
      container.querySelector<HTMLButtonElement>(selector)!.click();
      await Promise.resolve();
    });
  try {
    expect(container.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('.field-search input.field-input[type=search]')).toBeTruthy();
    await click('.toolbar-select[role=combobox]');
    await click('.toolbar-right [role=option]:last-child');
    expect(container.querySelector('.toolbar-select')?.textContent).toContain('按节点名称');
    await click('.toolbar-select');
    await click('.toolbar-right [role=option]:first-child');
    const scroll = container.querySelector<HTMLElement>('.table-scroll tbody')!;
    scroll.scrollTop = 160;
    await click('[aria-label="下一页"]');
    expect(scroll.scrollTop).toBe(0);

    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
    const filters = '[aria-label="执行节点状态筛选"] button';
    expect(container.querySelectorAll(filters)).toHaveLength(5);
    await click(filters + ':last-child');
    expect(container.querySelector(filters + '[aria-pressed=true]')?.textContent).toBe('已暂停排空1');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(container.querySelector('tbody')?.textContent).toContain('machine-11');
    await click(filters + ':first-child');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(10);
    await click('[aria-label="每页条数"]');
    await click('[role=option]:nth-child(2)');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(12);
    expect(container.querySelector('.pager-btns')?.textContent).toContain('1 / 1');
    await click('.page-tab-btn:nth-child(3)');
    expect(container.querySelector('.text-action-btn')).toBeNull();
    await click('.row-actions-cell .btn');
    expect(container.querySelector('.drawer-footer .btn-primary')).toBeNull();
    await click('.drawer-tab:nth-child(2)');
    expect(onRuns).toHaveBeenCalledWith('m1', expect.anything());
    await click('.fr-drawer-close');
    await click('.page-tab-btn:nth-child(2)');
    await click('.text-action-btn');
    await click('[role="switch"]');
    await click('.drawer-footer .btn-primary');
    expect(onSave).toHaveBeenCalledWith('m0', { teamIds: ['team'], enabledCallModes: ['team_api'], revision: 3 });
    await click('.text-action-btn');
    await click('.btn-danger-soft');
    expect(onRemove).not.toHaveBeenCalled();
    expect(container.querySelector<HTMLButtonElement>('.k-modal .btn-danger-soft')?.disabled).toBe(true);
    await click('.k-modal .pool-tags button');
    await click('.k-modal .btn-danger-soft');
    expect(onRemove).toHaveBeenCalledWith('m0', 3, '设备退役');
    expect(
      (await axe.run(container)).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([]);
  } finally {
    unmount();
  }
}, 30000);

it('builds the node plan from the configured backend and current team and only acknowledges successful copies', async () => {
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  const { container, unmount } = renderElement(
    <MemberMachinesPage
      orgName="星河"
      orgSlug="xinghe"
      memberDisplayName="成员"
      availableTeams={[]}
      machines={[]}
      teamOptions={[
        { teamId: 't1', name: '研发组' },
        { teamId: 't2', name: '支付平台组' },
      ]}
      currentTeamId="t2"
      controlPlane="http://127.0.0.1:17012"
    />,
  );
  const click = async (selector: string) =>
    act(async () => {
      container.querySelector<HTMLButtonElement>(selector)!.click();
      await Promise.resolve();
    });
  try {
    await click('.page-header-right .btn-primary');
    expect(container.querySelector('.join-drawer > header')?.textContent).toContain('组织 xinghe');
    expect(container.querySelector('.join-team')?.textContent).toContain('支付平台组');
    await click('.cmd-copy-btn');
    expect(write).toHaveBeenLastCalledWith(container.querySelector('code')?.textContent);
    expect(container.querySelector('.join-notices')?.textContent).toContain('已复制 Agent 提示词');
    await click('.join-team');
    expect(Array.from(container.querySelectorAll('.join-body [role=option]'), (o) => o.textContent)).toEqual([
      '全部团队',
      '研发组',
      '支付平台组',
    ]);
    await click('.join-body [role=option]');
    expect(container.querySelector('.join-team')?.textContent).toContain('全部团队');
    expect(container.querySelector('code')?.textContent).toContain('全部团队');
    await click('.method-tab:nth-child(2)');
    expect(container.querySelector('.join-connect code')?.textContent).not.toContain('--labels');
    await click('.join-team');
    await click('.join-body [role=option]:nth-child(2)');
    const cmd = container.querySelector('.join-connect code')!.textContent;
    expect(cmd).toContain('--control-plane http://127.0.0.1:17012');
    expect(cmd).toBe('fasrun node join --control-plane http://127.0.0.1:17012 --plan-only');
    expect(cmd).not.toContain('token');
    await click('.join-connect .cmd-copy-btn');
    expect(write).toHaveBeenLastCalledWith(cmd);
    expect(container.querySelector('.join-notices')?.textContent).toContain('已复制接入命令');
    write.mockRejectedValueOnce(new Error('denied'));
    await click('.cmd-copy-btn');
    expect(container.querySelector('.cmd-copy-btn')?.textContent).toBe('复制');
    expect(container.querySelector('.join-notices')?.textContent).toContain('复制失败');
  } finally {
    unmount();
    write.mockRestore();
  }
});

it('issues grants for exactly the selected scope and never embeds a token in the displayed commands', async () => {
  const issue = vi.fn(() =>
    Promise.resolve({ token: 'test-secret', expiresAt: new Date(Date.now() + 600000).toISOString() }),
  );
  const { container, unmount } = renderElement(
    <MemberMachinesPage
      orgName="org"
      memberDisplayName="成员"
      availableTeams={[]}
      machines={[]}
      currentTeamId="a"
      controlPlane="http://127.0.0.1:17012"
      teamOptions={[{ teamId: 'a', name: '研发' }]}
      onIssueToken={issue}
    />,
  );
  const click = async (s: string) =>
    act(async () => {
      container.querySelector<HTMLButtonElement>(s)!.click();
      await Promise.resolve();
    });
  try {
    await click('.page-header-right .btn-primary');
    const button = '.token-top button';
    expect(container.querySelector('.join-connect')).toBeNull();
    await click(button);
    expect(issue).toHaveBeenCalledWith('a');
    expect(container.textContent).toContain('复制令牌');
    expect(container.textContent).not.toContain('test-secret');
    await click('[aria-label="显示明文"]');
    expect(container.querySelector('.token-code')?.textContent).toBe('test-secret');
    await click('.method-tab:nth-child(2)');
    expect(container.textContent).not.toContain('test-secret');
    expect(container.querySelector('.join-connect code')?.textContent).toContain('--token-stdin --confirm');
    expect(container.textContent).toContain('复制令牌');
    await click('.join-team');
    await click('.join-body [role=option]');
    expect(container.textContent).not.toContain('复制令牌');
    await click(button);
    expect(issue).toHaveBeenLastCalledWith(null);
    await click('.method-tab:nth-child(2)');
    expect(container.querySelector('.join-connect code')?.textContent).not.toContain('--labels');
  } finally {
    unmount();
  }
});

it('filters by owner and team, displays hardware, splits active and recent attempts and submits owner settings', async () => {
  const onSave = vi.fn(() => Promise.resolve());
  const base = {
    ...XINGHE_MEMBER_OWNED_MACHINES[0]!,
    ownerName: '组织管理员',
    owned: true,
    teamIds: ['a'],
    servedTeams: ['研发'],
    nodeId: 'n1',
    revision: 7,
    activeRuns: 1,
    maxConcurrency: 2,
    deviceType: 'laptop',
    hostname: 'local',
    tasks: ['对账'],
    executorModelCounts: { codex: 24, agy: 9 },
    executors: ['codex 0.177.4', 'claude-code 2.1.353', 'agy 1.6.3'],
    mtlsCertExpiresAt: '2027-03-23T15:01:17.000Z',
  };
  const openWork = vi.fn();
  const run = {
    workId: 'wrk_01234567890123456789ABCDEF',
    workKey: 'WRK-1001',
    title: '对账',
    executor: 'codex',
    callMode: 'team_api',
    createdAt: new Date().toISOString(),
    finishedAt: null,
  };
  const { container, unmount } = renderElement(
    <MemberMachinesPage
      memberDisplayName="远洋"
      orgName="org"
      availableTeams={[]}
      teamOptions={[
        { teamId: 'a', name: '研发' },
        { teamId: 'b', name: '平台' },
      ]}
      onSave={onSave}
      onOpenWork={openWork}
      onRuns={() =>
        Promise.resolve([
          { ...run, id: 'run_2', executionCode: 'EXE-1001-2', attemptNumber: 2, status: 'running' },
          { ...run, id: 'run_1', executionCode: 'EXE-1001-1', attemptNumber: 1, status: 'failed' },
        ])
      }
      machines={[
        { ...base, nodeCode: 'NOD-001' },
        {
          ...base,
          nodeId: 'n2',
          nodeCode: 'NOD-002',
          activeRuns: 0,
          hostname: 'server',
          osArch: 'Linux/x64',
          deviceType: 'server',
          servedTeams: ['平台'],
          teamIds: ['b'],
        },
      ]}
    />,
  );
  const click = async (selector: string) =>
    act(async () => {
      container.querySelector<HTMLButtonElement>(selector)!.click();
      await Promise.resolve();
    });
  try {
    expect(container.querySelector('.page-header-right .btn-primary')?.textContent).toBe('接入节点');
    expect(container.querySelector('.tree-total')?.textContent).toBe('2 台机器');
    expect(container.querySelector('.tree-nav-btn:not(.top-level)')?.textContent).toBe('全部2');
    expect(container.textContent).not.toContain('组织管理员');
    expect(container.querySelector('tbody')?.textContent).toContain('机器签发：远洋');
    expect(container.querySelector('tbody')?.textContent).toContain('macOS · arm64');
    expect(container.querySelector('tbody')?.textContent).toContain('Linux · x64');
    expect(container.querySelectorAll('.node-icon-circle svg')[0]?.innerHTML).not.toBe(
      container.querySelectorAll('.node-icon-circle svg')[1]?.innerHTML,
    );
    await click('.tree-group .tree-nav-btn:nth-child(3)');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    await click('.row-actions-cell .btn');
    expect(container.querySelector('.drawer-title')?.textContent).toContain('NOD-001');
    expect(container.querySelector('.k-drawer > header')?.textContent).toContain('机器签发：远洋');
    expect(container.querySelector('.drawer-body')?.textContent).toContain('EXE-1001-2');
    expect(container.querySelector('.drawer-body')?.textContent).toContain('WRK-1001');
    expect(container.querySelector('.drawer-body')?.textContent).not.toContain('89ABCDEF');
    expect(container.querySelector('.exec-id')?.getAttribute('title')).toBe('run_2');
    expect(container.querySelector('.exec-id a')?.getAttribute('href')).toBe(
      '/works/detail?work=' + run.workId + '&tab=executions&run=run_2',
    );
    await click('.exec-id a');
    expect(openWork).toHaveBeenCalledWith(run.workId, 'executions', 'run_2');
    expect(container.querySelector('.drawer-body')?.textContent).not.toContain('EXE-1001-1');
    await click('.drawer-tab:nth-child(2)');
    expect(container.querySelector('.drawer-body')?.textContent).toContain('EXE-1001-1');
    await click('.exec-desc a[href$="run_1"]');
    expect(openWork).toHaveBeenLastCalledWith(run.workId, 'executions', 'run_1');
    await click('.drawer-tab:nth-child(3)');
    const info = container.querySelector('.kv-grid')?.textContent;
    expect(info).toContain('最大并发任务数');
    const products = Array.from(container.querySelectorAll('.machine-executors [role=listitem]'));
    expect(products.map((el) => el.querySelector('small')?.textContent)).toEqual(['24 个模型', undefined, '9 个模型']);
    expect(products.map((el) => el.querySelector('.executor-product')?.textContent)).toEqual([
      'Codex',
      'Claude Code',
      'Google Antigravity',
    ]);
    expect(products.map((el) => el.querySelector('img')?.getAttribute('src'))).toEqual([
      '/brands/codex.svg',
      '/brands/claude-code.svg',
      '/brands/google-antigravity.svg',
    ]);
    expect(products.map((el) => el.querySelector('.pill')?.textContent)).toEqual(['0.177.4', '2.1.353', '1.6.3']);
    expect(info).toContain('证书到期' + new Date(base.mtlsCertExpiresAt).toLocaleString('zh-CN', { hour12: false }));
    await click('.drawer-footer .btn-secondary');
    expect(onSave).toHaveBeenCalledWith('n1', expect.objectContaining({ paused: true, revision: 7 }));
    await click('.text-action-btn');
    expect(container.querySelector('.node-fields input')?.getAttribute('maxlength')).toBe('120');
    expect(container.querySelector('.node-fields [role=combobox]')?.textContent).toContain('2 个并发任务');
    await click('.node-fields [role=combobox]');
    await click('.node-fields [role=option]:nth-child(3)');
    await click('.drawer-footer .btn-primary');
    expect(onSave).toHaveBeenCalledWith('n1', expect.objectContaining({ maxConcurrency: 3, revision: 7 }));
  } finally {
    unmount();
  }
});

it('TC-UI-004 installs from the selected channel and stops polling after the new machine is online', async () => {
  const node = {
    ...XINGHE_MEMBER_OWNED_MACHINES[0]!,
    owned: true,
    status: 'online' as const,
    teamIds: ['a'],
    hostname: 'new-machine',
  };
  const pollMachines = vi.fn(() => Promise.resolve([node]));
  const { container, unmount } = renderElement(
    <MemberMachinesPage
      orgName="org"
      memberDisplayName="成员"
      availableTeams={[]}
      machines={[]}
      currentTeamId="a"
      teamOptions={[{ teamId: 'a', name: '研发' }]}
      controlPlane="https://control.example.org"
      pollMachines={pollMachines}
      onIssueToken={() =>
        Promise.resolve({ token: 'test-only', expiresAt: new Date(Date.now() + 600000).toISOString() })
      }
    />,
  );
  const click = async (selector: string) =>
    act(async () => {
      container.querySelector<HTMLButtonElement>(selector)!.click();
      await Promise.resolve();
    });
  try {
    await click('.page-header-right .btn-primary');
    expect(container.querySelector('code')?.textContent).toContain('https://control.example.org/join/JOIN.md');
    const doc = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('文档正文', { headers: { 'content-type': 'text/markdown' } }));
    try {
      await click('.code-box-actions button');
      expect(container.querySelector('.join-doc a[target=_blank]')?.getAttribute('href')).toBe(
        'https://control.example.org/join/JOIN.md',
      );
      expect(doc).toHaveBeenCalledWith(
        '/api/environment/v1/cli/JOIN.md',
        expect.objectContaining({ credentials: 'same-origin' }),
      );
      expect(container.querySelector('.modal-body')?.textContent).toBe('文档正文');
      await click('[aria-label="关闭预览"]');
    } finally {
      doc.mockRestore();
    }
    await click('.method-tab:nth-child(2)');
    expect(container.textContent).toContain('curl -fsSL https://control.example.org/install.sh | sh');
    await click('.join-environments button:nth-child(2)');
    expect(container.textContent).toContain('npm install -g @fasrun/cli');
    await click('.join-environments button:nth-child(3)');
    expect(container.textContent).toContain('已跳过 CLI 安装');
    expect(container.textContent).not.toContain('npm install -g');
    expect(container.querySelector('.join-connect code')?.textContent).toBe(
      'fasrun node join --control-plane https://control.example.org --token-stdin --confirm',
    );
    vi.useFakeTimers();
    await click('.token-top button');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(container.textContent).toContain('节点 new-machine 已上线');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6100);
    });
    expect(pollMachines).toHaveBeenCalledTimes(1);
    await click('.callout-success button');
    expect(container.querySelector('.k-drawer > header')?.textContent).toContain('new-machine');
  } finally {
    vi.useRealTimers();
    unmount();
  }
});

it.each(['light', 'dark'] as const)(
  'TC-UI-004 copies verified upgrade guidance and checks %s accessibility',
  async (theme) => {
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme={theme}>
        <main>
          <MemberMachinesPage
            orgName="org"
            memberDisplayName="成员"
            availableTeams={[]}
            machines={[{ ...XINGHE_MEMBER_OWNED_MACHINES[0]!, owned: true, status: 'incompatible' }]}
            controlPlane="https://control.example.org"
          />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      act(() => container.querySelector<HTMLButtonElement>('.page-header-right .btn-primary')!.click());
      expect(container.querySelector('.join-drawer > header')).toBeTruthy();
      expect(
        (await axe.run(container)).violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => v.id),
      ).toEqual([]);
      act(() => container.querySelector<HTMLButtonElement>('.method-tab:nth-child(2)')!.click());
      expect(
        (await axe.run(container)).violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => v.id),
      ).toEqual([]);
      act(() => container.querySelector<HTMLButtonElement>('.join-footer button')!.click());
      act(() => container.querySelector<HTMLButtonElement>('.row-actions-cell .btn')!.click());
      act(() => container.querySelector<HTMLButtonElement>('.drawer-tab:nth-child(3)')!.click());
      await act(async () => {
        container.querySelector<HTMLButtonElement>('.drawer-body [aria-label="复制升级命令"]')!.click();
        await Promise.resolve();
      });
      expect(write).toHaveBeenCalledWith('fasrun node upgrade --confirm');
      expect(container.textContent).toContain('install.sh | sh -s -- --upgrade');
      expect(
        (await axe.run(container)).violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => v.id),
      ).toEqual([]);
    } finally {
      unmount();
      write.mockRestore();
    }
  },
);

it('TC-UI-004 keeps refresh in the drawer and clears expired credentials even after reveal and copy', async () => {
  const refresh = vi.fn();
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  const pollMachines = vi.fn(() => Promise.resolve([]));
  const issue = vi.fn(() =>
    Promise.resolve({ token: 'sample-credential', expiresAt: new Date(Date.now() + 2000).toISOString() }),
  );
  const { container, unmount } = renderElement(
    <MemberMachinesPage
      orgName="org"
      memberDisplayName="成员"
      availableTeams={[]}
      machines={[]}
      teamOptions={[{ teamId: 't', name: '研发' }]}
      controlPlane="https://control.example.org"
      onRefresh={refresh}
      pollMachines={pollMachines}
      onIssueToken={issue}
    />,
  );
  const click = async (selector: string) =>
    act(async () => {
      container.querySelector<HTMLButtonElement>(selector)!.click();
      await Promise.resolve();
    });
  try {
    await click('.page-header-right .btn-primary');
    await click('.join-footer .btn-primary');
    expect(refresh).toHaveBeenCalledOnce();
    expect(container.querySelector('.join-notices')?.textContent).toContain('节点列表已刷新');
    vi.useFakeTimers();
    await click('.token-top button');
    expect(container.querySelector('.token-timer')?.textContent).toContain('00:02');
    await click('[aria-label="显示明文"]');
    await click('.token-value-row .btn');
    expect(write).toHaveBeenCalledWith('sample-credential');
    expect(container.querySelector('.code-box')?.textContent).not.toContain('sample-credential');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(container.querySelector('[role=alert]')?.textContent).toContain('已过期');
    expect(container.textContent).not.toContain('sample-credential');
    expect(pollMachines).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
    unmount();
    write.mockRestore();
  }
});

it('TC-UI-004 uses the advertised LAN endpoint and npm on the remote machine without placing the token in the command', async () => {
  const address = [10, 1, 2, 3].join('.') + ':7010';
  const { container, unmount } = renderElement(
    <MemberMachinesPage
      orgName="org"
      memberDisplayName="成员"
      availableTeams={[]}
      machines={[]}
      teamOptions={[{ teamId: 'a', name: '研发' }]}
      controlPlane="http://127.0.0.1:7010"
      lanAddress={'https://' + address}
      onIssueToken={() =>
        Promise.resolve({ token: 'test-only', expiresAt: new Date(Date.now() + 600000).toISOString() })
      }
    />,
  );
  try {
    for (const selector of ['.page-header-right .btn-primary', '.method-tab:nth-child(2)', '.token-top button']) {
      await act(async () => {
        container.querySelector<HTMLButtonElement>(selector)!.click();
        await Promise.resolve();
      });
    }
    expect(container.textContent).toContain('npm install -g @fasrun/cli');
    expect(container.querySelector('.join-connect code')?.textContent).toBe(
      'fasrun node join --control-plane ' + address + ' --token-stdin --confirm',
    );
  } finally {
    unmount();
  }
});

it('TC-UI-004 keeps upgrade reminders until a new version is reported and opens the guide from the overview', async () => {
  const n = { ...XINGHE_MEMBER_OWNED_MACHINES[0]!, version: '0.1.0', owned: true, status: 'online' as const };
  const refreshed = vi.fn();
  const poll = vi
    .fn()
    .mockResolvedValueOnce([n])
    .mockResolvedValueOnce([{ ...n, version: '0.1.1' }]);
  const { container, unmount } = renderElement(
    <MemberMachinesPage
      orgName="org"
      memberDisplayName="成员"
      availableTeams={[]}
      machines={[n]}
      policy={{ minSupportedVersion: '0.1.0', recommendedVersion: '0.1.1' }}
      onRefresh={refreshed}
      pollMachines={poll}
    />,
  );
  const click = async (selector: string) =>
    act(async () => {
      container.querySelector<HTMLButtonElement>(selector)!.click();
      await Promise.resolve();
    });
  try {
    expect(container.querySelector('.page-header-right')?.textContent).toContain('版本到期提醒 1 条');
    expect(container.querySelector('.ver-sub.warn')?.textContent).toContain('建议升级');
    expect(container.querySelector('.alert-item-row')?.textContent).toContain('最新版本 0.1.1');
    expect(container.querySelector('.alert-item-row code')).toBeNull();
    await click('.alert-item-row .btn-primary');
    expect(refreshed).not.toHaveBeenCalled();
    expect(container.querySelector('[role=status]')?.textContent).toContain('当前上报 0.1.0');
    await click('.alert-item-row .btn-primary');
    expect(refreshed).toHaveBeenCalledOnce();
    await click('.row-actions-cell .btn');
    expect(container.querySelector('.k-drawer > header .pill-amber')?.textContent).toContain('0.1.0');
    expect(container.querySelector('.drawer-tab:nth-child(3) .dot-warn')).toBeTruthy();
    await click('.version-callout .btn-secondary');
    expect(container.querySelector('.drawer-body')?.textContent).toContain('fasrun node upgrade --confirm');
  } finally {
    unmount();
  }
});

it('keeps independent machine heartbeat clocks, refreshes by node id and stops on unmount', async () => {
  vi.useFakeTimers();
  const now = Date.parse('2026-12-24T04:10:30Z');
  vi.setSystemTime(now);
  const machines = XINGHE_MEMBER_OWNED_MACHINES.slice(0, 2).map((n, i) => ({
    ...n,
    owned: true,
    lastSeenAt: new Date(now - (i + 1) * 4000).toISOString(),
  }));
  const pollMachines = vi
    .fn<(signal: AbortSignal) => Promise<typeof machines>>()
    .mockResolvedValue([machines[1]!, { ...machines[0]!, lastSeenAt: new Date(now + 9000).toISOString() }]);
  const { container, unmount } = renderElement(
    <MemberMachinesPage
      orgName="org"
      memberDisplayName="成员"
      availableTeams={[]}
      machines={machines}
      pollMachines={pollMachines}
    />,
  );
  const ages = () => [...container.querySelectorAll('time')].map((e) => e.textContent);
  try {
    expect(ages()).toEqual(['心跳 4 秒前', '心跳 8 秒前']);
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(ages()).toEqual(['心跳 1 秒前', '心跳 18 秒前']);
    expect(pollMachines).toHaveBeenCalledOnce();
  } finally {
    unmount();
    vi.useRealTimers();
  }
  expect(pollMachines.mock.calls[0]?.[0].aborted).toBe(true);
});

import { AdminEnvTemplatesPage, XINGHE_ENV_TEMPLATES } from './AdminEnvTemplatesPage.js';
it('shows the persisted template code instead of the primary key', () => {
  const item = { ...XINGHE_ENV_TEMPLATES[0]!, templateCode: 'ENV-001' };
  const { container, unmount } = renderElement(<AdminEnvTemplatesPage orgName="demo" templates={[item]} />);
  try {
    expect(container.textContent).toContain('模板标识：ENV-001');
    expect(container.textContent).not.toContain(item.updatedAt);
    expect(container.textContent).toContain(new Date(item.updatedAt).toLocaleString('zh-CN', { hour12: false }));
    expect(container.querySelector('h1 svg')).toBeNull();
    expect(container.querySelector('.ep-note svg')).toBeTruthy();
    expect(container.textContent).not.toContain(item.id);
  } finally {
    unmount();
  }
});

function poolFixture(extra: Partial<MemberMachineItem> = {}) {
  const onRemove = vi.fn(async () => {}),
    onSave = vi.fn(async () => {});
  const { container, unmount } = renderElement(
    <MemberMachinesPage
      memberDisplayName="甲"
      orgName="组织"
      availableTeams={['研发']}
      policy={{ minSupportedVersion: '0.1.0' }}
      machines={[
        {
          ...XINGHE_MEMBER_OWNED_MACHINES[0]!,
          nodeCode: 'NOD-041',
          nodeId: 'node41',
          servedTeams: ['研发'],
          owned: true,
          revision: 3,
          maxConcurrency: 2,
          activeRuns: 1,
          labels: { os: 'darwin', gpu: 'm4' },
          cachedRepos: ['org/project'],
          certFingerprint: 'sha256:abc',
          offlineSpoolPendingCount: 3,
          lastAckSeq: 42,
          executorDetails: [
            {
              executor: 'codex',
              version: '1.0.0',
              personalSubscriptionLoggedIn: true,
              models: [{ id: 'gpt-5-codex', label: 'Coding', supportedEfforts: ['high'] }],
            },
          ],
          ...extra,
        },
      ]}
      onRemove={onRemove}
      onSave={onSave}
    />,
  );
  function click(selector: string) {
    act(() => {
      container.querySelector<HTMLElement>(selector)!.click();
    });
  }
  function type(selector: string, value: string) {
    const input = container.querySelector<HTMLInputElement>(selector)!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  return { container, unmount, onRemove, onSave, click, type };
}
it('按 / 搜索模型与能力，展示槽位与排空状态、目录和证书遥测', () => {
  const { container, unmount, click, type } = poolFixture({ paused: true });
  try {
    expect(container.querySelectorAll('.pool-kpis article')).toHaveLength(4);
    expect(container.querySelector('tbody')?.textContent).toContain('排空中');
    expect(container.querySelector('.machine-slots')?.textContent).toBe('1/2');
    const search = container.querySelector('input[type=search]')!;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }));
    expect(document.activeElement).toBe(search);
    for (const query of ['gpu=m4', 'gpt-5-codex', 'gpu=unknown']) {
      type('input[type=search]', query);
      expect(container.querySelectorAll('tbody tr')).toHaveLength(query === 'gpu=unknown' ? 0 : 1);
    }
    type('input[type=search]', '');
    click('tbody tr');
    for (const label of ['已登录 · 可执行', 'Coding', 'high', 'org/project', '恢复接收新执行'])
      expect(container.querySelector('[role=dialog]')?.textContent).toContain(label);
    click('.drawer-tab:nth-child(3)');
    for (const label of ['sha256:abc', '离线待补发 3 条', '42'])
      expect(container.querySelector('[role=dialog]')?.textContent).toContain(label);
  } finally {
    unmount();
  }
});
it('显示各执行器的独立账号状态', () => {
  const { container, unmount, click } = poolFixture({
    executorDetails: [
      {
        executor: 'codex',
        version: '1',
        personalSubscriptionLoggedIn: true,
        availability: 'cooldown',
        cooldownUntil: '2099-12-31T04:17:00.000Z',
      },
      { executor: 'agy', version: '1', personalSubscriptionLoggedIn: true, availability: 'network_blocked' },
      { executor: 'claude-code', version: '1', personalSubscriptionLoggedIn: true, availability: 'auth_required' },
    ],
  });
  try {
    click('tbody tr');
    const text = container.querySelector('[role=dialog]')?.textContent;
    expect(text).toMatch(/额度耗尽 · \d\d:\d\d 恢复/);
    expect(text).toContain('登录失效');
    expect(text).toContain('网络受限');
  } finally {
    unmount();
  }
});
it('活跃时阻断解绑，排空只使用已保存设置', async () => {
  const { container, unmount, click, onRemove, onSave, type } = poolFixture();
  try {
    click('.text-action-btn');
    type('[aria-label="标签值 1"]', 'newgpu');
    click('.btn-danger-soft');
    expect(container.querySelector<HTMLButtonElement>('.k-modal .btn-danger-soft')?.disabled).toBe(true);
    await act(async () => {
      click('.k-modal .btn-primary');
      await Promise.resolve();
    });
    expect(onRemove).not.toHaveBeenCalled();
    expect(onSave).toHaveBeenCalledWith('node41', {
      revision: 3,
      teamIds: ['研发'],
      enabledCallModes: ['personal_subscription', 'team_api'],
      paused: true,
    });
  } finally {
    unmount();
  }
});
it('编辑能力标签保留版本并拒绝系统键', async () => {
  const { container, unmount, click, onSave, type } = poolFixture();
  try {
    click('.text-action-btn');
    type('[aria-label="标签键 1"]', 'os');
    expect(container.querySelector<HTMLButtonElement>('.drawer-footer .btn-primary')?.disabled).toBe(true);
    type('[aria-label="标签键 1"]', 'chip');
    await act(async () => {
      click('.drawer-footer .btn-primary');
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalledWith('node41', expect.objectContaining({ revision: 3, labels: { chip: 'm4' } }));
  } finally {
    unmount();
  }
});
it('预检复用路由策略，冷却降级、标签淘汰与预算挂起均可解释', () => {
  const { container, unmount, click, type } = poolFixture({
    personalQuotaCooldownUntil: new Date(Date.now() + 120000).toISOString(),
  });
  try {
    click('.page-header-right .btn-secondary');
    const result = () => container.querySelector('.pool-result')?.textContent;
    expect(result()).toContain('冷却自动降级团队 API');
    expect(result()).toContain('balanced');
    click('.k-modal input[type=checkbox]');
    expect(result()).toContain('quota_exhausted');
    type('.k-modal input[placeholder]', 'os=linux');
    expect(result()).toContain('no_matching_labels');
    click('.k-modal label:last-child input[type=checkbox]');
    expect(result()).toContain('budget_hold');
  } finally {
    unmount();
  }
});
it.each([{ version: '0.0.1' }, { paused: true }, { activeRuns: 2 }])('预检阻断不兼容、排空与满载节点 %o', (extra) => {
  const { container, unmount, click } = poolFixture(extra);
  try {
    click('.fr-list-tools button.btn-secondary');
    expect(container.querySelector('.pool-result')?.textContent).toContain(
      'activeRuns' in extra ? 'concurrency_full' : 'no_online_node',
    );
  } finally {
    unmount();
  }
});

it('调度预检按签发人隔离个人订阅，重试时提升档位', () => {
  const { container, unmount, click } = poolFixture();
  try {
    click('.page-header-right .btn-secondary');
    const result = () => container.querySelector('.pool-result')?.textContent;
    expect(result()).toContain('个人订阅');
    const chooseSecond = (name: string) => {
      click('.k-modal [role=combobox][aria-label="' + name + '"]');
      click('.k-modal [role=option]:nth-child(2)');
    };
    chooseSecond('触发成员');
    expect(result()).toContain('团队 API');
    expect(result()).not.toContain('个人订阅');
    chooseSecond('重试次序');
    expect(result()).toContain('frontier');
  } finally {
    unmount();
  }
});
it('暂停和排空状态独立显示，允许恢复无团队的签发人节点', async () => {
  const { container, unmount, click, onSave } = poolFixture({ teamIds: [], activeRuns: 0, paused: true });
  try {
    expect(container.querySelector('tbody')?.textContent).toContain('已暂停接单');
    click('tbody tr');
    await act(async () => {
      click('.drawer-footer .btn-secondary');
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalledWith('node41', expect.objectContaining({ paused: false, revision: 3 }));
  } finally {
    unmount();
  }
});

it.each(['', 'http://127.0.0.1:17012', 'https://control.example.org'])(
  'guides empty teams and accepts manual control plane %s',
  async (address) => {
    const issue = vi.fn(() =>
      Promise.resolve({ token: 'fixture', expiresAt: new Date(Date.now() + 600000).toISOString() }),
    );
    const { container, unmount } = renderElement(
      <MemberMachinesPage
        orgName="org"
        memberDisplayName="owner"
        availableTeams={[]}
        machines={[]}
        currentTeamId={address ? 'a' : null}
        teamOptions={address ? [{ teamId: 'a', name: '研发' }] : []}
        onIssueToken={issue}
      />,
    );
    try {
      act(() => container.querySelector<HTMLButtonElement>('.page-header-right .btn-primary')!.click());
      expect(container.querySelector('.token-top button')).toBeNull();
      if (!address) {
        expect(container.textContent).toContain('当前组织尚未创建团队');
        expect(container.querySelector('a[href="/admin/members?tab=teams&action=create"]')).toBeTruthy();
        return;
      }
      const input = container.querySelector<HTMLInputElement>('.join-address input')!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', address, input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        container.querySelector<HTMLButtonElement>('.token-top button')!.click();
        await Promise.resolve();
      });
      expect(issue).toHaveBeenCalledWith('a');
    } finally {
      unmount();
    }
  },
);

it('opens the next linked node by code or id on the same machines page', () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const machines = [0, 1].map((i) => ({
    ...XINGHE_MEMBER_OWNED_MACHINES[0]!,
    nodeId: 'm' + i,
    nodeCode: 'NOD-00' + i,
    hostname: 'machine-' + i,
    owned: true,
  }));
  try {
    for (const [index, nodeTarget] of ['NOD-000', 'm1'].entries()) {
      act(() =>
        root.render(
          <FasrunThemeProvider theme="light">
            <MemberMachinesPage
              orgName="org"
              memberDisplayName="成员"
              availableTeams={[]}
              teamOptions={[]}
              machines={machines}
              nodeTarget={nodeTarget}
            />
          </FasrunThemeProvider>,
        ),
      );
      expect(container.querySelector('[role=dialog]')?.textContent).toContain('machine-' + index);
    }
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

it('offers node governance only when enabled and links node codes to the live machine', () => {
  const open = vi.fn(),
    navigate = vi.fn();
  const props = { orgName: '团队', memberDisplayName: '成员', availableTeams: [], machines: [] };
  const plain = renderElement(<MemberMachinesPage {...props} />);
  expect(plain.container.textContent).not.toContain('节点准入与版本策略');
  plain.unmount();
  const node = { ...XINGHE_MANAGED_NODES[0]!, nodeCode: 'NOD/01' };
  const { container, unmount } = renderElement(
    <>
      <MemberMachinesPage {...props} onOpenNodeGovernance={open} />
      <AdminNodesPage
        state={{
          orgId: MAIN_ORG,
          orgName: '组织',
          teamId: null,
          teamName: '全部团队',
          nodes: [node],
          versionPolicy: XINGHE_NODE_VERSION_POLICY,
        }}
        onNavigate={navigate}
      />
    </>,
  );
  try {
    for (const label of ['节点准入与版本策略', '前往工作台执行节点', 'NOD/01'])
      act(() => [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!.click());
    expect(open).toHaveBeenCalledOnce();
    expect(navigate.mock.calls).toEqual([['/machines'], ['/machines?node=NOD%2F01']]);
  } finally {
    unmount();
  }
});

it.each(['member', 'team_lead', 'org_admin'])(
  'uses per-node management grants and read-only revoked history for %s',
  async (role) => {
    const admin = role === 'org_admin',
      managed = role !== 'member';
    const shared = {
      ...XINGHE_MEMBER_OWNED_MACHINES[0]!,
      nodeId: 'shared',
      owned: false,
      teamIds: ['team'],
      enabledCallModes: ['team_api'] as const,
      canDrain: managed,
      canRevoke: admin,
      paused: false,
      offlineSpoolPendingCount: 7,
    };
    const personal = {
      ...shared,
      nodeId: 'personal',
      canDrain: admin,
      enabledCallModes: ['personal_subscription'] as const,
    };
    const op = vi.fn(() => Promise.resolve());
    const pool = vi.fn(() =>
      Promise.resolve({
        items: [
          shared,
          personal,
          {
            ...shared,
            nodeId: 'deleted',
            hostname: 'retired-host',
            status: 'revoked' as const,
            certFingerprint: 'fp123',
            teamIds: [],
            originalTeamIds: ['team'],
            originalTeams: ['原团队'],
          },
          {
            ...shared,
            nodeId: 'removed-b',
            teamIds: [],
            originalTeamIds: ['other'],
            status: 'revoked' as const,
            certFingerprint: 'fp-other',
          },
        ],
        teams: [],
        versionPolicy: { minSupportedVersion: '1.0.0' },
      }),
    );
    const { container, unmount } = renderElement(
      <MemberMachinesPage
        orgName="研发"
        memberDisplayName="管理员"
        availableTeams={[]}
        machines={[shared, personal]}
        currentTeamId="team"
        canSimulate={managed}
        canAuditNodes={managed}
        onAdminAction={op}
        pollPool={pool}
      />,
    );
    const buttons = (label: string) => [...container.querySelectorAll('button')].filter((b) => b.textContent === label);
    try {
      expect(buttons('排空')).toHaveLength(admin ? 2 : managed ? 1 : 0);
      expect(buttons('强制吊销证书')).toHaveLength(admin ? 2 : 0);
      expect(buttons('调度匹配预检')).toHaveLength(managed ? 1 : 0);
      if (!managed) {
        expect(buttons('已吊销证书')).toHaveLength(0);
        return;
      }
      await act(async () => {
        buttons('排空')[0]!.click();
        await Promise.resolve();
      });
      expect(op).toHaveBeenCalledWith('shared', 'pause', undefined);
      if (admin) {
        act(() => buttons('强制吊销证书')[0]!.click());
        expect(op).toHaveBeenCalledTimes(1);
        expect(document.body.textContent).toContain('吊销后无法恢复');
        await act(async () => {
          [...document.querySelectorAll('button')].find((b) => b.textContent === '确认吊销')!.click();
          await Promise.resolve();
        });
        expect(op).toHaveBeenCalledWith('shared', 'revoke', expect.any(String));
      }
      await act(async () => {
        buttons('已吊销证书')[0]!.click();
        await Promise.resolve();
      });
      expect(pool).toHaveBeenCalledWith(expect.any(AbortSignal), true);
      expect(container.querySelector('tbody')?.textContent).toContain('fp123');
      expect(container.querySelector('tbody')?.textContent).not.toContain('fp-other');
      expect(container.querySelector('tbody button')).toBeNull();
    } finally {
      unmount();
    }
  },
);
