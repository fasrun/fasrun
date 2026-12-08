// Unit tests for full Fasfile schema, security non-loosening enforcement, and pre_confirm_domains routing (SF-5 T015, D-14, R-spec-007, TC-SPC-001).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { matchPreConfirmDomains, parseAndValidateFasfile, type OrgSecurityPolicyBaseline } from './fasfile.js';
import { validateRepoConfig } from './repo-config.js';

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
});
