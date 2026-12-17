// External check adapter contracts and PR check summary helpers (SF-9 T005, D-5, R-connect-009.S1, TC-EXT-001).
import { z } from 'zod';

export const EXTERNAL_CHECK_STATUSES = ['pass', 'warn', 'fail'] as const;
export const ExternalCheckStatusSchema = z.enum(EXTERNAL_CHECK_STATUSES);
export type ExternalCheckStatus = z.infer<typeof ExternalCheckStatusSchema>;

export interface ExternalCheckRequest {
  readonly orgId: string;
  readonly workId: string;
  readonly repo: string;
  readonly pullNumber?: number | undefined;
  readonly headSha?: string | undefined;
  readonly branch?: string | undefined;
  readonly changedFiles?: readonly string[] | undefined;
  readonly integrationId?: string | undefined;
  readonly checkConfig?: Readonly<Record<string, unknown>> | undefined;
  readonly credential?: string | undefined;
  readonly fetchFn?: typeof fetch | undefined;
}

export interface ExternalCheckResult {
  readonly adapterKey: string;
  readonly checkName: string;
  readonly status: ExternalCheckStatus;
  readonly summary: string;
  readonly detailsUrl?: string | undefined;
  readonly reason?: string | undefined;
  readonly checkedAt: string;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export interface ExternalCheckAdapterDescriptor {
  readonly key: string;
  readonly displayName: string;
  readonly description?: string | undefined;
}

export interface ExternalCheckEvaluationSummary {
  readonly passed: boolean;
  readonly results: readonly ExternalCheckResult[];
  readonly blockingFailures: readonly ExternalCheckResult[];
  readonly summaryMarkdown: string;
}

export const EvaluateExternalChecksInputSchema = z.object({
  workId: z.string().trim().min(1).max(128),
  repo: z.string().trim().min(1).max(256),
  pullNumber: z.number().int().positive().optional(),
  headSha: z.string().trim().min(1).max(128).optional(),
  branch: z.string().trim().min(1).max(256).optional(),
  changedFiles: z.array(z.string().trim().min(1).max(512)).max(2000).optional(),
  adapterKeys: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
  integrationId: z.string().trim().min(1).max(128).optional(),
  checkConfig: z.record(z.string(), z.unknown()).optional(),
});

export type EvaluateExternalChecksInput = z.infer<typeof EvaluateExternalChecksInputSchema>;

/** Renders standardized external check results (including external details URLs) as Markdown for PR summaries and work detail views. */
export function renderExternalCheckSummaryMarkdown(results: readonly ExternalCheckResult[]): string {
  if (results.length === 0) {
    return '## External Checks\n\nNo external checks configured.';
  }
  const hasFail = results.some((r) => r.status === 'fail');
  const lines: string[] = [
    '## External Checks',
    '',
    hasFail
      ? '> **Status: BLOCKED** — One or more external checks failed and block merging.'
      : '> **Status: PASSED** — All external checks passed (warnings do not block).',
    '',
    '| Check | Status | Summary | Details |',
    '| --- | --- | --- | --- |',
  ];
  for (const r of results) {
    const label = r.status === 'fail' ? 'FAIL (Blocking)' : r.status === 'warn' ? 'WARN' : 'PASS';
    const summaryText = r.reason ? `${r.summary} (${r.reason})` : r.summary;
    const link = r.detailsUrl ? `[View Details](${r.detailsUrl})` : '—';
    lines.push(`| ${r.checkName} | **${label}** | ${summaryText} | ${link} |`);
  }
  return lines.join('\n');
}
