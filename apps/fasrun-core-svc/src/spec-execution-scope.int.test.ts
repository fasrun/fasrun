// Core-host + PostgreSQL + orchestration step catalog integration test for SF-6 T009 (D-9, R-spec-008).
// TC-SPC-002 — R-spec-008.S1 & R-spec-008.S2: pins work baseline Fasfile constraints, injects them into execution input,
// and executes `spec.check_execution_scope@1.0.0` via the assembled orchestration step catalog on fasrun-core-svc.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createBackend,
  createLocalFileStorage,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
  type Backend,
} from '@fasrun/backend-defaults';
import { createBackendModule } from '@fasrun/backend-plugin-api';
import { newId } from '@fasrun/contracts-core';
import orchestrationPlugin from '@fasrun/plugin-orchestration-backend';
import { stepCatalogExtensionPoint, type StepCatalogExtensionPoint } from '@fasrun/plugin-orchestration-node';
import specPlugin, {
  createFasfileBaselineService,
  registerSpecCatalogSteps,
  specOrchestrationStepsModule,
} from '@fasrun/plugin-spec-backend';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, inject, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const silent = pino({ level: 'silent' });

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];
const backends: Backend[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(backends.splice(0).map((b) => b.stop().catch(() => undefined)));
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('TC-SPC-002 Execution baseline Fasfile constraints & spec.check_execution_scope@1.0.0 on core host (R-spec-008)', () => {
  it('TC-SPC-002: registers spec.check_execution_scope@1.0.0 via specOrchestrationStepsModule and validates passing & violating code PRs against baseline Fasfile', async () => {
    const db = await createTestDatabase(inject('fasrunPostgres'));
    dbs.push(db);
    await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

    const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
    pools.push(appPool);

    const storageDir = mkdtempSync(join(tmpdir(), 'fasrun-t009-core-'));
    tempDirs.push(storageDir);
    const fileStorage = createLocalFileStorage(storageDir);
    const audit = createPostgresAuditService(appPool);
    const fasfileService = createFasfileBaselineService({ fileStorage, audit });

    // Assemble orchestrationPlugin + specPlugin + specOrchestrationStepsModule to prove real DI wiring.
    let capturedCatalog: StepCatalogExtensionPoint | undefined;
    const captureModule = createBackendModule({
      pluginId: 'orchestration',
      moduleId: 'capture-scope-catalog',
      register(env) {
        env.registerInit({
          deps: { stepCatalog: stepCatalogExtensionPoint },
          init({ stepCatalog }) {
            capturedCatalog = stepCatalog;
          },
        });
      },
    });

    const backend = createBackend({ component: 'core', env: {}, logger: silent });
    backends.push(backend);
    backend.add(orchestrationPlugin);
    backend.add(specPlugin);
    backend.add(specOrchestrationStepsModule);
    backend.add(captureModule);
    await backend.start();

    expect(capturedCatalog).toBeDefined();
    const assembledStep = capturedCatalog!.getStep('spec.check_execution_scope', '1.0.0');
    expect(assembledStep).toBeDefined();
    expect(assembledStep!.deterministic).toBe(true);

    // Pin baseline Fasfile for a work & generate execution constraints summary.
    const orgId = newId('org');
    const workId = newId('wrk');
    const baselineYaml = [
      'version: 1',
      'principles:',
      '  - 先规格后代码',
      'forbidden_paths:',
      '  - .github/CODEOWNERS',
      '  - fasrun/specs/**',
      'review_rules:',
      '  - id: domain-spec',
      '    domain: spec',
      '    match_paths:',
      '      - plugins/spec/**',
      '    instructions: Reject out-of-scope edits deterministically.',
      '    severity: blocking',
    ].join('\n');

    await fasfileService.snapshotBaselineFasfile({
      orgId,
      workId,
      repo: 'fasrun/fasrun',
      baselineCommitSha: 'deadbeef01',
      fasfileYaml: baselineYaml,
      actorId: 'usr_trigger',
      requestId: 'req_pin_baseline',
    });

    const constraints = await fasfileService.buildWorkExecutionConstraints(orgId, workId);
    expect(constraints?.summary).toContain('## Forbidden Paths (MUST NOT MODIFY)');
    expect(constraints?.summary).toContain('`fasrun/specs/**`');
    expect(constraints?.summary).toContain('Reject out-of-scope edits deterministically.');

    // Also verify wired catalog helper with fasfileService auto-resolves baseline Fasfile.
    const wiredSteps = new Map<string, ReturnType<StepCatalogExtensionPoint['getStep']>>();
    const wiredCatalog: StepCatalogExtensionPoint = {
      registerStep(entry) {
        wiredSteps.set(`${entry.key}@${entry.version}`, entry);
      },
      getStep(key, version = '1.0.0') {
        return wiredSteps.get(`${key}@${version}`);
      },
      listSteps() {
        return [...wiredSteps.values()].filter((s): s is NonNullable<typeof s> => s !== undefined);
      },
    };
    registerSpecCatalogSteps(wiredCatalog, undefined, () => fasfileService);
    const scopeStep = wiredCatalog.getStep('spec.check_execution_scope', '1.0.0')!;

    const fasrunYaml = 'version: 1\nspec_root: fasrun/\nshared_files:\n  - pnpm-lock.yaml\n  - .changeset/\n';

    // 1. Passing PR: task allowedPaths + fasrun.yaml shared_files + declared TC-SPC-002 present.
    const passRes = await scopeStep.execute({
      orgId,
      workId,
      stepId: 'step_scope_pass',
      inputs: {
        changedFiles: [
          'plugins/spec/spec-backend/src/application/execution-scope-check.ts',
          'plugins/spec/spec-backend/src/application/execution-scope-check.test.ts',
          'pnpm-lock.yaml',
          '.changeset/sf-6-t009.md',
        ],
        allowedPaths: ['plugins/spec/'],
        fasrunYaml,
        expectedTestCases: ['TC-SPC-002'],
        changedFileContents: {
          'plugins/spec/spec-backend/src/application/execution-scope-check.test.ts':
            "describe('TC-SPC-002', () => {});",
        },
      },
      inputLabels: {},
      actorId: 'svc_core',
      requestId: 'req_pass',
    });
    expect(passRes.outputs['ok']).toBe(true);
    expect(passRes.outputs['sharedAllowedHits']).toEqual(['pnpm-lock.yaml', '.changeset/sf-6-t009.md']);

    // 2. Violating PR: touches forbidden path, modifies out-of-scope plugin, and omits TC-SPC-002.
    const failRes = await scopeStep.execute({
      orgId,
      workId,
      stepId: 'step_scope_fail',
      inputs: {
        changedFiles: [
          'fasrun/specs/spec/spec.md',
          'plugins/connect/connect-backend/src/index.ts',
          'plugins/spec/spec-backend/src/a.test.ts',
        ],
        allowedPaths: ['plugins/spec/'],
        fasrunYaml,
        expectedTestCases: ['TC-SPC-002'],
        changedFileContents: {
          'plugins/spec/spec-backend/src/a.test.ts': "it('unrelated test', () => {});",
        },
      },
      inputLabels: {},
      actorId: 'svc_core',
      requestId: 'req_fail',
    });
    expect(failRes.outputs['ok']).toBe(false);
    expect(failRes.outputs['forbiddenHits']).toEqual([
      { file: 'fasrun/specs/spec/spec.md', matchedPattern: 'fasrun/specs/**' },
    ]);
    expect(failRes.outputs['outOfScopeFiles']).toEqual(['plugins/connect/connect-backend/src/index.ts']);
    expect(failRes.outputs['missingTestCases']).toEqual(['TC-SPC-002']);
  });
});
