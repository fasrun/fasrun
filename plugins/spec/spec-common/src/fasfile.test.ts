// Unit tests for full Fasfile schema, security non-loosening enforcement, and pre_confirm_domains routing (SF-5 T015, D-14, R-spec-007, TC-SPC-001).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildFasfileConstraintsSummary,
  matchesFasfilePathPattern,
  matchFasfileReviewRules,
  matchPreConfirmDomains,
  parseAndValidateFasfile,
  type OrgSecurityPolicyBaseline,
} from './fasfile.js';
import { readSharedFilesFromConfig, validateRepoConfig } from './repo-config.js';

const ROOT_FASFILE = fileURLToPath(new URL('../../../../Fasfile', import.meta.url));

describe('Fasfile full schema, security non-loosening, and pre_confirm_domains (SF-5 T015)', () => {
  it('TC-SPC-001 validates the monorepo root Fasfile and extended M1 Fasfile with pre_confirm_domains and security_overrides', () => {
    const rootYaml = readFileSync(ROOT_FASFILE, 'utf8');
    expect(validateRepoConfig('Fasfile', rootYaml)).toEqual([]);
    const rootParsed = parseAndValidateFasfile(rootYaml);
    expect(rootParsed.ok).toBe(true);

    const extendedYaml = [
      'version: 1',
      'pre_confirm_domains:',
      '  - domain: model_cost',
      '    description: 模型调用与成本',
      '    match_paths:',
      '      - plugins/orchestration/',
      '    match_tags:',
      '      - 模型调用与成本',
      '      - model_call',
      '    confirmers:',
      '      - cost-owner',
      '    confirmer_roles:',
      '      - security_reviewer',
      'security_overrides:',
      '  excluded_paths:',
      '    - .env',
      '    - secrets/',
      '    - keys/',
      '  max_autonomy_level: L2_pr_review',
    ].join('\n');

    expect(validateRepoConfig('Fasfile', extendedYaml)).toEqual([]);
    const orgPolicy: OrgSecurityPolicyBaseline = {
      requiredExcludedPaths: ['.env', 'secrets/'],
      maxAutonomyLevel: 'L2_pr_review',
    };
    const res = parseAndValidateFasfile(extendedYaml, orgPolicy);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const matched = matchPreConfirmDomains(res.document, {
        specText: '本变更涉及模型调用与成本核算调整',
      });
      expect(matched.requiredReviewers).toEqual(['cost-owner']);
      expect(matched.requiredRoles).toEqual(['security_reviewer']);
    }
  });

  it('TC-SPC-001 rejects Fasfile loosening organization exclusions, exceeding autonomy ceiling, or disabling taint checks', () => {
    const orgPolicy: OrgSecurityPolicyBaseline = {
      requiredExcludedPaths: ['.env', 'secrets/', '*.pem'],
      maxAutonomyLevel: 'L2_pr_review',
    };

    const loosenedYaml = [
      'version: 1',
      'security_overrides:',
      '  excluded_paths:',
      '    - .env',
      '  max_autonomy_level: L3_auto_merge',
      '  disable_outbound_taint_check: true',
    ].join('\n');

    const res = parseAndValidateFasfile(loosenedYaml, orgPolicy);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const codes = res.issues.map((i) => i.code);
      expect(codes).toContain('FASFILE_SECURITY_EXCLUSION_LOOSENED');
      expect(codes).toContain('FASFILE_SECURITY_AUTONOMY_LOOSENED');
      expect(codes).toContain('FASFILE_SECURITY_TAINT_CHECK_DISABLED');
    }
  });

  it('TC-SPC-002 validates forbidden_paths & review_rules, matches globs & review rules, parses fasrun.yaml shared_files, and builds execution constraints summary', () => {
    const m2Yaml = [
      'version: 1',
      'principles:',
      '  - 先规格后代码',
      'stack:',
      '  node: "24"',
      'quality_gates:',
      '  coverage: ">= 80%"',
      'protected_paths:',
      '  - .github/workflows/',
      'high_risk_paths:',
      '  - deploy/helm/',
      'forbidden_paths:',
      '  - .github/CODEOWNERS',
      '  - deploy/prod/**',
      '  - "**/*.pem"',
      'review_rules:',
      '  - id: rule-auth',
      '    domain: security',
      '    match_paths:',
      '      - plugins/identity/**',
      '    instructions: Every route must enforce RBAC and audit.',
      '    severity: blocking',
      '  - id: rule-global',
      '    domain: general',
      '    instructions: Keep functions concise and deterministic.',
      '    severity: warning',
      'security_overrides:',
      '  excluded_paths:',
      '    - secrets/',
      '  max_autonomy_level: L2_pr_review',
    ].join('\n');

    expect(validateRepoConfig('Fasfile', m2Yaml)).toEqual([]);
    const parsed = parseAndValidateFasfile(m2Yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.document.forbidden_paths).toEqual(['.github/CODEOWNERS', 'deploy/prod/**', '**/*.pem']);
    expect(parsed.document.review_rules).toHaveLength(2);

    const summary = buildFasfileConstraintsSummary(parsed.document, {
      repo: 'fasrun/fasrun',
      baselineCommitSha: 'abc1234',
    });
    expect(summary).toContain('# Baseline Fasfile Constraints');
    expect(summary).toContain('fasrun/fasrun');
    expect(summary).toContain('abc1234');
    expect(summary).toContain('## Forbidden Paths (MUST NOT MODIFY)');
    expect(summary).toContain('`.github/CODEOWNERS`');
    expect(summary).toContain('## Domain Review Rules');
    expect(summary).toContain('[blocking] **security**');

    // Review rule matching: identity path matches both security + global; spec path matches only global.
    expect(matchFasfileReviewRules(parsed.document, ['plugins/identity/src/auth.ts']).map((r) => r.id)).toEqual([
      'rule-auth',
      'rule-global',
    ]);
    expect(matchFasfileReviewRules(parsed.document, ['plugins/spec/src/index.ts']).map((r) => r.id)).toEqual([
      'rule-global',
    ]);

    // Path/glob pattern matching edge cases.
    expect(matchesFasfilePathPattern('deploy/prod/values.yaml', 'deploy/prod/**')).toBe(true);
    expect(matchesFasfilePathPattern('certs/a/b/node.pem', '**/*.pem')).toBe(true);
    expect(matchesFasfilePathPattern('node.pem', '**/*.pem')).toBe(true);
    expect(matchesFasfilePathPattern('plugins/spec/package.json', 'plugins/*/package.json')).toBe(true);
    expect(matchesFasfilePathPattern('a.ts', '?.ts')).toBe(true);
    expect(matchesFasfilePathPattern('ab.ts', '?.ts')).toBe(false);
    expect(matchesFasfilePathPattern('plugins/spec/src/a.ts', 'plugins/spec/')).toBe(true);
    expect(matchesFasfilePathPattern('plugins/spec', 'plugins/spec/')).toBe(true);
    expect(matchesFasfilePathPattern('plugins/spec-other/a.ts', 'plugins/spec')).toBe(false);
    expect(matchesFasfilePathPattern('', 'plugins/spec/')).toBe(false);

    // fasrun.yaml shared_files / shared_allowed_paths parsing.
    const shared = readSharedFilesFromConfig(
      'version: 1\nspec_root: fasrun/\nshared_files:\n  - pnpm-lock.yaml\n  - .changeset/\n',
    );
    expect(shared).toEqual(['pnpm-lock.yaml', '.changeset/']);
    expect(readSharedFilesFromConfig('invalid: [')).toEqual([]);
  });
});
