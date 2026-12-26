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
    let denied = '';
    host = createCoreHost({
      entryClock: () => new Date('2026-07-05T01:15:43Z'),
      env: {
        FASRUN_CORE_SCHEDULE_TICK_MS: '100',
        FASRUN_CORE_DATABASE_URL: db.appUrl,
        FASRUN_CORE_HOST: '127.0.0.1',
        FASRUN_CORE_PORT: '0',
      },
      logger: pino({ level: 'silent' }),
      auth: {
        authenticate: () => Promise.resolve({ principalId: memberId, memberId, orgId, kind: 'member' }),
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
      payload: { teamId, repo, projectId, title: '新增查询', goal: '按月份查询', launch },
    });
    expect(created.statusCode, created.body).toBe(201);
    const { work } = created.json<{ work: { id: string; version: number } }>();
    const path = url + '/' + work.id;
    const get = async () =>
      (await server.inject({ url: path + '?edit=1', method: 'GET', headers })).json<{
        configurationStage: string;
        launch: unknown;
      }>();
    expect(await get()).toMatchObject({ configurationStage: 'open', launch });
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
      { scopeType: 'organization', scopeRefId: orgId, mode: 'auto', orgAdminConfirmed: true },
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
  } finally {
    await host?.stop();
    await pool.end();
    await db.drop();
  }
});
