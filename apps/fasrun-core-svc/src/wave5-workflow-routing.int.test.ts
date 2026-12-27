import { newId } from '@fasrun/contracts-core';
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { createKnowledgeGovernanceService, createKnowledgeRepository } from '@fasrun/plugin-knowledge-backend';
import { matchWorkflowTemplate } from '@fasrun/plugin-knowledge-common';
import { WorkLaunchSchema } from '@fasrun/plugin-orchestration-common';
import { createTestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { expect, inject, it } from 'vitest';
import { stepRoute } from './work-executors.js';

it('TC-WF-001 routes a single repository using its persisted rules before the optional fallback', async () => {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  const pool = new pg.Pool({ connectionString: db.appUrl });
  try {
    await runMigrations({
      connectionString: db.ownerUrl,
      plugins: discoverPluginMigrations(fileURLToPath(new URL('../../..', import.meta.url))),
    });
    const repository = createKnowledgeRepository(createDatabaseService(pool, 'knowledge'));
    const service = createKnowledgeGovernanceService({ repository, audit: createPostgresAuditService(pool) });
    const orgId = newId('org'),
      repo = 'fasrun/fasrun';
    const catalog = await service.listProcessTemplates(orgId);
    expect(catalog).toHaveLength(6);
    expect(catalog.find((t) => t.templateKey === 'spec-first-dual-agent')?.frontPhaseDefinition).toMatchObject({
      specFirst: true,
      stepExecutors: {
        spec_draft: { executor: 'agy' },
        code_execute: { executor: 'codex' },
        ai_review: { executor: 'agy' },
        ci_repair: { executor: 'codex' },
      },
    });
    const fallback = catalog.find((t) => t.templateKey === 'clarify-first')!.id;
    for (const defaultProcessTemplateId of [null, fallback, null]) {
      await repository.upsertRepoSetting({
        orgId,
        repo,
        teamId: null,
        defaultProcessTemplateId,
        defaultEnvTemplateId: null,
        autonomyLevel: 'L1',
        createdBy: 'member',
      });
      const repoFallbackWorkflowId = (await repository.getRepoSetting(orgId, repo))!.defaultProcessTemplateId;
      expect(repoFallbackWorkflowId).toBe(defaultProcessTemplateId);
      for (const [workType, specLevel, key] of [
        ['feature', 'small', 'small-change'],
        ['bug', 'standard', 'standard-bugfix'],
        ['feature', 'standard', 'three-layer-feature'],
      ] as const) {
        expect(matchWorkflowTemplate(catalog, { workType, specLevel, repoFallbackWorkflowId })).toMatchObject({
          matched: { templateKey: key },
          fallbackUsed: false,
        });
      }
      expect(
        matchWorkflowTemplate(catalog, { workType: 'feature', source: 'github', repoFallbackWorkflowId }),
      ).toMatchObject({
        matched: { templateKey: defaultProcessTemplateId ? 'clarify-first' : 'three-layer-feature' },
        fallbackUsed: true,
      });
    }
  } finally {
    await pool.end();
    await db.drop();
  }
});
it('TC-WF-001 overrides workflow roles once without overriding the next per-attempt repair', () => {
  const launch = WorkLaunchSchema.parse({
    specLevel: 'standard',
    placement: 'auto',
    permission: 'policy',
    endMode: 'open_pr',
    executor: 'codex',
    modelSelection: { mode: 'explicit', model: 'gpt-test' },
    overrideWorkflowExecutors: true,
  });
  const defaults = { ci_repair: { executor: 'agy' } } as const;
  expect(stepRoute('ci_repair', launch, defaults)).toMatchObject({
    executor: 'codex',
    modelSource: 'launch',
    selection: { model: 'gpt-test' },
  });
  expect(stepRoute('ci_repair', launch, defaults, { executor: 'claude-code' })).toMatchObject({
    executor: 'claude-code',
    modelSource: 'override',
  });
  expect(stepRoute('ci_repair', { ...launch, overrideWorkflowExecutors: false }, defaults).executor).toBe('agy');
});
