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

export const FasfileReviewRuleSchema = z
  .object({
    id: z.string().min(1).optional(),
    domain: z.string().min(1),
    description: z.string().optional(),
    match_paths: z.array(z.string().min(1)).default([]),
    instructions: z.string().min(1),
    severity: z.enum(['info', 'warning', 'blocking']).default('blocking'),
  })
  .strict();

export type FasfileReviewRule = z.infer<typeof FasfileReviewRuleSchema>;

export const FasfileSchema = z
  .object({
    version: z.literal(1),
    spec_first: z.boolean().optional(),
    spec_validate: z.string().trim().min(1).max(512).optional(),
    autoRepairOnCiFailure: z.boolean().optional(),
    maxCiRepairAttempts: z.number().int().min(0).max(10).optional(),
    commitPolicy: z
      .object({
        requireDco: z.boolean().optional(),
        requireConventionalCommit: z.boolean().optional(),
        requireChangesetForPackages: z.union([z.boolean(), z.array(z.string().min(1))]).optional(),
        signOffName: z
          .string()
          .regex(/^[^<>\r\n]{1,120}$/)
          .optional(),
        signOffEmail: z.string().email().optional(),
        coAuthor: z
          .string()
          .regex(/^[^<>\r\n]+ <[^<>\s]+@[^<>\s]+>$/)
          .optional(),
      })
      .strict()
      .optional(),
    principles: z.array(z.string()).optional(),
    stack: z.record(z.string(), z.unknown()).optional(),
    quality_gates: z.record(z.string(), z.unknown()).optional(),
    protected_paths: z.array(z.string()).optional(),
    high_risk_paths: z.array(z.string()).optional(),
    forbidden_paths: z.array(z.string().min(1)).default([]),
    review_rules: z.array(FasfileReviewRuleSchema).default([]),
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

function normalizePath(value: string): string {
  return value.replaceAll('\\', '/').replace(/^\.\//, '');
}

function globToRegExp(glob: string): RegExp {
  let out = '^';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i]!;
    if (ch === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          out += '(?:.*/)?';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') {
      out += '[^/]';
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  out += '$';
  return new RegExp(out);
}

/**
 * Deterministic path/glob matcher shared across `Fasfile` rules (`pre_confirm_domains`, `forbidden_paths`,
 * `review_rules`) and `spec.check_execution_scope@1.0.0` (SF-6 T009, D-9, R-spec-008).
 */
export function matchesFasfilePathPattern(filePath: string, pattern: string): boolean {
  const normPath = normalizePath(filePath);
  const normPattern = normalizePath(pattern);
  if (!normPath || !normPattern) return false;
  if (normPattern.includes('*') || normPattern.includes('?')) {
    return globToRegExp(normPattern).test(normPath);
  }
  if (normPattern.endsWith('/')) {
    return normPath === normPattern.slice(0, -1) || normPath.startsWith(normPattern);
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
    const pathHit = rule.match_paths.some((pattern) => changedPaths.some((p) => matchesFasfilePathPattern(p, pattern)));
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

/** Returns all `Fasfile.review_rules` matching at least one changed PR path (or global rules with empty `match_paths`). */
export function matchFasfileReviewRules(
  fasfile: FasfileDocument,
  changedPaths: readonly string[],
): readonly FasfileReviewRule[] {
  return fasfile.review_rules.filter(
    (rule) =>
      rule.match_paths.length === 0 ||
      rule.match_paths.some((pattern) => changedPaths.some((p) => matchesFasfilePathPattern(p, pattern))),
  );
}

/**
 * Generates a structured execution-time constraints summary from a work's pinned baseline `Fasfile`
 * for injection into coding executor dispatch inputs (SF-6 T009, D-9, R-spec-008.S1).
 */
export function buildFasfileConstraintsSummary(
  fasfile: FasfileDocument,
  options?: { readonly repo?: string; readonly baselineCommitSha?: string },
): string {
  const sections: string[] = ['# Baseline Fasfile Constraints'];
  const meta: string[] = [];
  if (options?.repo) meta.push(`Repository: \`${options.repo}\``);
  if (options?.baselineCommitSha) meta.push(`Baseline Commit: \`${options.baselineCommitSha}\``);
  if (meta.length > 0) sections.push(meta.join(' | '));

  if (fasfile.principles && fasfile.principles.length > 0) {
    sections.push(['## Principles', ...fasfile.principles.map((p) => `- ${p}`)].join('\n'));
  }

  if (fasfile.stack && Object.keys(fasfile.stack).length > 0) {
    sections.push(
      [
        '## Tech Stack',
        ...Object.entries(fasfile.stack).map(([k, v]) => `- ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`),
      ].join('\n'),
    );
  }

  if (fasfile.quality_gates && Object.keys(fasfile.quality_gates).length > 0) {
    sections.push(
      [
        '## Quality Gates',
        ...Object.entries(fasfile.quality_gates).map(
          ([k, v]) => `- ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`,
        ),
      ].join('\n'),
    );
  }

  if (fasfile.forbidden_paths.length > 0) {
    sections.push(
      ['## Forbidden Paths (MUST NOT MODIFY)', ...fasfile.forbidden_paths.map((p) => `- \`${p}\``)].join('\n'),
    );
  }

  if (fasfile.protected_paths && fasfile.protected_paths.length > 0) {
    sections.push(['## Protected Paths', ...fasfile.protected_paths.map((p) => `- \`${p}\``)].join('\n'));
  }

  if (fasfile.high_risk_paths && fasfile.high_risk_paths.length > 0) {
    sections.push(['## High-Risk Paths', ...fasfile.high_risk_paths.map((p) => `- \`${p}\``)].join('\n'));
  }

  if (fasfile.security_overrides) {
    const secLines = ['## Security Constraints'];
    if (fasfile.security_overrides.max_autonomy_level) {
      secLines.push(`- Max autonomy level: \`${fasfile.security_overrides.max_autonomy_level}\``);
    }
    if (fasfile.security_overrides.excluded_paths && fasfile.security_overrides.excluded_paths.length > 0) {
      secLines.push(
        `- Excluded paths (never send outbound): ${fasfile.security_overrides.excluded_paths.map((p) => `\`${p}\``).join(', ')}`,
      );
    }
    if (secLines.length > 1) sections.push(secLines.join('\n'));
  }

  if (fasfile.review_rules.length > 0) {
    sections.push(
      [
        '## Domain Review Rules',
        ...fasfile.review_rules.map((r) => {
          const scope = r.match_paths.length > 0 ? ` (${r.match_paths.join(', ')})` : '';
          return `- [${r.severity}] **${r.domain}**${scope}: ${r.instructions}`;
        }),
      ].join('\n'),
    );
  }

  return sections.join('\n\n');
}
