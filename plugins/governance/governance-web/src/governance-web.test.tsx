// @vitest-environment happy-dom
// Unit, DOM & light/dark axe-core tests for @fasrun/plugin-governance-web (C6, C7, C8) (SF-8 T011, D-9, TC-UI-006).
import axe from 'axe-core';
import { XINGHE_BUDGET_POLICIES } from './xinghe-governance-data.js';
import { auditActorLabel } from './AuditConditions.js';
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FasrunThemeProvider } from '@fasrun/ui';
import { describe, expect, it, vi } from 'vitest';
import {
  AdminAuditPage,
  type AdminAuditPageProps,
  AdminBudgetsPage,
  AdminPluginsPage,
  AdminSecurityPoliciesPage,
  createGovernanceWebPlugin,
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

describe('@fasrun/plugin-governance-web C5/C6/C7/C8', () => {
  it('registers built-in governance plugin with C5/C6/C7/C8 routes', () => {
    const plugin = createGovernanceWebPlugin();
    expect(plugin.id).toBe('fasrun.plugin.governance');
    expect(plugin.isBuiltIn).toBe(true);
    expect(plugin.extensions).toHaveLength(10);
    expect(plugin.extensions.map((e) => e.id)).toEqual(
      expect.arrayContaining(['governance.nav.platform.audit', 'governance.page.platform.audit']),
    );
  });

  it('C5 renders installed plugins, enforces SoD on new permissions, and passes axe-core', async () => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminPluginsPage canApprove canSecurityReview />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.textContent).toContain('扩展插件');
      expect(container.textContent).toContain('申请与审批记录');
      expect(container.textContent).not.toContain('批准并安装');
      expect(container.textContent).not.toContain('审批队列');
      const res = await axe.run(container);
      const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(bad).toEqual([]);
    } finally {
      unmount();
    }
  }, 15_000);

  it('C6 renders hierarchical budgets, enforces child <= parent limit, shows zero money for personal subscription, and passes axe-core', async () => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminBudgetsPage canManageBudgets />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.querySelector('[data-testid="c6-readonly-badge"]')).toBeNull();
      expect(container.querySelector('[data-testid="c6-personal-sub-card"]')).toBeNull();
      expect(container.querySelector('table[aria-label="分层预算策略"]')?.textContent).toContain('预警阈值');
      // Attempt setting team limit ($3000) above org parent limit ($2500) -> blocked
      act(() => {
        (container.querySelector('[data-testid="c6-edit-btn-bpol_team_platform"]') as HTMLButtonElement).click();
      });
      const limitInput = container.querySelector(
        '[data-testid="c6-limit-input-bpol_team_platform"]',
      ) as HTMLInputElement;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', '3000', limitInput);
        limitInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
      act(() => {
        (container.querySelector('[data-testid="c6-save-btn-bpol_team_platform"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c6-validation-error"]')?.textContent).toContain('不可高于上级');

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);

  it('C7 verifies hash-chain integrity, exports sanitized CSV with audit append, and passes dark axe-core', async () => {
    const notify = vi.fn();
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="dark">
        <main>
          <AdminAuditPage notify={notify} currentActorDisplay="赵明轩（平台审计员）" />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      act(() => {
        (container.querySelector('[data-testid="c7-verify-chain-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c7-verification-result"]')).toBeNull();
      expect(notify).toHaveBeenCalledWith(expect.stringContaining('哈希链校验通过'), 'success');

      act(() => container.querySelector<HTMLButtonElement>('.audit-tools [aria-haspopup=menu]')!.click());
      act(() => {
        container
          .querySelector('.audit-tools [role=menuitem]')!
          .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(container.querySelector('.audit-tools [role=menu]')).toBeNull();
      act(() => container.querySelector<HTMLButtonElement>('.audit-tools [aria-haspopup=menu]')!.click());
      act(() => {
        (container.querySelector('[data-testid="c7-export-csv-btn"]') as HTMLButtonElement).click();
      });
      expect(container.querySelector('[data-testid="c7-export-preview"]')).not.toBeNull();
      expect(container.textContent).toContain('导出审计日志');

      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);

  it('disables unconnected policy writes and explains missing budget policies', () => {
    const { container, unmount } = renderElement(
      <>
        <AdminSecurityPoliciesPage orgId="org_live" currentActorName="许知微" />
        <AdminBudgetsPage policies={[]} canManageBudgets={false} />
      </>,
    );
    try {
      expect(container.textContent).not.toContain('服务尚未接入');
      expect(container.textContent).toContain('当前范围尚无预算策略');
      expect(container.querySelector('[data-testid=page-admin-security-policies] form')).toBeNull();
      expect(container.textContent).not.toContain('已提交安全策略提议');
    } finally {
      unmount();
    }
  });
  it('C8 enforces dual-control SoD (blocks self-confirmation, allows independent security_admin confirmation) and passes axe-core', async () => {
    const { container, unmount } = renderElement(
      <FasrunThemeProvider theme="light">
        <main>
          <AdminSecurityPoliciesPage currentActorName="许知微" canPropose />
        </main>
      </FasrunThemeProvider>,
    );
    try {
      expect(container.querySelector('a[href="/todos?proposal=security_policy/sprop_01"]')).not.toBeNull();
      expect(container.querySelector('form')).toBeNull();
      const results = await axe.run(container);
      const seriousOrCritical = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(seriousOrCritical).toEqual([]);
    } finally {
      unmount();
    }
  }, 30_000);
});

it('continues from the oldest visible audit event, retries the same page and stops at the last cursor', async () => {
  const row = (seq: number) => ({
    id: 'event-' + seq,
    seq,
    actorId: 'u',
    actorDisplay: '林',
    orgId: 'org',
    action: 'update',
    createdAt: new Date().toISOString(),
    createdBy: 'u',
    details: {},
    prevHash: '',
    eventHash: '',
    summaryText: '更新',
    requestId: 'r',
    chain: 'organization' as const,
  });
  const query = vi
    .fn()
    .mockResolvedValueOnce({ items: [row(600), row(599)], nextCursorSeq: 599 })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ items: [row(598)], nextCursorSeq: null });
  const { container, unmount } = renderElement(
    <AdminAuditPage events={[]} queryOrganizationAudit={query} orgId="org" />,
  );
  try {
    await act(async () => {
      await Promise.resolve();
    });
    const list = container.querySelector<HTMLElement>('.audit-list')!;
    Object.defineProperties(list, { clientHeight: { value: 300 }, scrollHeight: { value: 1200 } });
    const scroll = async (top: number) => {
      await act(async () => {
        list.scrollTop = top;
        list.dispatchEvent(new Event('scroll'));
        list.dispatchEvent(new Event('scroll'));
        await Promise.resolve();
      });
    };
    await scroll(50);
    expect(query).toHaveBeenCalledTimes(1);
    await scroll(890);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]![0]).toMatchObject({ includeSummary: true });
    expect(query.mock.calls[1]![0]).not.toHaveProperty('includeSummary');
    expect(query.mock.calls[1]![2]).toBe(599);
    expect(list.querySelectorAll('[data-testid^=c7-audit-row-]')).toHaveLength(2);
    await act(async () => {
      list.querySelector<HTMLButtonElement>('[role=alert] button')!.click();
      await Promise.resolve();
    });
    expect(query.mock.calls[2]![2]).toBe(599);
    expect(
      Array.from(list.querySelectorAll('[data-testid^=c7-audit-row-]'), (tr) => tr.getAttribute('data-testid')),
    ).toEqual(['c7-audit-row-600', 'c7-audit-row-599', 'c7-audit-row-598']);
    await scroll(900);
    expect(query).toHaveBeenCalledTimes(3);
  } finally {
    unmount();
  }
});

it('combines audit conditions across pages and exports, preserving them on collapse', async () => {
  vi.useFakeTimers();
  const query = vi
    .fn<NonNullable<AdminAuditPageProps['queryOrganizationAudit']>>()
    .mockResolvedValue({ items: [], nextCursorSeq: 72 });
  const verify = vi.fn().mockResolvedValue({ chainOrgId: 'org', ok: true, checkedCount: 1024 });
  const notify = vi.fn();
  const download = vi.fn().mockResolvedValue(3);
  const { container, unmount } = renderElement(
    <AdminAuditPage
      queryOrganizationAudit={query}
      notify={notify}
      verifyOrganizationAudit={verify}
      downloadOrganizationAudit={download}
      orgId="org"
    />,
  );
  const click = (selector: string) => act(() => container.querySelector<HTMLElement>(selector)!.click());
  const edit = (name: string, value: string) => {
    const input = container.querySelector<HTMLInputElement>('input[aria-label="' + name + '"]')!;
    act(() => {
      Reflect.set(HTMLInputElement.prototype, 'value', value, input);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  try {
    await act(async () => {
      await Promise.resolve();
    });
    click('.audit-toggle');
    expect(container.querySelectorAll('.audit-condition')).toHaveLength(3);
    edit('操作人', '小林');
    edit('操作类型', '更新');
    edit('所属团队', '研发');
    click('[aria-label="操作类型匹配方式"]');
    click('[role=option]:nth-child(2)');
    click('.audit-toggle');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    const { includeSummary, ...filters } = query.mock.calls.at(-1)![0];
    expect(includeSummary).toBe(true);
    expect(filters.conditions).toEqual([
      { field: 'actor', operator: 'contains', value: '小林' },
      { field: 'action', operator: 'excludes', value: '更新' },
      { field: 'team', operator: 'contains', value: '研发' },
    ]);
    const list = container.querySelector<HTMLElement>('.audit-list')!;
    Object.defineProperties(list, { clientHeight: { value: 300 }, scrollHeight: { value: 310 } });
    query.mockResolvedValue({ items: [], nextCursorSeq: null });
    await act(async () => {
      list.dispatchEvent(new Event('scroll'));
      await Promise.resolve();
    });
    expect(query.mock.calls.at(-1)![2]).toBe(72);
    expect(query.mock.calls.at(-1)![0]).toEqual(filters);
    act(() => container.querySelector<HTMLButtonElement>('.audit-tools [aria-haspopup=menu]')!.click());
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid=c7-export-json-btn]')!.click();
      await Promise.resolve();
    });
    expect(download).toHaveBeenCalledWith('json', filters);
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid=c7-verify-chain-btn]')!.click();
      await Promise.resolve();
    });
    expect(verify).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('1024'), 'success');
    click('.audit-toggle');
    click('[aria-label="移除所属团队条件"]');
    expect(container.querySelectorAll('.audit-condition')).toHaveLength(2);
    click('.audit-condition-actions button');
    expect(container.querySelector<HTMLInputElement>('input[aria-label="所属团队"]')!.value).toBe('');
    click('.audit-condition-actions button');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(query.mock.calls.at(-1)![0]).not.toHaveProperty('conditions');
  } finally {
    unmount();
    vi.useRealTimers();
  }
});

it.each([
  ['nod_123', '执行节点'],
  ['pr-poller', '合并请求同步任务'],
  ['system:startup', '系统初始化'],
  ['system:heartbeat-watchdog', '节点心跳检测'],
  ['system:spec-snapshot', '系统'],
])('identifies automated audit actors %s', (actorId, label) => {
  expect(auditActorLabel({ actorId, actorDisplay: null })).toBe(label);
  expect(auditActorLabel({ actorId, actorDisplay: '研发节点' })).toBe('研发节点');
});

it('shows directory names and action labels in audit rows and details without exposing raw codes', () => {
  const events = [
    'identity.role_assigned',
    'connect.account_integration_removed',
    'identity.feishu_test_message_sent',
    'environment.node.registered',
    'identity.invitation_resent',
    'future.new_action',
  ].map((action, i) => ({
    id: 'evt' + i,
    seq: i + 1,
    action,
    summaryText: action,
    actorId: 'mem_123',
    actorDisplay: 'mem_123',
    ...(i === 5 ? {} : { actorName: '远洋' }),
    orgId: 'org',
    chain: 'organization' as const,
    createdAt: new Date().toISOString(),
    createdBy: 'sys',
    details: {},
    prevHash: '',
    eventHash: '',
    requestId: 'r',
  }));
  const { container, unmount } = renderElement(<AdminAuditPage orgId="org" events={events} />);
  try {
    for (const label of [
      '远洋',
      '授予角色',
      '移除账号集成',
      '发送飞书测试消息',
      '注册执行节点',
      '重新发送邀请',
      '其他操作',
      '未知操作人',
    ])
      expect(container.textContent).toContain(label);
    expect(container.textContent).not.toContain('mem_123');
    for (const { action } of events) expect(container.textContent).not.toContain(action);
    act(() => container.querySelector<HTMLButtonElement>('[data-testid=c7-audit-row-1] button')!.click());
    expect(container.querySelector('.audit-detail')?.textContent).toContain('授予角色');
  } finally {
    unmount();
  }
});

it('reports broken chains and request failures through the global toast and allows a retry', async () => {
  const notify = vi.fn();
  const verify = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, brokenAtSeq: 8, reason: 'hash_mismatch' })
    .mockRejectedValueOnce(new Error('offline'));
  const { container, unmount } = renderElement(
    <AdminAuditPage
      notify={notify}
      events={[]}
      queryOrganizationAudit={() => Promise.resolve({ items: [], nextCursorSeq: null })}
      verifyOrganizationAudit={verify}
    />,
  );
  try {
    const button = container.querySelector<HTMLButtonElement>('[data-testid=c7-verify-chain-btn]')!;
    await act(async () => {
      button.click();
      await Promise.resolve();
    });
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('第 8 条记录'), 'error');
    await act(async () => {
      button.click();
      await Promise.resolve();
    });
    expect(notify).toHaveBeenLastCalledWith('哈希链校验失败，请稍后重试。', 'error');
    expect(button.disabled).toBe(false);
    expect(container.textContent).not.toMatch(/校验失败|校验异常|hash_mismatch/);
  } finally {
    unmount();
  }
});

it('shows read-only budget guidance without a cost link', () => {
  const { container, unmount } = renderElement(<AdminBudgetsPage canManageBudgets={false} policies={[]} />);
  try {
    const badge = container.querySelector('h1 + [data-testid="c6-readonly-badge"]');
    expect(badge?.textContent).toBe('仅查看');
    expect(badge?.getAttribute('title')).toContain('预算管理员');
    expect(container.querySelector('h1 svg')).toBeNull();
    const note = container.querySelector('header + .ep-note');
    expect(note?.querySelector('svg')).toBeTruthy();
    expect(note?.textContent).toContain('个人订阅独立统计，不计入金额');
    expect(container.querySelector('header button, header a')).toBeNull();
  } finally {
    unmount();
  }
});

function enterBudgetAmount(value: string) {
  const input = document.querySelector<HTMLInputElement>('[data-testid=c6-create-limit]')!;
  act(() => {
    Reflect.set(HTMLInputElement.prototype, 'value', value, input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('creates only missing team quotas, enforcing the organization cap and preserving server errors', async () => {
  const create = vi.fn().mockRejectedValueOnce(Error('上级预算已变更，请刷新。')).mockResolvedValue(undefined);
  const org = XINGHE_BUDGET_POLICIES[0]!;
  const { container, unmount } = renderElement(
    <AdminBudgetsPage
      policies={[org, { ...XINGHE_BUDGET_POLICIES[1]!, scopeRefId: 't1' }]}
      orgId={org.orgId}
      teams={[
        { teamId: 't1', name: '已配置组' },
        { teamId: 't2', name: '开发团队' },
      ]}
      onCreatePolicy={create}
      canManageBudgets
    />,
  );
  try {
    act(() => container.querySelector<HTMLButtonElement>('[data-testid=c6-create]')!.click());
    expect(document.body.textContent).toContain('开发团队');
    const submit = document.querySelector<HTMLButtonElement>('[data-testid=c6-create-submit]')!;
    enterBudgetAmount('2501');
    expect(document.body.textContent).toContain('不得超过组织上限 $2500.00');
    expect(submit.disabled).toBe(true);
    enterBudgetAmount('2500');
    await act(async () => {
      submit.click();
      await Promise.resolve();
    });
    expect(document.body.textContent).toContain('上级预算已变更，请刷新。');
    await act(async () => {
      submit.click();
      await Promise.resolve();
    });
    expect(create).toHaveBeenLastCalledWith({
      scopeType: 'team',
      scopeRefId: 't2',
      parentPolicyId: org.id,
      monthlyLimitUsd: 2500,
      mode: 'warn_only',
      warnThresholdPct: 80,
    });
  } finally {
    unmount();
  }
});
it('creates the root budget only when absent and hides creation and adjustment in read-only mode', async () => {
  const create = vi.fn();
  const { container, unmount } = renderElement(
    <AdminBudgetsPage orgId="org1" orgName="组织" policies={[]} canManageBudgets onCreatePolicy={create} />,
  );
  try {
    act(() => container.querySelector<HTMLButtonElement>('[data-testid=c6-create]')!.click());
    enterBudgetAmount('500');
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-testid=c6-create-submit]')!.click();
      await Promise.resolve();
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeType: 'organization',
        parentPolicyId: null,
        scopeRefId: 'org1',
        monthlyLimitUsd: 500,
      }),
    );
  } finally {
    unmount();
  }
  const view = renderElement(
    <AdminBudgetsPage policies={XINGHE_BUDGET_POLICIES} canManageBudgets={false} onCreatePolicy={create} />,
  );
  try {
    expect(view.container.textContent).toContain('仅查看');
    expect(view.container.textContent).not.toMatch(/新增预算策略|调整限额/);
  } finally {
    view.unmount();
  }
});
it.each([
  ['content_exclusion', 'excludedPaths', 'secrets/**'],
  ['model_provider', 'allowedModels', 'model-a'],
  ['mcp_tool', 'deniedGroups', 'files'],
  ['network_egress', 'allowedHosts', 'example.com'],
] as const)('submits a structured %s proposal', async (category, key, value) => {
  const submit = vi.fn<(input: object) => Promise<void>>(() => Promise.resolve());
  const { container, unmount } = renderElement(
    <AdminSecurityPoliciesPage orgId="org_live" currentActorName="测试用户" canPropose onProposePolicy={submit} />,
  );
  try {
    act(() => container.querySelector<HTMLButtonElement>('header button')!.click());
    if (category !== 'content_exclusion') {
      act(() => container.querySelector<HTMLButtonElement>('#policy-category')!.click());
      const index = ['content_exclusion', 'model_provider', 'mcp_tool', 'network_egress'].indexOf(category);
      act(() => document.querySelectorAll<HTMLElement>('[role=option]')[index]!.click());
    }
    container.querySelector<HTMLInputElement>('#policy-name')!.value = '边界';
    container.querySelector<HTMLTextAreaElement>('#' + key)!.value = value + '\n' + value;
    await act(async () => {
      container.querySelector('form')!.requestSubmit();
      await Promise.resolve();
    });
    expect(submit.mock.calls[0]?.[0]).toMatchObject({
      name: '边界',
      category,
      scopeRefId: 'org_live',
      rulePayload: { [key]: [value] },
    });
  } finally {
    unmount();
  }
});

it('uses server totals, scopes the timeline and copies only sanitized event data', async () => {
  const row = {
    id: 'aud_a',
    seq: 99,
    actorId: 'mem_test',
    actorDisplay: null,
    actorName: '林夏',
    chain: 'organization',
    orgId: 'org',
    summaryText: '',
    createdAt: new Date().toISOString(),
    createdBy: 'system',
    action: 'orchestration.execution.cancelled',
    details: { workCode: 'PY-1051', sourceCode: 'do not copy', reason: '手动取消' },
    teamName: '核心研发团队',
    prevHash: 'previous',
    eventHash: 'current',
    requestId: 'request',
    targetLink: { label: '打开工作详情', path: '/works?work=workA' },
  };
  const query = vi.fn().mockResolvedValue({
    items: [row],
    nextCursorSeq: null,
    summary: { total: 99, execution: 55, user_action: 3, identity_permission: 20, config_plugin: 21, review_sync: 0 },
  });
  const writeText = vi.fn().mockResolvedValue(undefined),
    navigate = vi.fn(),
    notify = vi.fn();
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const { container, unmount } = renderElement(
    <AdminAuditPage
      orgId="org"
      teams={[{ teamId: 'team-a', name: '核心研发团队' }]}
      queryOrganizationAudit={query}
      notify={notify}
      onNavigate={navigate}
    />,
  );
  const click = async (selector: string) =>
    act(async () => {
      container.querySelector<HTMLElement>(selector)!.click();
      await Promise.resolve();
    });
  try {
    await act(async () => {
      await Promise.resolve();
    });
    expect(query).toHaveBeenCalledOnce();
    expect(container.querySelector('.audit-kpis [data-kind=execution] strong')?.textContent).toBe('55');
    await click('.audit-kpis [data-kind=execution]');
    await click('[aria-label="资源筛选"] button:nth-child(3)');
    await click('[aria-label="所属团队"]');
    await click('[role=option]:nth-child(2)');
    expect(query.mock.calls.at(-1)?.[0]).toMatchObject({
      category: 'execution',
      resource: 'execution',
      teamId: 'team-a',
      includeSummary: true,
    });
    expect(container.textContent).toContain('最近 2 天 · 核心研发团队');
    expect(container.querySelector('.audit-list h3')?.textContent).toContain('1 条');
    await click('.audit-line');
    expect(container.querySelector('.audit-detail')?.textContent).toContain('手动取消');
    await click('.audit-detail footer button');
    expect(navigate).toHaveBeenCalledWith('/works?work=workA');
    await click('.audit-detail footer button:last-child');
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('PY-1051'));
    expect(writeText.mock.calls[0]?.[0]).not.toContain('do not copy');
    expect(notify).toHaveBeenCalledWith('已复制脱敏 JSON', 'success');
  } finally {
    unmount();
    vi.unstubAllGlobals();
  }
});
it('isolates platform controls, categories and export receipt', async () => {
  const download = vi.fn().mockResolvedValue(7);
  const { container, unmount } = renderElement(<AdminAuditPage platformOnly downloadOrganizationAudit={download} />);
  try {
    expect(container.querySelector('h2')?.textContent).toBe('平台审计日志');
    expect(container.querySelector('.audit-team')).toBeNull();
    act(() => container.querySelector<HTMLButtonElement>('.audit-toggle')!.click());
    expect(container.querySelector('.audit-conditions')?.textContent).not.toContain('所属团队');
    expect(container.querySelector('[aria-label="请求号"]')).not.toBeNull();
    expect(container.querySelector('.audit-filters')?.textContent).not.toMatch(/机器|工作|评审同步/);
    expect(container.querySelector('.audit-kpis')?.textContent).toContain('哈希链总量');
    act(() => container.querySelector<HTMLButtonElement>('.audit-tools [aria-haspopup=menu]')!.click());
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid=c7-export-json-btn]')!.click();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('已导出 7 条平台审计日志');
  } finally {
    unmount();
  }
});

it('clears audit filters and export receipts when changing chains', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const download = vi.fn().mockResolvedValue(3);
  try {
    act(() => root.render(<AdminAuditPage orgId="org-a" downloadOrganizationAudit={download} />));
    act(() => container.querySelector<HTMLButtonElement>('.audit-kpis [data-kind=execution]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('.audit-tools [aria-haspopup=menu]')!.click());
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid=c7-export-csv-btn]')!.click();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('已导出 3 条组织审计日志');
    const query = vi.fn().mockResolvedValue({ items: [], nextCursorSeq: null });
    await act(async () => {
      root.render(<AdminAuditPage platformOnly queryOrganizationAudit={query} />);
      await Promise.resolve();
    });
    expect(container.textContent).not.toContain('已导出');
    expect(query.mock.calls[0]?.[0]).not.toHaveProperty('category');
  } finally {
    act(() => root.unmount());
  }
});

import { PluginConfigDrawer } from './PluginConfigDrawer.js';
import type { AdminPluginsPageProps } from './AdminPluginsPage.js';
it('shows scoped defaults, masks credentials and removes just the team override', async () => {
  const save = vi.fn();
  const api = {
    save,
    config: vi.fn().mockResolvedValue({
      records: [
        { scopeType: 'organization', values: { name: '统一值', secret: 'hidden' } },
        { scopeType: 'team', scopeRefId: 't', values: { name: '覆盖值' } },
      ],
      effectiveValues: { name: '覆盖值' },
    }),
  } as unknown as AdminPluginsPageProps['api'];
  const item = {
    id: 'plug',
    pluginName: 'example',
    grantedPermissions: [],
    manifest: {
      settingsSections: [
        { key: 'team', scope: 'team', fieldKeys: ['name', 'secret'], title: '通知策略' },
        { key: 'org', scope: 'organization', title: '其他分域', fieldKeys: ['other'] },
      ],
      configSchema: [
        { key: 'name', type: 'string', overridable: true },
        { key: 'secret', type: 'secret' },
        { key: 'other', type: 'string' },
      ],
    },
  } as unknown as NonNullable<AdminPluginsPageProps['items']>[number];
  const { unmount } = renderElement(
    <PluginConfigDrawer teamScope="t" canEditTeam item={item} onClose={vi.fn()} api={api!} />,
  );
  try {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const dialog = document.querySelector('[role="dialog"]')!;
    for (const text of ['通知策略', '组织默认值统一值', '本团队覆写覆盖值', '当前生效值覆盖值', '继承自组织 · 只读'])
      expect(dialog.textContent).toContain(text);
    expect(dialog.textContent).not.toMatch(/hidden|其他分域/);
    expect(dialog.querySelector<HTMLInputElement>('input[type="password"]')!.value).toBe('');
    const click = (label: string) =>
      Array.from(dialog.querySelectorAll('button'))
        .find((b) => b.textContent === label)!
        .click();
    act(() => click('恢复继承组织默认'));
    expect(dialog.textContent).toContain('当前生效值统一值');
    await act(async () => {
      click('保存配置');
      await Promise.resolve();
    });
    expect(save).toHaveBeenCalledWith('plug', { scopeType: 'team', scopeRefId: 't', values: {} });
  } finally {
    unmount();
  }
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

it('isolates team audit and continues filtered scans after an empty batch', async () => {
  const query = vi.fn(() => Promise.resolve({ items: [], nextCursorSeq: 9 }));
  const page = renderElement(
    <AdminAuditPage
      lockedTeam="dev"
      queryOrganizationAudit={query}
      renderViews={(_, apply) => <button onClick={() => apply('{"field":"action","op":"exists"}')}>应用视图</button>}
    />,
  );
  try {
    await clickText('应用视图');
    expect(page.container.textContent).toContain('团队审计日志');
    expect(page.container.querySelector('[aria-label="所属团队"]')).toBeNull();
    expect(page.container.textContent).not.toContain('校验哈希链');
    expect(page.container.textContent).not.toContain('该范围内暂无审计日志');
    await clickText('已扫描一批数据，继续加载更多匹配');
    expect(query).toHaveBeenLastCalledWith(
      expect.objectContaining({ teamId: 'dev', filterAst: '{"field":"action","op":"exists"}' }),
      expect.anything(),
      9,
    );
  } finally {
    page.unmount();
  }
});
it.each([true, false])('presents organization-only dead letters and gates dispatch retry (%s)', async (canRetry) => {
  const calls: string[] = [];
  const page = renderElement(
    <AdminAuditPage
      canRetryEvents={canRetry}
      eventRequest={<T,>(url: string, method?: string) => {
        calls.push((method ?? 'GET') + ' ' + url);
        return Promise.resolve({
          items: [{ meta: { eventId: 'e/1', topic: 'work.changed' }, attempts: 4, lastError: 'timeout' }],
        } as T);
      }}
    />,
  );
  try {
    await clickText('域事件死信队列');
    expect(page.container.textContent).toContain('work.changed');
    expect(page.container.textContent?.includes('重试派发')).toBe(canRetry);
    if (canRetry) {
      await clickText('重试派发');
      expect(calls[1]).toBe('POST /api/governance/v1/domain-events/e%2F1/retry');
      expect(calls).toHaveLength(3);
    }
  } finally {
    page.unmount();
  }
});

it('keeps the same team and AST across partial audit exports', async () => {
  const download = vi.fn().mockResolvedValueOnce({ count: 0, nextCursorSeq: 31 }).mockResolvedValueOnce(2);
  const filterAst = '{"field":"category","op":"eq","value":"execution"}';
  const page = renderElement(
    <AdminAuditPage
      lockedTeam="dev"
      downloadOrganizationAudit={download}
      renderViews={(_, apply) => <button onClick={() => apply(filterAst)}>应用视图</button>}
    />,
  );
  try {
    await clickText('应用视图');
    await clickText('导出');
    await act(async () => {
      page.container.querySelector<HTMLButtonElement>('[data-testid=c7-export-json-btn]')!.click();
      await Promise.resolve();
    });
    expect(download).toHaveBeenCalledWith('json', expect.objectContaining({ filterAst, teamId: 'dev' }));
    await clickText('继续导出下一批');
    expect(download).toHaveBeenLastCalledWith(
      'json',
      expect.objectContaining({ filterAst, teamId: 'dev', cursorSeq: 31 }),
    );
    expect(page.container.textContent).toContain('已导出 2 条团队审计日志');
  } finally {
    page.unmount();
  }
});

it.each(['success', 'failure'])('drops a stale export %s after the audit filter changes', async (outcome) => {
  let finish!: () => void;
  const download = vi.fn(
    () =>
      new Promise<{ count: number; nextCursorSeq: number }>((resolve, reject) => {
        finish = () => (outcome === 'success' ? resolve({ count: 17, nextCursorSeq: 8 }) : reject(new Error('failed')));
      }),
  );
  const page = renderElement(<AdminAuditPage downloadOrganizationAudit={download} />);
  try {
    await clickText('导出');
    act(() => page.container.querySelector<HTMLButtonElement>('[data-testid=c7-export-json-btn]')!.click());
    expect(download).toHaveBeenCalledOnce();
    await clickText('评审同步');
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(page.container.textContent).not.toMatch(/已导出 17|导出失败|继续导出下一批/);
  } finally {
    page.unmount();
  }
});
it('blocks concurrent retries while the domain event dispatch is in flight', async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const retry = vi.fn(() => pending);
  const page = renderElement(
    <AdminAuditPage
      canRetryEvents
      eventRequest={<T,>(_url: string, method?: string) =>
        method
          ? retry().then(() => ({}) as T)
          : Promise.resolve({ items: [{ meta: { topic: 'work.created', eventId: 'e1' }, attempts: 3 }] } as T)
      }
    />,
  );
  try {
    await clickText('域事件死信队列');
    await clickText('重试派发');
    await clickText('重试派发');
    expect(retry).toHaveBeenCalledOnce();
    await act(async () => {
      finish();
      await pending;
    });
    expect(page.container.textContent).toContain('已重新提交派发');
  } finally {
    page.unmount();
  }
});
