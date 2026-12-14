// Unit tests for deterministic `spec.check_execution_scope@1.0.0` & baseline Fasfile constraints injection (SF-6 T009, D-9, R-spec-008).
// TC-SPC-002 — R-spec-008.S1 & R-spec-008.S2: execution input carries baseline Fasfile constraints; in-scope & shared files with declared TC-* pass; out-of-scope files, forbidden_paths hits, or missing TC-* IDs are rejected with structured violations.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInMemoryAuditService, createLocalFileStorage } from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import type { StepCatalogEntry, StepCatalogExtensionPoint } from '@fasrun/plugin-orchestration-node';
import { parseAndValidateFasfile } from '@fasrun/plugin-spec-common';
import { afterEach, describe, expect, it } from 'vitest';
import { evaluateExecutionScope, isTestFilePath } from './execution-scope-check.js';
import { createFasfileBaselineService } from './fasfile-service.js';
import { registerSpecCatalogSteps } from './spec-workflow-service.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const SAMPLE_FASRUN_YAML = [
  'version: 1',
  'project: fasrun',
  'spec_root: fasrun/',
  'shared_files:',
  '  - pnpm-lock.yaml',
  '  - tsconfig.json',
  '  - .changeset/',
].join('\n');

const SAMPLE_FASFILE_YAML = [
  'version: 1',
  'principles:',
  '  - 先规格后代码',
  'forbidden_paths:',
  '  - .github/CODEOWNERS',
  '  - deploy/prod/**',
  'review_rules:',
  '  - id: spec-scope',
  '    domain: spec',
  '    match_paths:',
  '      - plugins/spec/**',
  '    instructions: Scope checks must remain strictly deterministic.',
  '    severity: blocking',
].join('\n');

describe('TC-SPC-002 spec.check_execution_scope@1.0.0 & baseline Fasfile constraints (R-spec-008)', () => {
  it('TC-SPC-002 (R-spec-008.S1): passes in-scope changes, fasrun.yaml shared_files, and declared TC-* test cases', () => {
    const parsed = parseAndValidateFasfile(SAMPLE_FASFILE_YAML);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const result = evaluateExecutionScope({
      changedFiles: [
        'plugins/spec/spec-backend/src/application/execution-scope-check.ts',
        'plugins/spec/spec-backend/src/application/execution-scope-check.test.ts',
        'pnpm-lock.yaml',
        '.changeset/sf-6-t009.md',
        '',
      ],
      allowedPaths: ['plugins/spec/'],
      fasrunYaml: SAMPLE_FASRUN_YAML,
      fasfile: parsed.document,
      expectedTestCases: ['TC-SPC-002', ' '],
      changedFileContents: {
        'plugins/spec/spec-backend/src/application/execution-scope-check.ts': '// non-test source',
        'plugins/spec/spec-backend/src/application/execution-scope-check.test.ts':
          "it('TC-SPC-002 passes scope check', () => {});",
      },
    });

    expect(result.ok).toBe(true);
    expect(result.forbiddenHits).toEqual([]);
    expect(result.outOfScopeFiles).toEqual([]);
    expect(result.missingTestCases).toEqual([]);
    expect(result.sharedAllowedHits).toEqual(['pnpm-lock.yaml', '.changeset/sf-6-t009.md']);
    expect(result.matchedTestCases).toEqual({
      'TC-SPC-002': ['plugins/spec/spec-backend/src/application/execution-scope-check.test.ts'],
    });
    expect(result.summary).toContain('passed');
  });

  it('TC-SPC-002 (R-spec-008.S2): rejects out-of-scope files, forbidden_paths (even if in allowedPaths), and missing TC-* IDs', () => {
    const result = evaluateExecutionScope({
      changedFiles: [
        'plugins/spec/spec-backend/src/index.ts',
        'plugins/identity/identity-backend/src/auth.ts',
        '.github/CODEOWNERS',
        'deploy/prod/secrets.yaml',
      ],
      allowedPaths: ['plugins/spec/', '.github/'],
      sharedAllowedPaths: ['pnpm-lock.yaml'],
      forbiddenPaths: ['.github/CODEOWNERS', 'deploy/prod/**'],
      expectedTestCases: ['TC-SPC-002', 'TC-SPC-099'],
      testFiles: {
        // Partial prefix TC-SPC-0020 MUST NOT falsely match TC-SPC-002!
        'plugins/spec/spec-backend/src/a.test.ts': "it('TC-SPC-0020 unrelated test', () => {});",
      },
      changedFileContents: {
        // Non-test source mentioning TC-SPC-099 MUST NOT satisfy test-case presence!
        'plugins/spec/spec-backend/src/index.ts': '// mentions TC-SPC-099 in prod code',
      },
    });

    expect(result.ok).toBe(false);
    expect(result.forbiddenHits).toEqual([
      { file: '.github/CODEOWNERS', matchedPattern: '.github/CODEOWNERS' },
      { file: 'deploy/prod/secrets.yaml', matchedPattern: 'deploy/prod/**' },
    ]);
    expect(result.outOfScopeFiles).toEqual(['plugins/identity/identity-backend/src/auth.ts']);
    expect(result.missingTestCases).toEqual(['TC-SPC-002', 'TC-SPC-099']);
    expect(result.summary).toContain('Forbidden path hits');
    expect(result.summary).toContain('Out-of-scope files');
    expect(result.summary).toContain('Missing test cases');
  });

  it('TC-SPC-002: injects pinned baseline Fasfile constraints and auto-loads forbidden_paths in spec.check_execution_scope@1.0.0', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fasrun-t009-spec-'));
    tempDirs.push(dir);
    const fileStorage = createLocalFileStorage(dir);
    const audit = createInMemoryAuditService();
    const fasfileService = createFasfileBaselineService({ fileStorage, audit });

    const orgId = newId('org');
    const workId = newId('wrk');

    // Snapshot baseline Fasfile at work start.
    await fasfileService.snapshotBaselineFasfile({
      orgId,
      workId,
      repo: 'fasrun/fasrun',
      baselineCommitSha: '1111aaaa',
      fasfileYaml: SAMPLE_FASFILE_YAML,
      actorId: 'usr_trigger',
      requestId: 'req_snap_1',
    });

    // Build execution constraints summary for dispatch injection (R-spec-008.S1).
    const constraints = await fasfileService.buildWorkExecutionConstraints(orgId, workId);
    expect(constraints).toBeDefined();
    expect(constraints!.baselineCommitSha).toBe('1111aaaa');
    expect(constraints!.summary).toContain('# Baseline Fasfile Constraints');
    expect(constraints!.summary).toContain('`.github/CODEOWNERS`');
    expect(constraints!.summary).toContain('Scope checks must remain strictly deterministic.');

    // Unknown work returns undefined cleanly.
    expect(await fasfileService.buildWorkExecutionConstraints(orgId, newId('wrk'))).toBeUndefined();

    // Register spec catalog steps and execute spec.check_execution_scope@1.0.0 without passing explicit forbiddenPaths.
    const steps = new Map<string, StepCatalogEntry>();
    const catalog: StepCatalogExtensionPoint = {
      registerStep(entry) {
        steps.set(`${entry.key}@${entry.version}`, entry);
      },
      getStep(key, version = '1.0.0') {
        return steps.get(`${key}@${version}`);
      },
      listSteps() {
        return [...steps.values()];
      },
    };
    registerSpecCatalogSteps(catalog, undefined, () => fasfileService);

    const step = catalog.getStep('spec.check_execution_scope', '1.0.0');
    expect(step).toBeDefined();
    expect(step!.kind).toBe('system');
    expect(step!.deterministic).toBe(true);

    const stepRes = await step!.execute({
      orgId,
      workId,
      stepId: 'check_scope',
      inputs: {
        changedFiles: ['.github/CODEOWNERS', 'plugins/spec/spec-backend/src/a.ts'],
        allowedPaths: ['plugins/spec/'],
        fasrunYaml: SAMPLE_FASRUN_YAML,
        expectedTestCases: ['TC-SPC-002'],
        testFiles: { 'plugins/spec/spec-backend/src/a.test.ts': 'TC-SPC-002' },
      },
      inputLabels: {},
      actorId: 'svc_core',
      requestId: 'req_scope_1',
    });

    expect(stepRes.outputs['ok']).toBe(false);
    expect(stepRes.outputs['forbiddenHits']).toEqual([
      { file: '.github/CODEOWNERS', matchedPattern: '.github/CODEOWNERS' },
    ]);
    expect(stepRes.outputs['missingTestCases']).toEqual([]);
    expect(stepRes.metadata?.['violationCount']).toBe(1);
    expect(isTestFilePath('plugins/spec/src/__tests__/scope.ts')).toBe(true);
    expect(isTestFilePath('plugins/spec/src/scope.ts')).toBe(false);

    // Single-category failure summaries & step input edge cases (non-array, non-record, explicit forbidden/shared/changedFileContents)
    const outOfScopeOnly = evaluateExecutionScope({
      changedFiles: ['apps/other/src/index.ts'],
      allowedPaths: ['plugins/spec/'],
    });
    expect(outOfScopeOnly.ok).toBe(false);
    expect(outOfScopeOnly.summary).toContain('Out-of-scope files');
    expect(outOfScopeOnly.summary).not.toContain('Forbidden');
    expect(outOfScopeOnly.summary).not.toContain('Missing test cases');

    const missingTcOnly = evaluateExecutionScope({
      changedFiles: ['plugins/spec/src/a.test.ts'],
      allowedPaths: ['plugins/spec/'],
      expectedTestCases: ['TC-SPC-055'],
      testFiles: { 'plugins/spec/src/a.test.ts': '// no match' },
      changedFileContents: {
        'plugins/spec/src/a.test.ts': 'TC-SPC-055 should not override explicit testFiles',
        'plugins/spec/src/b.test.ts': 'unrelated',
      },
    });
    expect(missingTcOnly.ok).toBe(false);
    expect(missingTcOnly.summary).toContain('Missing test cases');
    expect(missingTcOnly.summary).not.toContain('Forbidden');

    const explicitStepRes = await step!.execute({
      orgId,
      workId,
      stepId: 'check_scope_explicit',
      inputs: {
        changedFiles: ['plugins/spec/src/a.ts', 123, 'pnpm-lock.yaml'],
        allowedPaths: ['plugins/spec/'],
        sharedAllowedPaths: ['pnpm-lock.yaml'],
        forbiddenPaths: ['deploy/prod/**'],
        expectedTestCases: ['TC-SPC-002'],
        testFiles: ['not-a-record'],
        changedFileContents: { 'plugins/spec/src/a.test.ts': 'TC-SPC-002', invalid: 42 },
      },
      inputLabels: {},
      actorId: 'svc_core',
      requestId: 'req_scope_2',
    });
    expect(explicitStepRes.outputs['ok']).toBe(true);
    expect(explicitStepRes.outputs['sharedAllowedHits']).toEqual(['pnpm-lock.yaml']);

    // Minimal step inputs (non-array inputs default to empty cleanly)
    const minimalStepRes = await step!.execute({
      orgId,
      workId: newId('wrk'),
      stepId: 'check_scope_min',
      inputs: {
        changedFiles: 'not-an-array',
        allowedPaths: null,
      },
      inputLabels: {},
      actorId: 'svc_core',
      requestId: 'req_scope_3',
    });
    expect(minimalStepRes.outputs['ok']).toBe(true);
  });
});
