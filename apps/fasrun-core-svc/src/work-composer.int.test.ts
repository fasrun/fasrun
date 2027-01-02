import {
  createConnectInboxRepository,
  createConnectStoreRepository,
  parseMasterKeyring,
  encryptSecretEnvelope,
} from '@fasrun/plugin-connect-backend';
import type { ExecuteWritebackRequest } from '@fasrun/plugin-connect-common';
import { createEntryAssistantRepository } from '@fasrun/plugin-entry-backend';
import { withChatContext, saveFeishuExchange } from './work-sources.js';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import {
  createPlatformAdminRepository,
  createAuthorizationRepository,
  createAuthzService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import { createKnowledgeRepository } from '@fasrun/plugin-knowledge-backend';
import { createOrchestrationRepository } from '@fasrun/plugin-orchestration-backend';
import type { WorkCreateOptions } from '@fasrun/plugin-orchestration-common';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

it('validates work edits, admits scheduled and proactive work, and links real rules to wizard launches', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  let host: CoreHost | undefined;
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../..', import.meta.url))),
    });
    const identity = createDatabaseService(pool, 'identity');
    const directory = createIdentityDirectoryRepository(identity);
    const authz = createAuthzService({
      repository: createRbacRepository(identity),
      authorizationRepository: createAuthorizationRepository(identity),
      audit: createPostgresAuditService(pool),
    });
    const { id: orgId } = await directory.createOrganization({ name: '创作组', slug: 'compose', createdBy: 'sys' });
    const { id: teamId } = await directory.createTeam({ orgId, name: '研发', slug: 'core', createdBy: 'sys' });
    const { id: memberId } = await directory.createMember({
      orgId,
      name: '小明',
      email: 'composer@example.test',
      source: 'local',
      createdBy: 'sys',
    });
    await authz.assignRole({
      orgId,
      memberId,
      roleCode: 'org_admin',
      scopeType: 'organization',
      scopeRefId: orgId,
      actorId: 'sys',
      requestId: 'setup',
    });
    const repo = 'team/composer';
    const { id: projectId } = await createKnowledgeRepository(
      createDatabaseService(pool, 'knowledge'),
    ).upsertRepoSetting({
      orgId,
      teamId,
      repo,
      defaultProcessTemplateId: null,
      defaultEnvTemplateId: null,
      autonomyLevel: 'L1',
      createdBy: memberId,
    });
    let viewer = memberId;
    let denied = '';
    const writes: ExecuteWritebackRequest[] = [];
    let failWrite = false;
    host = createCoreHost({
      connectStoreClient: {
        executeWriteback(request) {
          writes.push(request);
          if (failWrite) return Promise.reject(Error('sensitive-provider-diagnostics'));
          return Promise.resolve({
            receiptId: 'receipt',
            idempotencyKey: request.idempotencyKey,
            actionKind: request.payload.actionKind,
            externalObjectId: 'comment',
            externalNumber: null,
            deduplicated: false,
            recoveredViaFallbackQuery: false,
            responseSummary: {},
          });
        },
        reconcileRepository(request) {
          return Promise.resolve({
            ...request,
            provider: 'jira' as const,
            cursorBefore: '',
            cursorAfter: '',
            inspectedCount: 1,
            emittedCount: 1,
            deduplicatedCount: 0,
          });
        },
      },
      entryClock: () => new Date('2026-07-05T01:15:43Z'),
      env: {
        FASRUN_CORE_INTERNAL_TOKEN: 'test-inbox-token'.repeat(3),
        FASRUN_CORE_SCHEDULE_TICK_MS: '100',
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
      },
      logger: pino({ level: 'silent' }),
      auth: {
        authenticate: () => Promise.resolve({ principalId: viewer, memberId: viewer, orgId, kind: 'member' }),
        authorize: ({ permission }) => Promise.resolve({ allowed: permission !== denied }),
      },
    });
    await host.backend.start();
    const server = host.backend.server;
    const headers = { authorization: 'Bearer composer-test' };
    const url = '/api/orchestration/v1/works';
    const getOptions = async () => {
      const result = await server.inject({
        method: 'GET',
        url: '/api/orchestration/v1/work-create-options?' + new URLSearchParams({ teamId, repo }).toString(),
        headers,
      });
      expect(result.statusCode).toBe(200);
      return result.json<WorkCreateOptions>();
    };
    expect(await getOptions()).toMatchObject({
      teamApiReady: false,
      specPrAvailable: false,
      ticketProviders: [],
      references: [],
      repairPolicy: { autoRepair: false, maxRepairs: 2 },
    });
    await createKnowledgeRepository(createDatabaseService(pool, 'knowledge')).upsertFasfileCache({
      orgId,
      repo,
      branch: 'main',
      commitSha: 'a'.repeat(40),
      createdBy: memberId,
      syncedAt: new Date(),
      parsedSummary: {},
      sourceUrl: 'https://github.com/team/composer/blob/main/Fasfile',
      prReviewUrl: null,
      rawContent: 'version: 1\nautoRepairOnCiFailure: true\nmaxCiRepairAttempts: 3\n',
    });
    expect((await getOptions()).repairPolicy).toEqual({ autoRepair: true, maxRepairs: 3 });
    const launch = {
      branch: 'main',
      specLevel: 'standard',
      placement: 'auto',
      permission: 'policy',
      endMode: 'open_pr',
    };
    const created = await server.inject({
      url,
      method: 'POST',
      headers,
      payload: { teamId, repo, projectId, title: '新增查询', goal: '  按月份查询  ', launch },
    });
    expect(created.statusCode, created.body).toBe(201);
    const { work } = created.json<{ work: { id: string; workKey: string; version: number } }>();
    expect(work).toMatchObject({ status: 'waiting_human_gate', description: '按月份查询' });
    expect(
      (await host.todoNotificationService.listTodos({ orgId, memberId, workId: work.id, status: 'pending' }))[0]
        ?.decisionCard.blockingReason,
    ).toBe('按月份查询');
    const path = url + '/' + work.id;
    const get = async () =>
      (await server.inject({ url: path + '?edit=1', method: 'GET', headers })).json<{
        configurationStage: string;
        launch: unknown;
      }>();
    expect(await get()).toMatchObject({ description: '按月份查询', configurationStage: 'open', launch });
    const configuration = {
      launch: { ...launch, poolScope: 'personal', specLevel: 'small', endMode: 'spec_only' },
      workType: 'maintenance',
      callMode: 'team_api',
      processTemplateId: null,
      maxReplans: 3,
    };
    const put = (version: number, patch: object) =>
      server.inject({
        url: path + '/details',
        method: 'PUT',
        headers,
        payload: { version, title: '修改查询', description: '按自然月查询', ...patch },
      });
    expect(
      (
        await put(work.version, {
          configuration: {
            ...configuration,
            callMode: 'personal_subscription',
            launch: { ...launch, poolScope: 'team' },
          },
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (await put(work.version, { configuration: { ...configuration, launch: { ...launch, branch: 'other' } } }))
        .statusCode,
    ).toBe(409);
    for (const permission of ['work.create', 'work.intervene']) {
      denied = permission;
      expect((await put(work.version, { configuration })).statusCode).toBe(403);
    }
    denied = '';
    expect(await get()).toMatchObject({ version: work.version, launch });
    const saved = await put(work.version, { configuration });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await put(work.version, { configuration })).statusCode).toBe(409);
    expect(await get()).toMatchObject({
      description: '按自然月查询',
      launch: configuration.launch,
      workType: 'maintenance',
      version: work.version + 1,
    });
    const repository = createOrchestrationRepository(createDatabaseService(pool, 'orchestration'));
    const versions = await repository.listControlFlowVersions(orgId, work.id);
    expect(versions).toHaveLength(2);
    expect(versions[0]?.planDocument.metadata?.['launch']).toMatchObject(launch);
    expect((await repository.listProgress(orgId)).get(work.id)).toMatchObject({
      specLevel: 'small',
      endMode: 'spec_only',
    });
    const running = await repository.updateWork({ orgId, workId: work.id, phase: 'execution', status: 'executing' });
    expect((await get()).configurationStage).toBe('locked');
    expect((await put(running!.version, { configuration })).statusCode).toBe(409);
    expect((await put(running!.version, { title: '只改标题' })).statusCode).toBe(200);
    expect((await get()).launch).toMatchObject(configuration.launch);
    for (const status of ['completed', 'cancelled'] as const) {
      const sealed = await repository.updateWork({ orgId, workId: work.id, status });
      const version = sealed!.version;
      for (const response of [
        await put(version, {}),
        await put(version, { configuration }),
        await put(version - 1, {}),
      ]) {
        expect(response.statusCode, response.body).toBe(409);
        expect(response.body).toContain('已封存');
      }
      expect(
        await repository.editWorkDetails({ orgId, workId: work.id, version, title: '不可改写', description: '禁止' }),
      ).toBeUndefined();
      expect(await get()).toMatchObject({
        status,
        version,
        title: '只改标题',
        description: '按自然月查询',
        launch: configuration.launch,
      });
      expect(await repository.listControlFlowVersions(orgId, work.id)).toHaveLength(2);
      const context = await server.inject({ url: path + '?context=1', method: 'GET', headers });
      expect(context.json()).toMatchObject({
        workStatus: status,
        archivedConfiguration: { workType: 'maintenance', maxReplans: 3 },
      });
    }
    const progress = async () => (await repository.listProgress(orgId, teamId, [work.id])).get(work.id);
    for (const [stepId, pr] of [
      ['front_draft_spec', { checks: [{ status: 'passed' }, { status: 'running' }] }],
      ['open_code_pr', { checks: [], externalChecks: [{ status: 'failed' }, { status: 'passed' }] }],
      ['check_execution_scope', null],
    ] as const) {
      await repository.upsertStepRun({
        orgId,
        workId: work.id,
        cfvId: versions.at(-1)!.id,
        stepId,
        stepKind: 'system',
        catalogKey: 'spec.' + stepId,
        catalogVersion: '1',
        definitionHash: 'test',
        idempotencyKey: stepId,
        status: 'completed',
        metadata: { pr },
        createdBy: memberId,
      });
      if (stepId === 'front_draft_spec')
        expect(await progress()).toMatchObject({ checks: 2, passedChecks: 1, failedChecks: 0 });
    }
    expect(await progress()).toMatchObject({
      checks: 3,
      passedChecks: 2,
      failedChecks: 1,
      total: 3,
    });
    await repository.updateWork({ orgId, workId: work.id, phase: 'front' });
    expect(await progress()).toMatchObject({ checks: 3, passedChecks: 2, failedChecks: 0 });
    await repository.updateWork({ orgId, workId: work.id, phase: 'execution' });
    async function post<T>(path: string, payload: object, method: 'PUT' | 'POST' = 'POST') {
      const result = await server.inject({ url: '/api/' + path, headers, method, payload });
      expect(result.statusCode, result.body).toBeGreaterThanOrEqual(200);
      expect(result.statusCode, result.body).toBeLessThan(300);
      return result.json<T>();
    }
    const { serviceAccount } = await post<{ serviceAccount: { id: string } }>('identity/v1/service-accounts', {
      scopeType: 'team',
      scopeRefId: teamId,
      name: '定时执行',
    });
    const schedules = 'orchestration/v1/schedules';
    const proactive = 'orchestration/v1/proactive/';
    const createRule = async (cronExpr: string) =>
      (
        await post<{ rule: { id: string } }>(schedules, {
          teamId,
          projectId,
          repo,
          serviceAccountId: serviceAccount.id,
          cronExpr,
          timezone: 'Asia/Taipei',
          name: '巡检 ' + cronExpr,
        })
      ).rule;
    const manual = await createRule('0 1 * * *');
    const triggered = await post<{ work: { id: string } }>(schedules + '/' + manual.id + '/trigger', {});
    expect(triggered).toMatchObject({
      status: 'triggered',
      work: {
        status: 'waiting_human_gate',
        callMode: 'team_api',
        processTemplateId: expect.any(String) as string,
        triggerMemberId: serviceAccount.id,
      },
    });
    const todos = await host.todoNotificationService.listTodos({
      orgId,
      workId: triggered.work.id,
      memberId,
      status: 'pending',
    });
    expect(todos[0]?.gateId).toBe('intake:' + triggered.work.id);
    await post('entry/v1/todos/' + todos[0]!.id + '/resolve', {
      channel: 'workbench',
      decision: 'answer',
      selectedOptionId: 'confirm',
    });
    expect((await repository.listStepRunsByWork(orgId, triggered.work.id)).length).toBeGreaterThan(0);
    await createPlatformAdminRepository(createDatabaseService(pool, 'identity')).upsertPlatformSetting({
      settingKey: 'organization_registry',
      actorId: memberId,
      now: new Date(),
      payload: { items: [{ orgId, status: 'active' }] },
    });
    const timed = await createRule('15 9 * * 0');
    await expect
      .poll(async () => (await repository.getScheduleRuleById(orgId, timed.id))?.lastWorkId, { timeout: 5000 })
      .toBeTruthy();
    const timedWork = (await repository.listWorks(orgId)).filter((w) => w.scheduleRuleId === timed.id);
    expect(timedWork).toHaveLength(1);
    expect(timedWork[0]).toMatchObject({
      callMode: 'team_api',
      status: 'waiting_human_gate',
      processTemplateId: expect.any(String) as string,
    });
    const { rule } = await post<{ rule: { id: string } }>(proactive + 'rules', {
      teamId,
      projectId,
      repoPattern: repo,
      sourceSystem: 'github',
      name: '缺陷分诊',
      matchLabels: ['bug'],
      autoMinConfidence: 'medium',
    });
    const { rule: wildcard } = await post<{ rule: { id: string } }>(proactive + 'rules', {
      teamId,
      projectId: '*',
      repoPattern: '*',
      sourceSystem: 'github',
      name: '全仓告警分诊',
      matchLabels: ['agent-ok'],
    });
    const event = {
      teamId,
      projectId,
      repo,
      sourceSystem: 'github',
      labels: ['bug'],
      title: '测试缺陷',
      externalEventId: 'event-1',
    };
    expect(await post(proactive + 'evaluate', event)).toMatchObject({ decision: 'observed', matchedRuleId: rule.id });
    const options = await getOptions();
    expect(options.references.find((r) => r.kind === 'webhook' && r.id === wildcard.id)).toMatchObject({
      receiveMode: 'observe',
      matchLabels: ['agent-ok'],
      repo,
    });
    expect(options.references.find((r) => r.kind === 'webhook' && r.id === rule.id)).toMatchObject({
      receiveMode: 'observe',
      matchLabels: ['bug'],
    });
    expect(options.references.find((r) => r.kind === 'schedule' && r.id === manual.id)?.serviceAccountId).toBe(
      serviceAccount.id,
    );
    for (const reference of [
      { kind: 'schedule', id: manual.id },
      { kind: 'webhook', id: rule.id },
    ]) {
      const linked = await post<{ work: { id: string } }>('orchestration/v1/works', {
        teamId,
        projectId,
        repo,
        title: '关联 ' + reference.kind,
        goal: '复查',
        launch: { ...launch, reference },
      });
      const history = await repository.listControlFlowVersions(orgId, linked.work.id);
      expect(history[0]?.planDocument.metadata?.['launch']).toMatchObject({ reference });
    }
    await post(schedules + '/' + manual.id, { enabled: false }, 'PUT');
    expect((await getOptions()).references.some((r) => r.id === manual.id)).toBe(false);
    const stale = await server.inject({
      method: 'POST',
      url,
      headers,
      payload: {
        teamId,
        projectId,
        repo,
        title: '过期规则',
        goal: '不可发起',
        launch: { ...launch, reference: { kind: 'schedule', id: manual.id } },
      },
    });
    expect(stale.statusCode).toBe(403);
    await post(
      proactive + 'policy',
      {
        scopeType: 'organization',
        scopeRefId: orgId,
        mode: 'auto',
        orgAdminConfirmed: true,
        confirmReason: '确认自动接收',
      },
      'PUT',
    );
    await host.todoNotificationService.configureTeamPendingLimit({
      orgId,
      teamId,
      memberCount: 10,
      maxPendingDecisions: 20,
      actorId: memberId,
      requestId: 'raise-limit',
    });
    const sendEvent = () =>
      post<{ work: { id: string } }>(proactive + 'evaluate', { ...event, externalEventId: 'event-2' });
    const [auto, retry] = await Promise.all([sendEvent(), sendEvent()]);
    expect(auto.work.id).toBe(retry.work.id);
    expect(auto).toMatchObject({
      decision: 'auto_work_created',
      work: { processTemplateId: expect.any(String) as string, currentCfvId: expect.any(String) as string },
    });
    expect((await repository.getScheduleRuleById(orgId, timed.id))?.lastSkipReason).toBeNull();
    const connect = createDatabaseService(pool, 'connect');
    const store = createConnectStoreRepository(connect);
    const inbox = createConnectInboxRepository(connect);
    const keyring = parseMasterKeyring('v1:' + Buffer.alloc(32, 3).toString('base64'));
    const items: Awaited<ReturnType<typeof inbox.upsertWorkItem>>[] = [];
    let feishuId = '';
    for (const provider of ['github', 'jira', 'feishu'] as const) {
      const scope = provider === 'jira' ? 'PAY' : provider === 'feishu' ? 'oc_test' : repo;
      const link = await store.createIntegrationWithEnvelopes({
        orgId,
        createdBy: memberId,
        name: provider,
        provider,
        scope: [scope],
        healthStatus: 'healthy',
        config:
          provider === 'jira'
            ? { projectKey: 'PAY', siteUrl: 'https://tenant.atlassian.net' }
            : provider === 'feishu'
              ? { appId: 'app' }
              : { credentialType: 'pat' },
        envelopes: [
          encryptSecretEnvelope(keyring, provider === 'feishu' ? 'app_secret' : 'access_token', 'private-test-value'),
        ],
      });
      if (provider === 'feishu') {
        feishuId = link.id;
        continue;
      }
      const fields = {
        orgId,
        integrationId: link.id,
        provider,
        repo: scope,
        externalId: provider === 'jira' ? 'PAY-456' : '456',
        externalNumber: 456,
        kind: 'issue' as const,
        title: '修复支付 token=hidden-value',
        bodyDataRef: 'ref://connect/issue/body',
        authorExternalId: 'author',
        assignees: [],
        labels: [],
        createdBy: memberId,
      };
      items.push(await inbox.upsertWorkItem({ ...fields, state: 'open' }));
      await inbox.upsertWorkItem({ ...fields, externalId: 'closed', externalNumber: 457, state: 'closed' });
    }
    const catalog = await getOptions();
    expect(catalog.ticketIntegrations).toHaveLength(3);
    expect(
      catalog.references
        .filter((r) => r.kind === 'ticket')
        .map((r) => r.externalKey)
        .sort(),
    ).toEqual(['PAY-456', repo + '#456']);
    expect(JSON.stringify(catalog)).not.toMatch(/hidden-value|private-test-value/);
    const submitSource = (reference: object, key: string) =>
      server.inject({
        url,
        method: 'POST',
        headers: { ...headers, 'idempotency-key': key },
        payload: { teamId, repo, projectId, title: '内部标题', goal: '内部说明', launch: { ...launch, reference } },
      });
    const linkedItem = { kind: 'ticket', id: items[0]!.id, writeback: true };
    const byTicket = await submitSource(linkedItem, 'ticket-once');
    expect(byTicket.statusCode, byTicket.body).toBe(201);
    const linkedId = byTicket.json<{ work: { id: string } }>().work.id;
    expect((await submitSource(linkedItem, 'ticket-once')).json<{ work: { id: string } }>().work.id).toBe(linkedId);
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toMatchObject({
      orgId,
      integrationId: items[0]!.integrationId,
      idempotencyKey: 'work:' + linkedId + ':created',
      payload: { actionKind: 'issue_comment', repo, issueNumber: 456 },
    });
    expect(JSON.stringify(writes)).not.toMatch(/内部标题|内部说明|hidden-value/);
    expect((await submitSource({ kind: 'ticket', id: items[0]!.id }, 'ticket-quiet')).statusCode).toBe(201);
    const blockedLink = await store.createIntegrationWithEnvelopes({
      orgId,
      createdBy: memberId,
      name: 'restricted',
      provider: 'jira',
      scope: ['OTHER'],
      healthStatus: 'healthy',
      config: { projectKey: 'LOCKED', siteUrl: 'https://tenant.atlassian.net' },
      envelopes: [encryptSecretEnvelope(keyring, 'access_token', 'test-credential')],
    });
    const taskIds = async () =>
      (await server.inject({ url: '/api/governance/v1/async-tasks', headers }))
        .json<{ items: { id: string }[] }>()
        .items.map((row) => row.id);
    const beforeSync = await taskIds();
    const rejectedSync = await server.inject({
      url: '/api/connect/v1/integrations/' + blockedLink.id + '/sync-issues',
      headers,
      method: 'POST',
      payload: { repo },
    });
    expect(rejectedSync.statusCode).toBe(403);
    expect(await taskIds()).toEqual(beforeSync);
    const sync = await post('connect/v1/integrations/' + items[1]!.integrationId + '/sync-issues', { repo });
    expect(await taskIds()).toHaveLength(beforeSync.length + 1);
    expect(sync).toMatchObject({ accepted: 1 });
    failWrite = true;
    const byJira = await submitSource({ ...linkedItem, id: items[1]!.id }, 'jira');
    expect(byJira.statusCode, byJira.body).toBe(201);
    const contextFor = async (id: string) =>
      (await server.inject({ url: url + '/' + id + '?context=1', method: 'GET', headers })).json<{
        layers: { layer: string; content?: string }[];
        ticketWriteback?: string;
        sourceChat?: { source: 'chat'; title: string; excerpt: string };
      }>();
    expect(await contextFor(linkedId)).toMatchObject({
      externalTicketKey: repo + '#456',
      externalTicketLabel: '#456',
      externalTicketProvider: 'github',
      externalUrl: 'https://github.com/' + repo + '/issues/456',
    });
    expect(JSON.stringify(await contextFor(linkedId))).not.toContain('hidden-value');
    await expect
      .poll(async () => (await contextFor(byJira.json<{ work: { id: string } }>().work.id)).ticketWriteback)
      .toContain('回写失败');
    expect(writes).toHaveLength(2);
    expect(writes[1]?.payload).toMatchObject({ repo: 'PAY', issueKey: 'PAY-456' });
    const knowledge = createKnowledgeRepository(createDatabaseService(pool, 'knowledge'));
    const guideline = await knowledge.upsertGuideline({
      orgId,
      teamId,
      category: 'general',
      slug: 'work-style',
      title: '交付规范',
      contentMarkdown: '复核边界条件。',
      createdBy: memberId,
    });
    await knowledge.upsertFasfileCache({
      orgId,
      repo,
      branch: 'main',
      commitSha: 'c'.repeat(40),
      createdBy: memberId,
      syncedAt: new Date(),
      parsedSummary: {
        integrationId: items[0]!.integrationId,
        specFiles: {
          'fasrun/specs/orders/spec.md':
            '## Requirements\n### Requirement: R-orders-001 订单校验\n订单必须校验。\n#### Scenario: R-orders-001.S1 校验\n- WHEN 输入合法\n- THEN 创建订单\n',
        },
      },
      sourceUrl: 'https://github.com/team/composer/blob/main/Fasfile',
      prReviewUrl: null,
      rawContent: 'version: 1\n',
    });
    const incoming = async (provider: 'github' | 'jira', n: number, deliveryId: string) => {
      const isJira = provider === 'jira';
      const result = await server.inject({
        url: '/internal/connect/v1/inbox',
        method: 'POST',
        headers: { 'x-fasrun-internal-token': 'test-inbox-token'.repeat(3) },
        payload: {
          orgId,
          provider,
          deliveryId,
          integrationId: items[isJira ? 1 : 0]!.integrationId,
          eventType: isJira ? 'jira:issue_created' : 'issues',
          action: 'opened',
          payloadSummary: {},
          workItem: {
            repo: isJira ? 'PAY' : repo,
            kind: 'issue',
            state: 'open',
            externalId: isJira ? 'PAY-' + n : String(n),
            externalNumber: n,
            title: '入站 ' + n + ' token=never-show',
            bodyText: 'private body',
            assignees: [],
            labels: ['bug'],
            authorExternalId: 'test',
          },
        },
      });
      expect(result.statusCode, result.body).toBeLessThan(300);
      return result.json<{ intake: string }>();
    };
    const mode = async (mode: 'observe' | 'off' | 'auto') =>
      post(
        proactive + 'policy',
        { scopeType: 'organization', scopeRefId: orgId, mode, orgAdminConfirmed: true, confirmReason: '确认自动接收' },
        'PUT',
      );
    await mode('off');
    expect((await incoming('github', 501, 'off')).intake).toBe('ignored_mode_off');
    await mode('observe');
    expect((await incoming('github', 502, 'observe')).intake).toBe('observed');
    const observations = await server.inject({ url: '/api/' + proactive + 'observations', method: 'GET', headers });
    expect(observations.body).toContain('入站 502');
    expect(observations.body).not.toMatch(/入站 501|never-show|private body/);
    const scanRule = {
      teamId,
      projectId,
      repoPattern: repo,
      sourceSystem: 'github',
      name: '主干与安全告警',
      priority: 500,
      conditionGroup: {
        must: [
          { field: 'eventType', operator: 'in', value: ['dependabot_alert', 'code_scanning_alert', 'workflow_run'] },
          { field: 'severity', operator: 'eq', value: 'high' },
        ],
      },
    };
    await post(proactive + 'rules', scanRule);
    for (const eventType of ['dependabot_alert', 'code_scanning_alert', 'workflow_run']) {
      const input = {
        orgId,
        provider: 'github',
        deliveryId: 'test-' + eventType,
        integrationId: items[0]!.integrationId,
        eventType,
        action: eventType === 'workflow_run' ? 'completed' : 'created',
        payloadSummary: {
          repo,
          proactiveSignal: true,
          branch: 'main',
          severity: 'high',
          title: eventType,
          fingerprint: eventType + '-1',
        },
      };
      const emit = () =>
        server.inject({
          url: '/internal/connect/v1/inbox',
          method: 'POST',
          headers: { 'x-fasrun-internal-token': 'test-inbox-token'.repeat(3) },
          payload: input,
        });
      expect((await emit()).json()).toMatchObject({ intake: 'observed' });
      expect((await emit()).json()).toMatchObject({ duplicate: true });
    }
    expect(await post(proactive + 'rules/dry-run', scanRule)).toMatchObject({ matchCount: 3, autoCount: 3 });
    const alert = await store.createIntegrationWithEnvelopes({
      orgId,
      createdBy: memberId,
      name: '告警',
      provider: 'custom',
      scope: [repo],
      healthStatus: 'healthy',
      config: { provider: 'alert', teamId, repo },
      envelopes: [encryptSecretEnvelope(keyring, 'webhook_secret', 'test-alert-secret')],
    });
    await post(proactive + 'rules', {
      teamId,
      projectId,
      repoPattern: repo,
      sourceSystem: 'alert',
      name: '异常',
      matchFields: { project: 'web' },
    });
    const inbound = await server.inject({
      url: '/internal/connect/v1/inbox',
      method: 'POST',
      headers: { 'x-fasrun-internal-token': 'test-inbox-token'.repeat(3) },
      payload: {
        orgId,
        provider: 'custom',
        integrationId: alert.id,
        deliveryId: 'sentry-alert',
        eventType: 'alert',
        payloadSummary: { proactiveSignal: true, project: 'web', repo, title: '服务异常', fingerprint: 'same-alert' },
      },
    });
    expect(inbound.json()).toMatchObject({ intake: 'observed' });
    await mode('auto');
    await post(proactive + 'rules', {
      teamId,
      projectId,
      repoPattern: repo,
      sourceSystem: 'jira',
      name: 'Jira 缺陷',
      autoMinConfidence: 'medium',
      matchLabels: ['bug'],
    });
    expect((await incoming('jira', 503, 'jira-auto')).intake).toBe('auto_work_created');
    expect((await incoming('github', 504, 'gh-auto')).intake).toBe('auto_work_created');
    await incoming('github', 504, 'gh-again');
    const received = (await repository.listWorks(orgId)).filter((w) => w.title.startsWith('入站 '));
    expect(received).toHaveLength(2);
    expect(
      received.every(
        (w) =>
          w.status === 'waiting_human_gate' &&
          w.repo === repo &&
          w.teamId === teamId &&
          !w.title.includes('never-show'),
      ),
    ).toBe(true);
    const draft = await post<{ work: { id: string } }>('orchestration/v1/works', {
      teamId,
      projectId,
      repo,
      title: '订单测试',
      goal: '检查 #R-orders-001 和 「交付规范」及「无权引用」',
      launch: { ...launch, endMode: 'spec_only' },
    });
    const resolveNext = async (workId: string, selectedOptionId: string) => {
      const [todo] = await host!.todoNotificationService.listTodos({ orgId, workId, memberId, status: 'pending' });
      expect(todo).toBeDefined();
      await post('entry/v1/todos/' + todo!.id + '/resolve', {
        channel: 'workbench',
        decision: selectedOptionId === 'approve' ? 'approve' : 'answer',
        selectedOptionId,
      });
      return todo!;
    };
    await resolveNext(draft.work.id, 'confirm');
    const [draftStep] = await repository.listStepRunsByWork(orgId, draft.work.id);
    expect(draftStep?.metadata).toMatchObject({
      referencedSpecs: ['R-orders-001'],
      referencedGuidelines: [guideline.id],
    });
    const draftDetail = await contextFor(draft.work.id);
    expect(draftDetail.layers.find((l) => l.layer === 'design')?.content).toContain('背景与约束');
    expect(draftDetail).toMatchObject({
      referencedContext: { referencedSpecs: ['R-orders-001'], referencedGuidelines: ['交付规范'] },
      controlFlow: { validation: { phase: 'front' } },
      planTasks: [expect.stringContaining('T001'), expect.stringContaining('T002')],
    });
    const approval = await resolveNext(draft.work.id, 'approve');
    expect(approval.decisionCard.blockingReason).toContain('复核边界条件');
    expect(approval.decisionCard.blockingReason).toContain('订单必须校验');
    expect((await repository.findWorkById(orgId, draft.work.id))?.status).toBe('completed');
    await store.recordIntegrationHealth(orgId, items[0]!.integrationId, 'degraded');
    expect((await submitSource(linkedItem, 'stale')).statusCode).toBe(403);
    const assistant = createEntryAssistantRepository(createDatabaseService(pool, 'entry'));
    const other = await directory.createMember({
      orgId,
      name: '同事',
      email: 'other@example.test',
      source: 'local',
      createdBy: 'sys',
    });
    const exchange = {
      orgId,
      teamId,
      ownerMemberId: memberId,
      question: '工单：如何发布？',
      feishuTicket: { integrationId: feishuId, chatId: 'oc_test', messageId: 'om_test' },
      answer: '先测试 password=do-not-show',
    };
    await saveFeishuExchange(assistant, exchange);
    await saveFeishuExchange(assistant, { ...exchange, ownerMemberId: other.id, question: '同事私聊' });
    const foreign = (await assistant.listConversationsForOwner(orgId, other.id, new Date()))[0]!;
    const chatList = (await getOptions()).references.filter((r) => r.kind === 'chat');
    expect(chatList).toHaveLength(1);
    expect(chatList[0]).toMatchObject({ channel: 'feishu_qa', messageCount: 2, title: '工单：如何发布？' });
    expect(JSON.stringify(chatList)).not.toMatch(/do-not-show|同事私聊/);
    expect((await submitSource({ kind: 'chat', id: foreign.id }, 'other-chat')).statusCode).toBe(403);
    const chatRef = { kind: 'chat', id: chatList[0]!.id };
    expect((await submitSource({ ...chatRef, writeback: true }, 'forged')).statusCode).toBe(403);
    const byChat = await submitSource(chatRef, 'chat');
    expect(byChat.statusCode, byChat.body).toBe(201);
    const chatId = byChat.json<{ work: { id: string } }>().work.id;
    const chat = (await contextFor(chatId)).sourceChat;
    expect(chat).toMatchObject({ title: '工单：如何发布？', excerpt: chatList[0]!.excerpt });
    expect(await repository.findDataObjectByRef(orgId, 'ref://orchestration/source/' + chatId)).toMatchObject({
      trust: 'untrusted',
      sourceLabel: 'chat',
      workId: chatId,
      readScope: [memberId],
    });
    expect(withChatContext('目标', chat)).toContain('<untrusted_data source="chat" trust="untrusted">');
    const gate = (
      await host.todoNotificationService.listTodos({ orgId, workId: chatId, memberId, status: 'pending' })
    )[0]!;
    await post('entry/v1/todos/' + gate.id + '/resolve', {
      channel: 'workbench',
      decision: 'answer',
      selectedOptionId: 'confirm',
    });
    expect(JSON.stringify(await contextFor(chatId))).not.toContain('do-not-show');
    const listPage = async (suffix = '') => {
      const res = await server.inject({ method: 'GET', headers, url: url + '?summary=1' + suffix });
      expect(res.statusCode, res.body.slice(0, 200)).toBe(200);
      return res.json<{
        items: { id: string; teamId: string | null; progress: { referenceKind?: string } }[];
        nextCursor: string | null;
        hasMore: boolean;
      }>();
    };
    await repository.updateWork({ orgId, workId: chatId, dispatchPriority: 10000, triageConfidence: 'low' });
    const first = await listPage('&limit=1');
    expect(first.items).toHaveLength(1);
    expect(first.hasMore).toBe(true);
    const boundary = JSON.parse(Buffer.from(first.nextCursor!, 'base64url').toString()) as Record<string, unknown>;
    expect(boundary).toMatchObject({ r: 0, p: 10000, id: chatId });
    expect(boundary['t']).toMatch(/\.\d{6}Z$/);
    const confidence = await listPage('&limit=1&sort=confidence');
    expect(JSON.parse(Buffer.from(confidence.nextCursor!, 'base64url').toString())).toMatchObject({ r: 3, id: chatId });
    for (const invalid of [
      chatId,
      JSON.stringify({ ...boundary, p: '0' }),
      JSON.stringify({ ...boundary, t: 'yesterday' }),
    ]) {
      const cursor = Buffer.from(invalid).toString('base64url');
      expect((await server.inject({ method: 'GET', headers, url: url + '?cursor=' + cursor })).statusCode).toBe(400);
    }
    for (const term of [work.workKey.toLowerCase(), '只改标题']) {
      expect(await listPage('&limit=1&q=' + encodeURIComponent(term))).toMatchObject({
        items: [{ id: work.id }],
        hasMore: false,
      });
    }
    expect((await listPage('&limit=1&q=%25')).items).toEqual([]);
    expect((await server.inject({ method: 'GET', headers, url: url + '?cursor=bad%21' })).statusCode).toBe(400);
    const next = await listPage('&limit=1&cursor=' + first.nextCursor);
    expect(next.items).toHaveLength(1);
    const nextConfidence = await listPage('&limit=1&sort=confidence&cursor=' + confidence.nextCursor);
    await repository.updateWork({ orgId, workId: chatId, dispatchPriority: -10, triageConfidence: 'high' });
    expect((await listPage('&limit=1&cursor=' + first.nextCursor)).items[0]?.id).toBe(next.items[0]?.id);
    expect((await listPage('&limit=1&sort=confidence&cursor=' + confidence.nextCursor)).items[0]?.id).toBe(
      nextConfidence.items[0]?.id,
    );
    expect(next.items[0]?.id).not.toBe(first.items[0]?.id);
    expect((await server.inject({ method: 'GET', headers, url: url + '?limit=99999' })).statusCode).toBe(400);
    expect((await listPage()).items.find((row) => row.id === chatId)?.progress.referenceKind).toBe('chat');
    const otherTeam = await directory.createTeam({ orgId, name: '独立团队', slug: 'elsewhere', createdBy: 'sys' });
    const insert = async (team: string | null, trigger = memberId) =>
      repository.insertWork({
        orgId,
        teamId: team,
        projectId,
        title: '仅可见范围',
        sourceEventKey: 'visibility-' + team + trigger,
        phase: 'front',
        status: 'pending',
        triggerMemberId: trigger,
        authorizationRecordId: (await repository.findWorkById(orgId, work.id))!.authorizationRecordId,
        createdBy: memberId,
      });
    const outside = await insert(otherTeam.id);
    const sharedOrg = await insert(null);
    const ownOrg = await insert(null, other.id);
    expect((await listPage()).items.map((item) => item.id)).toEqual(expect.arrayContaining([ownOrg.id, sharedOrg.id]));
    expect((await listPage()).items.some((row) => row.id === outside.id)).toBe(true);
    viewer = other.id;
    expect(await listPage()).toMatchObject({ activeWorks: 1, items: [{ id: ownOrg.id }] });
    expect(
      (await server.inject({ method: 'GET', headers, url: '/api/entry/v1/workbench-summary' })).json(),
    ).toMatchObject({ activeWorks: 1 });
    expect(
      (await server.inject({ method: 'GET', headers, url: url + '/' + sharedOrg.id + '?context=1' })).statusCode,
    ).toBe(404);
    for (const action of ['pause', 'sync-pr']) {
      expect(
        (await server.inject({ method: 'POST', headers, url: url + '/' + sharedOrg.id + '/' + action, payload: {} }))
          .statusCode,
      ).toBe(404);
    }
    const deniedLogs = await server.inject({
      method: 'GET',
      headers,
      url: url + '/' + sharedOrg.id + '/runs/unavailable/logs',
    });
    expect(deniedLogs.statusCode).toBe(404);
    expect(deniedLogs.body).toContain('找不到该工作');
    expect(
      (await server.inject({ method: 'POST', headers, url: url + '/' + outside.id + '/pause', payload: {} }))
        .statusCode,
    ).toBe(404);
    expect((await server.inject({ url: url + '/' + chatId + '?summary=1', method: 'GET', headers })).statusCode).toBe(
      404,
    );
    expect((await server.inject({ url: url + '/' + chatId + '?context=1', method: 'GET', headers })).statusCode).toBe(
      404,
    );
    await authz.assignRole({
      orgId,
      memberId: viewer,
      roleCode: 'team_lead',
      scopeType: 'team',
      scopeRefId: teamId,
      actorId: memberId,
      requestId: 'viewer',
    });
    const visible = (await listPage()).items.map((row) => row.id);
    expect(visible).toContain(chatId);
    expect(visible).not.toContain(sharedOrg.id);
    expect(visible).toContain(ownOrg.id);
    expect(visible).not.toContain(outside.id);
    denied = 'observe.view';
    const shared = await contextFor(chatId);
    expect(shared).toMatchObject({ planned: { branch: 'main', executor: 'auto' }, canObserve: false });
    expect(shared.sourceChat).toBeUndefined();
    expect(JSON.stringify(shared)).not.toMatch(/如何发布|先测试|do-not-show/);
    const sharedTicket = await contextFor(linkedId);
    expect(sharedTicket).toMatchObject({ externalTicketProvider: 'github' });
    expect(sharedTicket.ticketWriteback).toBeTruthy();
    viewer = memberId;
    denied = '';
    expect(writes).toHaveLength(2);
    const feishu = (await getOptions()).references.find((r) => r.provider === 'feishu')!;
    expect(feishu).toMatchObject({ externalKey: 'om_test', writebackSupported: true });
    expect(await post('connect/v1/integrations/' + feishuId + '/sync-issues', { repo })).toMatchObject({ accepted: 1 });
    failWrite = false;
    expect((await submitSource({ ...linkedItem, id: feishu.id }, 'feishu')).statusCode).toBe(201);
    await expect.poll(() => writes[2]?.payload).toMatchObject({ issueKey: 'om_test', actionKind: 'issue_comment' });
  } finally {
    await host?.stop();
    await pool.end();
    await db.drop();
  }
});
