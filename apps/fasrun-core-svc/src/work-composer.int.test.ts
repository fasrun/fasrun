import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import {
  createAuthorizationRepository,
  createAuthzService,
  createIdentityDirectoryRepository,
  createRbacRepository,
} from '@fasrun/plugin-identity-backend';
import { createKnowledgeRepository } from '@fasrun/plugin-knowledge-backend';
import { createOrchestrationRepository } from '@fasrun/plugin-orchestration-backend';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { expect, inject, it } from 'vitest';
import { createCoreHost, type CoreHost } from './host.js';

it('retains launch revisions, rejects stale or locked edits and accepts text-only edits after dispatch', async () => {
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
      env: { FASRUN_CORE_DATABASE_URL: db.appUrl, FASRUN_CORE_HOST: '127.0.0.1', FASRUN_CORE_PORT: '0' },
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
    const launch = { specLevel: 'standard', placement: 'auto', permission: 'policy', endMode: 'open_pr' };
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
  } finally {
    await host?.stop();
    await pool.end();
    await db.drop();
  }
});
