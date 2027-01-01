// @vitest-environment happy-dom
import axe from 'axe-core';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FasrunLocaleContext, type FasrunLocale } from '@fasrun/ui';
import { WorkbenchBanner } from './web/shell/WorkbenchBanner.js';
import type { PortalAuthSession } from './auth.js';
import { adminData } from './web/api/admin.js';
import { preferenceKey } from './web/shell/language.js';
import { NotificationDrawer } from './web/shell/details.js';
import { availableWorkCallMode } from '@fasrun/plugin-orchestration-web';
import { specTaskText, useTenantNotifications } from './web/TenantPage.js';
import { PortalWorkbenchApp } from './web/PortalWorkbenchApp.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
it('only shows urgent workbench alerts and routes each localized action to its handling page', () => {
  const el = document.createElement('div');
  const root = createRoot(el);
  const navigate = vi.fn();
  const render = (locale: FasrunLocale, urgent: boolean) => {
    const summary = {
      orgId: 'org',
      memberId: 'member',
      teamId: null,
      activeWorks: 0,
      pendingTodos: 0,
      openDrifts: 37,
      currentSpecs: 0,
      repositories: 1,
      onlineNodes: 0,
      totalNodes: 3,
      attention: {
        incompatibleNodes: urgent ? 3 : 0,
        failed24h: urgent ? 7 : 0,
        backlog: {
          pending: 90,
          limit: 200,
          highestTeam: { teamId: 't', teamName: '平台', pending: urgent ? 80 : 79, limit: 100 },
        },
      },
    };
    act(() =>
      root.render(
        <FasrunLocaleContext.Provider value={locale}>
          <WorkbenchBanner scopeKey="banner-test" summary={summary} escalated={urgent ? 2 : 0} navigate={navigate} />
        </FasrunLocaleContext.Provider>,
      ),
    );
  };
  try {
    render('zh-CN', false);
    expect(el.querySelector('[role=alert]')).toBeNull();
    render('zh-CN', true);
    expect(el.querySelector('strong')?.textContent).toBe('需关注');
    const actions = [...el.querySelectorAll<HTMLButtonElement>('.fr-workbench-alerts button')];
    expect(actions.map((button) => button.textContent?.trim())).toEqual([
      '2 项待办已超时升级',
      '3 个执行节点版本不兼容',
      '近 24 小时有 7 项执行失败',
      '团队待办队列已达上限 80%',
    ]);
    for (const button of actions) {
      expect(button.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
      act(() => button.click());
    }
    expect(navigate.mock.calls).toEqual([
      ['/todos'],
      ['/machines?filter=abnormal'],
      ['/works?status=failed'],
      ['/todos'],
    ]);
    render('zh-TW', true);
    expect(el.textContent).toContain('3 個執行節點版本不相容');
    render('en', true);
    expect(el.textContent).toContain('Team task queue at 80% of capacity');
    expect(el.textContent).not.toMatch(/[{]|漂移|drift/i);
  } finally {
    act(() => root.unmount());
  }
});

it('keeps full spec task instructions and chooses only available subscription modes', () => {
  const text = '长'.repeat(193) + '🚀'.repeat(210);
  const result = specTaskText('SF-10', 'T001', text);
  expect(result.title).toBe('T001 ' + '长'.repeat(193) + '🚀…');
  expect(result.goal).toBe('按主干规格 SF-10 执行 T001 ' + text);
  const node = {
    id: 'm',
    name: 'mine',
    owned: true,
    personal: true,
    teamApi: true,
    online: true,
    active: 0,
    capacity: 1,
  };
  const both = { teamApiReady: true, nodes: [node] };
  expect(availableWorkCallMode({ ...both, teamApiReady: false }, 'team_api')).toBe('personal_subscription');
  expect(availableWorkCallMode(both, 'personal_subscription')).toBe('personal_subscription');
  expect(availableWorkCallMode(both)).toBe('team_api');
  expect(availableWorkCallMode({ nodes: [{ ...node, owned: false }] }, 'personal_subscription')).toBe('team_api');
  expect(availableWorkCallMode({ nodes: [{ ...node, online: false }] }, 'personal_subscription')).toBe('team_api');
});

const org = {
  orgId: 'org-a',
  memberId: 'member-a',
  name: '灵控智能',
  slug: 'lingkong-ai',
  timezone: 'Asia/Shanghai',
  memberName: '陈月',
  orgRoles: [],
  allTeamsOption: false,
  teams: [{ teamId: 'team-a', name: '核心研发组', slug: 'core-engineering', roles: ['viewer'] }],
} as const;
const session: PortalAuthSession = {
  authMode: 'oidc',
  provider: 'feishu',
  user: { sub: 'ou_a', name: '陈月', memberId: org.memberId, email: 'chen@example.org' },
  orgId: org.orgId,
  orgName: org.name,
  teamId: 'team-a',
  teamName: '核心研发组',
  roles: ['viewer'],
  permissions: ['work.view'],
  scopes: { currentOrgId: org.orgId, currentTeamId: 'team-a', adminScopes: [], workbenchScopes: [org] },
};
const permissions = [
  'work.view',
  'work.create',
  'work.intervene',
  'work.answer',
  'repo.settings',
  'integration.manage',
  'cost.view',
  'insight.usage_view',
];
const tenant = { ...session, apiBacked: true, permissions };
it.each(['light', 'dark'] as const)(
  'TC-UI-012 · R-orchestration-013.S1/S2 renders only the active tenant and persists intake through API reloads (%s)',
  async (theme) => {
    for (const key of Object.keys(localStorage)) if (key.startsWith('fasrun.welcome.')) localStorage.removeItem(key);
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    const prefs = new Map<string, object>();
    let active = tenant,
      revision = 0;
    let nodeOwner = '节点维护人';
    let assistantReady = false;
    let answered = false;
    let followUp = '';
    let pending = true;
    let pendingRelease = true;
    const savedBudgets: object[] = [];
    let newTeamBudget = false;
    const createdBudgets = new Map<string, object>();
    let todoKind = 'waiting_input';
    let conflict = false;
    let traceFailure = false;
    let noSpecs = false;
    let failRead = true;
    let rejectConnection = true;
    let failList = false;
    const readiness = 204;
    const notices = ['n1', 'n2', 'n3'].map((id, index) => ({
      id,
      orgId: org.orgId,
      recipientMemberId: org.memberId,
      teamId: index === 2 ? 'team-b' : 'team-a',
      teamName: index === 2 ? '第二组' : '核心研发组',
      topic: index === 1 ? 'environment.node' : 'work.digest',
      actionUrl: index === 1 ? '/machines?node=NOD-002' : null,
      title: '订单更新 ' + id,
      summary: '已受理',
      workId: 'wrk_1',
      createdAt: '2026-12-20T00:00:00Z',
      channelDeliveryStatus: { workbench: 'delivered' },
      readAt: index === 2 ? '2026-12-20T00:01:00Z' : null,
      savedAt: null as string | null,
      archivedAt: null as string | null,
    }));
    const baseline = {
      id: 'pol_active',
      status: 'active',
      proposedByName: '安全负责人',
      confirmedByName: '复核人',
      version: 1,
      category: 'content_exclusion',
      scopeType: 'organization',
      scopeRefId: org.orgId,
      name: '组织安全基线',
      rulePayload: { maxAutonomyLevel: 'L2', excludedPaths: ['.env'] },
    };
    let mergeRule: object | undefined;
    let proposal: object | undefined;
    const called: string[] = [];
    const scopedCalls = new Map<string, string | null>();
    const workKeys: (string | null)[] = [];
    const connections: object[] = [];
    const repos: { id: string; repo: string; teamId: string; autonomyLevel: string; updatedAt: string }[] = [],
      works: { id: string; title: string }[] = [];
    const repo = 'owner/orders';
    let anotherPage = false;
    let mcpEnabled = true;
    const respond = (value: unknown) =>
      Promise.resolve(new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } }));
    const streams = new Set<EventTarget>();
    vi.stubGlobal(
      'EventSource',
      class extends EventTarget {
        constructor() {
          super();
          streams.add(this);
        }
        close() {
          streams.delete(this);
        }
      },
    );
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, options: RequestInit) => {
        called.push(url);
        const operation = url.match(/\/(sync-issues|work-create-options)(?:\?|$)/)?.[1];
        if (operation) scopedCalls.set(operation, new Headers(options.headers).get('x-fasrun-workbench-team'));
        if (url === '/auth/scope')
          return respond({
            orgId: org.orgId,
            teamId: (JSON.parse(options.body as string) as { teamId: string | null }).teamId,
            permissions: ['work.view'],
            roles: ['viewer'],
            hasAdminAccess: false,
          });
        if (url === '/portal-ready') {
          expect(options).toMatchObject({ cache: 'no-store', credentials: 'omit', redirect: 'error' });
          if (!readiness) return Promise.reject(new TypeError('Offline'));
          return Promise.resolve(new Response(null, { status: readiness }));
        }
        const body = JSON.parse(typeof options.body === 'string' ? options.body : '{}') as Record<string, string>;
        const path = url.split('?')[0]!;
        if (path === '/api/identity/v1/teams/team-a/directory') {
          const team = { id: 'team-a', name: '核心研发组' };
          return respond({
            orgId: 'org-a',
            teamId: team.id,
            teams: [team],
            canAdmin: true,
            departments: [],
            invitations: [],
            members: [
              { id: 'member-a', name: '真实成员', status: 'active', email: 'a@example.org', teams: [team], roles: [] },
            ],
          });
        }
        if (path === '/api/identity/v1/members')
          return respond({
            items: [
              { id: 'member-a', name: '真实成员', status: 'active', email: 'a@example.org', teams: [], roles: [] },
            ],
          });
        if (
          ['teams', 'invitations', 'directory-sync/runs', 'external-links/pending', 'service-accounts'].some(
            (key) => path === '/api/identity/v1/' + key,
          )
        )
          return respond({ items: [] });
        if (path.endsWith('/budgets') && options.method === 'POST') {
          if (newTeamBudget) {
            expect(new Headers(options.headers).get('x-fasrun-admin-team-id')).toBe('team-a');
            createdBudgets.set(body['scopeType']!, {
              policy: { id: 'created-' + body['scopeType'], orgId: 'org-a', ...body },
            });
          }
          savedBudgets.push(body);
          return respond({ policy: body });
        }
        if (path.endsWith('/budgets') && newTeamBudget)
          return respond({
            organizationCap: { id: 'quota-org', monthlyLimit: 500, currency: 'USD' },
            items: [...createdBudgets.values()].reverse(),
          });
        if (path.endsWith('/budgets'))
          return respond({
            items: [
              { policy: { orgId: 'other', scopeType: 'team', scopeRefId: 'team-a', monthlyLimit: 100 }, usagePct: 99 },
              {
                policy: {
                  id: 'quota-organization',
                  orgId: 'org-a',
                  scopeType: 'organization',
                  scopeRefId: 'org-a',
                  monthlyLimit: 100,
                  mode: 'warn_only',
                  warnThresholdPct: 80,
                  hardThresholdPct: 100,
                },
                usagePct: 34,
              },
              {
                policy: {
                  id: 'quota-team',
                  orgId: 'org-a',
                  scopeType: 'team',
                  scopeRefId: 'team-a',
                  monthlyLimit: 100,
                  mode: 'warn_only',
                  warnThresholdPct: 80,
                  hardThresholdPct: 100,
                },
                usagePct: 47,
                teamApiSpendUsd: 47,
                teamApiCallCount: 15,
                personalSubscriptionCallCount: 2,
                personalSubscriptionTokens: 150,
              },
            ],
          });
        if (path.endsWith('/merge-rules')) {
          if (options.method === 'PUT') {
            if (body.mode === 'auto')
              return Promise.resolve(
                Response.json({ code: 'orchestration.merge_rule_observation_required' }, { status: 422 }),
              );
            expect(body).toMatchObject({
              mode: 'observe',
              maxRiskScore: 25,
              extraHighRiskPaths: [],
              scopeType: 'team',
              scopeRefId: 'team-a',
            });
            mergeRule = { ...body, id: 'rule-a', orgId: org.orgId };
            return respond({ rule: mergeRule });
          }
          return respond({ items: mergeRule ? [mergeRule] : [] });
        }
        if (path.endsWith('/merge-assessments')) return respond({ items: [] });
        if (path === '/api/governance/v1/audit')
          return respond({
            chainOrgId: org.orgId,
            items: [],
            nextCursorSeq: null,
            summary: {
              total: 511,
              user_action: 511,
              execution: 0,
              identity_permission: 0,
              config_plugin: 0,
              review_sync: 0,
            },
          });
        if (path.endsWith('/security-policies')) return respond({ items: [baseline] });
        if (path.endsWith('/security-policies/proposals')) {
          if (options.method === 'POST') {
            expect(body).toMatchObject({
              targetPolicyId: baseline.id,
              rulePayload: { maxAutonomyLevel: 'L3', excludedPaths: ['.env'] },
            });
            proposal = {
              ...body,
              id: 'proposal',
              proposedBy: org.memberId,
              status: 'proposed',
              createdAt: new Date().toISOString(),
            };
            return respond({ proposal });
          }
          return respond({ items: proposal ? [proposal] : [] });
        }
        if (path.endsWith('/proposals/proposal/confirm')) {
          expect(active.user.memberId).not.toBe(org.memberId);
          baseline.rulePayload.maxAutonomyLevel = 'L3';
          proposal = undefined;
          return respond({});
        }
        if (path.endsWith('/knowledge/v1/guidelines'))
          return respond({
            items: [
              {
                id: 'guide1',
                title: '订单交付指南',
                slug: 'order',
                category: 'engineering',
                contentMarkdown: '核对订单的验收标准',
                updatedAt: '2026-05-30T09:00:00.000Z',
              },
            ],
          });
        if (path.includes('/assistant/')) {
          const owner = { orgId: active.orgId, ownerMemberId: active.user.memberId };
          const conversation = {
            ...owner,
            id: 'conversation-1',
            title: '受理订单',
            surface: 'workbench',
            contextRef: { page: '/works/detail', teamId: active.teamId, workId: 'wrk_2' },
            updatedAt: new Date().toISOString(),
            retentionExpiresAt: '2099-01-01',
          };
          const admin = {
            ...conversation,
            id: 'admin-thread',
            title: '管理台治理记录',
            surface: 'admin',
            contextRef: { teamId: active.teamId, page: '/admin/security-policies' },
          };
          if (path.endsWith('/assistant/conversations'))
            return respond({
              items: [
                admin,
                { ...admin, id: 'foreign', title: '不可见的他人会话', ownerMemberId: 'other' },
                { ...admin, id: 'wrong', title: '不可见的其他团队', contextRef: { teamId: 'other' } },
              ],
            });
          if (path.endsWith('/assistant/conversations/admin-thread'))
            return respond({ conversation: admin, messages: [] });
          if (path.endsWith('/assistant/employees'))
            return respond({
              items: [
                { id: 'general', name: '通用助手', recommendedPages: [], shortcutTasks: [] },
                { id: 'run_debugger', name: '执行排障助手', recommendedPages: ['/works/detail'], shortcutTasks: [] },
              ],
            });
          if (path.endsWith('/assistant/personas')) return respond({ enabled: ['general', 'run_debugger'] });
          if (path.endsWith('/assistant/gateway'))
            return respond({
              orgId: active.orgId,
              teamId: active.teamId,
              ...(assistantReady
                ? { status: 'ready', models: [{ provider: 'openai', modelId: 'alpha' }] }
                : { status: active.teamId ? 'unconfigured' : 'select-team' }),
            });
          if (path.endsWith('/assistant/messages')) {
            if (body.conversationId) followUp = body.conversationId + '-' + body.surface;
            else expect(body.contextRef).toMatchObject({ workId: 'wrk_2', teamId: active.teamId });
            const m = {
              ...owner,
              createdAt: new Date().toISOString(),
              conversationId: body.conversationId ?? conversation.id,
            };
            return respond({
              conversation: m.conversationId === admin.id ? admin : conversation,
              userMessage: { ...m, id: 'user' + String(body.message), role: 'user', content: body.message },
              assistantMessage: {
                ...m,
                role: 'assistant',
                id: 'reply' + String(body.message),
                content: '核对订单',
                sources: [
                  { label: '订单', url: '/workbench/works/wrk_2' },
                  {
                    entityType: 'knowledge',
                    entityId: 'guide1',
                    label: '订单交付指南',
                    url: '/knowledge?tab=guidelines&document=guide1',
                  },
                ],
                pendingActionCard: body.conversationId
                  ? null
                  : {
                      id: 'act1',
                      toolName: 'entry.answer_todo',
                      actionLabel: '回答提问',
                      confirmationToken: 'confirm',
                      targetObject: 'td1',
                      kind: 'confirm_action',
                      status: 'pending',
                      estimatedCostUsd: 0.001,
                      parameters: {
                        todoId: 'td1',
                        adopt: true,
                        todos: [
                          {
                            id: 'td1',
                            workId: 'wrk_2',
                            todoCode: 'TDO-1066-1',
                            decisionCard: {
                              blockingReason: '请核对受理信息',
                              options: [{ id: 'confirm', label: '确认', recommended: true }],
                            },
                          },
                        ],
                      },
                    },
              },
            });
          }
          if (path.endsWith('/act1/confirm')) {
            expect(body.overrideParameters).toMatchObject({
              todoId: 'td1',
              selectedOptionId: 'confirm',
              decision: 'adopt_recommendation',
            });
            pending = false;
            answered = true;
            return respond({
              actionId: 'act1',
              status: 'confirmed',
              kind: 'confirm_action',
              actorDisplay: '陈月 经助手',
              workbenchUrl: '/works/detail?work=wrk_2',
            });
          }
        }
        if (path.endsWith('/me/scopes')) return respond(active.scopes);
        if (path.endsWith('/notification-preferences'))
          return respond({ availableChannels: { workbench: true, email: false, feishu: false } });
        if (path.endsWith('/me/connections'))
          return respond({
            externalLinks: [],
            authorizedClients: [],
            personalAccessTokens: [],
            notificationPreferences: [],
          });
        if (path.endsWith('/me/github/start'))
          return Promise.resolve(
            Response.json({ detail: '请管理员配置 GitHub OAuth 应用并启用设备授权。' }, { status: 409 }),
          );
        if (path.endsWith('/me/preferences')) {
          const member = active.user.memberId;
          if (typeof options?.body === 'string')
            prefs.set(member, { ...prefs.get(member), ...(JSON.parse(options.body) as object) });
          return respond({
            preferences:
              prefs.get(member) ??
              (member === 'read-only'
                ? {
                    onboarding: {
                      welcomedAt: '2026-01-01T00:00:00.000Z',
                      skippedStepIds: [],
                      completedStepIds: [],
                      dismissed: true,
                    },
                  }
                : {}),
          });
        }
        if (path.endsWith('/me/profile')) return respond({ member: { name: '组织管理员', orgId: active.orgId } });
        if (path.endsWith('/me/permissions'))
          return respond({
            orgId: active.orgId,
            memberId: active.user.memberId,
            effective: { permissions: active.permissions.map((permission) => ({ permission, allowed: true })) },
          });
        if (path.endsWith('/metrics/gates')) return respond({ sampleCount: 2, p95WaitMs: 3000, avgWaitMs: 2000 });
        if (path.endsWith('/traces')) {
          if (url.includes('fromMs=')) return respond({ items: [] });
          if (traceFailure) return Promise.resolve(new Response(null, { status: 503 }));
          return respond({
            items: [
              { orgId: org.orgId, teamId: 'team-a', status: 'error', startTimeMs: 1 },
              { orgId: org.orgId, teamId: 'team-a', status: 'ok', startTimeMs: 1 },
              { orgId: org.orgId, teamId: 'team-b', status: 'error', startTimeMs: 1 },
              { orgId: 'other', teamId: 'team-a', status: 'error', startTimeMs: 1 },
            ],
          });
        }
        if (path.endsWith('/plugins/requests'))
          return respond({
            items: ['pending_security_review', 'security_reviewed', 'approved'].map((status, id) => ({
              orgId: org.orgId,
              status,
              id: String(id),
              pluginName: 'test',
              manifest: { displayName: '审批插件' },
              targetVersion: '1.0.0',
              runtimeMode: 'container',
              publisher: 'acme',
              requestedBy: 'other',
              requestedByName: '林雪',
              permissionDiff: {
                addedOutboundDomains: ['approval.internal'],
                addedPermissionPoints: [],
                addedPlatformServices: [],
                addedDataCategories: [],
              },
              createdAt: new Date().toISOString(),
            })),
          });
        if (path.endsWith('/plugins')) return respond({ items: [] });
        if (path.endsWith('/plugins/workbench-cards')) return respond({ items: [] });
        if (path.endsWith('/admin-templates'))
          return respond({ items: [org.orgId, org.orgId, org.orgId, 'other'].map((orgId) => ({ orgId })) });
        if (path.endsWith('/dispatch/budget-release')) {
          expect(options.method).toBe('POST');
          expect(body).toEqual({ releaseId: 'brel_live', decision: 'approved' });
          pendingRelease = false;
          return respond({ dispatched: false });
        }
        if (path.endsWith('/execution-policy')) {
          if (options.method === 'PUT') expect(body).toEqual({ defaultPriority: 'P1' });
          return respond({
            policy: {
              teamMaxConcurrency: null,
              defaultPriority: options.method === 'PUT' ? 'P1' : 'P2',
              budgetDowngradeExemptP1: true,
              preferredNodeLabels: [],
              l1EscalationMinutes: 30,
              l2EscalationMinutes: 60,
            },
            orgBaseline: {
              defaultTeamMaxConcurrency: 4,
              orgMaxConcurrency: 16,
              nodeVersionPolicy: { minSupportedVersion: '1.0.0' },
            },
            pendingDecisionLimit: { memberCount: 3, defaultMaxPendingDecisions: 15, maxPendingDecisions: 15 },
            canEdit: true,
          });
        }
        if (path.endsWith('/admin-runtime'))
          return respond({
            orgId: active.orgId,
            memberId: active.user.memberId,
            teamId: active.teamId,
            nodes: [],
            dispatchQueue: [],
            budgetReleases: pendingRelease
              ? [
                  {
                    orgId: active.orgId,
                    teamId: 'team-a',
                    teamName: '测试团队',
                    id: 'brel_live',
                    canDecide: active.permissions.includes('budget.release'),
                    status: 'pending',
                    workTitle: '真实放行申请',
                    workKey: 'SF-77',
                    projectedSpendUsd: 101,
                    monthlyLimitUsd: 100,
                  },
                ]
              : [],
            escalations: [],
            teamBacklogs: [],
            running: works.length ? 1 : 0,
            operational: true,
            completedToday: 0,
            failed: 0,
            waiting: pending ? 1 : 0,
          });
        if (path.endsWith('/workbench-summary')) {
          const matching = active.orgId === org.orgId;
          const activeWorks = matching ? works.length : 0;
          return respond({
            orgId: active.orgId,
            memberId: active.user.memberId,
            teamId: active.teamId,
            activeWorks,
            ...(url.includes('overview=1')
              ? {
                  overview: {
                    runs: activeWorks
                      ? [
                          {
                            id: 'run_1',
                            workId: 'wrk_2',
                            executionCode: 'EXE-1066-1',
                            nodeCode: 'NOD-001',
                            executor: 'codex',
                            modelLabel: 'gpt-5-codex',
                            callMode: 'personal_subscription',
                            durationMs: 2000,
                          },
                        ]
                      : [],
                    failed24h: activeWorks ? 7 : 0,
                    ...(activeWorks ? { backlog: { pending: 8, limit: 10 } } : {}),
                    completedThisWeek: 0,
                    personalSubscriptionCalls: 12,
                    knowledge: [],
                    repoStats: { [repo]: { currentSpecs: 7, openDrifts: 0 } },
                  },
                }
              : {}),
            pendingTodos: activeWorks && pending ? 1 : 0,
            currentSpecs: matching ? repos.length : 0,
            openDrifts: activeWorks ? 37 : 0,
            repositories: matching ? repos.length : 0,
            totalNodes: activeWorks || active.roles.includes('org_admin') ? 1 : 0,
            onlineNodes: activeWorks || active.roles.includes('org_admin') ? 1 : 0,
          });
        }
        if (path.endsWith('/me/analytics'))
          return respond({
            personal: { receivedWorkCount: 2, completedWorkCount: 1, mergedPrCount: 1, estimatedSavedHours: 2 },
          });
        if (path.endsWith('/machines/node-1/runs'))
          return respond({
            items: [
              {
                id: 'run_1',
                executionCode: 'EXE-1002-1',
                workKey: 'WRK-1066',
                workId: 'wrk_2',
                status: 'running',
                createdAt: '2026-12-24T11:33:27.317Z',
                executor: 'codex',
                callMode: 'personal_subscription',
                finishedAt: null,
              },
            ],
          });
        if (path.endsWith('/machines'))
          return respond({
            concurrencyLimits: {
              teamMaxConcurrency: 7,
              orgMaxConcurrency: 23,
              orgActiveRuns: 3,
              activeRunsByTeam: { 'team-a': 1 },
            },
            items:
              active.orgId === org.orgId && works.length
                ? [
                    {
                      nodeId: 'node-1',
                      nodeCode: 'NOD-001',
                      hostname: 'runner-orders',
                      executors: ['agy 1.2.3', 'codex 0.42.0'],
                      activeRuns: 1,
                      maxConcurrency: 3,
                      paused: true,
                      executorDetails: [
                        {
                          executor: 'codex',
                          version: '0.42.0',
                          models: [{ id: 'gpt-5-codex' }],
                          personalSubscriptionLoggedIn: false,
                        },
                      ],
                      teamIds: ['team-a', 'team-b'],
                      owned: true,
                      ownerName: nodeOwner,
                      version: '1.2.0',
                      status: 'online',
                      osArch: 'linux',
                      servedTeams: [],
                      enabledCallModes: ['team_api'],
                    },
                  ]
                : [],
            teams: [],
          });
        if (path.endsWith('/about'))
          return respond({
            productVersion: '7.0.46',
            memberNodes:
              active.orgId === org.orgId && works.length
                ? [{ nodeId: 'node-1', name: 'runner-orders', status: 'online', version: '1.2.0' }]
                : [],
          });
        if (path.endsWith('/me/costs'))
          return respond({
            byProject: [],
            dailySeries: [],
            personal: { teamApiCostUsd: 0, personalSubscriptionCalls: 0 },
            teamSummary: { totalTeamApiCostUsd: 3.25, personalSubscriptionCalls: 0 },
            scope: { teamIds: ['team-a'], fromDate: '2026-01-05', toDate: '2026-01-11' },
            details: { teams: [], works: [], budgets: [] },
            byRepository: active.orgId === org.orgId && works.length ? [{ key: repo, teamApiCostUsd: 3.25 }] : [],
          });
        if (active.orgId !== org.orgId) return respond({ items: [] });
        if (path.endsWith('/notifications'))
          return respond({
            items: [
              ...notices,
              { ...notices[0], orgId: 'other', title: '外部组织私信' },
              { ...notices[0], recipientMemberId: 'other', title: '其他收件人' },
            ],
          });
        if (path.endsWith('/notifications/unread')) {
          for (const item of notices) if (Array.isArray(body.ids) && body.ids.includes(item.id)) item.readAt = null;
          return respond({});
        }
        if (path.endsWith('/notifications/read-all')) {
          if (failRead) return Promise.resolve(new Response('', { status: 503 }));
          const updatedIds = notices
            .filter((n) => !n.readAt)
            .map((n) => {
              n.readAt = new Date().toISOString();
              return n.id;
            });
          return respond({ updatedIds, updatedCount: updatedIds.length, unreadCount: 0 });
        }
        if (path.includes('/notifications/')) {
          const item = notices.find((n) => path.includes('/' + n.id + '/'))!;
          const now = new Date().toISOString();
          if (path.endsWith('/read')) {
            if (failRead && item.id === 'n2') return Promise.resolve(new Response('', { status: 503 }));
            item.readAt = now;
          } else if (path.endsWith('/save')) item.savedAt = body.saved ? now : null;
          else if (path.endsWith('/archive')) item.archivedAt = body.archived ? now : null;
          return respond(item);
        }
        if (path.endsWith('/todos'))
          return respond({
            teamPendingCapacity: { pendingCount: 8, maxPendingDecisions: 10, pausedByLimit: false },
            items:
              works.length && pending
                ? [
                    {
                      id: 'td1',
                      assigneeMemberIds: [active.user.memberId],
                      externalCardRefs: [],
                      createdAt: new Date().toISOString(),
                      workId: 'wrk_2',
                      ...(theme === 'dark' ? { workKey: 'WRK-1066' } : {}),
                      status: 'pending',
                      kind: todoKind,
                      title: '确认订单受理',
                      changeSummarySinceLastView: [],
                      decisionCard: {
                        blockingReason: '请核对受理信息',
                        allowFreeTextAnswer: todoKind === 'waiting_input',
                        options:
                          todoKind !== 'waiting_input'
                            ? [{ id: 'approve', label: '批准', value: 'approve' }]
                            : [{ id: 'confirm', label: '确认', value: 'confirmed', recommended: true }],
                      },
                    },
                  ]
                : [],
          });
        if (path.endsWith('/todos/td1/resolve')) {
          if (conflict) {
            pending = false;
            return Promise.resolve(
              new Response(
                JSON.stringify({
                  code: 'entry.todo_already_resolved',
                  resolvedByName: '陈默',
                  resolvedChannel: 'feishu',
                }),
                { status: 409, headers: { 'content-type': 'application/problem+json' } },
              ),
            );
          }
          if (body.answerText) {
            expect(body.answerText).toBe('保留订单备注');
            expect(body.selectedOptionId).toBeUndefined();
            return Promise.resolve(new Response('', { status: 503 }));
          }
          expect(body.selectedOptionId).toBe(todoKind === 'waiting_input' ? 'confirm' : 'approve');
          if (todoKind !== 'waiting_input') expect(body.decision).toBe('approve');
          pending = false;
          return respond({ syncResults: [{ channel: 'github', synced: false }] });
        }
        if (path.endsWith('/integrations/jira') || path.endsWith('/integrations/feishu')) {
          expect(body.repo).toBeUndefined();
          expect(body.orgId).toBeUndefined();
          return respond({ id: 'collaboration' });
        }
        if (path.endsWith('/integrations/alert')) {
          expect(options.method).toBe('POST');
          expect(body.webhookSecret).toMatch(/^[0-9a-f]{64}$/);
          expect(body).toEqual({ teamId: 'team-a', repo, name: '组织监控', webhookSecret: body.webhookSecret });
          return respond({ id: 'alert1', healthStatus: 'healthy' });
        }
        if (path.endsWith('/integrations/github')) {
          expect(body.repo).toBe(repo);
          expect(body.token).toBe('offline-test');
          connections.push({
            id: 'int_1',
            name: 'GitHub · ' + repo,
            provider: 'github',
            scope: [repo],
            healthStatus: 'healthy',
          });
          return respond({ id: 'int_1' });
        }
        if (path.endsWith('/mcp-clients/mcp1') && options.method === 'PUT') {
          expect(body).toEqual({ enabled: false });
          mcpEnabled = false;
          return respond({});
        }
        if (path.endsWith('/mcp-clients'))
          return respond({
            items: [
              {
                id: 'mcp1',
                clientId: 'team-ide',
                name: 'Team IDE',
                allowedGroups: ['work'],
                allowedScopes: ['work.view'],
                enabled: mcpEnabled,
              },
            ],
          });
        if (path.endsWith('/integrations')) return respond({ items: connections });
        if (path.endsWith('/repo-settings') && failList) return Promise.resolve(new Response(null, { status: 500 }));
        if (path.endsWith('/repo-settings'))
          return respond({
            items: repos,
            integrations: { [repo]: 'int_1' },
            environments: [{ id: 'env', name: 'Node 24 标准沙箱' }],
          });
        if (path.endsWith('/repos/connect')) {
          expect(body.repo).toBe(repo);
          expect(body.integrationId).toBe('int_1');
          expect(body.autonomyLevel).toBe('L2');
          if (rejectConnection)
            return Promise.resolve(
              new Response(JSON.stringify({ detail: '仓库读取失败' }), {
                status: 422,
                headers: { 'content-type': 'application/json' },
              }),
            );
          repos.push({ id: 'repo', repo, teamId: 'team-a', autonomyLevel: 'L2', updatedAt: new Date().toISOString() });
          return respond({ specCount: 1 });
        }
        if (path.endsWith('/repos/sync')) return respond({ specCount: 1 });
        if (path.endsWith('/sync-issues')) {
          const issue = {
            id: 'wrk_2',
            ...(theme === 'light' ? { workKey: 'WRK-1066' } : {}),
            title: '修复订单校验',
            repo,
            status: 'executing',
            externalUrl: 'https://github.com/owner/orders/issues/1',
          };
          works.push(issue);
          return respond({ accepted: 1, pending: 0, duplicates: 0 });
        }
        if (path.endsWith('/archived-designs'))
          return respond({
            items: [
              {
                id: 'adr-1',
                repo,
                changeName: '订单处理',
                archivedDate: '2026-12-21',
                designPath: 'archive/orders/design.md',
                designItems: [{ designId: 'D-7', title: '幂等受理', summary: '按订单号去重' }],
                capabilities: ['orders'],
                trust: 'trusted_reference',
                readOnly: true,
                mandatoryConstraint: false,
              },
            ],
          });
        if (path.endsWith('/repos/summary'))
          return respond({
            items: noSpecs ? [] : [{ repo, teamId: 'team-a', traceVerified: false }],
            totalRepos: noSpecs ? 0 : 1,
          });
        if (path.endsWith('/catalog'))
          return respond({
            repo,
            lifecycle: { revision: 'abc', changes: [], reports: [] },
            capabilities: [
              {
                capability: 'orders',
                specPath: 'fasrun/specs/orders/spec.md',
                requirements: [{ id: 'R-orders-001', title: '订单校验', scenarios: [] }],
              },
            ],
          });
        if (path.endsWith('/work-create-options'))
          return respond({
            branch: 'main',
            nodes: [],
            knowledge: [{ id: 'guideline1', title: '接口规范' }],
            processes: {
              defaultId: 'flow',
              items: [
                {
                  id: 'flow',
                  version: 1,
                  name: '标准工作流',
                  defaultLevel: 'standard',
                  allowed: ['standard', 'small'],
                  conditions: [{ type: 'all', rules: ['feature'] }],
                  stepExecutors: { ai_review: { executor: 'codex' } },
                },
                {
                  id: 'dual',
                  version: 1,
                  name: '自举研发（双执行器）',
                  defaultLevel: 'standard',
                  allowed: ['standard'],
                  conditions: [],
                  stepExecutors: {
                    spec_draft: { executor: 'agy' },
                    code_execute: { executor: 'codex' },
                    ai_review: { executor: 'agy' },
                    ci_repair: { executor: 'codex' },
                  },
                },
              ],
            },
            references: [
              { repo, kind: 'schedule', id: 'rule-1', title: '巡检', label: '0 3 * * *（Asia/Taipei · 巡检）' },
            ],
          });
        if (path.endsWith('/works') && options.method === 'POST') {
          workKeys.push(new Headers(options.headers).get('idempotency-key'));
          expect(body).toMatchObject({ launch: { branch: 'main', placement: 'auto', endMode: 'open_pr' } });
          if (workKeys.length === 3) expect(body).toMatchObject({ processTemplateId: 'dual' });
          if (workKeys.length === 5) {
            expect(body).toMatchObject({
              title: '确认订单状态（更新）',
              goal: '核对最新订单',
              workType: 'maintenance',
              launch: { placement: 'auto', branch: 'main' },
            });
            expect(body.launch).not.toHaveProperty('reference');
            expect(body).not.toHaveProperty('authorizationRecordId');
          }
          if (workKeys.length === 1) return Promise.resolve(Response.json({ detail: '请重试' }, { status: 422 }));
          const work = {
            id: 'wrk_1',
            version: 3,
            description: '核对订单',
            latestExecutionId: 'run_1',
            nodeCode: 'NOD-001',
            progress: {
              workKey: 'WRK-1002',
              total: 0,
              completed: 0,
              failed: 0,
              checks: 0,
              passedChecks: 0,
              failedChecks: 0,
            },
            triggerMemberId: active.user.memberId,
            title: body.title!,
            repo,
            authorizationRecordId: 'auth_1',
            source: 'workbench',
            status: 'front_running',
          };
          if (workKeys.length > 2) return respond({ work: { ...work, id: 'quick_' + workKeys.length } });
          works.push(work);
          return respond({ work });
        }
        if (path.endsWith('/works/wrk_1/details')) {
          expect(options.method).toBe('PUT');
          const work = works.find((w) => w.id === 'wrk_1')!;
          if (Number(body.version) === 3) {
            Object.assign(work, { version: 4, description: '核对最新订单' });
            return Promise.resolve(Response.json({}, { status: 409 }));
          }
          expect(body).toEqual({ version: 4, title: '确认订单状态（更新）', description: '核对最新订单' });
          Object.assign(work, body, { version: 5 });
          return respond({ id: work.id, version: 5 });
        }
        if (path.endsWith('/works') && url.includes('filterAst=') && url.includes('unmatched'))
          return respond({ items: [], hasMore: false, nextCursor: null });
        if (path.endsWith('/works') && url.includes('filterAst=') && !url.includes('cursor=older'))
          return respond({ items: [], hasMore: true, nextCursor: 'older' });
        if (path.endsWith('/works') && (url.includes('cursor=older') || url.includes('q=WRK-9999')))
          return respond({
            items: [
              ...works,
              {
                ...works[0],
                id: 'older',
                triggerMemberId: active.user.memberId,
                workKey: 'WRK-9999',
                source: 'scheduled',
                title: '定期检查',
                status: 'cancelled',
                latestRun: { status: 'failed', attemptNumber: 1 },
              },
            ],
            nextCursor: null,
          });
        if (path.endsWith('/works')) return respond({ items: works, nextCursor: anotherPage ? 'older' : null });
        if (path.endsWith('/experiments/by-work/wrk_2')) return new Response('unavailable', { status: 500 });
        if ((path.endsWith('/works/wrk_1') || path.endsWith('/works/wrk_2')) && String(url).includes('context=1'))
          return respond({
            id: path.split('/').at(-1),
            triggerMemberName: '组织管理员',
            runs: [
              {
                id: 'run_1',
                executorKey: 'codex',
                executionCode: 'EXE-1002-1',
                branchName: 'fasrun/' + path.split('/').at(-1) + '/attempt-1',
                activeElapsedMs: 0,
                startedAt: '2026-12-24T11:33:27.317Z',
                finishedAt: '2026-12-24T12:40:07.186Z',
                attemptNumber: 1,
                callMode: 'personal_subscription',
                status: 'cancelled',
                updatedAt: '2026-12-24T00:00:00Z',
              },
            ],
            steps: [],
            layers: [],
          });
        if (path.endsWith('/works/wrk_1')) return respond(works.find((w) => w.id === 'wrk_1'));
        return respond({ items: [] });
      }),
    );
    const render = async (path: string) => {
      await act(async () => {
        await Promise.resolve();
        root.render(
          <PortalWorkbenchApp
            key={++revision}
            syncBrowserUrl={[
              '/',
              '/works',
              '/knowledge',
              '/specs',
              '/machines',
              '/todos',
              '/admin/integrations',
            ].includes(path)}
            initialPath={path}
            initialTheme={theme}
            authSession={
              path.startsWith('/admin/') || active.permissions.includes('integration.manage')
                ? {
                    ...active,
                    scopes: {
                      ...active.scopes,
                      adminScopes: [{ ...org, orgRoles: ['org_admin'], memberId: active.user.memberId }],
                    },
                  }
                : active
            }
          />,
        );
      });
      expect(el.textContent).not.toMatch(/星河|xinghe|billing-api/i);
    };
    const submit = async (name: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>('input[name="' + name + '"]')!;
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', value, input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        await Promise.resolve();
        if (name === 'repo') input.form!.querySelector<HTMLButtonElement>('[data-testid=repo-save-btn-new]')!.click();
        else input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
    };
    const click = async (text: string) => {
      const button = [
        ...el.querySelectorAll<HTMLButtonElement>(
          '[data-testid=page-admin-security-policies] button,[data-testid=page-admin-open-access] button,[data-testid=page-admin-integrations] button, .wl button, .repo-page button, .tenant-page button, .hb-home button,.fr-intro button,.fr-help button,[data-testid=shell-confirm] footer button',
        ),
      ].find((b) => b.textContent === text || b.getAttribute('aria-label') === text);
      expect(button, text).toBeDefined();
      await act(async () => {
        button!.click();
        await Promise.resolve();
      });
    };
    const accessible = async () =>
      expect((await axe.run(el)).violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual(
        [],
      );
    try {
      await render('/');
      const press = async (node: HTMLElement | null | undefined) => {
        expect(node).toBeTruthy();
        await act(async () => {
          node!.click();
          await Promise.resolve();
        });
      };
      const get = (testId: string) => el.querySelector<HTMLElement>('[data-testid="' + testId + '"]');
      expect(get('page-workbench-home')).toBeTruthy();
      expect(get('global-workbench-alert-banner')).toBeNull();
      expect(get('home-todos-empty')?.textContent).not.toContain('接入第一个开发仓库');
      expect(el.querySelector('.fr-dialog.fr-intro-welcome')?.textContent).toContain('配置个人通知偏好');
      expect(get('nav-item-environment.nav.machines')).toBeTruthy();
      expect(get('toggle-surface-btn')).toBeNull();
      expect(el.querySelector('.hb-online')?.textContent).toContain('0/0 节点在线');
      await accessible();
      await click('了解功能');
      expect(el.querySelector('[aria-current="step"]')?.textContent).toContain('配置个人通知偏好');
      await click('下一步');
      expect(el.querySelector('[data-guide-target]')?.textContent).toContain('节点');
      expect(el.querySelector('.fr-intro-guide')?.textContent).toContain('已完成 0 / 4');
      await click('跳过');
      await accessible();
      await click('收起引导');
      expect(el.querySelector('.fr-guide-mini')?.textContent).toContain('1/4');
      expect(el.querySelector('[data-guide-target]')).toBeNull();
      await render('/');
      expect(el.querySelector('.fr-dialog.fr-intro-welcome')).toBeNull();
      expect(el.textContent).not.toContain('接入第一个开发仓库');
      expect(get('kpi-running-value')?.textContent).toBe('0');
      act(() => {
        window.dispatchEvent(new Event('fasrun:session-expiring'));
      });
      expect(el.querySelector('.fr-dialog.fr-session-warning')?.textContent).toContain('登录会话即将过期');
      const warning = el.querySelector('.fr-dialog.fr-session-warning')!;
      expect(warning.querySelector('footer [data-fasrun-button-variant=primary]')?.textContent).toBe('立即重新登录');
      expect(warning.textContent).not.toContain('工作草稿已暂存');
      await press(warning.querySelector('footer [data-fasrun-button-variant=secondary]'));
      expect(el.querySelector('.fr-dialog.fr-session-warning')).toBeNull();
      await render('/');
      expect(get('workbench-card-machines')).toBeTruthy();
      expect(get('workbench-card-cost')).toBeTruthy();
      await click('编辑卡片');
      expect(get('workbench-edit-panel')?.querySelector('[data-fasrun-form] .hint-muted')).toBeTruthy();
      for (const label of ['取消', '恢复默认', '添加卡片']) {
        const control = el.querySelector<HTMLButtonElement>('.hb-heading button[aria-label="' + label + '"]')!;
        expect(control.querySelector('svg')).toBeTruthy();
        expect([control.style.width, control.style.height]).toEqual([
          'var(--fasrun-control-height-lg)',
          'var(--fasrun-control-height-lg)',
        ]);
        expect(control.dataset.shellTip).toBe(label);
      }
      const editor = get('home-card-editor')!;
      expect(editor.querySelector('[data-fasrun-form] .field-label')).toBeTruthy();
      expect(editor.querySelector('.hb-editor-fields .hb-submit-bar')).toBeNull();
      expect(editor.querySelector('.fr-drawer-form > .fr-form-footer.hb-submit-bar')).toBeTruthy();
      expect(editor.querySelectorAll('.fr-form-card .hb-presets button')).toHaveLength(3);
      expect(editor.querySelector('.fr-settings-list > .fr-setting-row [role="switch"]')).toBeTruthy();
      await click('执行中全宽');
      expect(get('workbench-card-running')?.dataset.wide).toBe('true');
      await click('执行中单列');
      expect(get('workbench-card-running')?.dataset.wide).toBe('false');
      await click('完成编辑');
      await accessible();
      const nav = () =>
        Array.from(el.querySelectorAll('.config-center [data-nav-item-id]'), (item) =>
          item.getAttribute('data-nav-item-id'),
        );
      act(() => {
        root.render(
          <PortalWorkbenchApp
            key={++revision}
            initialPath="/admin/team/execution-policy"
            rolePreset="org_admin"
            initialTheme={theme}
          />,
        );
      });
      const expected = nav();
      expect(expected).toHaveLength(15);
      expect(expected).toEqual(
        expect.arrayContaining([
          'portal.nav.variables',
          'portal.nav.notifications',
          'portal.nav.workflows',
          'portal.nav.ai-employees',
          'governance.nav.admin.audit',
        ]),
      );
      expect(expected).not.toContain('portal.nav.config-migration');
      expect(expected).toContain('governance.nav.admin.plugins');
      expect(expected).toContain('governance.nav.admin.security');
      expect(expected).not.toContain('insight.nav.admin.usage');
      expect(expected).not.toContain('connect.nav.admin.open-access');
      const beforeAdmin = active;
      active = {
        ...tenant,
        roles: ['org_admin'],
        teamId: 'team-a',
        permissions: [
          ...permissions,
          'member.manage',
          'budget.manage',
          'plugin.approve',
          'plugin.request',
          'policy.propose',
          'automation.manage',
          'merge.auto_rule',
          'audit.view',
          'schedule.dispatch',
          'observe.view',
        ],
      };
      await render('/works');
      const section = (label: string) =>
        [...el.querySelectorAll<HTMLButtonElement>('.works-toolbar button')].find((b) =>
          b.textContent?.startsWith(label),
        );
      await press(section('排队与调度'));
      expect(location.search).toContain('tab=queue');
      expect(el.querySelector('table[aria-label="排队与调度"]')).toBeTruthy();
      await press(section('执行链路'));
      expect(location.search).toContain('tab=traces');
      expect(el.textContent).toContain('关卡等待 P95 3 秒');
      await press(section('工作管理'));
      expect(el.querySelector('.execution-grid')).toBeNull();
      const auditStart = called.length;
      await render('/admin/audit');
      const auditCalls = called.slice(auditStart).filter((url) => url.startsWith('/api/governance/v1/audit'));
      expect(auditCalls).toHaveLength(1);
      expect(auditCalls[0]).toContain('includeSummary=true');
      expect(get('page-admin-audit')?.textContent).toContain('511');
      await render('/admin/dispatch');
      expect(el.querySelector('table[aria-label="排队与调度"]')).toBeTruthy();
      expect(get('approve-budget-release-brel_live')).toBeNull();
      active = { ...active, permissions: [...active.permissions, 'budget.release'] };
      history.replaceState(null, '', '/todos?filter=budget_release');
      await render('/todos');
      const approve = [...el.querySelectorAll('button')].find((b) => b.textContent === '批准放行');
      expect(approve, el.textContent?.slice(-480)).toBeDefined();
      await press(approve);
      expect(pendingRelease).toBe(false);
      history.replaceState(null, '', '/');
      await render('/admin/team/security-policies');
      const boundaries = get('page-admin-security-policies');
      expect(boundaries?.textContent).toContain('安全边界');
      expect(boundaries?.textContent).toContain('L2');
      expect(boundaries?.textContent).not.toMatch(/新增策略提议|提议修订|变更提议记录|提交变更提案/);
      await render('/admin/team/merge-rules');
      const init = [...el.querySelectorAll('button')].find((b) => b.textContent === '初始化团队合并规则');
      await press(init);
      expect(mergeRule).toBeTruthy();
      expect(get('page-admin-merge-rules')?.textContent).toContain('保存合并规则');
      await press(get('page-admin-merge-rules')?.querySelector<HTMLElement>('[role=combobox]'));
      await press([...el.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === '自动模式'));
      await press([...el.querySelectorAll('button')].find((b) => b.textContent === '保存合并规则'));
      expect(get('page-admin-merge-rules')?.textContent).toContain('观察记录尚未达到');
      await render('/admin/team/execution-policy');
      expect(nav()).toEqual(expected);
      expect(get('page-admin-execution-policy')?.textContent).toContain('团队最大并发数');
      expect(get('page-admin-execution-policy')?.querySelector('a[href="/admin/env-templates"]')).toBeTruthy();
      const priority = el.querySelector<HTMLInputElement>('#ep-priority')!;
      const policyRequests = called.length;
      act(() => priority.click());
      const choices = el.querySelectorAll<HTMLElement>('.fr-select-list [role=option]');
      expect([...choices].map((choice) => choice.textContent)).toEqual(['P1', 'P2', 'P3']);
      expect(choices[1]!.querySelector('.fr-select-check')).toBeTruthy();
      act(() => choices[0]!.click());
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(called.slice(policyRequests).filter((url) => url.endsWith('/execution-policy'))).toEqual([
        '/api/orchestration/v1/teams/team-a/execution-policy',
      ]);
      expect(el.querySelector('#ep-priority')).toBe(priority);
      expect(priority.value).toBe('P1');
      expect(get('toast-stack')?.textContent).toContain('团队执行策略已保存');
      expect(get('page-admin-dispatch')).toBeNull();
      expect(get('agent-entry')?.querySelector('.fr-agent-dot')?.getAttribute('data-state')).toBe('在线');
      await press(get('sidebar-notifications-btn'));
      expect(get('sidebar-notifications-btn')?.getAttribute('aria-expanded')).toBe('true');
      await press(get('sidebar-notifications-btn'));
      expect(get('desktop-sidebar')).toBeTruthy();
      expect(get('help-trigger')).toBeTruthy();
      expect(get('user-menu-trigger-sidebar')).toBeTruthy();
      expect(el.querySelector('.app-content-slot > .config-center')).toBeTruthy();
      expect(get('nav-item-connect.nav.admin.integrations')).toBeNull();

      for (const [page, level] of [
        ['/admin/budgets', 'organization'],
        ['/admin/team/budgets', 'team'],
      ] as const) {
        await render(page);
        const id = 'quota-' + level;
        await press(get('c6-edit-btn-' + id));
        const field = get('c6-limit-input-' + id) as HTMLInputElement;
        const amount = level === 'organization' ? 120 : 90;
        act(() => {
          Reflect.set(HTMLInputElement.prototype, 'value', String(amount), field);
          field.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await press(get('c6-save-btn-' + id));
        expect(savedBudgets.at(-1)).toMatchObject({
          scopeType: level,
          scopeRefId: level === 'organization' ? 'org-a' : 'team-a',
          monthlyLimit: amount,
          mode: 'warn_only',
          warnThresholdPct: 80,
        });
      }
      newTeamBudget = true;
      await render('/admin/team/budgets');
      expect(get('page-admin-budgets')?.textContent).toContain('上级组织预算上限：$500.00');
      expect(get('c6-setup-team')?.textContent).toBe('为当前团队设置预算');
      const budgetField = (key: string, value: string) => {
        const field = document.querySelector<HTMLInputElement>('[data-testid=c6-' + key + ']')!;
        act(() => {
          Reflect.set(HTMLInputElement.prototype, 'value', value, field);
          field.dispatchEvent(new Event('input', { bubbles: true }));
        });
      };
      const createButton = () => document.querySelector<HTMLButtonElement>('[data-testid=c6-create-submit]');
      await press(get('c6-setup-team'));
      budgetField('create-limit', '501');
      expect(createButton()?.disabled).toBe(true);
      budgetField('create-limit', '200');
      await press(createButton());
      expect(savedBudgets.at(-1)).toEqual({
        scopeType: 'team',
        scopeRefId: 'team-a',
        parentPolicyId: 'quota-org',
        currency: 'USD',
        monthlyLimit: 200,
        mode: 'warn_only',
        warnThresholdPct: 80,
        hardThresholdPct: 100,
      });
      expect(get('toast-stack')?.textContent).toContain('预算策略已创建');
      expect(get('c6-policy-row-created-team')?.textContent).toContain('$200.00');
      await press(get('c6-create'));
      budgetField('create-project', 'owner/orders');
      budgetField('create-limit', '201');
      expect(createButton()?.disabled).toBe(true);
      budgetField('create-limit', '100');
      await press(createButton());
      expect(savedBudgets.at(-1)).toMatchObject({
        scopeType: 'project',
        scopeRefId: 'owner/orders',
        parentPolicyId: 'created-team',
        monthlyLimit: 100,
      });
      expect(get('c6-policy-row-created-project')?.textContent).toContain('owner/orders');
      await press(get('c6-edit-btn-created-team'));
      budgetField('limit-input-created-team', '90');
      await press(get('c6-save-btn-created-team'));
      expect(get('c6-validation-error')?.textContent).toContain('不可低于');
      budgetField('limit-input-created-team', '550');
      await press(get('c6-save-btn-created-team'));
      expect(get('c6-validation-error')?.textContent).toContain('不可高于');
      budgetField('limit-input-created-team', '220');
      await press(get('c6-save-btn-created-team'));
      expect(get('c6-policy-row-created-team')?.textContent).toContain('$220.00');
      newTeamBudget = false;
      await render('/admin/members');
      expect(el.querySelector('[data-testid=page-admin-members]')?.textContent).toContain('真实成员');
      expect(el.querySelector('[data-testid=page-admin-members]')?.textContent).toContain('邀请成员');
      active = { ...active, teamId: 'team-c' };
      await render('/admin/integrations');
      expect(nav()).toContain('connect.nav.admin.integrations');
      expect(nav()).not.toContain('orchestration.nav.admin.execution-policy');
      traceFailure = true;
      await render('/admin/integrations');
      expect(get('health-trigger')).toBeNull();
      traceFailure = false;
      active = { ...beforeAdmin, teamId: null };
      await render('/admin/integrations');
      expect(get('page-admin-integrations')?.textContent).not.toContain('MCP');
      expect(el.textContent).not.toContain('星河');
      await click('新增连接器');
      for (const [provider, fields] of [
        [
          'jira',
          {
            siteUrl: 'https://example.atlassian.net',
            accountEmail: 'admin@example.test',
            projectKey: 'APP',
            token: 'offline-test',
            webhookSecret: 'test-webhook',
          },
        ],
      ] as const) {
        await press(el.querySelector('[data-provider=' + provider + ']'));
        for (const [field, value] of Object.entries(fields))
          el.querySelector<HTMLInputElement>('input[name=' + field + ']')!.value = value;
        await submit('name', provider);
        expect(called).toContain('/api/connect/v1/integrations/' + provider);
        expect(el.querySelector('[data-testid=c9-register-submit]')).toBeNull();
        await click('新增连接器');
      }
      expect(el.querySelector('[data-provider=feishu]')).toBeNull();
      await press(el.querySelector('[data-auth=pat]'));
      el.querySelector<HTMLInputElement>('input[name="token"]')!.value = 'offline-test';
      el.querySelector<HTMLInputElement>('input[name=name]')!.value = repo;
      const scope = el.querySelector<HTMLTextAreaElement>('textarea[name=repo]')!;
      scope.value = repo;
      await act(async () => {
        scope.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await Promise.resolve();
      });
      expect(el.querySelector('.connector-name')?.textContent).toBe(repo + '（GitHub）');
      await click('验证连接');
      expect(called).toContain('/api/connect/v1/integrations/int_1/verify');
      await render('/admin/open-access');
      expect(get('page-admin-open-access')).toBeTruthy();
      expect(get('c9-mcp-row-team-ide')).toBeTruthy();
      await press(get('c9-mcp-toggle-team-ide'));
      expect(mcpEnabled).toBe(true);
      await click('取消');
      expect(mcpEnabled).toBe(true);
      await press(get('c9-mcp-toggle-team-ide'));
      await click('确认停用并拒签');
      expect(get('c9-mcp-status-team-ide')?.textContent).toContain('已停用');
      await accessible();
      active = beforeAdmin;
      await render('/');
      act(() => get('help-trigger')!.click());
      await click('新手入门');
      expect(el.querySelector('.fr-intro-guide ol')?.children).toHaveLength(4);
      await click('关闭新手入门');
      await press(get('nav-item-knowledge.nav.repos'));
      expect(el.querySelector('.repo-panel .empty')?.textContent).toContain('暂无已接入的代码仓库');
      const opened = vi.spyOn(window, 'open').mockReturnValue(null);
      await press(el.querySelector('.repo-guide'));
      expect(opened).not.toHaveBeenCalled();
      expect(window.location.pathname).toBe('/admin/integrations');
      await render('/admin/integrations');
      expect(el.querySelector('.fr-dialog')).toBeNull();
      expect(get('c9-tab-integrations')).toBeTruthy();
      await click('新增连接器');
      expect(el.querySelector('[name=privateKey]')).not.toBeNull();
      await press(el.querySelector('[data-auth=pat]'));
      expect(el.querySelector('[name=token]')).not.toBeNull();
      await render('/repos');
      await click('添加仓库');
      expect(el.querySelectorAll('.repo-platforms [role=radio]')).toHaveLength(4);
      expect(el.querySelectorAll('.repo-platforms button:disabled')).toHaveLength(0);
      expect(el.querySelector<HTMLInputElement>('input[placeholder="留空自动读取，如 main"]')?.readOnly).toBe(true);
      for (const choice of [1, 2, 3, 0]) {
        const button = el.querySelectorAll<HTMLButtonElement>('.repo-platforms button')[choice]!;
        await press(button);
        expect(button.getAttribute('aria-checked')).toBe('true');
      }
      expect(el.querySelector('.repo-limit')?.textContent).toContain('如需提升请联系组织管理员');
      expect(el.querySelector('.repo-limit button')).toBeNull();
      expect(el.querySelector<HTMLInputElement>('.repo-choice input:checked')?.value).toBe('L2');
      expect(el.querySelector<HTMLInputElement>('.repo-choice input[value=L3]')?.disabled).toBe(true);
      await accessible();
      const page = get('page-repositories');
      const repoDrawer = get('repo-editor-new');
      const beforeConnect = called.length;
      await press(get('repo-save-btn-new'));
      expect(get('toast-stack')?.textContent).toContain('请输入有效的 GitHub 仓库路径');
      expect(get('repo-editor-new')).toBe(repoDrawer);
      await submit('repo', 'invalid');
      expect(el.textContent).toContain('请输入有效的 GitHub 仓库路径');
      await submit('repo', 'git@github.com:owner/other.git');
      expect(el.querySelector('.rp-bad')?.textContent).toContain('授权范围未覆盖');
      expect(el.querySelector('.repo-path small')?.textContent).toBe('SSH');
      expect(el.textContent).toContain('所选连接器未覆盖此仓库');
      expect(called.slice(beforeConnect)).toEqual([]);
      await submit('repo', 'https://github.com/' + repo + '.git');
      expect(el.querySelector('.rp-ok')?.textContent).toContain('已命中连接器授权 Scope');
      expect(get('toast-stack')?.textContent).toContain('仓库读取失败');
      expect(get('repo-editor-new')).toBe(repoDrawer);
      expect(el.querySelector<HTMLInputElement>('input[name=repo]')?.value).toBe(repo);
      expect(called.slice(beforeConnect)).toEqual(['/api/knowledge/v1/repos/connect']);
      rejectConnection = false;
      const beforeRetry = called.length;
      await press(get('repo-save-btn-new'));
      expect(called.slice(beforeRetry)).toEqual([
        '/api/knowledge/v1/repos/connect',
        '/api/knowledge/v1/repo-settings',
        '/api/knowledge/v1/fasfile',
        '/api/entry/v1/workbench-summary',
        '/api/spec/v1/repos/summary',
      ]);
      expect(get('toast-stack')?.textContent).toContain('仓库已接入，已同步 1 份规格。');
      expect(get('page-repositories')).toBe(page);
      expect(get('repo-editor-new')).toBeNull();
      expect(get('nav-badge-knowledge.nav.repos')?.textContent).toBe('1');
      expect(el.querySelector('.repo-name')?.textContent).toContain(repo);
      await press(el.querySelector<HTMLButtonElement>('.repo-name'));
      failList = true;
      await click('同步 Fasfile 与规格');
      expect(get('toast-stack')?.textContent).toContain('操作已完成，列表更新失败');
      expect(get('page-repositories')).toBe(page);
      expect(el.querySelector('.repo-name')?.textContent).toContain(repo);
      failList = false;
      await click('同步仓库 Issue');
      expect(scopedCalls.get('sync-issues')).toBe('team-a');
      expect(el.textContent).toContain('新增 1 项工作');
      await accessible();
      noSpecs = true;
      await render('/specs');
      expect(el.textContent).toContain('当前仓库尚无现行规格或尚未同步');
      await click('前往仓库同步 / 发起存量接入');
      expect(get('page-repositories')).toBeTruthy();
      noSpecs = false;
      expect(new URLSearchParams(window.location.search).get('team')).toBe('team-a');
      const originalSession = active;
      active = {
        ...active,
        scopes: {
          ...active.scopes,
          workbenchScopes: [{ ...org, teams: [...org.teams, { ...org.teams[0], teamId: 'team-b', name: '第二团队' }] }],
        },
      };
      const beforeSpecs = called.length;
      await render('/specs');
      expect(called.slice(beforeSpecs).filter((path) => path.startsWith('/api/spec/'))).toEqual([
        '/api/spec/v1/repos/summary',
        '/api/spec/v1/catalog?repo=' + encodeURIComponent(repo),
        '/api/spec/v1/drifts?repo=' + encodeURIComponent(repo),
      ]);
      expect(get('page-current-specs')?.textContent).toContain('R-orders-001');
      const filter = get('page-current-specs')?.querySelector<HTMLSelectElement>('[aria-label="团队筛选"]');
      expect(filter?.disabled).toBe(false);
      expect(filter?.value).toBe('team-a');
      await act(async () => {
        filter!.value = 'team-b';
        filter!.dispatchEvent(new Event('change', { bubbles: true }));
        await Promise.resolve();
      });
      expect(new URLSearchParams(window.location.search).get('team')).toBe('team-b');
      active = originalSession;
      window.history.replaceState(null, '', '/specs?team=team-a');
      await render('/specs');
      expect(get('toolbar-create')?.getAttribute('aria-label')).toBe('新增规格');
      await press(get('toolbar-create'));
      expect(el.querySelector('#spec-editor')).toBeTruthy();
      await press(el.querySelector('.fr-drawer-close'));
      await press(el.querySelector('.spec-tabs button:last-child'));
      expect(el.querySelector('.spec-archive')?.textContent).toContain('只读可信历史参考 · 非强制约束');
      expect(el.querySelector('.adr-row')?.textContent).toContain('按订单号去重');
      await press(el.querySelector('.spec-tabs button:first-child'));
      await press(el.querySelector('.sc-title-btn'));
      await press(el.querySelector('.drawer-tab:last-child'));
      expect(
        called.some((path) =>
          path.includes('/archived-designs?repo=' + encodeURIComponent(repo) + '&capability=orders'),
        ),
      ).toBe(true);
      expect(el.querySelector('.adr-row')?.textContent).toContain('D-7');
      await press(el.querySelector('.fr-drawer-close'));
      const previousUrl = window.location.href;
      await press(el.querySelector('.tree-pane-foot > .locate-link'));
      expect(get('page-repositories')).toBeTruthy();
      expect(new URLSearchParams(window.location.search).get('repo')).toBe(repo);
      window.history.replaceState(null, '', previousUrl);
      await render('/machines');
      await press(el.querySelector('.machines-page .row-actions-cell .btn'));
      await press(el.querySelector('.exec-id a'));
      expect(window.location.pathname).toBe('/works/detail');
      expect(Object.fromEntries(new URLSearchParams(window.location.search))).toMatchObject({
        work: 'wrk_2',
        tab: 'executions',
        run: 'run_1',
      });
      expect(el.querySelector('.wr-heading h2')?.textContent).toBe('EXE-1002-1');
      const initialRequests = called.filter((path) => path.includes('wrk_2?context=1')).length;
      expect(initialRequests).toBeGreaterThan(0);
      assistantReady = true;
      await press(get('topbar-assistant-btn'));
      expect(document.querySelector('.as-personas')?.textContent).toContain('执行排障助手');
      expect(document.querySelector('.as-personas')?.textContent).not.toContain('规格评审助手');
      expect(called.filter((path) => path.includes('wrk_2?context=1'))).toHaveLength(initialRequests);
      const draft = (message: string) =>
        act(() => {
          const field = get('assistant-prompt-input')!;
          Reflect.set(HTMLTextAreaElement.prototype, 'value', message, field);
          field.dispatchEvent(new Event('input', { bubbles: true }));
        });
      draft('采纳推荐');
      await press(get('assistant-send-btn'));
      expect(get('assistant-action-card-confirm_action')?.textContent).toContain('TDO-1066-1');
      const before = called.filter((path) => path.includes('wrk_2?context=1')).length;
      expect(get('nav-item-entry.nav.todos')?.textContent).toContain('1');
      await press(get('assistant-card-confirm-btn'));
      expect(answered).toBe(true);
      expect(get('assistant-card-status')?.textContent).toContain('陈月 经助手');
      expect(called.filter((path) => path.includes('wrk_2?context=1')).length).toBeGreaterThan(before);
      expect(get('nav-item-entry.nav.todos')?.textContent).not.toContain('1');
      draft('继续查询');
      await press(get('assistant-expand'));
      expect(get('agent-page')?.textContent).toContain('受理订单');
      expect(get('agent-history')?.textContent).toContain('管理台治理记录');
      expect(get('agent-history')?.textContent).not.toContain('不可见');
      await press(get('agent-companion'));
      expect((get('assistant-prompt-input') as HTMLTextAreaElement).value).toBe('继续查询');
      await press(get('assistant-send-btn'));
      expect(followUp).toBe('conversation-1-workbench');
      await press(get('assistant-expand'));
      await press(get('agent-history')?.querySelector('.agent-threads section button:last-child'));
      expect(get('agent-new')?.getAttribute('aria-current')).toBe('false');
      expect(get('agent-history')?.querySelector('.agent-threads button[aria-current="true"]')?.textContent).toContain(
        '管理台治理记录',
      );
      draft('查询策略');
      await press(get('assistant-send-btn'));
      expect(followUp).toBe('admin-thread-admin');
      await press(
        [...document.querySelectorAll<HTMLElement>('[data-testid="assistant-source-link"]')].find((link) =>
          link.textContent?.includes('知识引用'),
        ),
      );
      expect(el.querySelector('#tab-guidelines')?.getAttribute('aria-selected')).toBe('true');
      expect(document.body.textContent).toContain('核对订单的验收标准');
      pending = true;
      assistantReady = false;

      window.history.replaceState(null, '', previousUrl);
      active = { ...originalSession, roles: ['budget_admin'], permissions: ['work.view', 'cost.view'] };
      await render('/insights/costs');
      expect(el.textContent).toContain('团队汇总');
      expect(el.textContent).not.toContain('当前账号无权查看用量洞察');
      active = { ...originalSession, permissions: [...permissions, 'knowledge.edit'] };
      await render('/knowledge');
      scopedCalls.delete('work-create-options');
      await press(get('toolbar-create'));
      expect(scopedCalls.get('work-create-options')).toBe('team-a');
      active = originalSession;
      await render('/knowledge');
      expect(get('page-knowledge-processes')?.textContent).toContain('需组织级知识编辑权限');
      expect(get('toolbar-create')).toBeNull();
      expect(el.querySelector('#tab-fasfile')).toBeNull();
      await press(el.querySelector('.simulate-route'));
      expect(el.querySelector('.route-simulator')).toBeTruthy();
      await press(el.querySelector('.fr-dialog-close'));
      expect(el.querySelector('.knowledge-sections[data-fasrun-page-tabs]')).toBeNull();
      await press(el.querySelector('.knowledge-sections button:last-child'));
      expect(el.querySelector('#tab-processes')).toBeNull();
      expect(el.querySelector('.simulate-route')).toBeNull();
      expect(el.querySelector('#tab-guidelines')?.getAttribute('aria-selected')).toBe('true');
      await press(el.querySelector('#tab-fasfile'));
      expect(el.querySelector('#tab-fasfile')?.getAttribute('aria-selected')).toBe('true');
      await press(el.querySelector('.open-repo'));
      expect(get('page-repositories')).toBeTruthy();
      expect(new URLSearchParams(window.location.search).get('repo')).toBe(repo);
      expect(el.querySelector('[role="dialog"]')?.textContent).toContain(repo);
      window.history.replaceState(null, '', previousUrl);
      const beforeReview = active;
      active = { ...active, roles: ['org_admin'], permissions: [...permissions, 'plugin.approve', 'plugin.request'] };
      todoKind = 'plugin_review';
      await render('/todos');
      await press(el.querySelector('.ib-evidence button'));
      expect(opened).not.toHaveBeenCalled();
      expect(get('page-admin-plugins')).toBeTruthy();
      active = { ...active, teamId: null };
      await render('/admin/adapters');
      expect(get('page-admin-plugins')).toBeTruthy();
      active = beforeReview;
      todoKind = 'waiting_input';
      window.history.replaceState(null, '', previousUrl);
      await render('/todos');
      expect(get('page-todo-inbox')?.textContent).toContain('确认订单受理');
      expect(el.querySelector('.ib-capacity')?.textContent).toContain('团队待决定 8 / 10');
      expect(el.querySelector('.ib-evidence')?.textContent).toContain('EXE-1002-1');
      const calls = called.filter((url) => url.includes('context=1')).length;
      await press(el.querySelector('.ib-buttons [title="工作上下文"]'));
      expect(el.querySelector('.fr-drawer')?.textContent).toContain('EXE-1002-1');
      expect(called.filter((url) => url.includes('context=1'))).toHaveLength(calls);
      await press(el.querySelector('.fr-drawer-close'));
      expect(get('topbar-notifications-btn')).toBeNull();
      await press(get('sidebar-notifications-btn'));
      const drawer = get('notifications-drawer')!;
      expect(drawer.querySelector('nav')).toBeNull();
      const lastNotificationQuery = () => called.findLast((url) => url.includes('/entry/v1/notifications?'));
      expect(lastNotificationQuery()).toContain('unreadOnly=true');
      expect(get('notification-tab-all')?.querySelector('span')?.textContent).toBe('2');
      expect(drawer.querySelectorAll('article')).toHaveLength(2);
      expect(get('notification-tab-work')?.querySelector('span')?.textContent).toBe('1');
      await press(get('notification-tab-resource'));
      expect(drawer.querySelectorAll('article')).toHaveLength(1);
      expect(drawer.textContent).toContain('订单更新 n2');
      await press(get('notification-tab-all'));
      expect(drawer.textContent).not.toMatch(/外部组织私信|其他收件人/);
      expect(drawer.querySelectorAll('article[data-unread=true]')).toHaveLength(2);
      await press(drawer.querySelector<HTMLElement>('.fr-read-all'));
      expect(drawer.querySelectorAll('article[data-unread=true]')).toHaveLength(2);
      expect(get('sidebar-notifications-btn')?.getAttribute('aria-label')).toContain('2 条未读');
      failRead = false;
      await press(drawer.querySelector<HTMLElement>('.fr-read-all'));
      expect(drawer.querySelectorAll('article[data-unread=true]')).toHaveLength(0);
      expect(drawer.querySelectorAll('article')).toHaveLength(0);
      expect(drawer.querySelector('.fr-notice-empty[role=status]')?.textContent).toBe('暂无未读通知');
      expect(get('notification-tab-all')?.querySelector('span')?.textContent).toBe('0');
      expect(called.filter((url) => url.endsWith('/notifications/read-all'))).toHaveLength(2);
      await press([...get('toast-stack')!.querySelectorAll('button')].find((button) => button.textContent === '撤销'));
      expect(drawer.querySelectorAll('article[data-unread=true]')).toHaveLength(2);
      expect(called.filter((url) => url.endsWith('/notifications/unread'))).toHaveLength(1);
      notices[0]!.readAt = new Date().toISOString();
      await act(async () => {
        expect(streams.size).toBe(1);
        for (const stream of streams) stream.dispatchEvent(new Event('notification.created'));
        await new Promise((resolve) => setTimeout(resolve, 240));
      });
      expect(get('sidebar-unread-badge')?.textContent).toBe('1');
      expect(drawer.querySelectorAll('article')).toHaveLength(1);
      expect(drawer.querySelector('.notice-unread')).toBeNull();
      await press(drawer.querySelector<HTMLElement>('.fr-notice-link .notice-body'));
      expect(called.filter((url) => url.endsWith('/notifications/n2/read'))).toHaveLength(1);
      expect(notices[1]?.readAt).toBeTruthy();
      expect(get('notifications-drawer')).toBeNull();
      expect(get('page-member-machines')).toBeTruthy();
      expect(new URLSearchParams(window.location.search).get('node')).toBe('NOD-002');
      expect(get('sidebar-unread-badge')).toBeNull();
      await press(get('sidebar-notifications-btn'));
      expect(get('notifications-drawer')?.querySelectorAll('article')).toHaveLength(0);
      await press(get('view-all-notifications'));
      expect(get('notifications-drawer')).toBeNull();
      expect(el.querySelector('.notifications-heading h1')?.textContent).toBe('通知');
      expect(get('sidebar-notifications-btn')?.getAttribute('aria-current')).toBe('page');
      expect(get('sidebar-notifications-btn')?.classList.contains('active')).toBe(true);
      expect(get('page-notifications')?.querySelector('[aria-label="通知范围"]')).toBeNull();
      await press(get('sidebar-notifications-btn'));
      expect(get('notifications-drawer')).toBeNull();
      expect(lastNotificationQuery()).not.toContain('unreadOnly=true');
      expect(get('page-notifications')?.textContent).toContain('订单更新 n1');
      expect(get('page-notifications')?.textContent).not.toContain('第二组');
      expect(get('page-notifications')?.textContent).not.toMatch(/外部组织私信|其他收件人/);
      expect(get('sidebar-notifications-btn')?.getAttribute('aria-label')).toContain('0 条未读');
      await press(get('notif-save-n1'));
      await render('/notifications');
      expect(get('notif-save-n1')?.textContent).toBe('取消收藏');
      await press(get('notif-archive-n1'));
      expect(get('notification-item-n1')).toBeNull();
      const chooseFilter = async (label: string) => {
        await press(el.querySelector<HTMLElement>('[aria-label="通知筛选"][role="combobox"]'));
        await press(
          Array.from(el.querySelectorAll<HTMLElement>('[role=option]')).find((o) => o.textContent?.startsWith(label)),
        );
      };
      await chooseFilter('已归档');
      expect(called.some((url) => url.includes('archivedOnly=true'))).toBe(true);
      expect(get('notification-item-n2')).toBeNull();
      expect(get('mark-all-notifications-read')).toBeNull();
      await press(get('notif-restore-n1'));
      expect(get('page-notifications')?.textContent).toContain('暂无归档通知');
      await chooseFilter('已收藏');
      expect(get('notif-save-n1')?.textContent).toBe('取消收藏');
      await chooseFilter('全部通知');
      await press(get('notif-save-n1'));
      expect(get('notif-save-n1')?.textContent).toBe('收藏');
      await accessible();
      window.history.replaceState(null, '', '/admin/integrations?open=alert&team=team-a&org=org-a');
      await render('/admin/integrations');
      expect(location.search).toBe('?org=org-a');
      expect(el.querySelector<HTMLInputElement>('form [name=repo]')?.value).toBe(repo);
      await click('随机生成密钥');
      await submit('name', '组织监控');
      expect(called).toContain('/api/connect/v1/integrations/alert');
      expect(get('integration-registration')).toBeNull();
      for (const kind of ['spec_review', 'acceptance', 'code_review', 'merge_approval']) {
        todoKind = kind;
        pending = true;
        await render('/works');
        await press(el.querySelector<HTMLElement>('.wl-title'));
        await press(get('open-full-work-detail-btn'));
        if (kind !== 'spec_review') await press(el.querySelector<HTMLElement>('.wd-tabs [role=tab]:nth-child(4)'));
        const approve = el.querySelector<HTMLButtonElement>('.wi-notices:not([hidden]) .wi-question button');
        expect(approve?.textContent).toBe('批准');
        await press(approve);
        expect(pending).toBe(false);
        expect(el.querySelector('.wi-question')).toBeNull();
      }
      todoKind = 'waiting_input';
      pending = true;
      anotherPage = true;
      const beforeWorkTabs = window.location.href;
      window.history.replaceState(null, '', '/works');
      await render('/works');
      const workToolbar = get('works-toolbar')!;
      expect(workToolbar.contains(get('work-filter-proactive'))).toBe(true);
      expect(workToolbar.querySelector('[data-fasrun-page-tabs]')).toBeNull();
      expect(workToolbar.querySelector('button.works-toolbar-current')).toBe(get('work-section-list'));
      expect(get('work-filter-proactive')?.textContent).toBe('主动发现');
      expect(get('page-work-list')?.querySelector('[data-testid=work-filter-proactive]')).toBeNull();
      await press(get('work-filter-executing'));
      await press(get('work-filter-proactive'));
      expect(workToolbar.querySelector('button.works-toolbar-current[aria-current=page]')).toBe(
        get('work-filter-proactive'),
      );
      expect(get('work-filter-proactive')?.textContent).toBe('主动发现');
      expect(el.querySelector('.pw-discovery .wl-tabs[data-fasrun-page-tabs]')).toBeTruthy();
      expect(new URLSearchParams(location.search).get('tab')).toBe('proactive');
      expect(el.querySelector('.pw-discovery')).toBeTruthy();
      expect(el.querySelector('.pw-discovery .wl-tabs')?.textContent).toBe('观察记录0');
      expect(el.querySelectorAll('.pw-discovery > .wl-left thead th')).toHaveLength(6);
      expect(el.querySelectorAll('.pw-discovery > .pw-stats thead th')).toHaveLength(2);
      expect(el.querySelectorAll('.pw-discovery > .pw-stats tbody tr')).toHaveLength(5);
      expect(el.querySelector('.pw-discovery .wl-empty .wl-emblem svg')).toBeTruthy();
      expect(el.querySelector('.pw-discovery .wl-empty p')?.textContent).toContain('外部事件命中主动规则');
      expect(el.querySelector('.pw-discovery footer')?.textContent).toContain('显示 0 项');
      expect(get('work-filter-executing')).toBeNull();
      await press(get('work-section-list'));
      expect(workToolbar.querySelector('[aria-current=page]')?.textContent).toBe('工作管理');
      expect(get('work-filter-executing')?.getAttribute('aria-pressed')).toBe('true');
      expect(new URLSearchParams(location.search).get('tab')).toBe('executing');
      await press(get('work-filter-all'));
      window.history.replaceState(null, '', beforeWorkTabs);
      const searchWorks = (value: string) =>
        act(() => {
          const input = get('work-list-search')!;
          Reflect.set(HTMLInputElement.prototype, 'value', value, input);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
      const filterButton = (text: string) =>
        [...el.querySelectorAll<HTMLButtonElement>('.wl-left button')].find((node) => node.textContent === text)!;
      await press(filterButton('筛选条件'));
      act(() => {
        const input = el.querySelector<HTMLInputElement>('.fr-view-filter input[aria-label="值 1"]')!;
        Reflect.set(HTMLInputElement.prototype, 'value', 'cancelled', input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await press(filterButton('应用条件'));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 350));
      });
      expect(get('work-row-WRK-1066')).toBeFalsy();
      expect(get('page-work-list')?.textContent).toContain('当前批次暂无匹配的工作项');
      await press(filterButton('已扫描一批数据，继续加载更多匹配'));
      expect(get('work-row-WRK-9999')).toBeTruthy();
      expect(called.some((url) => url.includes('filterAst=') && url.includes('cursor=older'))).toBe(true);
      act(() => {
        const input = el.querySelector<HTMLInputElement>('.fr-view-filter input[aria-label="值 1"]')!;
        Reflect.set(HTMLInputElement.prototype, 'value', 'unmatched', input);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await press(filterButton('应用条件'));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 350));
      });
      expect(called.some((url) => url.includes('filterAst=') && url.includes('unmatched'))).toBe(true);
      expect(get('page-work-list')?.textContent).not.toContain('当前批次暂无匹配的工作项');
      expect(filterButton('已扫描一批数据，继续加载更多匹配')).toBeUndefined();
      await press(filterButton('全部（默认）'));
      await press(filterButton('筛选条件'));
      searchWorks('WRK-9999');
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 350));
      });
      expect(get('work-row-WRK-9999')).toBeTruthy();
      expect(called.some((url) => url.endsWith('/works?summary=1&q=WRK-9999'))).toBe(true);
      searchWorks('');
      expect(get('work-row-WRK-9999')).toBeFalsy();
      await press(
        [...el.querySelectorAll('.wl-grid footer button')].find(
          (b) => b.textContent === '加载更多',
        ) as HTMLButtonElement,
      );
      const older = get('work-row-WRK-9999');
      expect(older?.querySelector('.wl-source')?.textContent).toBe('定时规则');
      expect(older?.querySelector('.wl-fail')).toBeNull();
      expect(el.querySelectorAll('[data-testid=work-row-WRK-1066]')).toHaveLength(1);
      anotherPage = false;
      await press(
        [...el.querySelectorAll('.wl-left header button')].find((b) => b.textContent === '刷新') as HTMLButtonElement,
      );
      expect(get('work-row-WRK-9999')).toBeFalsy();
      expect(el.textContent).toContain('修复订单校验');
      expect(get('work-list-search')).toBeTruthy();
      expect(el.querySelector('.wl-heading')?.textContent).toBe('我的工作');
      expect(el.querySelector('[data-fasrun-page-actions] > .wl-new')?.getAttribute('data-fasrun-button-variant')).toBe(
        'primary',
      );
      expect(get('work-list-search')?.closest('[data-fasrun-page-actions]')).toBeNull();
      expect(el.querySelector('.wl-view + .wl-sort')).toBeTruthy();
      expect(el.querySelector('.wl-view [role=combobox]')?.textContent).toBe('分组');
      const originalList = el.querySelector('.wl-grid');
      const listLoads = () => called.filter((url) => url.endsWith('/works?summary=1')).length;
      const loadsBeforeDrawer = listLoads();
      expect(loadsBeforeDrawer).toBeGreaterThan(0);
      await press(el.querySelector<HTMLElement>('.wl-title'));
      expect(el.querySelector('.fr-drawer .wl-preview')).toBeTruthy();
      expect(el.querySelector('.wi-top code')?.textContent).toBe('WRK-1066');
      const inspector = el.querySelector('.fr-drawer');
      await press(get('open-full-work-detail-btn'));
      expect(el.querySelector('.fr-drawer')).toBe(inspector);
      expect(el.querySelectorAll('.wi-side .wi-progress li')).toHaveLength(8);
      await press(el.querySelector<HTMLElement>('.wd-tabs [role=tab]:nth-child(3)'));
      expect(window.location.search).toContain('work=wrk_2&tab=executions');
      expect(el.textContent).toContain('自动探索记录暂时不可用');
      await press(el.querySelector<HTMLElement>('.wi-run-link'));
      expect(new URLSearchParams(window.location.search).get('run')).toBe('run_1');
      await press(el.querySelector<HTMLElement>('.wd-tabs [role=tab]:nth-child(5)'));
      expect(new URLSearchParams(window.location.search).has('run')).toBe(false);
      expect(new URLSearchParams(window.location.search).get('tab')).toBe('activity');
      await press(el.querySelector<HTMLElement>('.wi-foot button'));
      await press(get('open-full-work-detail-btn'));
      expect(get('work-tab-activity')).toBeTruthy();
      await press(el.querySelector<HTMLElement>('.wi-foot button'));
      expect(el.querySelector('.fr-drawer')).toBe(inspector);
      expect(el.querySelector('.wl-preview')).toBeTruthy();
      await press(el.querySelector<HTMLElement>('.fr-drawer-close'));
      const list = el.querySelector('.wl-grid');
      expect(list).toBeTruthy();
      expect(list).toBe(originalList);
      await press(get('topbar-create-work'));
      expect(get('page-create-work')).toBeTruthy();
      expect(el.querySelector('.wl-grid')).toBe(list);
      await press(el.querySelector<HTMLElement>('[aria-label="关闭发起工作"]'));
      expect(get('page-create-work')).toBeFalsy();
      expect(el.querySelector('.wl-grid')).toBe(list);
      const keyDown = async (key: string, init: KeyboardEventInit = {}) => {
        await act(async () => {
          await Promise.resolve();
          (document.activeElement ?? window).dispatchEvent(
            new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
          );
        });
      };
      await keyDown('?');
      const shortcutKeys = (label: string) => {
        const row = [...document.querySelectorAll('.fr-shortcut-list dt')].find((dt) => dt.textContent === label);
        return [...row!.nextElementSibling!.querySelectorAll('kbd')].map((key) => key.textContent);
      };
      expect(shortcutKeys('快捷发起工作')).toEqual(['C']);
      expect(shortcutKeys('在快捷弹窗中提交')).toEqual(['⌘', 'Ctrl', 'Enter']);
      await keyDown('Escape');
      const wouldWarnOnLeave = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
      await press(get('topbar-create-work'));
      await press(el.querySelector<HTMLElement>('.composer-quick .wc-link'));
      expect(wouldWarnOnLeave()).toBe(false);
      await press(get('create-work-level-standard'));
      expect(wouldWarnOnLeave()).toBe(false);
      const toggleOverride = () => press(el.querySelector<HTMLElement>('.wc-single-toggle input'));
      await toggleOverride();
      expect(wouldWarnOnLeave()).toBe(true);
      await toggleOverride();
      expect(wouldWarnOnLeave()).toBe(false);
      await press(el.querySelector<HTMLElement>('[aria-label=来源] button:nth-child(3)'));
      expect(el.textContent).toContain('当前团队和仓库暂无本人可关联的授权对话');
      expect(el.querySelector('.wc-source-primary kbd')?.textContent).toBe('⌘J');
      await press([...el.querySelectorAll('button')].find((b) => b.textContent === '刷新对话列表'));
      expect(el.textContent).toContain('切回站内直提');
      expect(wouldWarnOnLeave()).toBe(false);
      await press(el.querySelector<HTMLElement>('.wc-page-title button'));
      expect(get('shell-confirm')).toBeFalsy();
      await keyDown('c', { isComposing: true });
      expect(el.querySelector('.composer-quick')).toBeNull();
      await keyDown('c');
      expect(el.querySelector('.composer-quick')).toBeTruthy();
      await keyDown('Escape');
      expect(el.querySelector('.composer-quick')).toBeNull();
      await keyDown('k', { metaKey: true });
      expect(get('cmd-full-create-work')?.textContent).toContain('完整新建工作');
      expect(get('cmd-create-work')?.textContent).toContain('快捷发起工作');
      await press(get('cmd-create-work'));
      const quickTitle = get('create-work-title') as HTMLInputElement;
      expect(document.activeElement).toBe(quickTitle);
      act(() => {
        Reflect.set(HTMLInputElement.prototype, 'value', '展开后沿用标题', quickTitle);
        quickTitle.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await keyDown('Escape');
      expect(el.querySelectorAll('[data-testid=shell-confirm] footer button')).toHaveLength(3);
      await click('保留草稿并离开');
      await press(get('topbar-create-work'));
      expect(el.querySelector('.wc-restored')?.textContent).toContain('已恢复上次草稿');
      expect((get('create-work-title') as HTMLInputElement).value).toBe('展开后沿用标题');
      await press(el.querySelector<HTMLElement>('.composer-quick .wc-link'));
      expect(el.querySelector('.composer-wizard')).toBeTruthy();
      expect(el.querySelector('.wc-carried')?.textContent).toContain('已带入草稿 · 重置');
      expect(wouldWarnOnLeave()).toBe(true);
      expect((get('create-work-title') as HTMLInputElement).value).toBe('展开后沿用标题');
      await press(el.querySelector<HTMLElement>('.wc-page-title button'));
      expect(get('shell-confirm')?.textContent).toContain('离开新建工作向导？');
      await click('继续编辑');
      const goal = get('create-work-goal') as HTMLTextAreaElement;
      act(() => {
        Reflect.set(HTMLTextAreaElement.prototype, 'value', '- [ ] 保留验收条件', goal);
        goal.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await press(el.querySelector<HTMLElement>('.md-modes button:nth-child(2)'));
      await press(el.querySelector<HTMLElement>('.md-preview input'));
      await press(el.querySelector<HTMLElement>('.wc-page-title button'));
      await click('保留草稿并离开');
      expect(el.querySelector('.wl-grid')).toBe(list);
      await click('新建工作');
      expect((get('create-work-title') as HTMLInputElement).value).toBe('展开后沿用标题');
      expect((get('create-work-goal') as HTMLTextAreaElement).value).toBe('- [x] 保留验收条件');
      expect(el.querySelector('.wc-carried')?.textContent).toContain('已带入草稿');
      await press(el.querySelector<HTMLElement>('.wc-page-title button'));
      await click('放弃并离开');
      expect(el.querySelector('.wl-grid')).toBe(list);
      expect(listLoads()).toBe(loadsBeforeDrawer);
      const beforeTick = called.length;
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        await Promise.resolve();
      });
      expect(listLoads()).toBe(loadsBeforeDrawer + 1);
      expect(called.slice(beforeTick).some((url) => url.endsWith('/me/scopes'))).toBe(false);
      expect(el.querySelector('.wl-grid')).toBe(list);
      await click('新建工作');
      expect(get('page-create-work')).toBeTruthy();
      expect((get('create-work-goal') as HTMLTextAreaElement).value).toBe('');
      expect(get('page-create-work')?.querySelector('h1')?.textContent).toBe('新建工作');
      expect(get('page-create-work')?.textContent).toContain('返回我的工作');
      expect(get('page-create-work')?.querySelector('h3')?.textContent).toBe('来源与第三方接入');
      expect(get('page-create-work')?.querySelector('.wc-summary')).toBeTruthy();
      expect(get('page-create-work')?.querySelectorAll('.step-card')).toHaveLength(5);
      expect(get('create-work-submit')?.textContent).toBe('确认发起工作');
      expect(get('create-work-title')?.hasAttribute('required')).toBe(true);
      expect(get('create-work-repo')?.getAttribute('role')).toBe('combobox');
      expect(get('create-work-process')?.getAttribute('aria-label')).toBe('工作流');
      expect(el.querySelector('.wc-delivery-options')?.children).toHaveLength(3);
      expect(get('create-work-process')?.getAttribute('role')).toBe('combobox');
      expect(el.querySelector('.wl-grid')).toBe(list);
      await press(el.querySelector<HTMLElement>('.wc-page-title button'));
      expect(get('page-create-work')).toBeFalsy();
      expect(el.querySelector('.wl-grid')).toBe(list);
      await click('新建工作');
      await press(el.querySelector<HTMLElement>('[aria-label=来源] button:last-child'));
      const previewKey = el.querySelector('.wc-rule-info span:last-child strong')?.textContent;
      expect(previewKey).toBeTruthy();
      const preference = preferenceKey(active) + '.quick.';
      const repoKey = preference + 'repo.' + repos.find((r) => r.repo === repo)!.teamId;
      localStorage.removeItem(repoKey);
      localStorage.removeItem(preference + 'callMode');
      await submit('title', '确认订单状态');
      expect((get('create-work-title') as HTMLInputElement).value).toBe('确认订单状态');
      await submit('title', '确认订单状态');
      expect(wouldWarnOnLeave()).toBe(false);
      expect(workKeys[0]).toBe(previewKey);
      expect(localStorage.getItem(repoKey)).toBe(repo);
      expect(localStorage.getItem(preference + 'callMode')).toBe('team_api');
      expect(workKeys).toEqual([workKeys[0], workKeys[0]]);
      expect(el.querySelector('.wl-grid')).toBe(list);
      expect(get('page-work-detail')?.textContent).toContain('auth_1');
      expect(el.querySelector('.wi-heading dd')?.textContent).toBe(active.user.name + ' · 触发人');
      expect(el.querySelector('.wi-side')?.textContent).not.toContain('组织管理员');
      await press(get('edit-work-btn'));
      expect(el.querySelector('.wc-edit-label')?.textContent).toBe('编辑工作');
      expect(el.querySelector('.composer-edit .wc-lock')?.textContent).toContain('仅可修改标题与说明');
      expect((get('create-work-title') as HTMLInputElement).value).toBe('确认订单状态');
      expect((get('create-work-goal') as HTMLTextAreaElement).value).toBe('核对订单');
      expect(get('create-work-submit')).toBeNull();
      await press(get('edit-work-form')?.querySelector('button[type="button"]'));
      expect(get('edit-work-form')).toBeNull();
      await press(get('edit-work-btn'));
      await submit('title', '未提交的修改');
      expect((get('create-work-title') as HTMLInputElement).value).toBe('未提交的修改');
      await press(get('edit-work-form')?.querySelector('button[type="button"]'));
      await press(
        [...el.querySelectorAll<HTMLButtonElement>('.fr-dialog button')].find((b) => b.textContent === '放弃并离开'),
      );
      await press(get('edit-work-btn'));
      expect((get('create-work-goal') as HTMLTextAreaElement).value).toBe('核对最新订单');
      await submit('title', '确认订单状态（更新）');
      expect(get('edit-work-form')).toBeNull();
      expect(workKeys).toHaveLength(2);
      expect(el.querySelector('.wi-heading h2')?.textContent).toBe('确认订单状态（更新）');
      await press(el.querySelectorAll<HTMLElement>('.wd-tabs [role=tab]')[2]);
      await press(el.querySelector('.wi-run-link'));
      expect(el.querySelector('.wr-heading h2')?.textContent).toBe('EXE-1002-1');
      expect(el.querySelector('.wr-heading .wi-top .wr-copy')?.textContent).toBe('EXE-1002-1');
      for (const selector of ['.wr-heading .wi-status', '.wr-topbar .wi-run-status']) {
        expect(el.querySelector(selector)?.textContent).toBe('已取消');
      }
      expect(el.querySelector('.wr-body .wi-progress, .wr-body .wd-checks')).toBeNull();
      expect(el.querySelector('.wr-body .wi-side details')).toBeNull();
      expect(el.querySelector('.wr-changes h3')?.textContent).toBe('提交与改动文件');
      expect(el.querySelector('.wr-intro')?.textContent).toContain('Codexv0.42.0· 模型未上报');
      expect(el.querySelector('.wr-heading .wr-crumb')?.textContent).toBe('执行列表');
      expect(el.querySelector('.wr-body .wi-side')?.textContent).toContain('runner-orders');
      expect(el.querySelector('.wr-body .wr-stats:nth-child(2)')?.textContent).toContain('NOD-001');
      expect(el.querySelector('.wr-usage')?.textContent).toBe('本机订阅 · — tokens');
      await render('/works');
      expect(el.textContent).toContain('确认订单状态');
      expect(get('work-row-WRK-1002')?.querySelector('.wl-key')?.textContent).toBe('WRK-1002');
      expect(get('work-row-WRK-1066')?.querySelector('.wl-key')?.textContent).toBe('WRK-1066');
      expect(el.textContent).not.toContain('WRK-—');
      expect(called).toContain('/api/connect/v1/integrations/int_1/sync-issues');
      const originalGrid = el.querySelector('.wl-grid');
      await press(get('topbar-create-work'));
      await press(el.querySelector<HTMLInputElement>('.composer-quick .wc-actions input[type=checkbox]'));
      expect(get('create-work-process')?.textContent).toContain('自动匹配');
      await press(get('create-work-process'));
      await press(
        [...el.querySelectorAll<HTMLElement>('[role=option]')].find((o) =>
          o.textContent?.includes('自举研发（双执行器）'),
        ),
      );
      expect(get('create-work-process')?.textContent).toContain('自举研发');
      const continuousTitle = get('create-work-title') as HTMLInputElement;
      act(() => {
        continuousTitle.focus();
        Reflect.set(HTMLInputElement.prototype, 'value', '连续发起一', continuousTitle);
        continuousTitle.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await keyDown('Enter', { metaKey: true });
      expect(get('toast-stack')?.textContent).toContain('查看工作 ↗');
      expect((get('create-work-title') as HTMLInputElement).value).toBe('');
      await press(el.querySelector<HTMLInputElement>('.composer-quick .wc-actions input[type=checkbox]'));
      await submit('title', '连续发起二');
      expect(workKeys).toHaveLength(4);
      expect(new Set(workKeys).size).toBe(3);
      expect(get('toast-stack')?.textContent).toContain('查看工作');
      expect(el.querySelector('.composer-quick')).toBeNull();
      expect(el.querySelector('.wl-grid')).toBe(originalGrid);
      const original = works.find((w) => w.id === 'wrk_1')!;
      for (const status of ['completed', 'cancelled']) {
        Object.assign(original, {
          status,
          workType: 'maintenance',
          launch: {
            specLevel: 'standard',
            endMode: 'open_pr',
            placement: { nodeId: 'old' },
            branch: 'historic',
            reference: { kind: 'ticket', id: 'old_ticket' },
          },
        });
        await render('/works');
        const alerts = get('global-workbench-alert-banner')?.textContent;
        expect(alerts).toContain('近 24 小时有 7 项执行失败');
        expect(alerts).not.toContain('漂移');
        const row = get('work-row-WRK-1002')!;
        await press(row.querySelector('.wl-dots'));
        const archivedEdit = el.querySelector<HTMLButtonElement>('button[title="已结束的工作已封存，不可编辑"]');
        expect(archivedEdit?.disabled).toBe(true);
        expect(el.querySelector('.wl-pop')?.textContent).toContain('复制并新建工作');
        await press(row.querySelector('.wl-key'));
        expect(get('edit-work-btn')).toBeNull();
        expect(el.querySelector('.wd-snapshot')?.textContent).toContain('历史配置快照');
        expect(el.querySelectorAll('.wd-snapshot dt')).toHaveLength(5);
        expect(get('copy-work-btn')).toBeTruthy();
      }
      await press(get('copy-work-btn'));
      expect(el.querySelector('.composer-wizard')).toBeTruthy();
      expect((get('create-work-title') as HTMLInputElement).value).toBe('确认订单状态（更新）');
      expect((get('create-work-goal') as HTMLTextAreaElement).value).toBe('核对最新订单');
      expect(workKeys).toHaveLength(4);
      await press(get('create-work-submit'));
      expect(workKeys).toHaveLength(5);
      expect(new Set(workKeys).size).toBe(4);
      Object.assign(original, { status: 'front_running' });
      const welcomeKey = 'fasrun.welcome.' + JSON.stringify([active.orgId, active.user.memberId]);
      localStorage.removeItem(welcomeKey);
      await render('/');
      expect(get('kpi-running-value')?.textContent).toBe('1');
      const banner = get('global-workbench-alert-banner');
      expect(banner?.parentElement?.classList.contains('fr-body')).toBe(true);
      expect(banner?.textContent).toContain('近 24 小时有 7 项执行失败');
      expect(banner?.textContent).not.toContain('漂移');
      expect(banner?.textContent).toContain('团队待办队列已达上限 80%');
      expect(el.querySelector('.fr-intro')).toBeNull();
      expect(localStorage.getItem(welcomeKey)).toBeNull();
      expect(get('workbench-card-running')?.textContent).toContain('修复订单校验');
      for (const name of ['runner-orders', '节点维护人', '排空中', '1/3', 'NOD-001'])
        expect(get('workbench-card-machines')?.textContent).toContain(name);
      for (const name of ['EXE-1066-1', 'NOD-001', 'codex', 'gpt-5-codex', '个人订阅'])
        expect(get('workbench-card-running')?.textContent).toContain(name);
      expect(get('workbench-card-connected_repos')?.textContent).toContain('现行规格 7');
      expect(get('workbench-card-cost')?.textContent).toContain('12 次调用 · 不计金额');
      expect(get('workbench-card-cost')?.textContent).toContain('47%');
      await press(get('home-quick-create'));
      expect(el.querySelector('.composer-quick')).toBeTruthy();
      await press(el.querySelector<HTMLElement>('[aria-label="关闭发起工作"]'));
      expect(get('workbench-card-cost')?.textContent).toContain('$3.25');
      expect(get('kpi-pending-todos-value')?.textContent).toBe('1');
      await accessible();
      expect(get('nav-badge-orchestration.nav.works')?.textContent).toBe('2');
      expect(get('nav-badge-knowledge.nav.repos')?.textContent).toBe('1');
      expect(get('nav-badge-spec.nav.current')?.textContent).toBe('1');
      expect(get('nav-badge-entry.nav.todos')?.textContent).toBe('1');
      expect(get('quota-trigger')).toBeNull();
      expect(el.querySelector('.hb-online')?.textContent).toContain('1/1 节点在线');
      expect(get('workbench-count-definition')?.textContent).toContain('核心研发组');
      expect(get('user-menu-trigger-sidebar')?.closest('.sidebar-footer')).toBeTruthy();
      await click('含在跑列 1');
      expect(el.querySelectorAll('.hb-lane')).toHaveLength(4);
      expect(get('kpi-pending-todos-value')?.textContent).toBe('1');
      await click('回复与详情');
      const reply = get('home-decision-drawer')!.querySelector('textarea')!;
      act(() => {
        Reflect.set(HTMLTextAreaElement.prototype, 'value', '保留订单备注', reply);
        reply.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await click('提交回复');
      expect(reply.value).toBe('保留订单备注');
      expect(get('toast-stack')?.textContent).toContain('请求失败');
      expect(get('home-decision-drawer')?.querySelector('[role=alert]')).toBeNull();
      await click('关闭待办详情');
      await click('采用推荐 A');
      expect(get('kpi-pending-todos-value')?.textContent).toBe('0');
      nodeOwner = '组织管理员';
      await render('/');
      expect(get('workbench-card-machines')?.textContent).toContain('陈月');
      expect(get('workbench-card-machines')?.textContent).not.toContain(nodeOwner);
      expect(get('home-todo-item-td1')).toBeNull();
      expect(get('nav-badge-entry.nav.todos')?.textContent).toBe('0');
      await act(async () => {
        get('nav-item-environment.nav.machines')!.click();
        await Promise.resolve();
      });
      expect(get('page-member-machines')?.textContent).toContain('runner-orders');
      expect(get('page-member-machines')?.textContent).not.toContain('调度匹配预检');
      for (const label of ['排空中', 'Codex 1', '1/3', '3/23', '共享 2 个团队'])
        expect(get('page-member-machines')?.textContent).toContain(label);
      for (const page of ['analytics', 'costs', 'activity']) {
        await act(async () => {
          get('nav-item-insight.nav.workbench.' + page)!.click();
          await Promise.resolve();
        });
        expect(called.some((url) => url.startsWith('/api/insight/v1/me/' + page + '?'))).toBe(true);
      }
      pending = true;
      conflict = true;
      await render('/todos');
      await press(get('todo-adopt-btn-td1'));
      await press(get('todo-submit-btn-td1'));
      expect(el.querySelector('.ib-conflict')?.textContent).toContain('已由 陈默 在 飞书 处理');
      expect(get('todo-submit-btn-td1')).toBeNull();
      conflict = false;
      pending = true;
      await render('/todos');
      await press(get('todo-adopt-btn-td1'));
      expect(pending).toBe(true);
      await press(get('todo-submit-btn-td1'));
      expect(pending).toBe(false);
      expect(get('todo-card-td1')).toBeNull();
      expect(get('toast-stack')?.textContent).toContain('待办已处理');
      expect(el.querySelector('.ib-danger')?.textContent).toContain('GitHub 同步失败');
      await press(el.querySelector('.ib-foot button'));
      expect(get('settings-tab-connections')?.textContent).toContain('飞书未开通');
      expect(
        get('settings-tab-connections')?.querySelector<HTMLInputElement>('[aria-label="账号安全 email"]')?.disabled,
      ).toBe(true);
      expect(
        get('settings-tab-connections')?.querySelector<HTMLInputElement>('[aria-label="工作摘要 feishu"]')?.disabled,
      ).toBe(true);
      expect(
        get('settings-tab-connections')?.querySelectorAll('select,#personal-timezone').length,
      ).toBeGreaterThanOrEqual(3);
      expect(get('notification-navigation')?.getAttribute('aria-checked')).toBe('true');
      await press(get('notification-navigation'));
      expect(get('notification-navigation')?.getAttribute('aria-checked')).toBe('false');
      expect(prefs.get(active.user.memberId)).toMatchObject({ navigateOnNotificationClick: false });
      notices[1]!.readAt = null;
      await render('/');
      await press(get('sidebar-notifications-btn'));
      const mutedDrawer = get('notifications-drawer')!;
      expect(mutedDrawer.querySelector('.fr-notice-link')).toBeNull();
      await press(mutedDrawer.querySelector<HTMLElement>('.notice-body'));
      expect(notices[1]?.readAt).toBeTruthy();
      expect(get('notifications-drawer')).toBeTruthy();
      expect(get('page-member-machines')).toBeNull();
      await press(el.querySelector('.fr-drawer-close'));
      expect(el.querySelector('.hb-brand')).toBeNull();
      expect(el.textContent).toContain('每 30 秒刷新');
      expect(el.querySelector('.hb-greeting .hb-online')).toBeTruthy();
      await press(get('kpi-running-value')!.closest('button'));
      expect(el.querySelector('.wl-grid')).toBeTruthy();
      expect(new URLSearchParams(location.search).get('tab')).toBe('executing');
      await render('/');
      await press(get('home-open-agent'));
      expect(get('context-assistant-drawer')).toBeTruthy();
      await keyDown('Escape');
      expect(get('context-assistant-drawer')).toBeNull();
      await press(get('agent-entry'));
      expect(get('agent-page')?.textContent).toContain('团队尚未接入模型网关');
      expect(get('agent-page')?.textContent).toContain('由管理员在控制面或连接服务配置团队模型网关');
      expect(get('agent-page')?.textContent).toContain('修复订单校验');
      expect(el.querySelector('.fr-drawer')).toBeNull();
      expect(get('agent-entry')?.getAttribute('aria-label')).toContain('离线');
      await accessible();
      active = { ...tenant, permissions: [...permissions, 'policy.propose'] };
      await render('/repos');
      await press(get('user-menu-trigger-sidebar'));
      expect(get('user-menu-version-sidebar')?.textContent).toBe('当前版本： v7.0.46');
      expect(get('menu-quota')?.textContent).toContain('47%');
      expect(get('menu-quota')?.textContent).not.toContain('示例数据');
      await press(get('menu-quota'));
      expect(get('quota-drawer')?.textContent).toContain('47%');
      await press(el.querySelector('[data-testid=quota-drawer] header button'));
      await press(get('user-menu-trigger-sidebar'));
      await press(get('open-profile'));
      await press(el.querySelector('.pc-accounts .pc-entry'));
      expect(get('toast-stack')?.querySelector('[data-tone=error]')?.textContent).toContain(
        '请管理员配置 GitHub OAuth',
      );
      expect(get('profile-drawer')?.textContent).not.toContain('请管理员配置');
      expect(get('profile-drawer')?.textContent).not.toContain('重新加载个人设置');
      await press(el.querySelector('[data-language=en]'));
      await press(get('profile-theme-toggle'));
      await render('/repos');
      expect(get('page-repositories')?.querySelector('h1')?.textContent).toBe('Repositories');
      expect(get('fasrun-portal-shell')?.hasAttribute('data-fasrun-focus')).toBe(true);
      expect(el.querySelector('.repo-query.field-search input.field-input')).toBeTruthy();
      expect(get('fasrun-portal-shell')?.getAttribute('data-theme')).toBe(theme === 'dark' ? 'light' : 'dark');
      expect(get('toolbar-create')?.getAttribute('aria-label')).toBe('Add repository');
      await press(get('toolbar-create'));
      expect(get('repo-editor-new')?.textContent).toContain('Connect repository');
      expect(el.querySelector('.repo-limit button')?.textContent).toBe('Change limit');
      await accessible();
      expect(el.querySelector('select[aria-label="团队筛选"]')).toBeTruthy();
      expect(get('repo-editor-new')?.querySelector('select')).toBeNull();
      const pref = 'fasrun.personal.' + JSON.stringify([active.orgId, active.user.memberId]);
      localStorage.removeItem(pref + '.locale');
      localStorage.removeItem(pref + '.theme');
      await render('/repos');
      expect(el.querySelector('.repo-heading')?.textContent).not.toContain('调整上限');
      await click('添加仓库');
      expect(el.querySelector('.repo-limit strong')?.textContent).toBe('L2');
      await press(el.querySelector('.repo-choice input[value=L1]'));
      await click('调整上限');
      expect(el.querySelector('.fr-dialog')?.textContent).toContain('放弃并前往调整');
      await press(el.querySelector('.fr-dialog footer button'));
      expect(el.querySelector<HTMLInputElement>('.repo-choice input:checked')?.value).toBe('L1');
      await click('调整上限');
      await click('放弃并前往调整');
      expect(opened).not.toHaveBeenCalled();
      expect(get('page-admin-security-policies')).toBeTruthy();
      opened.mockRestore();
      active = { ...active, teamId: null };
      await render('/admin/security-policies');
      expect(get('page-admin-security-policies')?.textContent).toContain('L2');
      await press(el.querySelector('[data-testid=page-admin-security-policies] [role=combobox]'));
      await press([...el.querySelectorAll<HTMLElement>('[role=option]')].find((o) => o.textContent === 'L3'));
      await click('提交变更提案');
      expect(get('page-admin-security-policies')?.textContent).toContain('不能确认自己的提案');
      active = {
        ...active,
        user: { ...active.user, memberId: 'sec-admin' },
        roles: ['security_admin'],
        permissions: [...active.permissions, 'policy.confirm'],
      };
      await render('/admin/security-policies');
      await accessible();
      expect(get('page-admin-security-policies')?.textContent).not.toMatch(/确认变更|服务尚未接入|返回仓库|许知微/);
      const review = el.querySelector<HTMLAnchorElement>('a[href="/todos?proposal=security_policy/proposal"]');
      expect(review).toBeTruthy();
      history.replaceState(null, '', review!.getAttribute('href'));
      await render('/todos');
      await press([...el.querySelectorAll('button')].find((b) => b.textContent === '批准生效'));
      expect(baseline.rulePayload.maxAutonomyLevel).toBe('L3');
      history.replaceState(null, '', '/');
      await render('/admin/security-policies');
      expect(get('page-admin-security-policies')?.textContent).toContain('L3');
      const replaced = vi.spyOn(window.location, 'replace').mockImplementation(() => {});
      try {
        const scopes = {
          ...tenant.scopes,
          workbenchScopes: [
            {
              ...org,
              allTeamsOption: true,
              teams: [...org.teams, { ...org.teams[0], teamId: 'team-b', name: '产品组', slug: 'product' }],
            },
          ],
        };
        active = { ...tenant, teamId: null, teamName: null, scopes: { ...scopes, currentTeamId: null } };
        await render('/agent');
        const select = get('agent-page')?.querySelector<HTMLElement>('.gw-setup-foot button');
        expect(select?.textContent).toContain('核心研发组');
        await press(select);
        expect(replaced).toHaveBeenLastCalledWith('/agent');
        active = { ...tenant, scopes };
        await render('/');
        await press(get('user-menu-trigger-sidebar'));
        await press(get('scope-switcher-trigger'));
        expect(get('user-menu-popover-sidebar')?.querySelector('.fr-id-role')?.textContent).not.toContain(org.name);
        expect(get('scope-switcher-trigger')?.textContent).toContain(org.name);
        expect(get('scope-switcher-popover')?.textContent).toContain('全部团队');
        expect(get('scope-option-org-a-all')).not.toBeNull();
        expect(get('scope-option-org-a-team-a')?.textContent).toContain('待办');
        expect(get('scope-option-org-a-team-a')?.getAttribute('aria-pressed')).toBe('true');

        await press(get('scope-option-org-a-team-b'));
        expect(replaced).toHaveBeenLastCalledWith('/');
        expect(sessionStorage.getItem('fasrun.switchedScope')).toContain('"teamId":"team-b"');
      } finally {
        replaced.mockRestore();
        sessionStorage.removeItem('fasrun.switchedScope');
      }
      const other = { ...org, orgId: 'org-b', name: '第二组织', memberId: 'member-b', teams: [], allTeamsOption: true };
      active = {
        ...tenant,
        permissions: [...permissions.filter((p) => p !== 'integration.manage'), 'member.manage'],
        user: { ...tenant.user, memberId: other.memberId },
        orgId: other.orgId,
        orgName: other.name,
        teamId: null,
        teamName: null,
        scopes: { ...tenant.scopes, currentOrgId: other.orgId, currentTeamId: null, workbenchScopes: [other] },
      };
      await render('/');
      expect(el.textContent).toContain('第二组织');
      for (const id of ['knowledge.nav.repos', 'spec.nav.current', 'entry.nav.todos', 'orchestration.nav.works']) {
        expect(get('nav-badge-' + id)?.textContent).toBe('0');
      }
      expect(get('nav-item-entry.nav.home')?.textContent).toBe('仪表盘');
      expect(get('nav-item-orchestration.nav.works')?.querySelector('.nav-item-label')?.textContent).toBe('工作管理');
      expect(get('nav-item-entry.nav.todos')?.querySelector('.nav-item-label')?.textContent).toBe('收件箱');
      await click('了解功能');
      expect(el.querySelector('.fr-intro-guide')?.textContent).toContain('已完成 0 / 4');
      await click('关闭新手入门');
      expect(get('config-trigger')).toBeNull();
      expect(get('nav-item-identity.nav.admin.members')).toBeNull();
      expect(get('nav-item-connect.nav.admin.integrations')).toBeNull();
      expect(el.textContent).not.toMatch(/灵控智能|runner-orders|修复订单校验|确认订单状态|owner\/orders/);
      const key = JSON.stringify([other.orgId, 'read-only']);
      localStorage.setItem('fasrun.welcome.' + key, 'seen');
      localStorage.setItem('fasrun.welcome.progress.' + key, '{"index":-1,"done":[98]}');
      for (const permission of ['cost.view', 'insight.usage_view']) {
        active = { ...active, user: { ...active.user, memberId: 'read-only' }, permissions: ['work.view', permission] };
        const start = called.length;
        await render('/');
        expect(get('home-quick-create')).toBeNull();
        expect(get('workbench-card-cost')?.textContent).toContain('当前权限不显示团队 API 成本');
        expect(get('workbench-card-cost')?.textContent).not.toMatch(/[$¥￥]/);
        expect(called.slice(start).some((path) => path.includes('/me/costs') || path.endsWith('/budgets'))).toBe(false);
      }
      active = { ...active, permissions: ['work.view'] };
      await render('/');
      expect(el.querySelector('.fr-intro')).toBeNull();
      act(() => get('help-trigger')!.click());
      await click('查看欢迎引导');
      expect(el.textContent).not.toContain('接入第一个开发仓库');
      await click('了解功能');
      expect(el.querySelector('.fr-intro-guide')?.textContent).toContain('已完成 0 / 4');
      expect(el.querySelector('.fr-intro-guide')?.textContent).toContain('查看工作');
      expect(el.querySelector('.fr-intro-guide')?.textContent).not.toContain('发起工作');
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });
      expect(el.querySelector('.fr-intro')).toBeNull();
      active = { ...active, permissions: [] };
      await render('/');
      act(() => get('help-trigger')!.click());
      expect(el.querySelector('.fr-help')?.textContent).not.toContain('新手入门');
    } finally {
      act(() => root.unmount());
      el.remove();
      for (const key of Object.keys(localStorage)) if (key.startsWith('fasrun.welcome.')) localStorage.removeItem(key);
      vi.unstubAllGlobals();
    }
  },
  90_000,
);

it.each([
  ['/', '.sk-lanes'],
  ['/works', '.sk-rows'],
  ['/works/new', '.sk-form'],
  ['/todos', '.sk-todos .sk-detail'],
  ['/repos', '.sk-metrics'],
  ['/machines', '.sk-tree'],
  ['/specs', '.sk-tree'],
  ['/notifications', '.sk-feed'],
  ['/insights/activity', '.sk-feed'],
])('loads %s inside the shell', (path, layout) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => {})),
  );
  const el = document.createElement('div');
  const root = createRoot(el);
  try {
    act(() => root.render(<PortalWorkbenchApp authSession={tenant} initialPath={path} />));
    const skeleton = el.querySelector('[data-testid="page-skeleton"]');
    expect(skeleton?.classList.contains('fr-skeleton')).toBe(false);
    expect(skeleton?.querySelector(layout)).toBeTruthy();
    if (path === '/') {
      expect(skeleton?.querySelector('.sk-metrics')?.childElementCount).toBe(5);
      expect(skeleton?.querySelector('.sk-lanes')?.getAttribute('data-board')).toBe('false');
    }
    expect(el.querySelector('.tenant-page')).toBeNull();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('preserves connector failure codes without exposing upstream response text', async () => {
  const { portalApi } = await import('./web/api/portal-api.js');
  const settings = {
    name: 'Fasrun 团队主仓库',
    scope: ['fasrun/*'],
    policies: { readOnly: false, reconciliation: true },
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('Unknown route', { status: 404 }))
    .mockResolvedValueOnce(
      Response.json({ code: 'connect.name_taken', detail: 'untrusted response' }, { status: 409 }),
    );
  vi.stubGlobal('fetch', request);
  try {
    await expect(portalApi.testConnector('app', settings)).rejects.toMatchObject({
      status: 404,
      message: '连接器请求失败',
    });
    await expect(portalApi.configureConnector('app', settings)).rejects.toMatchObject({
      status: 409,
      code: 'connect.name_taken',
      message: '连接器请求失败',
    });
    expect(request).toHaveBeenLastCalledWith(
      '/api/connect/v1/integrations/app/settings',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify(settings) }),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});

it('redirects concurrent expired API requests only once and does not replay writes', async () => {
  const replace = vi.fn();
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 403 }))
    .mockImplementation(() => Promise.resolve(new Response('', { status: 401 })));
  const { portalApi } = await import('./web/api/portal-api.js');
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('window', { location: { pathname: '/works/detail', search: '?work=wrk_1', replace } });
  try {
    await expect(portalApi.read('n1')).rejects.toThrow('无此操作权限');
    expect(replace).not.toHaveBeenCalled();
    await Promise.allSettled([portalApi.read('n2'), portalApi.read('n3')]);
    expect(request).toHaveBeenCalledTimes(3);
    expect(replace).toHaveBeenCalledExactlyOnceWith('/auth/login?returnTo=%2Fworks%2Fdetail%3Fwork%3Dwrk_1');
  } finally {
    vi.unstubAllGlobals();
    sessionStorage.removeItem('fasrun.lastUnauthorized');
  }
});

it('scopes B8–B11 lists, caches and totals to the global team selection, including all teams', async () => {
  const { portalApi } = await import('./web/api/portal-api.js');
  const items = ['team-a', 'team-b'].map((teamId, i) => ({ repo: 'demo/' + i, teamId }));
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string) => {
      const path = new URL(input, 'http://localhost').pathname;
      const send = (row: unknown) => Promise.resolve(Response.json(row));
      if (path.endsWith('/me/scopes')) return send(session.scopes);
      if (path.endsWith('/me/profile')) return send({ member: { name: 'test', orgId: org.orgId } });
      if (path.endsWith('/me/permissions'))
        return send({
          orgId: org.orgId,
          memberId: org.memberId,
          effective: { permissions: [{ permission: 'work.view', allowed: true }] },
        });
      if (path.endsWith('/workbench-summary')) return Promise.resolve(new Response(null, { status: 503 }));
      if (path.endsWith('/machines'))
        return send({
          items: [
            ...items.map((r) => ({ nodeId: r.repo, teamIds: [r.teamId] })),
            { nodeId: 'shared', orgShared: true },
          ],
        });
      if (path.endsWith('/guidelines')) return send({ items: [...items, { teamId: null }] });
      if (/\/(repo-settings|fasfile|repos\/summary|works)$/.test(path)) return send({ items });
      return send({ items: [] });
    }),
  );
  try {
    for (const teamId of ['team-a', 'team-b', null]) {
      const load = (path: string) => portalApi.load({ ...session, teamId }, path, null, new AbortController().signal);
      const visible = items.filter((row) => !teamId || row.teamId === teamId);
      const [specs, knowledge, repos, machines] = await Promise.all(
        ['/specs', '/knowledge', '/repos', '/machines'].map(load),
      );
      expect(specs!.specs).toEqual(visible);
      expect(specs!.repos).toEqual(visible);
      expect(knowledge!.repos).toEqual(visible);
      expect(knowledge!.caches).toEqual(visible);
      expect(knowledge!.guidelines).toEqual([...visible, { teamId: null }]);
      expect(repos!.repos).toEqual(visible);
      expect(repos!.workList).toEqual(visible);
      expect(machines!.machines!.items.map((n) => n.nodeId)).toEqual([...visible.map((r) => r.repo), 'shared']);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it('loads all scoped activity batches once per refresh and rejects a changed team', async () => {
  const { portalApi } = await import('./web/api/portal-api.js');
  const scope = { memberId: 'm', teamIds: ['a'], mode: 'member' };
  const first = {
    orgId: 'org',
    scope,
    items: Array.from({ length: 200 }, (_, id) => ({ id: String(id) })),
    totalCount: 201,
    details: { works: [] },
  };
  const last = { orgId: 'org', scope, items: [{ id: '200' }], totalCount: 201 };
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(first))
    .mockResolvedValueOnce(Response.json(last))
    .mockResolvedValueOnce(Response.json(first))
    .mockResolvedValueOnce(Response.json({ ...last, scope: { ...scope, teamIds: ['b'] } }));
  vi.stubGlobal('fetch', request);
  try {
    const signal = new AbortController().signal;
    const result = await portalApi.activity(7, signal);
    expect(result.items).toHaveLength(201);
    expect(result.details).toEqual(first.details);
    expect(request.mock.calls[0]?.[0]).toContain('details=1&limit=200');
    expect(request.mock.calls[1]?.[0]).toContain('limit=200&offset=200');
    expect(request.mock.calls[1]?.[0]).not.toContain('details=');
    await expect(portalApi.activity(7, signal)).rejects.toThrow('活动范围已变更');
  } finally {
    vi.unstubAllGlobals();
  }
});

it('requests the bound trunk by repository only and accepts an empty unbind response', async () => {
  const { portalApi } = await import('./web/api/portal-api.js');
  const calls: unknown[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    calls.push([url, init.method ?? 'GET', init.body]);
    return Promise.resolve(
      init.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ repo: 'owner/repo' }),
    );
  });
  try {
    const repo = 'owner/repo';
    await portalApi.codeMap(repo, new AbortController().signal);
    await portalApi.updateMap(repo);
    await portalApi.onboard(repo, 72);
    await portalApi.unbind(repo);
    expect(calls).toEqual([
      ['/api/knowledge/v1/code-map?repo=owner%2Frepo', 'GET', undefined],
      ['/api/knowledge/v1/code-map/update', 'POST', JSON.stringify({ repo })],
      ['/api/knowledge/v1/onboarding/draft', 'POST', JSON.stringify({ repo, gateTimeoutHours: 72 })],
      ['/api/knowledge/v1/repo-settings?repo=owner%2Frepo', 'DELETE', undefined],
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('preserves the trace unavailable conflict for the repository sync action', async () => {
  const { specSource } = await import('./web/api/portal-api.js');
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ code: 'spec.trace_unavailable' }, { status: 409 })));
  try {
    await expect(specSource.scan('owner/repo')).rejects.toMatchObject({ code: 'spec.trace_unavailable', status: 409 });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('drops late responses from the previous team and uses the server count beyond the first page', async () => {
  const el = document.createElement('div');
  const root = createRoot(el);
  const pending = Promise.withResolvers<Response>();
  function result(teamId: string) {
    return Response.json({
      items: [{ id: teamId, teamId, orgId: org.orgId, recipientMemberId: org.memberId }],
      counts: { all: 65 },
    });
  }
  vi.stubGlobal('fetch', (url: string) =>
    url.includes('teamId=team-a') ? pending.promise : Promise.resolve(result('team-b')),
  );
  function Inbox({ teamId }: { teamId: string }) {
    const inbox = useTenantNotifications({ ...tenant, teamId }, '/notifications', false, vi.fn(), vi.fn());
    return (
      <span>
        {inbox.unread}/{inbox.notifications.map((n) => n.id).join(',')}
      </span>
    );
  }
  try {
    for (const team of ['team-a', 'team-b'])
      await act(async () => {
        root.render(<Inbox teamId={team} />);
        await Promise.resolve();
      });
    expect(el.textContent).toBe('65/team-b');
    await act(async () => {
      pending.resolve(result('team-a'));
      await pending.promise;
    });
    expect(el.textContent).toBe('65/team-b');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('distinguishes an expired login and a missing unread page from a genuinely empty drawer', async () => {
  const login = await import('./web/api/login.js');
  const unauthorized = vi.spyOn(login, 'unauthorized').mockImplementation(() => {
    throw new login.LoginRedirect();
  });
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const counts = { all: 8, todo: 7, account: 1, resource: 0, work: 0 };
  const items = Array.from({ length: 8 }, (_, i) => ({
    id: String(i),
    orgId: tenant.orgId,
    recipientMemberId: tenant.user.memberId,
    teamId: i ? tenant.teamId : null,
    topic: i ? 'todo.review' : 'security.account',
    title: '通知 ' + i,
    summary: '查看',
    readAt: null,
    createdAt: '2026-12-28T00:00:00Z',
  }));
  const pending = Promise.withResolvers<Response>();
  const fetchNotices = vi
    .fn(() => Promise.resolve(Response.json({ items: [], counts })))
    .mockResolvedValueOnce(Response.json({ items, counts }))
    .mockReturnValueOnce(pending.promise);
  vi.stubGlobal('fetch', fetchNotices);
  const signIn = vi.fn();
  let inbox!: ReturnType<typeof useTenantNotifications>;
  function View({ open }: { open: boolean }) {
    inbox = useTenantNotifications(tenant, '/', open, vi.fn(), vi.fn());
    return open ? (
      <NotificationDrawer
        admin={false}
        state={inbox}
        counts={inbox.counts}
        filterList={inbox.filterList}
        error={inbox.error}
        loading={inbox.loading}
        login={inbox.loginRequired ? signIn : undefined}
        retry={inbox.loadFailed && !inbox.loginRequired ? inbox.refresh : undefined}
        read={vi.fn()}
        navigate={vi.fn()}
        visit={vi.fn()}
        close={vi.fn()}
      />
    ) : null;
  }
  const flush = (change: () => void) =>
    act(async () => {
      change();
      await Promise.resolve();
    });
  try {
    await flush(() => root.render(<View open={false} />));
    expect(inbox.unread).toBe(8);
    await flush(() => root.render(<View open />));
    expect(el.querySelector('.fr-notice-skeleton')).toBeTruthy();
    expect(el.textContent).not.toContain('暂无未读通知');
    await flush(() => pending.resolve(new Response('', { status: 401 })));
    expect(inbox.counts).toBeUndefined();
    expect(el.textContent).toContain('登录已失效');
    expect(el.textContent).not.toContain('暂无未读通知');
    const press = (text: string) =>
      flush(() => {
        [...el.querySelectorAll('button')].find((button) => button.textContent === text)!.click();
      });
    await press('重新登录');
    expect(signIn).toHaveBeenCalledOnce();
    await flush(inbox.refresh);
    expect(fetchNotices).toHaveBeenCalledTimes(4);
    expect(el.textContent).toContain('通知加载失败');
    expect(el.textContent).not.toContain('暂无未读通知');
    fetchNotices
      .mockResolvedValueOnce(Response.json({ items: [], counts }))
      .mockResolvedValueOnce(Response.json({ items, counts }));
    await press('重新加载通知');
    expect(inbox.unread).toBe(8);
    expect(el.querySelectorAll('article')).toHaveLength(8);
    await press('仅看告警');
    expect(fetchNotices).toHaveBeenCalledTimes(7);
    expect(el.textContent).toContain('暂无未读告警');
  } finally {
    act(() => root.unmount());
    el.remove();
    unauthorized.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('marks consecutive opens immediately and rolls back only the failed read', async () => {
  const root = createRoot(document.createElement('div'));
  const first = Promise.withResolvers<Response>();
  const second = Promise.withResolvers<Response>();
  const items = ['one', 'two'].map((id) => ({
    id,
    orgId: tenant.orgId,
    recipientMemberId: tenant.user.memberId,
    topic: 'environment.node',
    readAt: null,
  }));
  const counts = { all: 2, resource: 2, work: 0, todo: 0, account: 0 };
  const fetchNotices = vi.fn((url: string) => {
    if (url.endsWith('/one/read')) return first.promise;
    if (url.endsWith('/two/read')) return second.promise;
    return Promise.resolve(Response.json({ items, counts }));
  });
  vi.stubGlobal('fetch', fetchNotices);
  const notify = vi.fn();
  let inbox!: ReturnType<typeof useTenantNotifications>;
  function Inbox() {
    inbox = useTenantNotifications(tenant, '/notifications', false, notify, vi.fn());
    return null;
  }
  try {
    await act(async () => {
      root.render(<Inbox />);
      await Promise.resolve();
    });
    act(() => {
      inbox.actions.markNotificationRead('one');
      inbox.actions.markNotificationRead('two');
    });
    expect(inbox.counts).toMatchObject({ all: 0, resource: 0 });
    expect(inbox.notifications.every((n) => n.readAt)).toBe(true);
    await act(async () => {
      first.resolve(Response.json({ ...items[0], readAt: new Date().toISOString() }));
      await first.promise;
    });
    expect(fetchNotices.mock.calls.filter(([url]) => url.endsWith('/two/read'))).toHaveLength(1);
    await act(async () => {
      second.resolve(new Response('', { status: 400 }));
      await second.promise;
    });
    expect(inbox.counts).toMatchObject({ all: 1, resource: 1 });
    expect(inbox.notifications.filter((n) => !n.readAt).map((n) => n.id)).toEqual(['two']);
    expect(notify).toHaveBeenCalledWith(expect.any(String), 'error');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('retains counts while changing tabs and applies a delayed read after closing a filtered drawer', async () => {
  const root = createRoot(document.createElement('div'));
  const filter = Promise.withResolvers<Response>();
  const read = Promise.withResolvers<Response>();
  const notice = {
    orgId: org.orgId,
    recipientMemberId: org.memberId,
    teamId: tenant.teamId,
    id: 'one',
    topic: 'work.digest',
    readAt: null,
  };
  const updated = { ...notice, readAt: new Date().toISOString() };
  let saved = false;
  const list = () =>
    Response.json({
      items: [saved ? updated : notice],
      counts: { all: saved ? 1 : 2, work: saved ? 0 : 1, todo: 1, account: 0, resource: 0 },
    });
  vi.stubGlobal('fetch', (url: string) =>
    url.endsWith('/one/read') ? read.promise : url.includes('category=work') ? filter.promise : Promise.resolve(list()),
  );
  let inbox!: ReturnType<typeof useTenantNotifications>;
  function Inbox({ open }: { open: boolean }) {
    inbox = useTenantNotifications(tenant, '/works', open, vi.fn(), vi.fn());
    return null;
  }
  try {
    await act(async () => {
      root.render(<Inbox open />);
      await Promise.resolve();
    });
    expect(inbox.unread).toBe(2);
    await act(async () => {
      inbox.filterList('category=work&unreadOnly=true');
      await Promise.resolve();
    });
    expect(inbox.loading).toBe(true);
    expect(inbox.counts).toMatchObject({ all: 2, work: 1 });
    await act(async () => {
      filter.resolve(list());
      await filter.promise;
    });
    let post!: Promise<void>;
    await act(async () => {
      post = inbox.change('one', 'read');
      root.render(<Inbox open={false} />);
      await Promise.resolve();
    });
    expect(inbox.counts).toMatchObject({ all: 1, work: 0, todo: 1 });
    saved = true;
    await act(async () => {
      read.resolve(Response.json(updated));
      await post;
    });
    expect(inbox.counts).toMatchObject({ all: 1, work: 0, todo: 1 });
    expect(inbox.notifications[0]?.readAt).toBe(updated.readAt);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each([401, 409, 503])(
  'refreshes on notification.updated and handles a stream probe returning %i',
  async (status) => {
    const login = await import('./web/api/login.js');
    const redirect = vi.spyOn(login, 'unauthorized').mockImplementation(() => {
      throw new login.LoginRedirect();
    });
    const changed = vi.fn();
    window.addEventListener('fasrun:scope-changed', changed);
    const streams: Stream[] = [];
    class Stream extends EventTarget {
      onerror?: () => void;
      close = vi.fn();
      constructor() {
        super();
        streams.push(this);
      }
    }
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', Stream);
    let count = 2;
    const probe = vi.fn(() => Response.json({ code: 'portal.scope_changed' }, { status }));
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(url.includes('limit=1') ? probe() : Response.json({ items: [], counts: { all: count } })),
    );
    const el = document.createElement('div');
    const root = createRoot(el);
    function Inbox() {
      const inbox = useTenantNotifications(tenant, '/', false, vi.fn(), vi.fn());
      return <span>{inbox.unread}</span>;
    }
    try {
      await act(async () => {
        root.render(<Inbox />);
        await Promise.resolve();
      });
      expect(el.textContent).toBe('2');
      count = 1;
      await act(async () => {
        streams[0]!.dispatchEvent(new Event('notification.updated'));
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(el.textContent).toBe('1');
      await act(async () => {
        streams[0]!.onerror!();
        await vi.advanceTimersByTimeAsync(65000);
      });
      expect(streams[0]?.close).toHaveBeenCalledOnce();
      expect(probe).toHaveBeenCalledOnce();
      expect(redirect).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
      expect(changed).toHaveBeenCalledTimes(status === 409 ? 1 : 0);
      expect(streams).toHaveLength(status === 503 ? 2 : 1);
    } finally {
      act(() => root.unmount());
      redirect.mockRestore();
      window.removeEventListener('fasrun:scope-changed', changed);
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  },
);

it('only requests the selected team directory and rejects mismatched organizations, team roles and invitations', async () => {
  const get = vi.fn(),
    load = (teamId: string | null) =>
      adminData({ ...session, teamId }, '/admin/members', new Set(['member.manage']), get, vi.fn());
  get.mockImplementation((url: string) =>
    Promise.resolve({ items: [], ...(url.endsWith('/invitations') ? { mailReady: false } : {}) }),
  );
  expect((await load(null)).directory).toMatchObject({ members: [], mailReady: false });
  expect(get).toHaveBeenCalledWith('/api/identity/v1/teams');
  get.mockClear();
  const teams = [{ id: 'a' }],
    directory = {
      orgId: session.orgId,
      teamId: 'a',
      teams,
      canAdmin: true,
      departments: [],
      members: [],
      invitations: [],
    };
  for (const patch of [
    { orgId: 'other' },
    { teamId: 'b' },
    { members: [{ teams, roles: [{ scopeType: 'team', scopeRefId: 'b' }] }] },
    { invitations: [{ teamIds: ['a', 'b'] }] },
  ]) {
    get.mockResolvedValueOnce({ ...directory, ...patch });
    await expect(load('a')).rejects.toThrow('成员目录与当前团队不一致');
  }
  const admin = {
    id: 'owner',
    teams,
    protectedMember: false,
    roles: [{ roleCode: 'org_admin', scopeType: 'organization', scopeRefId: session.orgId }],
  };
  get.mockResolvedValueOnce({ ...directory, mailReady: true, members: [admin] });
  expect((await load('a')).directory).toMatchObject({ canAdmin: true, mailReady: true, members: [admin] });
  get.mockResolvedValueOnce({
    ...directory,
    canAdmin: false,
    members: [{ ...admin, roles: [], protectedMember: true }],
  });
  expect((await load('a')).directory).toMatchObject({
    canAdmin: false,
    members: [{ id: admin.id, protectedMember: true, roles: [] }],
  });
  expect(get.mock.calls.every(([url]) => url === '/api/identity/v1/teams/a/directory')).toBe(true);
});

it('preserves custom calendar dates across the three personal report requests', async () => {
  const { portalApi } = await import('./web/api/portal-api.js');
  const request = vi.fn(() => Promise.resolve(Response.json({ items: [], totalCount: 0 })));
  vi.stubGlobal('fetch', request);
  try {
    for (const page of ['activity', 'analytics', 'costs'] as const) {
      const dates = ['2026-12-29', '2027-01-02'] as const;
      await portalApi[page](dates, new AbortController().signal);
      expect(request).toHaveBeenLastCalledWith(
        expect.stringContaining('/me/' + page + '?fromDate=2026-12-29&toDate=2027-01-02&details=1'),
        expect.anything(),
      );
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it('scopes proactive links and actions to the workbench without coupling discovery failures to works or todos', async () => {
  const { portalApi } = await import('./web/api/portal-api.js');
  const { TenantWorks } = await import('./web/TenantWorks.js');
  const base = '/api/orchestration/v1/proactive/observations';
  const item = {
    id: 'obs/1',
    orgId: session.orgId,
    teamId: session.teamId,
    status: 'pending',
    title: '主干异常',
    sourceSystem: 'github',
    externalEventId: 'GH-1',
    repo: 'org/app',
    ruleName: '检查主干',
    confidence: 'high',
    payload: {},
    createdAt: '2026-12-31T08:00:00Z',
  };
  let manage = false,
    extra = false,
    offline = false;
  const calls: string[] = [];
  const writes: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: RequestInit) => {
      calls.push(url);
      const path = url.split('?')[0]!;
      if (path.endsWith('/me/scopes')) return Response.json(session.scopes);
      if (path.endsWith('/me/profile')) return Response.json({ member: { orgId: org.orgId, name: 'test' } });
      if (path.endsWith('/me/permissions'))
        return Response.json({
          orgId: org.orgId,
          memberId: org.memberId,
          effective: {
            permissions: (manage ? ['work.view', 'automation.manage'] : ['work.view']).map((permission) => ({
              permission,
              allowed: true,
            })),
          },
        });
      if (path.endsWith('/search'))
        return Response.json({
          groups: [{ items: [{ entityType: 'observation', entityId: item.id, teamId: item.teamId }] }],
        });
      if (path === '/api/knowledge/v1/processes')
        return offline
          ? new Response(null, { status: 503 })
          : Response.json({ items: [{ id: 'proc', name: '缺陷修复' }] });
      if (path === base)
        return offline
          ? new Response(null, { status: 503 })
          : Response.json({
              items: [
                item,
                ...(extra ? [{ ...item, id: 'second', title: '第二条' }] : []),
                { ...item, id: 'other', teamId: 'team-b' },
                { ...item, id: 'done', status: 'ignored' },
              ],
            });
      if (path.startsWith(base + '/')) {
        writes.push([path, options.method, await new Response(options.body).json()]);
        return Response.json({
          observation: {
            ...item,
            id: path.includes('/second/') ? 'second' : item.id,
            status: path.endsWith('/ignore') ? 'ignored' : 'converted',
          },
          work: { id: 'wrk_1', workKey: 'WRK-111' },
        });
      }
      if (path.endsWith('/workbench-summary')) return new Response(null, { status: 503 });
      return Response.json({ items: [] });
    }),
  );
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  const signal = new AbortController().signal;
  const load = (path: string) => portalApi.load(session, path, null, signal);
  const refresh = vi.fn(),
    notify = vi.fn<(message: string, tone: string, action?: { label: string; run: () => void }) => void>(),
    openWork = vi.fn(),
    navigate = vi.fn();
  const render = async (path: string) => {
    const data = await load(path);
    act(() => {
      root.render(
        <TenantWorks
          scope={{ session, api: portalApi, teams: [], token: 'all', filter: <></>, href: (path) => path }}
          exec={{ runtime: undefined, error: undefined, refresh }}
          key={path}
          data={data}
          session={
            manage
              ? { ...session, scopes: { ...session.scopes, adminScopes: [{ ...org, orgRoles: ['org_admin'] }] } }
              : session
          }
          busy={false}
          workId={null}
          workTab="spec"
          path={path}
          onDirtyChange={vi.fn()}
          openConnections={vi.fn()}
          run={vi.fn()}
          {...{ refresh, notify, openWork, navigate }}
        />,
      );
    });
  };
  const click = async (text: string) =>
    act(async () => {
      [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!.click();
      await Promise.resolve();
    });
  try {
    expect((await portalApi.search(org.orgId, session.teamId, '主干', signal))[0]?.path).toBe(
      '/works?tab=proactive&observation=obs%2F1',
    );
    await render('/todos');
    expect(el.querySelector('.ib-filters')?.textContent).not.toContain('主动发现');
    expect(calls.some((url) => url.startsWith(base))).toBe(false);
    const viewer = await load('/works');
    expect(viewer.processes).toMatchObject([{ name: '缺陷修复' }]);
    expect(viewer.proactiveObservations).toHaveLength(2);
    extra = true;
    const polled = await portalApi.refreshWorks(session, viewer, signal);
    expect(polled.proactiveObservations?.map((o) => o.id)).toEqual([item.id, 'second', 'done']);
    offline = true;
    expect((await portalApi.refreshWorks(session, viewer, signal)).proactiveObservations).toBe(
      viewer.proactiveObservations,
    );
    expect((await load('/works')).processes).toEqual([]);
    offline = false;
    extra = false;
    manage = true;
    await render('/todos');
    expect(el.querySelector('.ib-filters')?.textContent).toMatch(/主动发现\s*1/);
    await click('主动发现');
    await click('忽略');
    const reason = document.querySelector<HTMLTextAreaElement>('[role=dialog] textarea')!;
    act(() => {
      Reflect.set(HTMLTextAreaElement.prototype, 'value', '  误报  ', reason);
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('确认忽略');
    expect(el.querySelector('.ib-filters')?.textContent).not.toContain('主动发现');
    expect(writes).toEqual([[base + '/obs%2F1/ignore', 'POST', { reason: '误报' }]]);
    extra = true;
    await render('/works');
    await click('主动发现');
    await click('主动规则配置');
    expect(navigate).toHaveBeenCalledWith('/admin/team/proactive?team=team-a&org=org-a');
    await click('转为工作');
    expect(el.querySelector('[data-testid=work-filter-proactive]')?.textContent).toBe('主动发现');
    expect(el.querySelectorAll('.pw-discovery tbody tr[id]')).toHaveLength(1);
    await click('转为工作');
    expect(el.querySelector('[data-testid=work-filter-proactive]')?.textContent).toBe('主动发现');
    expect(el.querySelectorAll('.pw-discovery tbody tr[id]')).toHaveLength(0);
    expect(writes[1]).toEqual([base + '/obs%2F1/convert', 'POST', { workType: 'feature' }]);
    expect(writes[2]).toEqual([base + '/second/convert', 'POST', { workType: 'feature' }]);
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(notify).toHaveBeenCalledWith(
      '已转为工作 · WRK-111',
      'success',
      expect.objectContaining({ label: '打开工作' }),
    );
    notify.mock.lastCall?.[2]?.run();
    expect(openWork).toHaveBeenCalledWith('wrk_1');
    expect(
      calls
        .filter((url) => url.startsWith(base) && !url.includes('/convert') && !url.includes('/ignore'))
        .every((url) => url === base + '?teamId=team-a'),
    ).toBe(true);
    offline = true;
    for (const path of ['/works', '/todos']) expect((await load(path)).proactiveObservations).toEqual([]);
  } finally {
    act(() => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});

it('bounds governance shortcuts to the managed team and carries scope through the selected destination', async () => {
  const { governanceShortcuts } = await import('./web/config-window.js');
  const navigate = vi.fn();
  const grants = new Set([
    'observe.view',
    'insight.usage_view',
    'budget.manage',
    'cost.view',
    'merge.auto_rule',
    'automation.manage',
    'schedule.dispatch',
  ]);
  const owner: PortalAuthSession = {
    ...session,
    scopes: { ...session.scopes, adminScopes: [{ ...org, orgRoles: ['org_admin'] }] },
  };
  const lead = {
    ...session,
    scopes: {
      ...session.scopes,
      adminScopes: [{ ...org, orgRoles: [], teams: org.teams.map((t) => ({ ...t, roles: ['team_lead' as const] })) }],
    },
  };
  governanceShortcuts(lead, grants, navigate).onOpenNodeGovernance!();
  expect(navigate).toHaveBeenCalledWith('/admin/team/execution-policy?team=team-a');
  navigate.mockClear();
  const links = governanceShortcuts(owner, grants, navigate);
  links.onOpenNodeGovernance!();
  links.onOpenBudgetConfig!();
  links.onOpenUsageInsights!();
  expect(links).not.toHaveProperty('onOpenTraces');
  const all = governanceShortcuts({ ...owner, teamId: null }, grants, navigate);
  all.onOpenBudgetConfig!();
  all.onOpenUsageInsights!();
  expect(navigate.mock.calls).toEqual([
    ['/admin/execution-governance'],
    ['/admin/team/budgets?team=team-a&org=org-a'],
    ['/insights/analytics?tab=attribution&team=team-a'],
    ['/admin/budgets?org=org-a'],
    ['/insights/analytics?tab=attribution'],
  ]);
  expect(governanceShortcuts(session, new Set(['insight.usage_view', 'observe.view']), navigate)).toEqual({});
  expect(governanceShortcuts(owner, new Set(), navigate)).toEqual({});
  expect(governanceShortcuts(owner, grants, navigate, 'team-b')).toEqual({});
  expect(governanceShortcuts(session, grants, navigate)).toEqual({});
  expect(governanceShortcuts({ ...session, teamId: null }, grants, navigate)).toEqual({});
  expect(governanceShortcuts(owner, new Set(['budget.manage']), navigate).onOpenBudgetConfig).toBeUndefined();
  const fromDetail = governanceShortcuts({ ...owner, teamId: null }, grants, navigate, 'team-a');
  fromDetail.onOpenMergeRules!();
  fromDetail.onOpenProactiveRules!();
  expect(navigate.mock.calls.slice(-2)).toEqual([
    ['/admin/team/merge-rules?team=team-a&org=org-a'],
    ['/admin/team/proactive?team=team-a&org=org-a'],
  ]);
  const withoutTeams: PortalAuthSession = {
    ...owner,
    teamId: null,
    scopes: { ...session.scopes, adminScopes: [{ ...org, orgRoles: ['budget_admin'], teams: [] }] },
  };
  expect(Object.keys(governanceShortcuts(withoutTeams, grants, navigate))).toEqual(['onOpenBudgetConfig']);
});

it('loads only reviewable proposals with independent failure handling and sends the correct approval payload', async () => {
  const { portalApi } = await import('./web/api/portal-api.js');
  const policies = '/api/governance/v1/security-policies/proposals',
    changes = '/api/knowledge/v1/change-proposals';
  const calls: string[] = [],
    writes: unknown[] = [];
  let allow = false,
    conflict = false,
    unavailable = '';
  const base = { orgId: org.orgId, status: 'proposed', createdAt: '2026-12-31T00:00:00Z' };
  const policy = {
    ...base,
    id: 'p/a',
    scopeType: 'organization',
    scopeRefId: org.orgId,
    proposedBy: org.memberId,
    name: '组织基线',
    proposalCode: 'SP-1',
    rulePayload: { excludedPaths: ['.env'] },
  };
  const change = {
    ...base,
    id: 'k/a',
    title: '调整超时',
    createdBy: 'mem_other',
    proposedByName: '刘新',
    rationale: '降低误报',
    targetKind: 'process_template',
    targetRef: '验收',
    proposedPayload: { gateTimeoutHours: 48 },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: RequestInit) => {
      calls.push(url);
      const path = url.split('?')[0]!;
      if (options.method === 'POST') {
        if (conflict) return new Response(null, { status: 409 });
        writes.push([url, await new Response(options.body).json()]);
        return Response.json({});
      }
      if (path.endsWith('/me/scopes')) return Response.json(session.scopes);
      if (path.endsWith('/me/profile')) return Response.json({ member: { orgId: org.orgId, name: '陈月' } });
      if (path.endsWith('/me/permissions'))
        return Response.json({
          orgId: org.orgId,
          memberId: org.memberId,
          effective: {
            permissions: (allow
              ? ['work.view', 'policy.propose', 'policy.confirm', 'knowledge.edit']
              : ['work.view', 'policy.confirm']
            ).map((permission) => ({ permission, allowed: true })),
          },
        });
      if (path === unavailable || path.endsWith('/workbench-summary')) return new Response(null, { status: 503 });
      if (path === policies)
        return Response.json({
          items: [conflict ? { ...policy, proposedBy: 'mem_other' } : policy, { ...policy, status: 'confirmed' }],
        });
      if (path === changes) return Response.json({ items: [change, { ...change, status: 'approved' }] });
      return Response.json({ items: [] });
    }),
  );
  try {
    const load = async () =>
      (await portalApi.load(session, '/todos', null, new AbortController().signal)).governanceProposals;
    expect(await load()).toMatchObject([{ kind: 'security_policy' }]);
    expect(calls.some((c) => c.startsWith(changes))).toBe(false);
    allow = true;
    expect(await load()).toMatchObject([
      { kind: 'security_policy', proposedById: org.memberId, summary: '排除路径 · .env' },
      { kind: 'knowledge_change', proposedBy: '刘新' },
    ]);
    expect(calls).toContain(changes + '?status=pending');
    unavailable = policies;
    expect(await load()).toMatchObject([{ kind: 'knowledge_change' }]);
    unavailable = changes;
    expect(await load()).toMatchObject([{ kind: 'security_policy' }]);
    await portalApi.confirmSecurityPolicyProposal(policy.id, ' 批准 ');
    await portalApi.rejectSecurityPolicyProposal(policy.id);
    await portalApi.reviewProposal(change.id, 'approve', '同意');
    expect(writes).toEqual([
      [policies + '/p%2Fa/confirm', { reason: '批准' }],
      [policies + '/p%2Fa/reject', {}],
      [changes + '/k%2Fa/approve', { reviewNote: '同意' }],
    ]);
    conflict = true;

    unavailable = '';
    await expect(portalApi.confirmSecurityPolicyProposal(policy.id)).rejects.toMatchObject({ status: 409 });
    const { TenantWorks } = await import('./web/TenantWorks.js');
    const data = await portalApi.load(session, '/todos', null, new AbortController().signal);
    const el = document.createElement('div'),
      root = createRoot(el),
      refresh = vi.fn(),
      notify = vi.fn();
    document.body.appendChild(el);
    try {
      act(() =>
        root.render(
          <TenantWorks
            scope={{ session, api: portalApi, teams: [], token: 'all', filter: <></>, href: (path) => path }}
            exec={{ runtime: undefined, error: undefined, refresh }}
            data={data}
            session={session}
            busy={false}
            workId={null}
            workTab="spec"
            path="/todos"
            onDirtyChange={vi.fn()}
            openConnections={vi.fn()}
            run={vi.fn()}
            refresh={refresh}
            notify={notify}
            openWork={vi.fn()}
            navigate={vi.fn()}
          />,
        ),
      );
      const click = (label: string) =>
        act(async () => {
          [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!.click();
          await Promise.resolve();
        });
      await click('治理提议');
      await click('驳回');
      expect(refresh).toHaveBeenCalledOnce();
      await click('调整超时');
      await click('批准采纳');
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(notify).not.toHaveBeenCalledWith(expect.anything(), 'success');
    } finally {
      act(() => root.unmount());
      el.remove();
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
