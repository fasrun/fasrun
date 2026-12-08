// Full Fasfile Zod schema, security non-loosening validation, and pre_confirm_domains matcher (SF-5 T015, D-14, R-spec-007, TC-SPC-001).
import { parse } from 'yaml';
import { z } from 'zod';

export const AutonomyLevelSchema = z.enum(['L0_manual', 'L1_draft_only', 'L2_pr_review', 'L3_auto_merge']);
export type AutonomyLevel = z.infer<typeof AutonomyLevelSchema>;

const AUTONOMY_RANK: Readonly<Record<AutonomyLevel, number>> = {
  L0_manual: 0,
  L1_draft_only: 1,
  L2_pr_review: 2,
  L3_auto_merge: 3,
};

export const PreConfirmDomainRuleSchema = z
  .object({
    domain: z.string().min(1),
    description: z.string().optional(),
    match_paths: z.array(z.string().min(1)).default([]),
    match_tags: z.array(z.string().min(1)).default([]),
    confirmers: z.array(z.string().min(1)).min(1),
    confirmer_roles: z.array(z.string().min(1)).default([]),
  })
  .strict();

export type PreConfirmDomainRule = z.infer<typeof PreConfirmDomainRuleSchema>;

export const FasfileSecurityOverridesSchema = z
  .object({
    excluded_paths: z.array(z.string().min(1)).optional(),
    max_autonomy_level: AutonomyLevelSchema.optional(),
    disable_outbound_taint_check: z.boolean().optional(),
  })
  .strict();

export type FasfileSecurityOverrides = z.infer<typeof FasfileSecurityOverridesSchema>;

export const FasfileSchema = z
  .object({
    version: z.literal(1),
    principles: z.array(z.string()).optional(),
    stack: z.record(z.string(), z.unknown()).optional(),
    quality_gates: z.record(z.string(), z.unknown()).optional(),
    protected_paths: z.array(z.string()).optional(),
    high_risk_paths: z.array(z.string()).optional(),
    agent: z.record(z.string(), z.unknown()).optional(),
    pre_confirm_domains: z.array(PreConfirmDomainRuleSchema).default([]),
    security_overrides: FasfileSecurityOverridesSchema.optional(),
  })
  .strict();

export type FasfileDocument = z.infer<typeof FasfileSchema>;

export interface OrgSecurityPolicyBaseline {
  /** Content exclusion patterns enforced by the organization that no project Fasfile may omit or narrow. */
  readonly requiredExcludedPaths: readonly string[];
  /** Maximum autonomy level permitted by the organization. */
  readonly maxAutonomyLevel: AutonomyLevel;
}

export interface FasfileValidationIssue {
  readonly code:
    | 'FASFILE_YAML_INVALID'
    | 'FASFILE_SCHEMA_INVALID'
    | 'FASFILE_SECURITY_EXCLUSION_LOOSENED'
    | 'FASFILE_SECURITY_AUTONOMY_LOOSENED'
    | 'FASFILE_SECURITY_TAINT_CHECK_DISABLED';
  readonly message: string;
}

export type FasfileValidationResult =
  | { readonly ok: true; readonly document: FasfileDocument; readonly issues: readonly [] }
  | { readonly ok: false; readonly issues: readonly FasfileValidationIssue[] };

function matchesPattern(path: string, pattern: string): boolean {
  const normPath = path.replaceAll('\\', '/').replace(/^\.\//, '');
  const normPattern = pattern.replaceAll('\\', '/').replace(/^\.\//, '');
  if (normPattern.endsWith('/')) {
    return normPath === normPattern.slice(0, -1) || normPath.startsWith(normPattern);
  }
  if (normPattern.startsWith('**/')) {
    const suffix = normPattern.slice(3);
    return normPath === suffix || normPath.endsWith(`/${suffix}`) || normPath.includes(`/${suffix}`);
  }
  if (normPattern.startsWith('*.')) {
    return normPath.endsWith(normPattern.slice(1));
  }
  return normPath === normPattern || normPath.startsWith(`${normPattern}/`);
}

/**
 * Parses and validates a full `Fasfile` YAML document, enforcing organization security non-loosening
 * invariants whenever `orgPolicy` is supplied (R-spec-007, TC-SPEC-019, TC-SPC-001).
 */
export function parseAndValidateFasfile(
  yamlText: string,
  orgPolicy?: OrgSecurityPolicyBaseline,
): FasfileValidationResult {
  let raw: unknown;
  try {
    raw = parse(yamlText);
  } catch (error) {
    return {
      ok: false,
      issues: [{ code: 'FASFILE_YAML_INVALID', message: `Invalid Fasfile YAML: ${(error as Error).message}` }],
    };
  }

  const parsed = FasfileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        code: 'FASFILE_SCHEMA_INVALID' as const,
        message: `${issue.path.join('.') || 'Fasfile'}: ${issue.message}`,
      })),
    };
  }

  const doc = parsed.data;
  const issues: FasfileValidationIssue[] = [];
  const overrides = doc.security_overrides;

  if (overrides?.disable_outbound_taint_check === true) {
    issues.push({
      code: 'FASFILE_SECURITY_TAINT_CHECK_DISABLED',
      message: 'Fasfile cannot disable outbound taint checking',
    });
  }

  if (orgPolicy && overrides) {
    if (overrides.excluded_paths !== undefined) {
      for (const requiredPattern of orgPolicy.requiredExcludedPaths) {
        if (!overrides.excluded_paths.includes(requiredPattern)) {
          issues.push({
            code: 'FASFILE_SECURITY_EXCLUSION_LOOSENED',
            message: `Fasfile security_overrides.excluded_paths omits required organization exclusion "${requiredPattern}"`,
          });
        }
      }
    }

    if (
      overrides.max_autonomy_level !== undefined &&
      AUTONOMY_RANK[overrides.max_autonomy_level] > AUTONOMY_RANK[orgPolicy.maxAutonomyLevel]
    ) {
      issues.push({
        code: 'FASFILE_SECURITY_AUTONOMY_LOOSENED',
        message: `Fasfile max_autonomy_level "${overrides.max_autonomy_level}" exceeds organization ceiling "${orgPolicy.maxAutonomyLevel}"`,
      });
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, document: doc, issues: [] };
}

export interface PreConfirmDomainMatchResult {
  readonly matchedDomains: readonly PreConfirmDomainRule[];
  readonly requiredReviewers: readonly string[];
  readonly requiredRoles: readonly string[];
}

/**
 * Matches a spec delta / changed file list / tags against `Fasfile.pre_confirm_domains` to determine
 * which domain confirmers and roles must be added to spec PR reviewers and approval gates (R-spec-007.S1).
 */
export function matchPreConfirmDomains(
  fasfile: FasfileDocument,
  target: {
    readonly changedPaths?: readonly string[];
    readonly tags?: readonly string[];
    readonly specText?: string;
  },
): PreConfirmDomainMatchResult {
  const changedPaths = target.changedPaths ?? [];
  const tagsLower = new Set((target.tags ?? []).map((t) => t.toLowerCase()));
  const specTextLower = (target.specText ?? '').toLowerCase();

  const matchedDomains: PreConfirmDomainRule[] = [];
  const reviewerSet = new Set<string>();
  const roleSet = new Set<string>();

  for (const rule of fasfile.pre_confirm_domains) {
    const pathHit = rule.match_paths.some((pattern) => changedPaths.some((p) => matchesPattern(p, pattern)));
    const tagHit = rule.match_tags.some((tag) => {
      const lower = tag.toLowerCase();
      return tagsLower.has(lower) || (specTextLower.length > 0 && specTextLower.includes(lower));
    });
    const domainNameHit = specTextLower.length > 0 && specTextLower.includes(rule.domain.toLowerCase());

    if (pathHit || tagHit || domainNameHit) {
      matchedDomains.push(rule);
      for (const confirmer of rule.confirmers) reviewerSet.add(confirmer);
      for (const role of rule.confirmer_roles) roleSet.add(role);
    }
  }

  return {
    matchedDomains,
    requiredReviewers: [...reviewerSet],
    requiredRoles: [...roleSet],
  };
}
