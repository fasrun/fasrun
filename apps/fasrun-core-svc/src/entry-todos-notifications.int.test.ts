// Real PostgreSQL RLS + CoreHost + FeishuSimulator + SSE + MCP integration tests for separated todos, notifications, 3-way sync, L1/L2 escalation, 5-min coalescing, and team pending limits (SF-7 T004, D-4, R-entry-004, TC-NTF-002, TC-NTF-003).
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import type { AuthService } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import { buildFeishuDecisionCard, createFeishuConnectAdapter } from '@fasrun/plugin-connect-backend-module-feishu';

import {
  ALL_RESOURCE_HTTP_CONTRACTS,
  createEntryTodoNotificationRepository,
  createM3EntryMcpTools,
  generateOpenApi31Document,
} from '@fasrun/plugin-entry-backend';
import type { NotificationItem, TodoItem } from '@fasrun/plugin-entry-common';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityAuthProvider,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import { createFeishuSimulator, createTestDatabase, type FeishuSimulator, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const hosts: CoreHost[] = [];
const simulators: FeishuSimulator[] = [];

afterEach(async () => {
  await Promise.all(simulators.splice(0).map((s) => s.close().catch(() => undefined)));
  await Promise.all(hosts.splice(0).map((h) => h.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

describe('Separated todos & notifications, 3-way sync, L1/L2 escalation, coalescing, and team limits (R-entry-004)', () => {
  it('TC-NTF-002 synchronizes todo resolution across workbench, Feishu, and GitHub while rejecting concurrent second resolution with 409', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const authz = createAuthzService({
      repository: createRbacRepository(identityDb),
      authorizationRepository: createAuthorizationRepository(identityDb),
      audit,
    });

    const orgA = await directoryRepo.createOrganization({ name: '星河科技 A', slug: 'xinghe-ntf-a', createdBy: 'sys' });
    const orgB = await directoryRepo.createOrganization({ name: '星河科技 B', slug: 'xinghe-ntf-b', createdBy: 'sys' });
    const teamA = await directoryRepo.createTeam({ orgId: orgA.id, name: '支付团队', slug: 'pay-a', createdBy: 'sys' });

    const alice = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '林晓',
      email: 'alice@ntf.test',
      createdBy: 'sys',
    });
    const bob = await directoryRepo.createMember({
      orgId: orgA.id,
      name: '周明',
      email: 'bob@ntf.test',
      createdBy: 'sys',
    });

    await authz.assignRole({
      orgId: orgA.id,
      memberId: alice.id,
      roleCode: 'team_lead',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: orgA.id,
      memberId: bob.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgA.id,
      actorId: 'sys',
      requestId: newId('req'),
    });

    const feishuSim = await createFeishuSimulator({
      expectedAppId: 'cli_entry_test',
      expectedAppSecret: 'sec_entry_test',
    });
    simulators.push(feishuSim);
    const feishuAdapter = createFeishuConnectAdapter({
      apiBaseUrl: feishuSim.baseUrl,
      appId: 'cli_entry_test',
      appSecret: 'sec_entry_test',
    });

    const gateId = newId('gat');
    const workId = newId('wrk');
    const feishuCard = buildFeishuDecisionCard({
      todoId: 'pending',
      workId,
      gateId,
      title: '澄清确认：支付幂等键策略',
      blockingReason: '等待团队负责人确认冲突响应码',
      recommendation: '推荐返回 409 Conflict',
      options: [{ id: 'opt_409', label: '返回 409', value: '409', recommended: true }],
      allowFreeTextAnswer: true,
    });
    const sentCard = await feishuAdapter.sendCard({
      receiveIdType: 'open_id',
      receiveId: 'ou_alice_ntf',
      idempotencyKey: 'idem-ntf-002',
      card: feishuCard,
    });

    const githubSyncedEvents: Array<{ issueNumber?: number; actorName: string; channel: string }> = [];
    const gateResolutions: Array<{ gateId: string; actorId: string; channel: string }> = [];

    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const testAuth: AuthService = {
      authenticate(token) {
        if (token === 'tok-alice') {
          return Promise.resolve({ principalId: alice.id, memberId: alice.id, orgId: orgA.id, kind: 'member' });
        }
        if (token === 'tok-bob') {
          return Promise.resolve({ principalId: bob.id, memberId: bob.id, orgId: orgA.id, kind: 'member' });
        }
        return Promise.reject(new Error('invalid token'));
      },
      ...(baseAuth.authorize ? { authorize: (i) => baseAuth.authorize!(i) } : {}),
    };

    const host = createCoreHost({
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl },
      logger: silent,
      auth: testAuth,
      entryChannelSync: {
        onGateResolved(ev) {
          gateResolutions.push({ gateId: ev.gateId, actorId: ev.actorId, channel: ev.channel });
          return Promise.resolve();
        },
        async syncFeishuCardResolved(ev) {
          if (!ev.cardRef.messageId) return;
          await feishuAdapter.updateCardInPlace({
            messageId: ev.cardRef.messageId,
            actorName: ev.actorName,
            channel: ev.channel === 'feishu' || ev.channel === 'github' ? ev.channel : 'workbench',
            existingCard: feishuCard,
          });
        },
        syncGithubWorkItemResolved(ev) {
          githubSyncedEvents.push({
            ...(ev.cardRef.issueNumber !== undefined ? { issueNumber: ev.cardRef.issueNumber } : {}),
            actorName: ev.actorName,
            channel: ev.channel === 'feishu' || ev.channel === 'github' ? ev.channel : 'workbench',
          });
          return Promise.resolve();
        },
      },
    });
    hosts.push(host);
    await host.backend.start();

    // Create separated todo (with decision card & change summary) and bell notification.
    const todo = await host.todoNotificationService.createTodo({
      orgId: orgA.id,
      workId,
      gateId,
      teamId: teamA.id,
      kind: 'waiting_input',
      title: '澄清确认：支付幂等键策略',
      assigneeMemberIds: [alice.id, bob.id],
      decisionCard: {
        blockingReason: '等待团队负责人确认冲突响应码',
        options: [
          { id: 'opt_409', label: '返回 409', value: '409', recommended: true },
          { id: 'opt_200', label: '幂等返回 200', value: '200' },
        ],
        recommendedOptionId: 'opt_409',
        recommendationReason: '符合 RFC 9110 与既有支付网关规范',
        allowFreeTextAnswer: true,
      },
      changeSummarySinceLastView: [
        { timestamp: '2026-12-15T01:00:00.000Z', summary: 'Agent 完成方案对比并提出推荐项', actor: 'agent' },
      ],
      externalCardRefs: [
        { channel: 'feishu', messageId: sentCard.messageId },
        { channel: 'github', repo: 'xinghe/payments', issueNumber: 42 },
      ],
      actorId: 'system:orchestration',
      requestId: newId('req'),
    });

    await host.todoNotificationService.createNotification({
      orgId: orgA.id,
      recipientMemberId: alice.id,
      topic: 'spec.pr_opened',
      severity: 'info',
      title: '规格 PR 已创建',
      summary: 'SF-7 支付对账规格 PR #88 已提交评审',
      workId,
      actorId: 'system:spec',
    });

    // RLS check: Org B sees zero todos or notifications from Org A.
    expect(await host.todoNotificationService.listTodos({ orgId: orgB.id })).toEqual([]);
    expect(
      await host.todoNotificationService.listNotifications({ orgId: orgB.id, recipientMemberId: alice.id }),
    ).toEqual([]);

    const queue = await host.backend.server.inject({
      method: 'GET',
      url: '/api/entry/v1/todos?teamId=' + teamA.id,
      headers: { authorization: 'Bearer tok-bob' },
    });
    expect(queue.statusCode).toBe(200);
    expect(queue.json()).toMatchObject({
      items: [{ id: todo.id, assigneeNames: ['林晓', '周明'] }],
      teamPendingCapacity: { pendingCount: 1, pausedByLimit: false },
    });

    // Concurrent resolution from Feishu (Alice) and Workbench (Bob): exactly ONE wins (200), the other MUST get 409 "已由他人处理"!
    const [resAlice, resBob] = await Promise.all([
      host.backend.server.inject({
        method: 'POST',
        url: `/api/entry/v1/todos/${todo.id}/resolve`,
        headers: { authorization: 'Bearer tok-alice' },
        payload: { channel: 'feishu', selectedOptionId: 'opt_409', decision: 'adopt_recommendation' },
      }),
      host.backend.server.inject({
        method: 'POST',
        url: `/api/entry/v1/todos/${todo.id}/resolve`,
        headers: { authorization: 'Bearer tok-bob' },
        payload: { channel: 'workbench', selectedOptionId: 'opt_200', decision: 'approve' },
      }),
    ]);

    const statuses = [resAlice.statusCode, resBob.statusCode].sort();
    expect(statuses).toEqual([200, 409]);

    const winnerRes = resAlice.statusCode === 200 ? resAlice : resBob;
    const loserRes = resAlice.statusCode === 409 ? resAlice : resBob;
    const winnerName = resAlice.statusCode === 200 ? '林晓' : '周明';
    const winnerChannelLabel = resAlice.statusCode === 200 ? '飞书' : '工作台';

    expect(loserRes.json<{ code: string; detail: string }>()).toMatchObject({
      code: 'entry.todo_already_resolved',
      resolvedByName: winnerName,
      resolvedChannel: resAlice.statusCode === 200 ? 'feishu' : 'workbench',
    });
    expect(loserRes.json<{ detail: string }>().detail).toContain('已由他人处理');
    expect(winnerRes.json<{ resolvedTodos: TodoItem[] }>().resolvedTodos[0]?.status).toBe('completed');

    // Gate was advanced strictly ONCE, and both Feishu card & GitHub issue received synced conclusion.
    expect(gateResolutions).toHaveLength(1);
    expect(githubSyncedEvents).toEqual([expect.objectContaining({ issueNumber: 42, actorName: winnerName })]);

    const wire = feishuSim.getMessage(sentCard.messageId)?.card;
    expect(wire).toMatchObject({ header: { template: 'green' } });
    expect(JSON.stringify(wire)).not.toContain('"callback"');
    expect(JSON.stringify(wire)).toContain(`已由 ${winnerName} 在 ${winnerChannelLabel} 处理`);
    // Auto-invalidation: pending todo becomes invalidated when its gate is cancelled.
    const cancelGateId = newId('gat');
    const cancelTodo = await host.todoNotificationService.createTodo({
      orgId: orgA.id,
      workId,
      gateId: cancelGateId,
      teamId: teamA.id,
      kind: 'spec_review',
      title: '待撤销规格评审',
      assigneeMemberIds: [alice.id],
      decisionCard: { blockingReason: '等待评审', options: [{ id: 'ok', label: '批准', value: 'ok' }] },
      actorId: 'system:spec',
      requestId: newId('req'),
    });
    expect(
      await host.todoNotificationService.invalidateGateTodos({
        orgId: orgA.id,
        gateId: cancelGateId,
        reason: 'work_cancelled',
        actorId: alice.id,
        requestId: newId('req'),
      }),
    ).toBe(1);
    expect((await host.todoNotificationService.getTodo(orgA.id, cancelTodo.id))?.status).toBe('invalidated');

    // A 500 UTF-16 unit work title may cross the 300 code point boundary in the middle of an emoji.
    const workTitle = '文'.repeat(293) + '🚀'.repeat(100) + '收尾';
    for (const kind of ['needs_human', 'merge_approval', 'spec_review'] as const) {
      const created = await host.todoNotificationService.createTodo({
        orgId: orgA.id,
        teamId: teamA.id,
        workId,
        gateId: newId('gat'),
        kind,
        title: '合并确认 · ' + workTitle,
        assigneeMemberIds: [alice.id],
        decisionCard: todo.decisionCard,
        actorId: alice.id,
        requestId: newId('req'),
      });
      expect(Array.from(created.title)).toHaveLength(300);
      expect(created.title).toBe('合并确认 · ' + '文'.repeat(292) + '…');
    }
    for (const title of [workTitle, '🚀'.repeat(300)]) {
      const created = await host.todoNotificationService.createNotification({
        orgId: orgA.id,
        teamId: teamA.id,
        workId,
        recipientMemberId: alice.id,
        topic: 'spec.pr_opened',
        severity: 'info',
        title,
        summary: workTitle,
        actorId: alice.id,
      });
      expect(Array.from(created.title)).toHaveLength(300);
      expect(created.title).toBe(title === workTitle ? '文'.repeat(293) + '🚀'.repeat(6) + '…' : title);
      expect(created.summary).toBe(workTitle);
    }
  });

  it('TC-NTF-003 triggers pre-deadline reminder, L1/L2 escalation audit, 5-min coalescing, failed delivery badge, team pending cap, SSE, and MCP tools', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 6 });
    pools.push(appPool);

    const audit = createPostgresAuditService(appPool);
    const identityDb = createDatabaseService(appPool, 'identity');
    const directoryRepo = createIdentityDirectoryRepository(identityDb);
    const authz = createAuthzService({
      repository: createRbacRepository(identityDb),
      authorizationRepository: createAuthorizationRepository(identityDb),
      audit,
    });

    const org = await directoryRepo.createOrganization({ name: '星河科技', slug: 'xinghe-ntf-003', createdBy: 'sys' });
    const team = await directoryRepo.createTeam({
      orgId: org.id,
      name: '核心平台组',
      slug: 'core-team',
      createdBy: 'sys',
    });

    const member = await directoryRepo.createMember({
      orgId: org.id,
      name: '王开发',
      email: 'dev@ntf3.test',
      createdBy: 'sys',
    });
    const teamLead = await directoryRepo.createMember({
      orgId: org.id,
      name: '林负责',
      email: 'lead@ntf3.test',
      createdBy: 'sys',
    });
    const orgAdmin = await directoryRepo.createMember({
      orgId: org.id,
      name: '陈管理',
      email: 'admin@ntf3.test',
      createdBy: 'sys',
    });

    await authz.assignRole({
      orgId: org.id,
      memberId: member.id,
      roleCode: 'member',
      scopeType: 'organization',
      scopeRefId: org.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: org.id,
      memberId: teamLead.id,
      roleCode: 'team_lead',
      scopeType: 'organization',
      scopeRefId: org.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    await authz.assignRole({
      orgId: org.id,
      memberId: orgAdmin.id,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: org.id,
      actorId: 'sys',
      requestId: newId('req'),
    });

    const otherTeam = await directoryRepo.createTeam({
      orgId: org.id,
      name: '对照团队',
      slug: 'other-team',
      createdBy: 'sys',
    });
    await directoryRepo.addMemberToTeam({ orgId: org.id, teamId: team.id, memberId: member.id, createdBy: 'sys' });
    const readers = new Map<string, string>();
    for (const roleCode of ['operator', 'org_auditor', 'budget_admin'] as const) {
      const reader = await directoryRepo.createMember({
        orgId: org.id,
        name: roleCode,
        email: roleCode + '@test.invalid',
        createdBy: 'sys',
      });
      readers.set(roleCode, reader.id);
      await authz.assignRole({
        orgId: org.id,
        memberId: reader.id,
        roleCode,
        scopeType: 'organization',
        scopeRefId: org.id,
        actorId: 'sys',
        requestId: newId('req'),
      });
    }
    const scopedLead = await directoryRepo.createMember({
      orgId: org.id,
      name: '仅本组负责人',
      email: 'scoped@test.invalid',
      createdBy: 'sys',
    });
    for (const person of [teamLead, scopedLead])
      await directoryRepo.addMemberToTeam({ orgId: org.id, teamId: team.id, memberId: person.id, createdBy: 'sys' });
    await authz.assignRole({
      orgId: org.id,
      memberId: scopedLead.id,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: team.id,
      actorId: 'sys',
      requestId: newId('req'),
    });
    let nowMs = Date.parse('2026-12-15T02:00:00.000Z');
    let failExternalDelivery = false;
    const deliveredOutboxEntries: Array<{ id: string; urgent: boolean; notificationCount: number }> = [];

    const baseAuth = createIdentityAuthProvider({ authzService: authz });
    const testAuth: AuthService = {
      authenticate(token) {
        const readerId = readers.get(token);
        if (readerId)
          return Promise.resolve({ principalId: readerId, memberId: readerId, orgId: org.id, kind: 'member' });
        if (token === 'dispatch-only')
          return Promise.resolve({
            principalId: orgAdmin.id,
            memberId: orgAdmin.id,
            orgId: org.id,
            kind: 'member',
            credentialKind: 'pat',
            scopes: ['schedule.dispatch'],
          });
        if (token === 'observer')
          return Promise.resolve({
            principalId: orgAdmin.id,
            memberId: orgAdmin.id,
            orgId: org.id,
            kind: 'member',
            credentialKind: 'pat',
            scopes: ['observe.view'],
          });
        if (token === 'readonly-admin')
          return Promise.resolve({
            principalId: orgAdmin.id,
            memberId: orgAdmin.id,
            orgId: org.id,
            kind: 'member',
            credentialKind: 'pat',
            scopes: ['work.view'],
          });
        if (token === 'tok-scoped')
          return Promise.resolve({
            principalId: scopedLead.id,
            memberId: scopedLead.id,
            orgId: org.id,
            kind: 'member',
          });
        if (token === 'tok-member') {
          return Promise.resolve({ principalId: member.id, memberId: member.id, orgId: org.id, kind: 'member' });
        }
        if (token === 'tok-lead') {
          return Promise.resolve({ principalId: teamLead.id, memberId: teamLead.id, orgId: org.id, kind: 'member' });
        }
        if (token === 'tok-admin') {
          return Promise.resolve({ principalId: orgAdmin.id, memberId: orgAdmin.id, orgId: org.id, kind: 'member' });
        }
        return Promise.reject(new Error('invalid token'));
      },
      ...(baseAuth.authorize ? { authorize: (i) => baseAuth.authorize!(i) } : {}),
    };

    const host = createCoreHost({
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl, FASRUN_CORE_HOST: '127.0.0.1', FASRUN_CORE_PORT: '0' },
      logger: silent,
      auth: testAuth,
      entryClock: () => new Date(nowMs),
      entryOutboxDelivery: {
        deliver(entry) {
          if (failExternalDelivery) {
            return Promise.reject(new Error('Simulated Feishu webhook timeout'));
          }
          deliveredOutboxEntries.push({
            id: entry.id,
            urgent: entry.urgent,
            notificationCount: entry.notificationIds.length,
          });
          return Promise.resolve();
        },
      },
    });
    hosts.push(host);
    await host.backend.start();
    await host.backend.server.listen({ host: '127.0.0.1', port: 0 });
    const port = (host.backend.server.server.address() as AddressInfo).port;

    const executionPolicy = (token: string, id: string, body?: object) =>
      host.backend.server.inject({
        method: body ? 'PUT' : 'GET',
        url: '/api/orchestration/v1/teams/' + id + '/execution-policy',
        headers: { authorization: 'Bearer ' + token },
        ...(body ? { payload: body } : {}),
      });
    const templateKey = { channel: 'email', scenario: 'identity_role_changed', locale: 'zh-CN' };
    const templates = (method: 'PUT' | 'GET' | 'DELETE', token = 'tok-admin', title = '组织 {{organization}}') =>
      host.backend.server.inject({
        method,
        url:
          '/api/entry/v1/notification-templates' +
          (method === 'DELETE' ? '?' + new URLSearchParams(templateKey).toString() : ''),
        headers: { authorization: 'Bearer ' + token },
        ...(method === 'PUT' ? { payload: { ...templateKey, subjectTemplate: title, bodyTemplate: '{{title}}' } } : {}),
      });
    expect((await templates('PUT', 'readonly-admin')).statusCode).toBe(403);
    expect((await templates('PUT', 'tok-scoped')).statusCode).toBe(403);
    expect((await templates('PUT')).statusCode).toBe(200);
    expect((await templates('PUT', 'tok-admin', '变更提醒')).statusCode).toBe(200);
    expect((await templates('GET')).json<{ items: unknown[] }>().items).toContainEqual(
      expect.objectContaining({ ...templateKey, overridden: true, subjectTemplate: '变更提醒' }),
    );
    expect((await templates('DELETE')).statusCode).toBe(200);
    expect((await templates('GET')).json<{ items: unknown[] }>().items).toContainEqual(
      expect.objectContaining({ ...templateKey, overridden: false }),
    );
    const organizationPolicy = (token: string, body?: object) =>
      host.backend.server.inject({
        method: body ? 'PUT' : 'GET',
        url: '/api/orchestration/v1/organization/execution-policy',
        headers: { authorization: 'Bearer ' + token },
        ...(body ? { payload: body } : {}),
      });
    expect((await organizationPolicy('tok-admin')).json()).toMatchObject({
      canEdit: true,
      policy: { orgMaxConcurrency: 16, budgetDowngradeThresholdPct: 95, traceRetentionDays: 30 },
    });
    for (const token of readers.keys()) {
      expect((await organizationPolicy(token)).json()).toMatchObject({ canEdit: false });
      expect((await organizationPolicy(token, { orgMaxConcurrency: 9 })).statusCode).toBe(403);
    }
    for (const token of ['tok-member', 'tok-scoped', 'readonly-admin'])
      expect((await organizationPolicy(token)).statusCode).toBe(403);
    for (const token of ['dispatch-only', 'operator']) {
      expect((await executionPolicy(token, team.id)).json()).toMatchObject({
        canEdit: true,
        canEditPendingLimit: false,
      });
      expect((await executionPolicy(token, team.id, { maxPendingDecisions: 2 })).statusCode).toBe(403);
    }
    for (const invalid of [
      { defaultTeamMaxConcurrency: 17 },
      { minNodeVersion: '0.0.1' },
      { maxNodeVersion: '99.0.0' },
      { recommendedNodeVersion: 'bad' },
      { defaultL2EscalationMinutes: 30 },
      { maxL2EscalationMinutes: 240 },
      { traceRetentionDays: 6 },
      { budgetDowngradeThresholdPct: 101 },
    ])
      expect((await organizationPolicy('tok-admin', invalid)).statusCode).toBe(422);
    const original = await executionPolicy('tok-scoped', team.id);
    expect(original.statusCode, original.body).toBe(200);
    expect(original.json()).toMatchObject({
      canEdit: true,
      policy: {
        teamMaxConcurrency: null,
        inheritsTeamMaxConcurrency: true,
        defaultPriority: 'P2',
        l1EscalationMinutes: 30,
        l2EscalationMinutes: 60,
      },
      pendingDecisionLimit: { memberCount: 3, defaultMaxPendingDecisions: 15, maxPendingDecisions: 15 },
    });
    for (const payload of [undefined, { teamMaxConcurrency: 2 }]) {
      expect((await executionPolicy('tok-scoped', otherTeam.id, payload)).statusCode).toBe(403);
      expect((await executionPolicy('tok-member', team.id, payload)).statusCode).toBe(403);
    }
    expect((await executionPolicy('observer', team.id)).json()).toMatchObject({ canEdit: false });
    expect((await executionPolicy('observer', team.id, { defaultPriority: 'P1' })).statusCode).toBe(403);
    for (const invalid of [
      { teamMaxConcurrency: 99999 },
      { teamMaxConcurrency: 0 },
      { preferredNodeLabels: ['bad tag'] },
      { defaultPriority: 'P0' },
      { l1EscalationMinutes: 2 },
      { l1EscalationMinutes: 20, l2EscalationMinutes: 20 },
      { l2EscalationMinutes: 29 },
      { l2EscalationMinutes: 2881 },
      { maxPendingDecisions: 0 },
    ])
      expect((await executionPolicy('tok-scoped', team.id, invalid)).statusCode).toBe(422);
    const settings = {
      teamMaxConcurrency: 2,
      defaultPriority: 'P1',
      preferredNodeLabels: ['linux', 'gpu'],
      budgetDowngradeExemptP1: false,
      l1EscalationMinutes: 12,
      l2EscalationMinutes: 20,
    };
    const saved = await executionPolicy('tok-scoped', team.id, { ...settings, maxPendingDecisions: 7 });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await executionPolicy('tok-scoped', team.id)).json()).toMatchObject({
      policy: { ...settings, inheritsTeamMaxConcurrency: false },
      pendingDecisionLimit: { maxPendingDecisions: 7 },
    });
    expect(
      (await audit.list!(org.id, 100)).some(
        (a) => a.action === 'orchestration.team_execution_policy.updated' && a.actorId === scopedLead.id,
      ),
    ).toBe(true);

    const tightened = {
      orgMaxConcurrency: 1,
      defaultTeamMaxConcurrency: 1,
      budgetDowngradeThresholdPct: 83,
      allowP1BudgetExempt: false,
      defaultL1EscalationMinutes: 5,
      defaultL2EscalationMinutes: 9,
      maxL1EscalationMinutes: 5,
      maxL2EscalationMinutes: 10,
      maxPendingDecisionsCap: 4,
      traceRetentionDays: 7,
    };
    expect((await executionPolicy('tok-admin', otherTeam.id, { maxPendingDecisions: 3 })).statusCode).toBe(200);
    expect(await host.orchestrationRepository.getTeamExecutionPolicy(org.id, otherTeam.id)).toBeUndefined();
    const orgUpdate = await organizationPolicy('tok-admin', tightened);
    expect(orgUpdate.statusCode, orgUpdate.body).toBe(200);
    expect((await organizationPolicy('operator')).json()).toMatchObject({ policy: tightened });
    expect((await executionPolicy('tok-scoped', team.id)).json()).toMatchObject({
      orgBaseline: tightened,
      policy: { effectiveTeamMaxConcurrency: 1 },
      effective: {
        l1EscalationMinutes: 5,
        l2EscalationMinutes: 10,
        budgetDowngradeExemptP1: false,
        maxPendingDecisions: 4,
      },
    });
    expect((await executionPolicy('tok-admin', otherTeam.id)).json()).toMatchObject({
      pendingDecisionLimit: { defaultMaxPendingDecisions: 5, maxPendingDecisions: 3 },
      policy: { l1EscalationMinutes: 5, l2EscalationMinutes: 9 },
    });
    for (const invalid of [
      { maxPendingDecisions: 5 },
      { teamMaxConcurrency: 2 },
      { budgetDowngradeExemptP1: true },
      { l1EscalationMinutes: 6 },
      { l2EscalationMinutes: 11 },
    ])
      expect((await executionPolicy('tok-scoped', team.id, invalid)).statusCode).toBe(422);
    expect(
      (await host.todoNotificationService.checkTeamPendingDecisionCapacity(org.id, team.id, 'human'))
        .maxPendingDecisions,
    ).toBe(4);
    expect(
      (await audit.list!(org.id, 100)).some(
        (a) => a.action === 'orchestration.org_execution_policy.updated' && a.actorId === orgAdmin.id,
      ),
    ).toBe(true);
    await organizationPolicy('tok-admin', { maxPendingDecisionsCap: null });
    // A platform minimum raised after this organization set an older ceiling must not lock unrelated edits.
    await host.orchestrationRepository.upsertOrganizationExecutionPolicy(org.id, orgAdmin.id, {
      ...(await organizationPolicy('tok-admin')).json<{
        policy: Parameters<typeof host.orchestrationRepository.upsertOrganizationExecutionPolicy>[2];
      }>().policy,
      maxNodeVersion: '0.0.1',
    });
    expect((await organizationPolicy('tok-admin', { traceRetentionDays: 7 })).statusCode).toBe(200);
    const about = await host.aboutService.getAbout({ orgId: org.id, memberId: orgAdmin.id });
    expect(about.nodeVersionPolicy.maxSupportedVersion).toBe('0.0.1');
    expect(
      (await executionPolicy('tok-admin', team.id)).json<{
        orgBaseline: { nodeVersionPolicy: { recommendedVersion?: string } };
      }>().orgBaseline.nodeVersionPolicy.recommendedVersion,
    ).toBeUndefined();
    expect((await organizationPolicy('tok-admin', { maxNodeVersion: null })).statusCode).toBe(200);
    const telemetry = host.insightTelemetryStore;
    const stale = nowMs - 8 * 86400000;
    const otherOrg = newId('org');
    const traceId = '1'.repeat(32);
    for (const orgId of [org.id, otherOrg]) {
      for (const time of [stale, nowMs]) {
        const spanId = (time === stale ? 'a' : 'b').repeat(16);
        const common = { orgId, teamId: team.id, workId: newId('wrk'), executionId: newId('exe'), attributes: {} };
        const timestamp = new Date(time).toISOString();
        await telemetry.upsertSpan({
          ...common,
          traceId,
          spanId,
          parentSpanId: null,
          name: 'retention',
          kind: 'step_run',
          stepId: 'step',
          status: 'ok',
          controlFlowVersion: '1.0.0',
          startTimeMs: time,
          endTimeMs: time + 1,
          durationMs: 1,
          events: [],
        });
        await telemetry.insertLog({
          ...common,
          traceId,
          spanId,
          timestamp,
          component: 'core',
          plugin: 'environment',
          stepId: 'step',
          level: 'info',
          message: 'retention',
        });
        await telemetry.insertMetric({ ...common, timestamp, name: 'retention', value: 1, unit: 'ms' });
      }
    }
    await telemetry.pruneExpiredTelemetry(org.id, tightened.traceRetentionDays, new Date(nowMs));
    for (const orgId of [org.id, otherOrg]) {
      const expected = orgId === org.id ? 1 : 2;
      expect(await telemetry.getTraceSpans(orgId, traceId)).toHaveLength(expected);
      expect(await telemetry.getTraceLogs(orgId, traceId)).toHaveLength(expected);
      expect(await telemetry.listMetricSamples({ orgId, metricName: 'retention' })).toHaveLength(expected);
    }
    // 1. Configure team pending limit: member cannot update (403); team_lead with automation.manage sets memberCount=2 -> default 10, then custom 2.
    const forbiddenLimitRes = await host.backend.server.inject({
      method: 'PUT',
      url: `/api/entry/v1/team-pending-limits/${team.id}`,
      headers: { authorization: 'Bearer tok-member' },
      payload: { memberCount: 2 },
    });
    expect(forbiddenLimitRes.statusCode).toBe(403);

    const defaultLimitRes = await host.backend.server.inject({
      method: 'PUT',
      url: `/api/entry/v1/team-pending-limits/${team.id}`,
      headers: { authorization: 'Bearer tok-lead' },
      payload: { memberCount: 3 },
    });
    expect(defaultLimitRes.statusCode).toBe(200);
    expect(defaultLimitRes.json<{ maxPendingDecisions: number }>().maxPendingDecisions).toBe(15);

    // Override maxPendingDecisions to 2 so we can test hitting the cap cleanly.
    const customLimitRes = await host.backend.server.inject({
      method: 'PUT',
      url: `/api/entry/v1/team-pending-limits/${team.id}`,
      headers: { authorization: 'Bearer tok-lead' },
      payload: { memberCount: 3, maxPendingDecisions: 2 },
    });
    expect(customLimitRes.statusCode).toBe(200);
    expect(customLimitRes.json<{ maxPendingDecisions: number }>().maxPendingDecisions).toBe(2);

    const sendScoped = (
      url: string,
      token: string,
      selected?: string,
      payload?: Record<string, unknown>,
      method: 'GET' | 'POST' | 'PUT' | 'PATCH' = payload ? 'POST' : 'GET',
    ) =>
      host.backend.server.inject({
        method,
        url: '/api/' + url,
        headers: { authorization: 'Bearer ' + token, ...(selected ? { 'x-fasrun-team-id': selected } : {}) },
        ...(payload ? { payload } : {}),
      });
    const listLimits = 'entry/v1/team-pending-limits';
    const guidelines = 'knowledge/v1/guidelines';
    const adminRule = (slug: string, teamId: string | null) => ({
      slug,
      title: slug,
      contentMarkdown: 'content',
      teamId,
    });
    expect((await sendScoped('entry/v1/notifications', 'tok-scoped', otherTeam.id)).statusCode).toBe(403);
    expect((await sendScoped('entry/v1/notifications', 'tok-scoped', team.id)).statusCode).toBe(200);
    for (const [slug, id] of [
      ['shared-rule', null],
      ['a-rule', team.id],
      ['b-rule', otherTeam.id],
    ] as const) {
      const out = await sendScoped(guidelines, 'tok-admin', undefined, adminRule(slug, id));
      expect(out.statusCode, out.body).toBe(200);
    }
    const rules = await sendScoped(guidelines, 'tok-member');
    expect(
      rules
        .json<{ items: { slug: string }[] }>()
        .items.map((r) => r.slug)
        .sort(),
    ).toEqual(['a-rule', 'shared-rule']);
    for (const url of [
      guidelines + '?teamId=' + otherTeam.id,
      'entry/v1/search?q=ab&teamId=' + otherTeam.id,
      'orchestration/v1/proactive/rules?teamId=' + otherTeam.id,
      'orchestration/v1/merge-assessments?teamId=' + otherTeam.id,
    ]) {
      expect((await sendScoped(url, 'tok-member')).statusCode, url).toBe(403);
    }
    for (const id of [otherTeam.id, null]) {
      expect((await sendScoped(guidelines, 'tok-scoped', team.id, adminRule('denied', id))).statusCode).toBe(403);
    }
    expect((await sendScoped(guidelines, 'tok-scoped', team.id, adminRule('a-allowed', team.id))).statusCode).toBe(200);
    for (const resource of ['processes', 'spec-templates'])
      expect((await sendScoped('knowledge/v1/' + resource, 'tok-scoped', team.id, {})).statusCode).toBe(403);
    const otherLimit = listLimits + '/' + otherTeam.id;
    expect((await sendScoped(otherLimit, 'tok-admin', undefined, { memberCount: 2 }, 'PUT')).statusCode).toBe(200);
    expect((await sendScoped(otherLimit, 'tok-scoped', team.id, { memberCount: 2 }, 'PUT')).statusCode).toBe(403);
    expect((await sendScoped(otherLimit, 'tok-scoped', undefined, { memberCount: 2 }, 'PUT')).statusCode).toBe(403);
    const limits = await sendScoped(listLimits, 'tok-member');
    expect(limits.json<{ items: { teamId: string }[] }>().items.map((i) => i.teamId)).toEqual([team.id]);
    // 2. Create 2 pending todos with deadline 1 hour from now (reaches team cap of 2).
    const deadlineIso = new Date(nowMs + 60 * 60 * 1000).toISOString();
    const todo1 = await host.todoNotificationService.createTodo({
      orgId: org.id,
      workId: newId('wrk'),
      gateId: newId('gat'),
      teamId: team.id,
      kind: 'spec_review',
      title: '需求规格评审 #1',
      assigneeMemberIds: [member.id],
      decisionCard: { blockingReason: '等待需求确认', options: [{ id: 'a', label: '批准', value: 'a' }] },
      deadlineAt: deadlineIso,
      actorId: 'system:spec',
      requestId: newId('req'),
    });
    await host.todoNotificationService.createTodo({
      orgId: org.id,
      workId: newId('wrk'),
      gateId: newId('gat'),
      teamId: team.id,
      kind: 'needs_human',
      title: '人工介入 #2',
      assigneeMemberIds: [member.id],
      decisionCard: { blockingReason: '超出重试上限', options: [{ id: 't', label: '接管', value: 't' }] },
      actorId: 'system:orchestration',
      requestId: newId('req'),
    });

    // At cap (2/2): proactive & scheduled work MUST be paused_by_pending_limit, while human-initiated work is ALWAYS allowed!
    expect(
      await host.todoNotificationService.checkTeamPendingDecisionCapacity(org.id, team.id, 'proactive'),
    ).toMatchObject({ allowed: false, status: 'paused_by_pending_limit', pendingCount: 2, maxPendingDecisions: 2 });
    expect(
      await host.todoNotificationService.checkTeamPendingDecisionCapacity(org.id, team.id, 'scheduled'),
    ).toMatchObject({ allowed: false, status: 'paused_by_pending_limit', pendingCount: 2, maxPendingDecisions: 2 });
    expect(await host.todoNotificationService.checkTeamPendingDecisionCapacity(org.id, team.id, 'human')).toMatchObject(
      { allowed: true, pendingCount: 2, maxPendingDecisions: 2 },
    );

    // 3. Advance clock to 15 min before deadline -> sends pre-deadline reminder ONCE.
    nowMs += 45 * 60 * 1000;
    const scanRemind1 = await host.todoNotificationService.runReminderAndEscalationScan({
      orgId: org.id,
      resolveTeamLeadIds: () => [teamLead.id],
      resolveOrgAdminIds: () => [orgAdmin.id],
      requestId: newId('req'),
    });
    expect(scanRemind1.remindedTodoIds).toEqual([todo1.id]);
    const scanRemindDup = await host.todoNotificationService.runReminderAndEscalationScan({
      orgId: org.id,
      resolveTeamLeadIds: () => [teamLead.id],
      resolveOrgAdminIds: () => [orgAdmin.id],
      requestId: newId('req'),
    });
    expect(scanRemindDup.remindedTodoIds).toEqual([]);

    // 4. Advance clock past deadline -> L1 escalates to teamLead (appears in teamLead's pending todos!).
    const scan = () =>
      host.todoNotificationService.runReminderAndEscalationScan({
        orgId: org.id,
        resolveTeamLeadIds: () => [teamLead.id],
        resolveOrgAdminIds: () => [orgAdmin.id],
        requestId: newId('req'),
      });
    nowMs = Date.parse(deadlineIso) + 5 * 60_000 - 1;
    expect((await scan()).l1EscalatedTodoIds).toEqual([]);
    nowMs++;
    const scanL1 = await host.todoNotificationService.runReminderAndEscalationScan({
      orgId: org.id,
      resolveTeamLeadIds: () => [teamLead.id],
      resolveOrgAdminIds: () => [orgAdmin.id],
      requestId: newId('req'),
    });
    expect(scanL1.l1EscalatedTodoIds).toEqual([todo1.id]);
    const leadTodos = await host.todoNotificationService.listTodos({ orgId: org.id, memberId: teamLead.id });
    expect(leadTodos.some((t) => t.id === todo1.id && t.escalationLevel === 1)).toBe(true);

    // The configured L2 deadline applies before the legacy 60-minute fallback.
    nowMs = Date.parse(deadlineIso) + 10 * 60_000 - 1;
    expect((await scan()).l2EscalatedTodoIds).toEqual([]);
    nowMs++;
    const scanL2 = await host.todoNotificationService.runReminderAndEscalationScan({
      orgId: org.id,
      resolveTeamLeadIds: () => [teamLead.id],
      resolveOrgAdminIds: () => [orgAdmin.id],
      requestId: newId('req'),
    });
    expect(scanL2.l2EscalatedTodoIds).toEqual([todo1.id]);
    const adminTodos = await host.todoNotificationService.listTodos({ orgId: org.id, memberId: orgAdmin.id });
    expect(adminTodos.some((t) => t.id === todo1.id && t.escalationLevel === 2)).toBe(true);

    // 6. Verify 5-minute coalescing: 3 non-urgent notifications within same window coalesce into 1 outbox row, while todos/escalations never coalesce!
    await host.todoNotificationService.dispatchPendingOutbox(org.id); // drain prior urgent todo/escalation outbox entries
    await host.todoNotificationService.upsertPreference({
      orgId: org.id,
      memberId: member.id,
      eventType: 'work.step_completed',
      channels: ['workbench', 'feishu'],
      actorId: member.id,
    });
    const beforeNonUrgentOutbox = (await host.todoNotificationService.listOutboxEntries(org.id)).length;

    const n1 = await host.todoNotificationService.createNotification({
      orgId: org.id,
      recipientMemberId: member.id,
      topic: 'work.step_completed',
      severity: 'info',
      title: '步骤 1 完成',
      summary: '代码生成完成',
      actorId: 'sys',
    });
    const n2 = await host.todoNotificationService.createNotification({
      orgId: org.id,
      recipientMemberId: member.id,
      topic: 'work.step_completed',
      severity: 'info',
      title: '步骤 2 完成',
      summary: '单元测试通过',
      actorId: 'sys',
    });
    const n3 = await host.todoNotificationService.createNotification({
      orgId: org.id,
      recipientMemberId: member.id,
      topic: 'work.step_completed',
      severity: 'info',
      title: '步骤 3 完成',
      summary: 'PR 已更新',
      actorId: 'sys',
    });

    const allOutbox = await host.todoNotificationService.listOutboxEntries(org.id);
    expect(allOutbox.length).toBe(beforeNonUrgentOutbox + 1); // 3 notifications coalesced into 1!
    const coalescedEntry = allOutbox.find((e) => e.notificationIds.includes(n1.id));
    expect(coalescedEntry?.coalesceKey).not.toBeNull();
    expect(coalescedEntry?.notificationIds).toEqual([n1.id, n2.id, n3.id]);
    expect(coalescedEntry?.payload['coalesced']).toBe(true);

    // All urgent todo/escalation outbox entries MUST have coalesceKey === null.
    const urgentEntries = allOutbox.filter((e) => e.urgent);
    expect(urgentEntries.length).toBeGreaterThanOrEqual(4);
    expect(urgentEntries.some((e) => e.channel === 'feishu' && e.payload['kind'] === 'todo_deadline_reminder')).toBe(
      true,
    );
    expect(urgentEntries.every((e) => e.coalesceKey === null)).toBe(true);

    // 7. Outbox delivery failure marks notification.channelDeliveryStatus.feishu = 'failed' for workbench display.
    failExternalDelivery = true;
    expect((await host.todoNotificationService.dispatchPendingOutbox(org.id)).dispatchedCount).toBe(0);
    nowMs += 300000;
    const failedDispatch = await host.todoNotificationService.dispatchPendingOutbox(org.id);
    expect(failedDispatch.failedIds).toContain(coalescedEntry!.id);
    expect(
      (await host.todoNotificationService.listNotifications({ orgId: org.id, recipientMemberId: member.id })).find(
        (n) => n.id === n1.id,
      )?.channelDeliveryStatus['feishu'],
    ).toBe('pending');
    for (const delay of [30000, 120000, 600000]) {
      nowMs += delay;
      await host.todoNotificationService.dispatchPendingOutbox(org.id);
    }
    const memberNotifications = await host.todoNotificationService.listNotifications({
      orgId: org.id,
      recipientMemberId: member.id,
    });
    const failedN1 = memberNotifications.find((n) => n.id === n1.id);
    expect(failedN1?.channelDeliveryStatus['feishu']).toBe('failed');
    expect(failedN1?.channelDeliveryStatus['workbench']).toBe('delivered');

    expect((await audit.list?.(org.id, 100))?.some((r) => r.action === 'entry.outbox_failed')).toBe(true);
    const replay = (token: string) =>
      host.backend.server.inject({
        method: 'POST',
        url: '/api/entry/v1/notification-outbox/' + coalescedEntry!.id + '/retry',
        headers: { authorization: 'Bearer ' + token },
      });
    expect(
      (await host.backend.server.inject({ method: 'GET', url: '/api/entry/v1/mail/open?token=none' })).statusCode,
    ).toBe(503);
    expect((await replay('readonly-admin')).statusCode).toBe(403);
    const dlq = 'entry/v1/notification-outbox?status=failed&limit=100';
    expect((await sendScoped(dlq, 'tok-member')).statusCode).toBe(403);
    expect((await sendScoped(dlq, 'tok-admin')).json<{ items: unknown[] }>().items).toContainEqual(
      expect.objectContaining({ id: coalescedEntry!.id, recipientMemberId: member.id, recipientName: member.name }),
    );
    const failedPage = (await sendScoped(dlq + '&channel=feishu', 'tok-admin')).json<{
      summary: { failed: number };
      items: unknown[];
    }>();
    expect(failedPage.summary.failed).toBeGreaterThan(0);
    expect(failedPage.items).toContainEqual(
      expect.objectContaining({ id: coalescedEntry!.id, notificationCount: 3, errorKind: 'transient' }),
    );
    expect((await replay('tok-member')).statusCode).toBe(403);
    expect((await replay('tok-admin')).statusCode).toBe(200);
    expect((await replay('tok-admin')).statusCode).toBe(409);
    for (const delay of [0, 30000, 120000, 600000]) {
      nowMs += delay;
      await host.todoNotificationService.dispatchPendingOutbox(org.id);
    }
    const retried = await host.backend.server.inject({
      method: 'POST',
      url: '/api/entry/v1/notification-outbox/retry-failed',
      headers: { authorization: 'Bearer tok-admin' },
      payload: { channel: 'feishu', limit: 50 },
    });
    expect(retried.statusCode, retried.body).toBe(200);
    expect(retried.json<{ count: number }>().count).toBeGreaterThan(0);
    expect((await audit.list?.(org.id, 100))?.some((r) => r.action === 'entry.outbox_batch_retried')).toBe(true);
    failExternalDelivery = false;
    const consumers = await Promise.all([
      host.todoNotificationService.dispatchPendingOutbox(org.id),
      host.todoNotificationService.dispatchPendingOutbox(org.id),
    ]);
    expect(consumers.flatMap((r) => r.sentIds).filter((id) => id === coalescedEntry!.id)).toHaveLength(1);
    const repo = createEntryTodoNotificationRepository(createDatabaseService(appPool, 'entry'));
    const sentId = coalescedEntry!.id;
    expect(
      await repo.markOutboxFailed({
        orgId: org.id,
        outboxId: sentId,
        terminal: true,
        now: new Date(nowMs),
        nextAttemptAt: new Date(nowMs),
        errorMessage: 'late failure',
      }),
    ).toBeUndefined();
    expect(await repo.markOutboxSent(org.id, sentId, new Date(nowMs))).toBeUndefined();
    expect((await repo.listOutboxEntries(org.id)).find((row) => row.id === sentId)?.status).toBe('sent');
    // 8. Mandatory notification preference cannot be disabled.
    await host.todoNotificationService.upsertPreference({
      orgId: org.id,
      memberId: member.id,
      eventType: 'todo.escalated',
      channels: ['workbench', 'feishu'],
      mandatory: true,
      actorId: orgAdmin.id,
    });
    const disableMandatoryRes = await host.backend.server.inject({
      method: 'PUT',
      url: '/api/entry/v1/notification-preferences',
      headers: { authorization: 'Bearer tok-member' },
      payload: { eventType: 'todo.escalated', channels: [] },
    });
    expect(disableMandatoryRes.statusCode).toBe(403);

    const preferenceRes = await host.backend.server.inject({
      method: 'PUT',
      url: '/api/entry/v1/notification-preferences',
      headers: { authorization: 'Bearer tok-member' },
      payload: { eventType: 'todo.review', channels: ['workbench', 'email'] },
    });
    expect(preferenceRes.statusCode).toBe(200);
    const reviewNotice = await host.todoNotificationService.createNotification({
      orgId: org.id,
      recipientMemberId: member.id,
      topic: 'todo.code_review',
      severity: 'info',
      title: '评审',
      summary: '检查渠道',
      actorId: member.id,
    });
    expect(reviewNotice.channelDeliveryStatus).toEqual({ workbench: 'delivered' });
    expect(reviewNotice.actionUrl).toBeNull();
    expect((await host.todoNotificationService.listOutboxEntries(org.id)).some((row) => row.channel === 'email')).toBe(
      false,
    );
    // Delivery is verified with a positive marker after all negative cases.
    // 9. SSE real-time stream receives newly published notification event immediately (< 1s).
    const sseAbort = new AbortController();
    const ssePromise = (async () => {
      const res = await fetch(`http://127.0.0.1:${String(port)}/api/entry/v1/events/stream`, {
        headers: { authorization: 'Bearer tok-member' },
        signal: sseAbort.signal,
      });
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      while (true) {
        const chunk = (await reader.read()) as { done: boolean; value?: Uint8Array };
        if (chunk.done) break;
        if (chunk.value) buf += decoder.decode(chunk.value, { stream: true });
        if (buf.includes('event: notification.created')) return buf;
      }
      return buf;
    })();
    // Wait briefly for SSE subscriber to attach, then emit notification.
    for (let i = 0; i < 40 && host.entryEventStreamHub.getSubscriberCount(org.id) === 0; i++) {
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(host.entryEventStreamHub.getSubscriberCount(org.id)).toBe(1);
    failExternalDelivery = false;
    host.entryEventStreamHub.publish(org.id, 'todo.updated', {
      teamId: otherTeam.id,
      assigneeMemberIds: [member.id],
      todoId: 'cross-team',
    });
    host.entryEventStreamHub.publish(org.id, 'todo.updated', {
      teamId: team.id,
      assigneeMemberIds: [teamLead.id],
      todoId: 'other-assignee',
    });
    host.entryEventStreamHub.publish(org.id, 'notification.created', {
      recipientMemberId: teamLead.id,
      title: 'other-recipient',
    });
    host.entryEventStreamHub.publish(org.id, 'execution.status', { teamId: otherTeam.id, status: 'outside' });
    host.entryEventStreamHub.publish(org.id, 'todo.updated', {
      teamId: team.id,
      assigneeMemberIds: [member.id],
      todoId: 'own-todo',
    });
    await host.todoNotificationService.createNotification({
      orgId: org.id,
      recipientMemberId: member.id,
      topic: 'execution.finished',
      severity: 'info',
      title: 'SSE 实时通知',
      summary: '执行已完成',
      externalChannels: ['workbench'],
      actorId: 'sys',
    });
    const ssePayload = await ssePromise;
    sseAbort.abort();
    expect(ssePayload).toContain('event: notification.created');
    expect(ssePayload).not.toMatch(/other-recipient|cross-team|other-assignee|outside/);
    expect(ssePayload).toContain('own-todo');
    expect(ssePayload).toContain('SSE 实时通知');

    // 10. MCP tools entry.list_todos and entry.list_notifications match HTTP responses.
    const mcpTools = createM3EntryMcpTools({ todoNotificationService: host.todoNotificationService });
    const listTodosTool = mcpTools.find((t) => t.name === 'entry.list_todos')!;
    const listNotifsTool = mcpTools.find((t) => t.name === 'entry.list_notifications')!;

    const httpTodos = (
      await host.backend.server.inject({
        method: 'GET',
        url: '/api/entry/v1/todos',
        headers: { authorization: 'Bearer tok-member' },
      })
    ).json<{ items: TodoItem[]; pendingCount: number }>();

    const mcpTodos = (await listTodosTool.execute(
      {},
      {
        orgId: org.id,
        principalId: member.id,
        actorDisplay: member.name,
        permissions: ['work.view'],
        readOnlyMode: false,
        requestId: newId('req'),
      },
    )) as { items: Array<{ id: string }>; pendingCount: number };
    expect(mcpTodos.pendingCount).toBe(httpTodos.pendingCount);
    expect(mcpTodos.items.map((i) => i.id)).toEqual(httpTodos.items.map((i) => i.id));

    const httpNotifs = (
      await host.backend.server.inject({
        method: 'GET',
        url: '/api/entry/v1/notifications',
        headers: { authorization: 'Bearer tok-member' },
      })
    ).json<{ items: NotificationItem[]; unreadCount: number }>();

    const mcpNotifs = (await listNotifsTool.execute(
      {},
      {
        orgId: org.id,
        principalId: member.id,
        actorDisplay: member.name,
        permissions: ['work.view'],
        readOnlyMode: false,
        requestId: newId('req'),
      },
    )) as { items: Array<{ id: string }>; unreadCount: number };
    expect(mcpNotifs.unreadCount).toBe(httpNotifs.unreadCount);
    expect(mcpNotifs.items.map((i) => i.id)).toEqual(httpNotifs.items.map((i) => i.id));

    type NoticePage = { items: { id: string; severity: string }[]; unreadCount: number; nextCursor: string };
    const notices = 'entry/v1/notifications';
    const list = async (query = '') => (await sendScoped(notices + query, 'tok-member')).json<NoticePage>();
    const update = (suffix: string, payload: Record<string, unknown> = {}) =>
      sendScoped(notices + '/' + suffix, 'tok-member', undefined, payload);
    const alerts = await list('?alertsOnly=true');
    expect(alerts.items.length).toBeGreaterThan(0);
    expect(alerts.items.every((n) => ['warning', 'error'].includes(n.severity))).toBe(true);
    expect(alerts.items.some((n) => n.severity === 'warning')).toBe(true);
    const first = await list('?limit=1');
    expect(first.items).toHaveLength(1);
    expect((await list('?limit=1&cursor=' + encodeURIComponent(first.nextCursor))).items[0]!.id).not.toBe(
      first.items[0]!.id,
    );
    expect((await list()).items).toContainEqual(
      expect.objectContaining({ teamId: team.id, actionUrl: '/todos?todo=' + todo1.id }),
    );
    await directoryRepo.addMemberToTeam({ orgId: org.id, teamId: otherTeam.id, memberId: member.id, createdBy: 'sys' });
    const note = await host.todoNotificationService.createNotification({
      orgId: org.id,
      recipientMemberId: member.id,
      teamId: otherTeam.id,
      topic: 'environment.node',
      warningKey: 'offline:node',
      title: 'restricted',
      summary: 'private',
      severity: 'info',
      actorId: 'sys',
      actionUrl: '/works/detail?work=abc',
      externalChannels: ['workbench'],
    });
    const filter = '?teamId=' + otherTeam.id;
    expect((await list(filter)).items[0]!.id).toBe(note.id);
    expect((await update('read-all', { teamId: otherTeam.id })).json()).toMatchObject({
      updatedCount: 1,
      unreadCount: 0,
    });
    expect((await update('unread', { ids: [note.id] })).json<{ updatedCount: unknown }>().updatedCount).toBe(1);
    expect((await update(note.id + '/read')).json<{ readAt: unknown }>().readAt).toBeTruthy();
    expect((await update(note.id + '/unread')).json<{ readAt: unknown }>().readAt).toBeNull();
    expect((await update(note.id + '/archive')).json<{ archivedAt: unknown }>().archivedAt).toBeTruthy();
    expect((await list(filter)).items).toEqual([]);
    expect((await list(filter + '&includeArchived=true')).items[0]!.id).toBe(note.id);
    const archive = await list(filter + '&archivedOnly=true');
    expect(archive.items.map((item) => item.id)).toEqual([note.id]);
    await update(note.id + '/archive', { archived: false });
    expect((await list(filter + '&archivedOnly=true')).items).toEqual([]);
    expect((await list(filter)).unreadCount).toBe(archive.unreadCount + 1);
    const activeList = (
      await sendScoped(notices + '?teamId=' + otherTeam.id + '&includeOrgWide=false', 'tok-member', team.id)
    ).json<NoticePage>();
    expect(activeList.items).toContainEqual(expect.objectContaining({ id: n1.id }));
    expect(activeList.items).toContainEqual(expect.objectContaining({ teamId: team.id }));
    expect(activeList.items).not.toContainEqual(expect.objectContaining({ id: note.id }));
    expect(activeList.unreadCount).toBe((await list()).unreadCount - 1);
    expect((await sendScoped(notices + '/' + note.id + '/read', 'tok-member', team.id, {})).statusCode).toBe(404);
    const bulk = await sendScoped(notices + '/read-all', 'tok-member', team.id, { teamId: otherTeam.id });
    expect(bulk.json()).toMatchObject({ updatedCount: activeList.unreadCount, unreadCount: 0 });
    expect((await list('?unreadOnly=true')).items.map((n: { id: string }) => n.id)).toEqual([note.id]);
    await directoryRepo.removeMemberFromTeam(org.id, otherTeam.id, member.id);
    expect((await list()).items).not.toContainEqual(expect.objectContaining({ id: note.id }));
    expect((await update('read-all', { ids: [note.id] })).json<{ updatedCount: unknown }>().updatedCount).toBe(0);
    for (const op of ['read', 'unread', 'archive', 'save'])
      expect((await update(note.id + '/' + op)).statusCode).toBe(404);
    // Warning deduplication is internal: the old team's notices remain hidden in the inbox.
    const warning = {
      orgId: org.id,
      recipientMemberId: member.id,
      topic: 'environment.node',
      warningKey: 'offline:node',
    };
    expect(await repo.hasWarningSince({ ...warning, since: new Date(Date.parse(note.createdAt) - 2 * 86400000) })).toBe(
      true,
    );
    expect(await repo.hasWarningSince({ ...warning, since: new Date(Date.parse(note.createdAt) + 1) })).toBe(false);
    // Verify reminder & L1/L2 escalation audit entries and OpenAPI 3.1 contract paths.
    const auditLogs = (await audit.list?.(org.id, 100)) ?? [];
    expect(auditLogs.some((r) => r.action === 'entry.todo_reminded')).toBe(true);
    expect(auditLogs.filter((r) => r.action === 'entry.todo_escalated')).toHaveLength(2);

    const inbox = (recipientMemberId: string) =>
      host.todoNotificationService.listNotifications({ orgId: org.id, recipientMemberId });
    const failure = await host.todoNotificationService.createTodo({
      orgId: org.id,
      teamId: team.id,
      workId: newId('wrk'),
      gateId: newId('gat'),
      kind: 'needs_human',
      title: '续修失败',
      assigneeMemberIds: [member.id, member.id],
      actorId: 'system',
      requestId: newId('req'),
      decisionCard: { blockingReason: '原分支 CI 续修已达上限，请人工处理 PR #21', options: [] },
    });
    const related = async (id: string) => (await inbox(id)).filter((n) => n.workId === failure.workId);
    expect(await related(member.id)).toMatchObject([
      {
        title: '执行异常需介入',
        severity: 'warning',
        summary: expect.stringContaining('请人工处理 PR #21') as unknown,
        actionLabel: '前往处理',
      },
    ]);
    await host.todoNotificationService.reassignTodo({
      orgId: org.id,
      todoId: failure.id,
      assigneeMemberIds: [member.id, orgAdmin.id, teamLead.id, teamLead.id],
      actorId: orgAdmin.id,
      reason: '原处理成员已离职',
      requestId: newId('req'),
      escalationLevel: 1,
    });
    expect(await related(orgAdmin.id)).toHaveLength(0);
    expect(await related(member.id)).toHaveLength(1);
    expect(await related(teamLead.id)).toMatchObject([
      {
        topic: 'todo.work_transfer',
        severity: 'warning',
        summary: expect.stringContaining('交接原因：原处理成员已离职') as unknown,
      },
    ]);
    const escalate = () =>
      repo.escalateTodo({
        orgId: org.id,
        todoId: failure.id,
        nextLevel: 2,
        addMemberIds: [orgAdmin.id],
        now: new Date(nowMs),
      });
    expect((await Promise.all([escalate(), escalate()])).filter(Boolean)).toHaveLength(1);

    const assign = async (id: string, roleCodes: string[]) => {
      const res = await sendScoped('identity/v1/roles/assign-batch', 'tok-admin', undefined, {
        memberIds: [id],
        scopeRefId: org.id,
        scopeType: 'organization',
        roleCodes,
      });
      expect(res.statusCode, res.body).toBe(200);
    };
    const grants = async (id: string) => (await inbox(id)).filter((n) => n.topic === 'identity.role_assigned');
    await assign(orgAdmin.id, ['budget_admin']);
    expect(await grants(orgAdmin.id)).toHaveLength(0);
    await assign(teamLead.id, ['org_auditor', 'budget_admin']);
    const received = await grants(teamLead.id);
    expect(received).toHaveLength(2);
    expect(received).toContainEqual(
      expect.objectContaining({
        title: '权限变更',
        summary: '陈管理 已为你授予「星河科技 · 预算管理员」角色',
        actionUrl: '/?profile=roles',
        actionLabel: '查看我的权限',
      }),
    );
    const roleCards = (await repo.listOutboxEntries(org.id)).filter(
      (row) => row.channel === 'feishu' && row.notificationIds.some((id) => received.some((n) => n.id === id)),
    );
    expect(roleCards).toMatchObject([
      { urgent: false, notificationIds: expect.arrayContaining(received.map((n) => n.id)) as unknown },
    ]);
    const lead = await sendScoped(
      'identity/v1/teams/' + team.id,
      'tok-admin',
      undefined,
      { leadMemberId: member.id },
      'PATCH',
    );
    expect(lead.statusCode, lead.body).toBe(200);
    expect(await grants(member.id)).toMatchObject([{ summary: '陈管理 已为你授予「核心平台组 · 团队负责人」角色' }]);
    expect((await grants(member.id))[0]?.channelDeliveryStatus['feishu']).toBeUndefined();

    const openApi = generateOpenApi31Document(ALL_RESOURCE_HTTP_CONTRACTS);
    expect(openApi.paths['/api/entry/v1/todos']).toBeDefined();
    expect(openApi.paths['/api/entry/v1/notifications']).toBeDefined();
    expect(openApi.paths['/api/entry/v1/events/stream']).toBeDefined();
    expect(openApi.paths['/api/entry/v1/team-pending-limits/{teamId}']).toBeDefined();
  });
});
