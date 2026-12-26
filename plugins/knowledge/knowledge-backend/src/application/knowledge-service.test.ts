// Unit tests for knowledge governance service (process templates, additive-only spec templates, guidelines, read-only Fasfile cache, bounded repo settings) and routes (SF-8 T006, D-6, R-knowledge-001, TC-SPC-002).
import type { AuditService } from '@fasrun/backend-plugin-api';
import { ErrorCodes, FasrunError, newId } from '@fasrun/contracts-core';
import type {
  FasfileCacheRecord,
  OrgGuidelineRecord,
  ProcessTemplateRecord,
  RepoSettingRecord,
  SpecTemplateRecord,
} from '@fasrun/plugin-knowledge-common';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import type { KnowledgeRepository } from '../infrastructure/knowledge-repository.js';
import { registerKnowledgeRoutes } from './knowledge-routes.js';
import { createKnowledgeGovernanceService } from './knowledge-service.js';

function createMemoryAudit(): { audit: AuditService; actions: string[] } {
  const actions: string[] = [];
  const audit: AuditService = {
    record: (_ctx, action): Promise<void> => {
      actions.push(action);
      return Promise.resolve();
    },
  };
  return { audit, actions };
}

function createMemoryKnowledgeRepo(): { repo: KnowledgeRepository } {
  const processes = new Map<string, ProcessTemplateRecord>();
  const specTemplates: SpecTemplateRecord[] = [];
  const guidelines = new Map<string, OrgGuidelineRecord>();
  const fasfiles: FasfileCacheRecord[] = [];
  const repoSettings = new Map<string, RepoSettingRecord>();
  const now = () => new Date().toISOString();

  const repo: KnowledgeRepository = {
    insertProcessTemplate: (input) => {
      const sameKey = [...processes.values()].filter(
        (p) => p.orgId === input.orgId && p.templateKey === input.templateKey,
      );
      const rec: ProcessTemplateRecord = {
        id: newId('prc'),
        orgId: input.orgId,
        templateKey: input.templateKey,
        templateVersion: sameKey.length + 1,
        name: input.name,
        description: input.description,
        applicableWorkTypes: [...input.applicableWorkTypes],
        frontPhaseDefinition: { ...input.frontPhaseDefinition },
        gateTimeoutHours: input.gateTimeoutHours,
        maxReplans: input.maxReplans,
        isBuiltinDefault: input.isBuiltinDefault,
        createdAt: now(),
        updatedAt: now(),
        createdBy: input.createdBy,
        version: 1,
      };
      processes.set(rec.id, rec);
      return Promise.resolve(rec);
    },
    listProcessTemplates: (orgId) => Promise.resolve([...processes.values()].filter((p) => p.orgId === orgId)),
    getProcessTemplateById: (orgId, id) => {
      const p = processes.get(id);
      return Promise.resolve(p && p.orgId === orgId ? p : undefined);
    },
    insertSpecTemplate: (input) => {
      const sameLayer = specTemplates.filter((s) => s.orgId === input.orgId && s.layer === input.layer);
      const rec: SpecTemplateRecord = {
        id: newId('spt'),
        orgId: input.orgId,
        layer: input.layer,
        templateVersion: sameLayer.length + 1,
        name: input.name,
        sections: [...input.sections],
        bodyMarkdown: input.bodyMarkdown,
        createdAt: now(),
        updatedAt: now(),
        createdBy: input.createdBy,
        version: 1,
      };
      specTemplates.push(rec);
      return Promise.resolve(rec);
    },
    listSpecTemplates: (orgId, layer) =>
      Promise.resolve(specTemplates.filter((s) => s.orgId === orgId && (!layer || s.layer === layer))),
    upsertGuideline: (input) => {
      const key = `${input.orgId}:${input.slug}`;
      const existing = guidelines.get(key);
      const rec: OrgGuidelineRecord = existing
        ? {
            ...existing,
            title: input.title,
            category: input.category,
            contentMarkdown: input.contentMarkdown,
            teamId: input.teamId,
            updatedAt: now(),
            version: existing.version + 1,
          }
        : {
            id: newId('ogl'),
            orgId: input.orgId,
            slug: input.slug,
            title: input.title,
            category: input.category,
            contentMarkdown: input.contentMarkdown,
            teamId: input.teamId,
            createdAt: now(),
            updatedAt: now(),
            createdBy: input.createdBy,
            version: 1,
          };
      guidelines.set(key, rec);
      return Promise.resolve(rec);
    },
    listGuidelines: (orgId, filter) =>
      Promise.resolve(
        [...guidelines.values()].filter(
          (g) =>
            g.orgId === orgId &&
            (!filter?.category || g.category === filter.category) &&
            (!filter?.teamId || g.teamId === filter.teamId),
        ),
      ),
    upsertFasfileCache: (input) => {
      const idx = fasfiles.findIndex(
        (f) => f.orgId === input.orgId && f.repo === input.repo && f.commitSha === input.commitSha,
      );
      const rec: FasfileCacheRecord = {
        id: idx >= 0 ? fasfiles[idx]!.id : newId('ffc'),
        orgId: input.orgId,
        repo: input.repo,
        branch: input.branch,
        commitSha: input.commitSha,
        rawContent: input.rawContent,
        parsedSummary: { ...input.parsedSummary },
        sourceUrl: input.sourceUrl,
        prReviewUrl: input.prReviewUrl,
        syncedAt: input.syncedAt.toISOString(),
        createdAt: idx >= 0 ? fasfiles[idx]!.createdAt : now(),
        updatedAt: now(),
        createdBy: input.createdBy,
        version: idx >= 0 ? fasfiles[idx]!.version + 1 : 1,
      };
      if (idx >= 0) fasfiles[idx] = rec;
      else fasfiles.push(rec);
      return Promise.resolve(rec);
    },
    getLatestFasfileCache: (orgId, repoName) => {
      const matches = fasfiles
        .filter((f) => f.orgId === orgId && f.repo === repoName)
        .sort((a, b) => Date.parse(b.syncedAt) - Date.parse(a.syncedAt));
      return Promise.resolve(matches[0]);
    },
    listRepositorySyncTimes: () => Promise.resolve(new Map()),
    listFasfileCaches: (orgId) => Promise.resolve(fasfiles.filter((f) => f.orgId === orgId)),
    upsertRepoSetting: (input) => {
      const key = `${input.orgId}:${input.repo}`;
      const existing = repoSettings.get(key);
      const rec: RepoSettingRecord = existing
        ? {
            ...existing,
            teamId: input.teamId,
            defaultProcessTemplateId: input.defaultProcessTemplateId,
            defaultEnvTemplateId: input.defaultEnvTemplateId,
            autonomyLevel: input.autonomyLevel,
            updatedAt: now(),
            version: existing.version + 1,
          }
        : {
            id: newId('rps'),
            orgId: input.orgId,
            repo: input.repo,
            teamId: input.teamId,
            defaultProcessTemplateId: input.defaultProcessTemplateId,
            defaultEnvTemplateId: input.defaultEnvTemplateId,
            autonomyLevel: input.autonomyLevel,
            createdAt: now(),
            updatedAt: now(),
            createdBy: input.createdBy,
            version: 1,
          };
      repoSettings.set(key, rec);
      return Promise.resolve(rec);
    },
    getRepoSetting: (orgId, repoName) => Promise.resolve(repoSettings.get(`${orgId}:${repoName}`)),
    deleteRepoSetting: ({ orgId, repo }) => {
      repoSettings.delete(orgId + ':' + repo);
      for (let i = fasfiles.length - 1; i >= 0; i--)
        if (fasfiles[i]?.orgId === orgId && fasfiles[i]?.repo === repo) fasfiles.splice(i, 1);
      return Promise.resolve();
    },
    listRepoSettings: (orgId) => Promise.resolve([...repoSettings.values()].filter((s) => s.orgId === orgId)),
  };

  return { repo };
}

describe('KnowledgeGovernanceService & routes (TC-SPC-002)', () => {
  const orgId = 'org_know_001';

  it('TC-SPC-002 enforces additive-only spec templates, read-only Fasfile cache, and autonomy ceiling on repo settings', async () => {
    const { repo } = createMemoryKnowledgeRepo();
    const { audit, actions } = createMemoryAudit();

    const svc = createKnowledgeGovernanceService({
      repository: repo,
      audit,
      resolveOrgMaxAutonomyLevel: () => Promise.resolve('L2'),
    });

    // 1) Process templates lazily seed 2.17 defaults
    const defaults = await svc.listProcessTemplates(orgId);
    expect(defaults.length).toBeGreaterThanOrEqual(2);
    expect(defaults.every((d) => d.isBuiltinDefault)).toBe(true);
    // Second call returns existing without duplicating
    expect((await svc.listProcessTemplates(orgId)).length).toBe(defaults.length);

    const customProc = await svc.createProcessTemplate({
      orgId,
      actorId: 'mbr_lead',
      requestId: 'req_proc',
      payload: {
        templateKey: 'billing-strict-flow',
        name: '账单严格双审流程',
        applicableWorkTypes: ['feature', 'bug'],
        frontPhaseDefinition: { steps: ['spec.draft_requirements', 'human.approve_requirements'] },
        gateTimeoutHours: 12,
        maxReplans: 3,
      },
    });
    expect(customProc.templateVersion).toBe(1);

    // 2) Additive-only spec template rejects removal of required section (`用户场景` / `待澄清`) or ID rules
    await expect(
      svc.createSpecTemplate({
        orgId,
        actorId: 'mbr_lead',
        requestId: 'req_bad_tmpl',
        payload: {
          layer: 'requirements',
          name: '缺失必需章节的模板',
          sections: ['目标', '范围', '成功标准'],
          bodyMarkdown: '## 目标\n## 范围\n## 成功标准\n',
        },
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'knowledge.required_section_removed' },
    });

    // Additive-only template adding custom section succeeds
    const validTmpl = await svc.createSpecTemplate({
      orgId,
      actorId: 'mbr_lead',
      requestId: 'req_ok_tmpl',
      payload: {
        layer: 'requirements',
        name: '账单需求扩展模板',
        sections: ['目标', '范围', '用户场景', '成功标准', '合规审计说明', '待澄清'],
        bodyMarkdown:
          '## 目标\n## 范围\n## 用户场景\n### US-1\n实现它的需求条目：R-billing-001\n## 成功标准\n## 合规审计说明\n## 待澄清\n',
      },
    });
    expect(validTmpl.templateVersion).toBe(1);
    expect(await svc.listSpecTemplates(orgId, 'requirements')).toHaveLength(1);

    // 3) Org guidelines
    const guide = await svc.upsertGuideline({
      orgId,
      actorId: 'mbr_lead',
      requestId: 'req_guide',
      payload: {
        slug: 'api-error-format',
        title: '统一使用 RFC 9457 Problem Details',
        category: 'engineering',
        contentMarkdown: '所有错误响应返回 application/problem+json。',
      },
    });
    expect(guide.slug).toBe('api-error-format');
    expect(await svc.listGuidelines(orgId, { category: 'engineering' })).toHaveLength(1);

    // 4) Main-branch read-only Fasfile cache (valid & invalid)
    const validFasfile = await svc.syncFasfileCache({
      orgId,
      actorId: 'system:sync',
      requestId: 'req_ff_1',
      payload: {
        repo: 'xinghe/billing',
        branch: 'main',
        commitSha: '1234567890abcdef',
        rawContent:
          'version: 1\nprinciples:\n  - Spec-First\nsecurity_overrides:\n  max_autonomy_level: L2_pr_review\n',
        sourceUrl: 'https://github.com/xinghe/billing/blob/main/Fasfile',
        prReviewUrl: 'https://github.com/xinghe/billing/pulls',
      },
    });
    expect(validFasfile.parsedSummary['valid']).toBe(true);
    expect(await svc.getLatestFasfileCache(orgId, 'xinghe/billing')).toEqual(validFasfile);

    const invalidFasfile = await svc.syncFasfileCache({
      orgId,
      actorId: 'system:sync',
      requestId: 'req_ff_2',
      payload: {
        repo: 'xinghe/legacy',
        branch: 'main',
        commitSha: 'abcdef1234567890',
        rawContent: 'not: [valid: yaml',
        sourceUrl: 'https://github.com/xinghe/legacy/blob/main/Fasfile',
      },
    });
    expect(invalidFasfile.parsedSummary['valid']).toBe(false);
    expect(await svc.listFasfileCaches(orgId)).toHaveLength(2);

    // 5) Repo project settings: L3 > org ceiling L2 -> 422; unknown process template -> 404; L2 succeeds
    await expect(
      svc.upsertRepoSetting({
        orgId,
        actorId: 'mbr_lead',
        requestId: 'req_l3',
        payload: {
          repo: 'xinghe/billing',
          defaultProcessTemplateId: customProc.id,
          defaultEnvTemplateId: 'env_node_24',
          autonomyLevel: 'L3',
        },
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VALIDATION_FAILED,
      details: { problemCode: 'knowledge.autonomy_exceeds_org_limit' },
    });

    await expect(
      svc.upsertRepoSetting({
        orgId,
        actorId: 'mbr_lead',
        requestId: 'req_bad_prc',
        payload: {
          repo: 'xinghe/billing',
          defaultProcessTemplateId: 'prc_missing',
          autonomyLevel: 'L2',
        },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.NOT_FOUND });

    const savedRepo = await svc.upsertRepoSetting({
      orgId,
      actorId: 'mbr_lead',
      requestId: 'req_l2',
      payload: {
        repo: 'xinghe/billing',
        teamId: 'tem_billing',
        defaultProcessTemplateId: customProc.id,
        defaultEnvTemplateId: 'env_node_24',
        autonomyLevel: 'L2',
      },
    });
    expect(savedRepo.autonomyLevel).toBe('L2');
    expect(await svc.getRepoSetting(orgId, 'xinghe/billing')).toEqual(savedRepo);
    expect(await svc.listRepoSettings(orgId)).toHaveLength(1);
    expect(actions).toEqual(
      expect.arrayContaining([
        'knowledge.process_template_saved',
        'knowledge.spec_template_saved',
        'knowledge.guideline_saved',
        'knowledge.fasfile_cached',
        'knowledge.repo_setting_saved',
      ]),
    );
  });

  it('guards DELETE by team, blocks active works and audits only successful unbinding', async () => {
    const { repo } = createMemoryKnowledgeRepo();
    const { audit, actions } = createMemoryAudit();
    const service = createKnowledgeGovernanceService({ repository: repo, audit });
    const server = Fastify();
    let active = true;
    server.addHook('preHandler', (req, _reply, done) => {
      req.fasrunPrincipal = { kind: 'member', orgId, principalId: 'member' };
      done();
    });
    registerKnowledgeRoutes(server, {
      knowledgeService: service,
      teamScope: (req) => String(req.headers.team),
      unbind: (input) => service.unbindRepo({ ...input, hasActiveWorks: () => Promise.resolve(active) }),
    });
    await service.upsertRepoSetting({
      orgId,
      actorId: 'member',
      requestId: 'req',
      payload: { repo: 'org/app', teamId: 'team_a', autonomyLevel: 'L1' },
    });
    const remove = (team: string) =>
      server.inject({ method: 'DELETE', url: '/repo-settings?repo=org%2Fapp', headers: { team } });
    expect((await remove('team_b')).statusCode).toBe(404);
    const conflict = await remove('team_a');
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json<{ code: string }>().code).toBe('knowledge.repo_has_active_works');
    active = false;
    expect((await remove('team_a')).statusCode).toBe(204);
    expect(await service.getRepoSetting(orgId, 'org/app')).toBeUndefined();
    expect(actions.filter((a) => a === 'knowledge.repo_unbound')).toHaveLength(1);
    await server.close();
  });
  it('mounts /api/knowledge/v1/* HTTP routes cleanly and provides NO portal edit route for Fasfile', async () => {
    const { repo } = createMemoryKnowledgeRepo();
    const { audit } = createMemoryAudit();
    const svc = createKnowledgeGovernanceService({ repository: repo, audit });

    const server = Fastify();
    let authed = false;
    server.addHook('preHandler', (req, _reply, done) => {
      if (authed) {
        req.fasrunPrincipal = { principalId: 'mbr_lead', memberId: 'mbr_lead', orgId, kind: 'member' };
      }
      done();
    });
    registerKnowledgeRoutes(server, { prefix: '/api/knowledge/v1', knowledgeService: svc });

    for (const [method, url] of [
      ['GET', '/api/knowledge/v1/processes'],
      ['POST', '/api/knowledge/v1/processes'],
      ['GET', '/api/knowledge/v1/spec-templates'],
      ['POST', '/api/knowledge/v1/spec-templates'],
      ['GET', '/api/knowledge/v1/guidelines'],
      ['POST', '/api/knowledge/v1/guidelines'],
      ['GET', '/api/knowledge/v1/fasfile'],
      ['GET', '/api/knowledge/v1/repo-settings'],
      ['PUT', '/api/knowledge/v1/repo-settings'],
      ['DELETE', '/api/knowledge/v1/repo-settings'],
    ] as const) {
      expect((await server.inject({ method, url })).statusCode).toBe(401);
    }

    authed = true;
    expect((await server.inject({ method: 'GET', url: '/api/knowledge/v1/processes' })).statusCode).toBe(200);
    expect((await server.inject({ method: 'POST', url: '/api/knowledge/v1/processes', payload: {} })).statusCode).toBe(
      422,
    );
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/knowledge/v1/processes',
          payload: { templateKey: 'custom-1', name: '自定义流程', applicableWorkTypes: ['feature'] },
        })
      ).statusCode,
    ).toBe(201);

    expect(
      (await server.inject({ method: 'GET', url: '/api/knowledge/v1/spec-templates?layer=requirements' })).statusCode,
    ).toBe(200);
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/knowledge/v1/spec-templates',
          payload: {
            layer: 'tasks',
            name: '任务扩展模板',
            sections: ['任务', '验证清单'],
            bodyMarkdown: '## 任务\n- [ ] T001 示例\n## 验证清单\n',
          },
        })
      ).statusCode,
    ).toBe(201);

    expect(
      (await server.inject({ method: 'GET', url: '/api/knowledge/v1/guidelines?category=engineering' })).statusCode,
    ).toBe(200);
    expect(
      (
        await server.inject({
          method: 'POST',
          url: '/api/knowledge/v1/guidelines',
          payload: { slug: 'code-style', title: '代码规范', contentMarkdown: '遵循 ESLint' },
        })
      ).statusCode,
    ).toBe(200);

    // Fasfile read-only: missing repo returns 404; list returns 200; PUT /fasfile does not exist (404)
    expect((await server.inject({ method: 'GET', url: '/api/knowledge/v1/fasfile?repo=missing' })).statusCode).toBe(
      404,
    );
    expect((await server.inject({ method: 'GET', url: '/api/knowledge/v1/fasfile' })).statusCode).toBe(200);
    expect((await server.inject({ method: 'PUT', url: '/api/knowledge/v1/fasfile', payload: {} })).statusCode).toBe(
      404,
    );

    await svc.syncFasfileCache({
      orgId,
      actorId: 'sys',
      requestId: 'r_ff',
      payload: {
        repo: 'xinghe/app',
        branch: 'main',
        commitSha: '1234567',
        rawContent: 'version: 1\n',
        sourceUrl: 'https://github.com/xinghe/app/blob/main/Fasfile',
      },
    });
    expect((await server.inject({ method: 'GET', url: '/api/knowledge/v1/fasfile?repo=xinghe/app' })).statusCode).toBe(
      200,
    );

    expect(
      (await server.inject({ method: 'GET', url: '/api/knowledge/v1/repo-settings?repo=missing' })).statusCode,
    ).toBe(404);
    expect((await server.inject({ method: 'GET', url: '/api/knowledge/v1/repo-settings' })).statusCode).toBe(200);
    expect(
      (
        await server.inject({
          method: 'PUT',
          url: '/api/knowledge/v1/repo-settings',
          payload: { repo: 'xinghe/app', autonomyLevel: 'L2' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (await server.inject({ method: 'GET', url: '/api/knowledge/v1/repo-settings?repo=xinghe/app' })).statusCode,
    ).toBe(200);

    vi.spyOn(svc, 'upsertRepoSetting')
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.UNAUTHORIZED, 'u'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.FORBIDDEN, 'f'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.CONFLICT, 'c'))
      .mockRejectedValueOnce(new FasrunError(ErrorCodes.CONFIG_INVALID, 'i'))
      .mockRejectedValueOnce(new Error('boom'));

    for (const expected of [401, 403, 409, 500, 500]) {
      const r = await server.inject({
        method: 'PUT',
        url: '/api/knowledge/v1/repo-settings',
        payload: { repo: 'xinghe/app', autonomyLevel: 'L1' },
      });
      expect(r.statusCode).toBe(expected);
    }

    await server.close();
  });
});

it('TC-SPC-002 backfills missing built-ins without replacing an organization process and validates rule groups', async () => {
  const { repo } = createMemoryKnowledgeRepo();
  const { audit } = createMemoryAudit();
  const service = createKnowledgeGovernanceService({ repository: repo, audit });
  const orgId = 'org-previous';
  const input = {
    orgId,
    actorId: 'owner',
    requestId: 'req',
    payload: {
      templateKey: 'small-change',
      name: '保留旧流程',
      applicableWorkTypes: ['maintenance' as const],
      gateTimeoutHours: 12,
      maxReplans: 1,
      frontPhaseDefinition: { steps: ['human.confirm'] },
    },
  };
  const custom = await service.createProcessTemplate(input);
  const templates = await service.listProcessTemplates(orgId);
  expect(templates.filter((t) => t.templateKey === custom.templateKey)).toEqual([custom]);
  expect(templates.find((t) => t.name === '依赖安全修复')?.frontPhaseDefinition['conditions']).toEqual([
    { type: 'all', rules: ['scan', 'highSeverity'] },
    { type: 'none', rules: ['bot'] },
  ]);
  expect(await service.listProcessTemplates(orgId)).toEqual(templates);
  for (const rules of [[], ['unknown'], ['standard', 'standard']]) {
    await expect(
      service.createProcessTemplate({
        ...input,
        payload: { ...input.payload, frontPhaseDefinition: { conditions: [{ type: 'all', rules }] } },
      }),
    ).rejects.toThrow();
  }
});
